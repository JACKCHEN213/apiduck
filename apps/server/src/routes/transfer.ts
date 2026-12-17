/** 导入 / 导出：OpenAPI、Swagger、Postman、YApi 导入，多格式文档导出。 */

import {
  buildMarkdownDocument,
  buildOpenApiDocument,
  buildPostmanCollection,
  buildSwaggerDocument,
  buildYApiDocument,
  importOpenApiDocument,
  importPostmanDocument,
  importYApiDocument,
  type ImportConflictStrategy,
  type ImportSectionSummary,
  type ImportSummary,
  type JsonSchema,
} from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import { parse as parseYaml } from 'yaml'
import { prisma } from '../db.js'
import { mapEndpoint, mapModel, mapModule } from '../mappers.js'
import { getActiveBranchId } from '../services/branches.js'
import { buildPdfBuffer } from '../services/export-pdf.js'
import { buildWordBuffer } from '../services/export-word.js'
import { logChange } from '../utils/changelog.js'
import { badRequest, notFound } from '../utils/errors.js'

const MAX_IMPORT_BYTES = 200 * 1024 * 1024
const FETCH_TIMEOUT_MS = 15000

type ImportFormat = 'openapi' | 'swagger' | 'postman' | 'yapi'
const IMPORT_FORMATS = new Set(['openapi', 'swagger', 'postman', 'yapi'])
const EXPORT_FORMATS = new Set(['openapi', 'swagger', 'markdown', 'postman', 'yapi', 'word', 'pdf'])

function normalizeImportFormat(value: string): ImportFormat {
  if (!IMPORT_FORMATS.has(value)) throw badRequest(`不支持的导入格式：${value}`)
  return value as ImportFormat
}

interface ImportBody {
  content?: unknown
  url?: unknown
  conflict?: unknown
  /** 为 true 时以 NDJSON 流式返回导入进度 */
  stream?: boolean
}

const EMPTY_SECTION = (): ImportSectionSummary => ({ created: 0, updated: 0, skipped: 0 })

function normalizeConflict(value: unknown): ImportConflictStrategy {
  return value === 'overwrite' || value === 'create' ? value : 'skip'
}

function parseJsonText(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch (jsonCause) {
    // JSON 失败后按 YAML 解析（Swagger / OpenAPI 常见 YAML 格式）
    try {
      const document = parseYaml(text) as unknown
      if (document && typeof document === 'object') return document
    } catch {
      // 落入统一错误提示
    }
    throw badRequest(
      `文档解析失败：${jsonCause instanceof Error ? jsonCause.message : String(jsonCause)}（支持 JSON / YAML）`,
    )
  }
}

async function loadImportDocument(body: ImportBody): Promise<unknown> {
  if (typeof body.content === 'string' && body.content.trim()) {
    return parseJsonText(body.content)
  }
  if (body.content && typeof body.content === 'object') {
    return body.content
  }
  if (typeof body.url === 'string' && body.url.trim()) {
    const url = body.url.trim()
    if (!/^https?:\/\//i.test(url)) throw badRequest('仅支持 http / https 地址')

    let response: Awaited<ReturnType<typeof fetch>>
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { accept: 'application/json, text/plain, */*' },
      })
    } catch (cause) {
      throw badRequest(`拉取文档失败：${cause instanceof Error ? cause.message : String(cause)}`)
    }
    if (!response.ok) throw badRequest(`拉取文档失败：HTTP ${response.status}`)

    const text = await response.text()
    if (text.length > MAX_IMPORT_BYTES) throw badRequest('文档超过 200MB 上限')
    return parseJsonText(text)
  }
  throw badRequest('请提供 content（文档内容）或 url（远程地址）')
}

/** 统一路径写法，便于与已有接口比对（:id 与 {id} 视为同一路径） */
function normalizePathKey(path: string): string {
  const withColon = path.replace(/\{([^}/]+)\}/g, ':$1')
  const trimmed = withColon.replace(/\/+$/, '')
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
}

function endpointKey(method: string, path: string): string {
  return `${method.toUpperCase()} ${normalizePathKey(path)}`
}

function uniqueModelName(base: string, taken: Set<string>): string {
  let candidate = `${base}（导入）`
  let index = 2
  while (taken.has(candidate)) {
    candidate = `${base}（导入 ${index}）`
    index += 1
  }
  return candidate
}

