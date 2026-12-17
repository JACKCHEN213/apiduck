/** Word / PDF 导出共用的文档块模型：把接口数据渲染为与排版无关的结构化块。 */

import { sampleForSchema } from './transfer-utils.js'
import type { DataModel, Endpoint, JsonSchema, ModuleInfo, ParamDef } from './types.js'

export interface DocHeading {
  kind: 'heading'
  level: 1 | 2 | 3 | 4
  text: string
}

export interface DocParagraph {
  kind: 'paragraph'
  text: string
}

export interface DocTable {
  kind: 'table'
  headers: string[]
  rows: string[][]
}

export interface DocCode {
  kind: 'code'
  text: string
}

export type DocBlock = DocHeading | DocParagraph | DocTable | DocCode

export interface DocumentBuildInput {
  title: string
  description?: string | null
  version?: string
  endpoints: Endpoint[]
  models: DataModel[]
  modules?: ModuleInfo[]
}

const PARAM_LABELS: Record<'query' | 'path' | 'header' | 'cookie', string> = {
  query: 'Query 参数',
  path: 'Path 参数',
  header: 'Header 参数',
  cookie: 'Cookie 参数',
}

function paramRows(params: ParamDef[]): string[][] {
  return params.map((param) => [
    param.name,
    param.type,
    param.required ? '是' : '否',
    param.description || '-',
    param.example ?? param.defaultValue ?? '-',
  ])
}

function formatJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? ''
  } catch {
    return String(value)
  }
}

function exampleText(
  example: string | undefined,
  schema: JsonSchema | undefined,
  models: DataModel[],
): string {
  if (example && example.trim()) {
    const trimmed = example.trim()
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return formatJson(JSON.parse(trimmed))
      } catch {
        return example
      }
    }
    return example
  }
  if (schema && Object.keys(schema).length > 0) {
    return formatJson(sampleForSchema(schema, models))
  }
  return ''
}

/** 构建文档块序列：概览 → 接口清单 → 接口详情 → 数据模型 */
export function buildDocumentBlocks(input: DocumentBuildInput): DocBlock[] {
  const blocks: DocBlock[] = []
  const { endpoints, models } = input

  blocks.push({ kind: 'heading', level: 1, text: input.title })
  blocks.push({
    kind: 'paragraph',
    text: `版本 ${input.version ?? '1.0.0'} · 共 ${endpoints.length} 个接口 · ${models.length} 个数据模型`,
  })
  if (input.description) blocks.push({ kind: 'paragraph', text: input.description })

  const servers = (input.modules ?? []).filter((module) => module.baseUrl)
  if (servers.length > 0) {
    blocks.push({ kind: 'heading', level: 2, text: '服务地址' })
    for (const module of servers) {
      blocks.push({ kind: 'paragraph', text: `${module.name}：${module.baseUrl ?? ''}` })
    }
  }

  blocks.push({ kind: 'heading', level: 2, text: '接口清单' })
  blocks.push({
    kind: 'table',
    headers: ['方法', '路径', '名称'],
    rows: endpoints.map((endpoint) => [endpoint.method, endpoint.path, endpoint.name]),
  })

  blocks.push({ kind: 'heading', level: 2, text: '接口详情' })
  for (const endpoint of endpoints) {
    blocks.push({ kind: 'heading', level: 3, text: `${endpoint.method} ${endpoint.path}` })
    blocks.push({ kind: 'paragraph', text: endpoint.name })
    if (endpoint.tags.length > 0) {
      blocks.push({ kind: 'paragraph', text: `标签：${endpoint.tags.join(' / ')}` })
    }
    if (endpoint.description) blocks.push({ kind: 'paragraph', text: endpoint.description })

    const paramSections = (['query', 'path', 'header', 'cookie'] as const)
      .map((location) => ({ location, params: endpoint.params[location] ?? [] }))
      .filter((section) => section.params.length > 0)
    for (const section of paramSections) {
      blocks.push({ kind: 'heading', level: 4, text: PARAM_LABELS[section.location] })
      blocks.push({
        kind: 'table',
        headers: ['参数名', '类型', '必填', '说明', '示例'],
        rows: paramRows(section.params),
      })
    }

    if (endpoint.bodyType !== 'none') {
      blocks.push({ kind: 'heading', level: 4, text: `请求体（${endpoint.bodyType}）` })
      const text =
        endpoint.bodySchema && Object.keys(endpoint.bodySchema).length > 0
          ? formatJson(sampleForSchema(endpoint.bodySchema, models))
          : '无请求体结构定义'
      blocks.push({ kind: 'code', text })
    }

    blocks.push({ kind: 'heading', level: 4, text: '响应' })
    if (endpoint.responses.length === 0) {
      blocks.push({ kind: 'paragraph', text: '未定义响应' })
    }
    for (const response of endpoint.responses) {
      const title = [String(response.statusCode), response.name].filter(Boolean).join(' ')
      blocks.push({ kind: 'paragraph', text: title })
      if (response.description) blocks.push({ kind: 'paragraph', text: response.description })
      const example = exampleText(response.example, response.schema, models)
      blocks.push({ kind: 'code', text: example || '无响应示例' })
    }
  }

  if (models.length > 0) {
    blocks.push({ kind: 'heading', level: 2, text: '数据模型' })
    for (const model of models) {
      blocks.push({ kind: 'heading', level: 3, text: model.name })
      if (model.description) blocks.push({ kind: 'paragraph', text: model.description })
      blocks.push({ kind: 'code', text: formatJson(model.schema) })
    }
  }

  return blocks
}
