import type {
  BatchRunItem,
  BatchRunSummary,
  HttpMethod,
  JsonSchema,
  ProxyRequestPayload,
  ProxyResponseData,
  ResponseDef,
  Testcase,
  TestcaseRunResult,
  TestcaseWithEndpoint,
  ValidationResult,
} from '@apiduck/shared'
import { parseJson, tryParseJson, validateAgainstSchema } from '@apiduck/shared'
import type { Endpoint as PrismaEndpoint, Testcase as PrismaTestcase } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { prisma } from '../db.js'
import { mapTestcase } from '../mappers.js'
import { executeProxy } from '../services/proxy.js'
import { badRequest, notFound, requireText } from '../utils/errors.js'

interface TestcaseBody {
  name?: string
  requestSnapshot?: unknown
  assertions?: unknown
}

function normalizeAssertions(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function assertSnapshot(value: unknown): Record<string, unknown> {
  if (value === undefined) return {}
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw badRequest('请求快照格式不正确')
  }
  return value as Record<string, unknown>
}

async function validateResponse(
  endpoint: PrismaEndpoint,
  response: ProxyResponseData,
): Promise<ValidationResult | null> {
  const responses = parseJson<ResponseDef[]>(endpoint.responses, [])
  const matched = responses.find((item) => item.statusCode === response.status)
  if (!matched?.schema) return null
  if (response.encoding !== 'text') return null

  const body = tryParseJson(response.body)
  if (body === undefined) return null

  const models = await prisma.dataModel.findMany({
    where: { projectId: endpoint.projectId, branchId: endpoint.branchId },
    select: { name: true, schema: true },
  })

  return validateAgainstSchema(body, matched.schema, {
    models: models.map((model) => ({
      name: model.name,
      schema: parseJson<JsonSchema>(model.schema, {}),
    })),
  })
}

async function runTestcaseRow(
  row: PrismaTestcase & { endpoint: PrismaEndpoint },
): Promise<TestcaseRunResult> {
  const payload = parseJson<ProxyRequestPayload>(row.requestSnapshot, {
    method: 'GET',
    url: '',
  })
  if (!payload.url) throw badRequest('用例快照缺少 URL')

  const response = await executeProxy(payload, row.endpoint.projectId)
  const validation = await validateResponse(row.endpoint, response)
  return { response, validation }
}

export const testcaseRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { id: string } }>(
    '/endpoints/:id/testcases',
    async (request): Promise<Testcase[]> => {
      const endpoint = await prisma.endpoint.findUnique({ where: { id: request.params.id } })
      if (!endpoint) throw notFound(`接口不存在: ${request.params.id}`)

      const rows = await prisma.testcase.findMany({
        where: { endpointId: endpoint.id },
        orderBy: { createdAt: 'desc' },
      })
      return rows.map(mapTestcase)
    },
  )

  app.post<{ Params: { id: string }; Body: TestcaseBody }>(
    '/endpoints/:id/testcases',
    async (request, reply): Promise<Testcase> => {
      const endpoint = await prisma.endpoint.findUnique({ where: { id: request.params.id } })
      if (!endpoint) throw notFound(`接口不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const name = requireText(body.name, '用例名称')
      const requestSnapshot = assertSnapshot(body.requestSnapshot)

      const row = await prisma.testcase.create({
        data: {
          endpointId: endpoint.id,
          name,
          requestSnapshot: JSON.stringify(requestSnapshot),
          assertions: JSON.stringify(normalizeAssertions(body.assertions)),
        },
      })

      reply.status(201)
      return mapTestcase(row)
    },
  )

  app.patch<{ Params: { id: string }; Body: TestcaseBody }>(
    '/testcases/:id',
    async (request): Promise<Testcase> => {
      const existing = await prisma.testcase.findUnique({ where: { id: request.params.id } })
      if (!existing) throw notFound(`用例不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const data: { name?: string; requestSnapshot?: string; assertions?: string } = {}
      if (body.name !== undefined) data.name = requireText(body.name, '用例名称')
      if (body.requestSnapshot !== undefined) {
        data.requestSnapshot = JSON.stringify(assertSnapshot(body.requestSnapshot))
      }
      if (body.assertions !== undefined) {
        data.assertions = JSON.stringify(normalizeAssertions(body.assertions))
      }

      const row = await prisma.testcase.update({ where: { id: existing.id }, data })
      return mapTestcase(row)
    },
  )

  app.delete<{ Params: { id: string } }>('/testcases/:id', async (request) => {
    const existing = await prisma.testcase.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound(`用例不存在: ${request.params.id}`)

    await prisma.testcase.delete({ where: { id: existing.id } })
    return { ok: true }
  })

  app.post<{ Params: { id: string } }>(
    '/testcases/:id/run',
    async (request): Promise<TestcaseRunResult> => {
      const row = await prisma.testcase.findUnique({
        where: { id: request.params.id },
        include: { endpoint: true },
      })
      if (!row) throw notFound(`用例不存在: ${request.params.id}`)
      return runTestcaseRow(row)
    },
  )

  // ============ 项目级用例管理 ============

  app.get<{ Params: { id: string } }>(
    '/projects/:id/testcases',
    async (request): Promise<TestcaseWithEndpoint[]> => {
      const project = await prisma.project.findUnique({
        where: { id: request.params.id },
        select: { id: true },
      })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)

      const rows = await prisma.testcase.findMany({
        where: { endpoint: { projectId: project.id } },
        include: { endpoint: { select: { name: true, method: true, path: true } } },
        orderBy: [{ endpointId: 'asc' }, { createdAt: 'desc' }],
      })

      return rows.map((row) => ({
        ...mapTestcase(row),
        endpointName: row.endpoint.name,
        method: row.endpoint.method as HttpMethod,
        path: row.endpoint.path,
      }))
    },
  )

  app.post<{ Params: { id: string }; Body: { ids?: unknown } }>(
    '/projects/:id/testcases/run',
    async (request): Promise<BatchRunSummary> => {
      const project = await prisma.project.findUnique({
        where: { id: request.params.id },
        select: { id: true },
      })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)

      const rawIds = request.body?.ids
      const ids = Array.isArray(rawIds)
        ? rawIds.filter((value): value is string => typeof value === 'string')
        : []

      const rows = await prisma.testcase.findMany({
        where: {
          endpoint: { projectId: project.id },
          ...(ids.length > 0 ? { id: { in: ids } } : {}),
        },
        include: { endpoint: true },
        orderBy: [{ endpointId: 'asc' }, { createdAt: 'desc' }],
      })

      const items: BatchRunItem[] = []
      for (const row of rows) {
        try {
          const { response, validation } = await runTestcaseRow(row)
          const ok = response.status < 400 && (validation ? validation.passed : true)
          items.push({
            testcaseId: row.id,
            name: row.name,
            endpointName: row.endpoint.name,
            ok,
            status: response.status,
            duration: response.duration,
            issueCount: validation ? validation.issues.length : 0,
            error: null,
          })
        } catch (cause) {
          items.push({
            testcaseId: row.id,
            name: row.name,
            endpointName: row.endpoint.name,
            ok: false,
            status: null,
            duration: null,
            issueCount: 0,
            error: cause instanceof Error ? cause.message : '执行失败',
          })
        }
      }

      const passed = items.filter((item) => item.ok).length
      return { total: items.length, passed, failed: items.length - passed, items }
    },
  )
}
