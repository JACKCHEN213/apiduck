/** Mock 服务：读库即时生成，不做缓存快照。 */

import type { JsonSchema, MockCondition, ResponseDef } from '@apiduck/shared'
import {
  generateMockFromSchema,
  matchMockConditions,
  matchMockPath,
  parseJson,
  tryParseJson,
} from '@apiduck/shared'
import { prisma } from '../db.js'
import { getActiveBranchId } from './branches.js'

export interface ResolveMockInput {
  projectId: string
  method: string
  pathname: string
  query: Record<string, string | string[] | undefined>
  headers: Record<string, string | undefined>
  body: unknown
}

export interface ResolvedMock {
  statusCode: number
  headers: Record<string, string>
  body: unknown
  bodyString: string
  endpointId: string | null
  expectationId: string | null
  expectationName: string | null
  delay: number
}

const MAX_DELAY = 10000

function clampDelay(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(MAX_DELAY, Math.floor(value)))
}

function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === 'object' && !Array.isArray(value)) {
    return Object.keys(value as Record<string, unknown>).length === 0
  }
  return false
}

function mockNotFound(message: string): ResolvedMock {
  const body = { error: { message, code: 'MOCK_NOT_FOUND' } }
  return {
    statusCode: 404,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body,
    bodyString: JSON.stringify(body),
    endpointId: null,
    expectationId: null,
    expectationName: null,
    delay: 0,
  }
}

export async function resolveMock(input: ResolveMockInput): Promise<ResolvedMock> {
  const { projectId, method, pathname, query, headers, body } = input

  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } })
  if (!project) return mockNotFound(`项目不存在: ${projectId}`)

  const branchId = await getActiveBranchId(projectId)
  const branchWhere = { projectId, branchId }

  const endpoints = await prisma.endpoint.findMany({
    where: branchWhere,
    select: { id: true, method: true, path: true, responses: true },
  })

  const match = matchMockPath(
    endpoints.map((endpoint) => ({ id: endpoint.id, method: endpoint.method, path: endpoint.path })),
    method,
    pathname,
  )
  if (!match) {
    return mockNotFound(`未匹配到 Mock 接口: ${method.toUpperCase()} ${pathname}`)
  }

  const endpoint = endpoints.find((item) => item.id === match.endpointId)
  if (!endpoint) return mockNotFound(`未匹配到 Mock 接口: ${method.toUpperCase()} ${pathname}`)

  const [models, expectations] = await Promise.all([
    prisma.dataModel.findMany({
      where: branchWhere,
      select: { name: true, schema: true },
    }),
    prisma.mockExpectation.findMany({
      where: { endpointId: endpoint.id },
      orderBy: [
        { priority: 'desc' },
        { id: 'asc' },
      ],
    }),
  ])

  const conditionInput = { query, headers, body }
  const matchedExpectation = expectations.find((exp) => {
    if (!exp.enabled) return false
    const conditions = parseJson<MockCondition[]>(exp.conditions, [])
    return matchMockConditions(conditions, conditionInput)
  })

  const responses = parseJson<ResponseDef[]>(endpoint.responses, [])
  const targetStatus = matchedExpectation?.statusCode ?? 200
  const responseDef =
    responses.find((item) => item.statusCode === targetStatus) ??
    responses.find((item) => item.statusCode === 200) ??
    responses.find((item) => item.statusCode >= 200 && item.statusCode < 300) ??
    responses[0]

  const statusCode = matchedExpectation?.statusCode ?? (responseDef?.statusCode ?? 200)
  const delay = clampDelay(matchedExpectation?.delay ?? 0)

  let responseBody: unknown = undefined
  if (matchedExpectation) {
    const override = parseJson<unknown>(matchedExpectation.response, undefined)
    if (!isEmptyValue(override)) responseBody = override
  }

  if (responseBody === undefined) {
    const modelEntries = models.map((model) => ({
      name: model.name,
      schema: parseJson<JsonSchema>(model.schema, {}),
    }))
    if (responseDef?.schema && Object.keys(responseDef.schema).length > 0) {
      responseBody = generateMockFromSchema(responseDef.schema, { models: modelEntries })
    } else if (responseDef?.example) {
      responseBody = tryParseJson(responseDef.example) ?? responseDef.example
    } else {
      responseBody = {}
    }
  }

  const responseHeaders: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'x-mock-endpoint-id': endpoint.id,
    'access-control-expose-headers': 'x-mock-endpoint-id, x-mock-expectation-id, x-mock-expectation',
  }
  if (matchedExpectation) {
    responseHeaders['x-mock-expectation-id'] = matchedExpectation.id
    // 响应头只允许 Latin-1，中文期望名需编码后再回传
    responseHeaders['x-mock-expectation'] = encodeURIComponent(matchedExpectation.name)
  }

  return {
    statusCode,
    headers: responseHeaders,
    body: responseBody,
    bodyString: JSON.stringify(responseBody),
    endpointId: endpoint.id,
    expectationId: matchedExpectation?.id ?? null,
    expectationName: matchedExpectation?.name ?? null,
    delay,
  }
}