/** 模型重名被改名后，同步改写接口 / 模型里的 $ref，避免引用串到旧模型 */
function remapSchema(
  schema: JsonSchema | undefined,
  remap: Map<string, string>,
): JsonSchema | undefined {
  if (!schema) return schema

  if (typeof schema.$ref === 'string' && schema.$ref.startsWith('#/models/')) {
    const name = schema.$ref.slice('#/models/'.length)
    const next = remap.get(name)
    return next ? { ...schema, $ref: `#/models/${next}` } : schema
  }

  const copy: JsonSchema = { ...schema }

  if (schema.properties) {
    const properties: Record<string, JsonSchema> = {}
    for (const [key, child] of Object.entries(schema.properties)) {
      properties[key] = remapSchema(child, remap) ?? child
    }
    copy.properties = properties
  }
  if (schema.items) copy.items = remapSchema(schema.items, remap)
  for (const keyword of ['allOf', 'anyOf', 'oneOf'] as const) {
    const branches = schema[keyword]
    if (Array.isArray(branches)) {
      copy[keyword] = branches.map((branch) => remapSchema(branch, remap) ?? branch)
    }
  }
  return copy
}

function fileBase(name: string): string {
  const base = name
    .trim()
    .replace(/[^\w\u4e00-\u9fa5.-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'apiduck'
}

/**
 * 生成下载响应头：HTTP 头只允许 ASCII，
 * 中文文件名需按 RFC 6266 用 filename* 携带，filename 仅作 ASCII 兜底。
 */
function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

interface ImportProgress {
  phase: 'parse' | 'write'
  current?: number
  total?: number
}

async function runImport(
  project: { id: string; branchId: string },
  body: ImportBody,
  format: ImportFormat,
  onProgress?: (progress: ImportProgress) => void,
): Promise<ImportSummary> {
  onProgress?.({ phase: 'parse' })
  const document = await loadImportDocument(body)

  let bundle: ReturnType<typeof importOpenApiDocument>
  try {
    switch (format) {
      case 'postman':
        bundle = importPostmanDocument(document)
        break
      case 'yapi':
        bundle = importYApiDocument(document)
        break
      default:
        // openapi / swagger 均由 OpenAPI 解析器处理（内置 Swagger 2 支持）
        bundle = importOpenApiDocument(document)
    }
  } catch (cause) {
    throw badRequest(cause instanceof Error ? cause.message : '导入文档解析失败')
  }

  const conflict = normalizeConflict(body.conflict)
  const serverUrl = bundle.servers[0] ?? null
  const moduleName = bundle.serverTitle || bundle.title
  const branchId = project.branchId

  // 1. 模块：优先按 baseUrl 复用，其次按名称，最后新建
  let module = serverUrl
    ? await prisma.module.findFirst({
        where: { projectId: project.id, branchId, baseUrl: serverUrl },
      })
    : null
  if (!module) {
    module = await prisma.module.findFirst({
      where: { projectId: project.id, branchId, name: moduleName },
    })
  }
  if (!module) {
    const maxSort = await prisma.module.aggregate({
      where: { projectId: project.id, branchId },
      _max: { sort: true },
    })
    module = await prisma.module.create({
      data: {
        projectId: project.id,
        branchId,
        name: moduleName,
        baseUrl: serverUrl,
        sort: (maxSort._max.sort ?? -1) + 1,
      },
    })
    await logChange(project.id, 'module', module.id, 'create', {
      name: moduleName,
      baseUrl: serverUrl,
      source: 'import',
    })
  }

  // 2. 数据模型：先确定最终名称（新建策略下重名模型会改名），再写入
  const modelSummary = EMPTY_SECTION()
  const existingModels = await prisma.dataModel.findMany({
    where: { projectId: project.id, branchId },
    select: { id: true, name: true },
  })
  const modelByName = new Map(existingModels.map((row) => [row.name, row.id]))
  const takenNames = new Set(existingModels.map((row) => row.name))
  const finalNames = new Map<string, string>()

  for (const model of bundle.models) {
    if (modelByName.has(model.name) && conflict === 'create') {
      const renamed = uniqueModelName(model.name, takenNames)
      takenNames.add(renamed)
      finalNames.set(model.name, renamed)
    } else {
      takenNames.add(model.name)
      finalNames.set(model.name, model.name)
    }
  }

  const refRemap = new Map([...finalNames.entries()].filter(([from, to]) => from !== to))

  for (const model of bundle.models) {
    const schema = remapSchema(model.schema, refRemap) ?? model.schema
    const existingId = modelByName.get(model.name)

    if (existingId) {
      if (conflict === 'skip') {
        modelSummary.skipped += 1
        continue
      }
      if (conflict === 'overwrite') {
        await prisma.dataModel.update({
          where: { id: existingId },
          data: {
            description: model.description,
            schema: JSON.stringify(schema),
          },
        })
        await logChange(project.id, 'model', existingId, 'import-update', { name: model.name })
        modelSummary.updated += 1
        continue
      }
      const renamed = finalNames.get(model.name) ?? model.name
      const row = await prisma.dataModel.create({
        data: {
          projectId: project.id,
          branchId,
          name: renamed,
          description: model.description,
          schema: JSON.stringify(schema),
        },
      })
      modelByName.set(renamed, row.id)
      await logChange(project.id, 'model', row.id, 'import-create', {
        name: renamed,
        source: model.name,
      })
      modelSummary.created += 1
      continue
    }

    const row = await prisma.dataModel.create({
      data: {
        projectId: project.id,
        branchId,
        name: model.name,
        description: model.description,
        schema: JSON.stringify(schema),
      },
    })
    modelByName.set(model.name, row.id)
    await logChange(project.id, 'model', row.id, 'import-create', { name: model.name })
    modelSummary.created += 1
  }

  // 3. 接口
  const endpointSummary = EMPTY_SECTION()
  const existingEndpoints = await prisma.endpoint.findMany({
    where: { projectId: project.id, branchId },
    select: { id: true, method: true, path: true },
  })
  const endpointByKey = new Map(
    existingEndpoints.map((row) => [endpointKey(row.method, row.path), row.id]),
  )
  const maxEndpointSort = await prisma.endpoint.aggregate({
    where: { projectId: project.id, branchId },
    _max: { sort: true },
  })
  let sort = maxEndpointSort._max.sort ?? -1

  // 3.5 按 OpenAPI 第一个 tag 建立目录分组：支持 "父/子" 形式的多级分组，逐级复用同名目录
  const existingFolders = await prisma.folder.findMany({
    where: { projectId: project.id, branchId },
    select: { id: true, parentId: true, name: true },
  })
  const folderById = new Map(existingFolders.map((row) => [row.id, row]))
  const folderIdByPath = new Map<string, string>()
  const pathOfFolder = (id: string): string => {
    const names: string[] = []
    let cursor = folderById.get(id)
    while (cursor) {
      names.unshift(cursor.name)
      cursor = cursor.parentId ? folderById.get(cursor.parentId) : undefined
    }
    return names.join('/')
  }
  for (const folder of existingFolders) {
    folderIdByPath.set(pathOfFolder(folder.id), folder.id)
  }

  let maxFolderSort =
    (
      await prisma.folder.aggregate({
        where: { projectId: project.id, branchId },
        _max: { sort: true },
      })
    )._max.sort ?? -1

  const folderIdFor = async (tags: string[]): Promise<string | null> => {
    const tag = tags.map((item) => item.trim()).find(Boolean)
    if (!tag) return null
    const segments = tag
      .split('/')
      .map((segment) => segment.trim())
      .filter(Boolean)
    if (segments.length === 0) return null

    let parentId: string | null = null
    let path = ''
    for (const segment of segments) {
      path = path ? `${path}/${segment}` : segment
      const cached = folderIdByPath.get(path)
      if (cached) {
        parentId = cached
        continue
      }
      maxFolderSort += 1
      const folder: { id: string; parentId: string | null; name: string } =
        await prisma.folder.create({
          data: { projectId: project.id, branchId, name: segment, parentId, sort: maxFolderSort },
        })
      folderById.set(folder.id, folder)
      folderIdByPath.set(path, folder.id)
      await logChange(project.id, 'folder', folder.id, 'import-create', { name: segment, path })
      parentId = folder.id
    }
    return parentId
  }

  const totalEndpoints = bundle.endpoints.length
  let processed = 0
  const reportWrite = () => {
    processed += 1
    onProgress?.({ phase: 'write', current: processed, total: totalEndpoints })
  }
  onProgress?.({ phase: 'write', current: 0, total: totalEndpoints })

  for (const item of bundle.endpoints) {
    const key = endpointKey(item.method, item.path)
    const existingId = endpointByKey.get(key)
    const folderId = await folderIdFor(item.tags)
    const bodySchema = remapSchema(item.bodySchema, refRemap) ?? item.bodySchema
    const responses = item.responses.map((response) => ({
      ...response,
      schema: remapSchema(response.schema, refRemap),
    }))
    const data = {
      moduleId: module.id,
      folderId,
      name: item.name,
      method: item.method,
      path: item.path,
      status: item.status,
      description: item.description,
      tags: JSON.stringify(item.tags),
      params: JSON.stringify(item.params),
      bodyType: item.bodyType,
      bodySchema: JSON.stringify(bodySchema),
      responses: JSON.stringify(responses),
      version: item.version,
    }

    if (existingId && conflict === 'skip') {
      endpointSummary.skipped += 1
      reportWrite()
      continue
    }
    if (existingId && conflict === 'overwrite') {
      await prisma.endpoint.update({ where: { id: existingId }, data })
      await logChange(project.id, 'endpoint', existingId, 'import-update', {
        method: item.method,
        path: item.path,
      })
      endpointSummary.updated += 1
      reportWrite()
      continue
    }

    sort += 1
    const row = await prisma.endpoint.create({
      data: {
        projectId: project.id,
        branchId,
        examples: '{}',
        sort,
        ...data,
      },
    })
    endpointByKey.set(key, row.id)
    await logChange(project.id, 'endpoint', row.id, 'import-create', {
      method: item.method,
      path: item.path,
    })
    endpointSummary.created += 1
    reportWrite()
  }

  const summary: ImportSummary = {
    title: bundle.title,
    version: bundle.version,
    moduleName: module.name,
    models: modelSummary,
    endpoints: endpointSummary,
    warnings: bundle.warnings,
  }

  await logChange(project.id, 'project', project.id, 'import', {
    ...summary,
    conflict,
  })

  return summary
}

export const transferRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Params: { id: string; format: string }; Body: ImportBody }>(
    '/projects/:id/import/:format',
    {
      // Fastify 默认仅 1MB，较大的 OpenAPI 文档会在请求中途被拒绝，Vite 代理表现为 ECONNABORTED
      bodyLimit: 200 * 1024 * 1024,
    },
    async (request, reply) => {
      const project = await prisma.project.findUnique({
        where: { id: request.params.id },
        select: { id: true },
      })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)
      const branchId = await getActiveBranchId(project.id)
      const target = { id: project.id, branchId }

      const format = normalizeImportFormat(request.params.format)
      const body = request.body ?? {}
      if (!body.stream) return runImport(target, body, format)

      // NDJSON 流式返回：导入期间持续输出进度，最后一条为结果或错误
      reply.hijack()
      const raw = reply.raw
      raw.writeHead(200, {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'cache-control': 'no-store',
        'x-accel-buffering': 'no',
      })
      const send = (record: Record<string, unknown>) => raw.write(`${JSON.stringify(record)}\n`)
      try {
        const summary = await runImport(target, body, format, (progress) =>
          send({ type: 'progress', ...progress }),
        )
        send({ type: 'result', summary })
      } catch (cause) {
        const error = cause as Error & { statusCode?: number; code?: string }
        if (!error.statusCode || error.statusCode >= 500) request.log.error(error)
        send({
          type: 'error',
          error: {
            message:
              error.statusCode && error.statusCode < 500 ? error.message : '导入失败，请稍后重试',
            code: error.code ?? 'IMPORT_FAILED',
          },
        })
      } finally {
        raw.end()
      }
    },
  )

  app.get<{ Params: { id: string; format: string } }>(
    '/projects/:id/export/:format',
    async (request, reply) => {
      const { id, format } = request.params
      if (!EXPORT_FORMATS.has(format)) throw badRequest(`不支持的导出格式：${format}`)

      const project = await prisma.project.findUnique({ where: { id } })
      if (!project) throw notFound(`项目不存在: ${id}`)
      const branchId = await getActiveBranchId(project.id)
      const where = { projectId: project.id, branchId }

      const [endpoints, models, modules, folders] = await Promise.all([
        prisma.endpoint.findMany({
          where,
          orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
        }),
        prisma.dataModel.findMany({
          where,
          orderBy: [{ name: 'asc' }],
        }),
        prisma.module.findMany({
          where,
          orderBy: [{ sort: 'asc' }],
        }),
        prisma.folder.findMany({
          where,
          select: { id: true, parentId: true, name: true },
        }),
      ])

      const input = {
        title: project.name,
        description: project.description,
        endpoints: endpoints.map(mapEndpoint),
        models: models.map(mapModel),
        modules: modules.map(mapModule),
        folders,
      }
      const base = fileBase(project.name)
      const asJson = (value: unknown, filename: string) => {
        reply.header('content-disposition', contentDisposition(filename))
        reply.type('application/json; charset=utf-8')
        return JSON.stringify(value, null, 2)
      }

      switch (format) {
        case 'openapi':
          return asJson(buildOpenApiDocument(input), `${base}.openapi.json`)
        case 'swagger':
          return asJson(buildSwaggerDocument(input), `${base}.swagger.json`)
        case 'postman':
          return asJson(buildPostmanCollection(input), `${base}.postman_collection.json`)
        case 'yapi':
          return asJson(buildYApiDocument(input), `${base}.yapi.json`)
        case 'markdown':
          reply.header('content-disposition', contentDisposition(`${base}.md`))
          reply.type('text/markdown; charset=utf-8')
          return buildMarkdownDocument(input)
        case 'word': {
          const buffer = await buildWordBuffer(input)
          reply.header('content-disposition', contentDisposition(`${base}.docx`))
          reply.type(
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          )
          return buffer
        }
        case 'pdf': {
          const buffer = await buildPdfBuffer(input)
          reply.header('content-disposition', contentDisposition(`${base}.pdf`))
          reply.type('application/pdf')
          return buffer
        }
        default:
          throw badRequest(`不支持的导出格式：${format}`)
      }
    },
  )
}
