import type { MockCondition, MockExpectation } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import { prisma } from '../db.js'
import { mapMockExpectation } from '../mappers.js'
import { badRequest, notFound, requireText } from '../utils/errors.js'

interface ExpectationBody {
  name?: unknown
  enabled?: unknown
  priority?: unknown
  conditions?: unknown
  statusCode?: unknown
  delay?: unknown
  response?: unknown
}

const ALLOWED_SOURCES = new Set(['query', 'header', 'body'])
const ALLOWED_OPERATORS = new Set(['equals', 'contains', 'regex'])

function normalizeConditions(value: unknown): MockCondition[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object' && !Array.isArray(item))
    .map((item) => ({
      source: (ALLOWED_SOURCES.has(String(item.source)) ? String(item.source) : 'query') as MockCondition['source'],
      key: String(item.key ?? ''),
      operator: (ALLOWED_OPERATORS.has(String(item.operator))
        ? String(item.operator)
        : 'equals') as MockCondition['operator'],
      value: String(item.value ?? ''),
    }))
    .filter((item) => item.key.length > 0)
}

function normalizeInteger(value: unknown, fallback: number, min: number, max: number): number {
  if (value === undefined || value === null || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n) || !Number.isInteger(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function normalizeResponse(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return {}
  if (typeof value === 'object') return value
  return value
}

export const expectationRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { id: string } }>(
    '/endpoints/:id/expectations',
    async (request): Promise<MockExpectation[]> => {
      const endpoint = await prisma.endpoint.findUnique({ where: { id: request.params.id } })
      if (!endpoint) throw notFound(`接口不存在: ${request.params.id}`)

      const rows = await prisma.mockExpectation.findMany({
        where: { endpointId: endpoint.id },
        orderBy: [
          { priority: 'desc' },
          { id: 'asc' },
        ],
      })
      return rows.map(mapMockExpectation)
    },
  )

  app.post<{ Params: { id: string }; Body: ExpectationBody }>(
    '/endpoints/:id/expectations',
    async (request, reply): Promise<MockExpectation> => {
      const endpoint = await prisma.endpoint.findUnique({ where: { id: request.params.id } })
      if (!endpoint) throw notFound(`接口不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const name = requireText(body.name, '期望名称')
      const statusCode = normalizeInteger(body.statusCode, 200, 100, 599)

      const row = await prisma.mockExpectation.create({
        data: {
          endpointId: endpoint.id,
          name,
          enabled: typeof body.enabled === 'boolean' ? body.enabled : true,
          priority: normalizeInteger(body.priority, 0, -1000, 1000),
          conditions: JSON.stringify(normalizeConditions(body.conditions)),
          statusCode,
          delay: normalizeInteger(body.delay, 0, 0, 10000),
          response: JSON.stringify(normalizeResponse(body.response)),
        },
      })

      reply.status(201)
      return mapMockExpectation(row)
    },
  )

  app.patch<{ Params: { id: string }; Body: ExpectationBody }>(
    '/expectations/:id',
    async (request): Promise<MockExpectation> => {
      const existing = await prisma.mockExpectation.findUnique({ where: { id: request.params.id } })
      if (!existing) throw notFound(`期望不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const data: {
        name?: string
        enabled?: boolean
        priority?: number
        conditions?: string
        statusCode?: number
        delay?: number
        response?: string
      } = {}

      if (body.name !== undefined) data.name = requireText(body.name, '期望名称')
      if (typeof body.enabled === 'boolean') data.enabled = body.enabled
      if (body.priority !== undefined) data.priority = normalizeInteger(body.priority, 0, -1000, 1000)
      if (body.conditions !== undefined) data.conditions = JSON.stringify(normalizeConditions(body.conditions))
      if (body.statusCode !== undefined) {
        const code = normalizeInteger(body.statusCode, existing.statusCode, 100, 599)
        if (code < 100 || code > 599) throw badRequest('状态码必须在 100–599 之间')
        data.statusCode = code
      }
      if (body.delay !== undefined) data.delay = normalizeInteger(body.delay, 0, 0, 10000)
      if (body.response !== undefined) data.response = JSON.stringify(normalizeResponse(body.response))

      const row = await prisma.mockExpectation.update({ where: { id: existing.id }, data })
      return mapMockExpectation(row)
    },
  )

  app.delete<{ Params: { id: string } }>('/expectations/:id', async (request) => {
    const existing = await prisma.mockExpectation.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound(`期望不存在: ${request.params.id}`)

    await prisma.mockExpectation.delete({ where: { id: existing.id } })
    return { ok: true }
  })
}
