/** 将内部接口/模型定义转换为 OpenAPI 3.0 结构。 */

import { PARAM_LOCATIONS } from './constants.js'
import { modelRefName } from './schema.js'
import type { FolderGroupRef } from './transfer-utils.js'
import type {
  BodyType,
  DataModel,
  Endpoint,
  FieldType,
  JsonSchema,
  ModuleInfo,
  ParamDef,
  ParamLocation,
  ResponseDef,
} from './types.js'

export interface OpenApiBuildInput {
  title: string
  description?: string | null
  version?: string
  endpoints: Endpoint[]
  models: DataModel[]
  modules?: ModuleInfo[]
  /** 目录信息，供 Postman / YApi 等按分组导出 */
  folders?: FolderGroupRef[]
}

const BODY_CONTENT_TYPE: Record<BodyType, string | null> = {
  none: null,
  json: 'application/json',
  xml: 'application/xml',
  'form-urlencoded': 'application/x-www-form-urlencoded',
  'form-data': 'multipart/form-data',
  raw: 'text/plain',
  binary: 'application/octet-stream',
  graphql: 'application/json',
}

const PATH_PARAM_PATTERN = /:([A-Za-z0-9_]+)/g
const BRACE_PARAM_PATTERN = /\{([A-Za-z0-9_]+)\}/g

/** 把 /users/:id 转成 OpenAPI 的 /users/{id} */
export function toOpenApiPath(path: string): string {
  return path.replace(PATH_PARAM_PATTERN, '{$1}')
}

/** 取出路径中声明的路径参数名（兼容 :id 与 {id} 两种写法） */
export function pathParamNames(path: string): string[] {
  const names = new Set<string>()
  for (const match of path.matchAll(PATH_PARAM_PATTERN)) names.add(match[1])
  for (const match of path.matchAll(BRACE_PARAM_PATTERN)) names.add(match[1])
  return [...names]
}

function escapeRefName(name: string): string {
  return name.replace(/~/g, '~0').replace(/\//g, '~1')
}

function coerceValue(type: FieldType | undefined, raw: string | undefined): unknown {
  if (raw === undefined || raw === '') return undefined
  if (type === 'number') {
    const value = Number(raw)
    return Number.isNaN(value) ? raw : value
  }
  if (type === 'integer') {
    const value = Number.parseInt(raw, 10)
    return Number.isNaN(value) ? raw : value
  }
  if (type === 'boolean') {
    if (raw === 'true') return true
    if (raw === 'false') return false
    return raw
  }
  return raw
}

function normalizeType(type: JsonSchema['type']): { type?: string; nullable?: boolean } {
  if (Array.isArray(type)) {
    const nullable = type.includes('null')
    const first = type.find((item) => item !== 'null') as FieldType | undefined
    return { type: first, nullable: nullable || undefined }
  }
  return { type }
}

/** 递归转换为 OpenAPI Schema，并把内部 $ref 改写为 components 指针 */
export function toOpenApiSchema(schema: JsonSchema): Record<string, unknown> {
  const referenced = modelRefName(schema)
  if (referenced) {
    return { $ref: `#/components/schemas/${escapeRefName(referenced)}` }
  }

  const result: Record<string, unknown> = {}
  const { type, nullable } = normalizeType(schema.type)
  if (type) result.type = type
  if (nullable) result.nullable = true

  if (typeof schema.title === 'string') result.title = schema.title
  if (typeof schema.description === 'string') result.description = schema.description
  if (typeof schema.format === 'string') result.format = schema.format
  if (Array.isArray(schema.enum)) result.enum = [...schema.enum]
  if (schema.default !== undefined) result.default = schema.default
  if (schema.example !== undefined) result.example = schema.example
  if (typeof schema.mock === 'string' && schema.mock) result['x-mock'] = schema.mock

  if (schema.properties) {
    const properties: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(schema.properties)) {
      properties[key] = toOpenApiSchema(child)
    }
    result.properties = properties
  }
  if (schema.items) result.items = toOpenApiSchema(schema.items)
  if (Array.isArray(schema.required) && schema.required.length > 0) {
    result.required = [...schema.required]
  }

  for (const keyword of ['allOf', 'anyOf', 'oneOf'] as const) {
    const branches = schema[keyword]
    if (Array.isArray(branches)) {
      result[keyword] = branches.map((branch) => toOpenApiSchema(branch))
    }
  }

  return result
}

function paramSchema(param: ParamDef): Record<string, unknown> {
  const schema: Record<string, unknown> = { type: param.type }
  if (param.defaultValue !== undefined && param.defaultValue !== '') {
    schema.default = coerceValue(param.type, param.defaultValue)
  }
  if (param.example !== undefined && param.example !== '') {
    schema.example = coerceValue(param.type, param.example)
  }
  if (Array.isArray(param.enum) && param.enum.length > 0) schema.enum = [...param.enum]
  if (param.min !== undefined) schema.minimum = param.min
  if (param.max !== undefined) schema.maximum = param.max
  if (param.pattern) schema.pattern = param.pattern
  return schema
}

function toOpenApiParameter(param: ParamDef, location: ParamLocation): Record<string, unknown> {
  const result: Record<string, unknown> = {
    name: param.name,
    in: location,
    required: location === 'path' ? true : param.required,
    schema: paramSchema(param),
  }
  if (param.description) result.description = param.description
  return result
}

function toOpenApiHeader(param: ParamDef): Record<string, unknown> {
  const result: Record<string, unknown> = { schema: paramSchema(param) }
  if (param.description) result.description = param.description
  return result
}

function parseExample(text: string | undefined): unknown {
  if (!text) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

function toOpenApiResponse(response: ResponseDef): Record<string, unknown> {
  const result: Record<string, unknown> = {
    description: response.description || response.name || '响应',
  }

  if (response.headers && response.headers.length > 0) {
    const headers: Record<string, unknown> = {}
    for (const header of response.headers) {
      if (header.name) headers[header.name] = toOpenApiHeader(header)
    }
    if (Object.keys(headers).length > 0) result.headers = headers
  }

  if (response.schema && Object.keys(response.schema).length > 0) {
    const example = parseExample(response.example)
    result.content = {
      'application/json': {
        schema: toOpenApiSchema(response.schema),
        ...(example === undefined ? {} : { example }),
      },
    }
  }

  return result
}

function operationId(endpoint: Endpoint): string {
  const parts = toOpenApiPath(endpoint.path)
    .replace(/[{}]/g, '/')
    .split(/[/-]+/)
    .filter((part) => part && part !== ':')
  const suffix = parts.map((part) => part.replace(/[^A-Za-z0-9]/g, '')).filter(Boolean)
  const base = [endpoint.method.toLowerCase(), ...suffix].join('_')
  return base || endpoint.method.toLowerCase()
}

/** 构建单个接口的 OpenAPI operation 对象 */
export function buildOpenApiOperation(endpoint: Endpoint): Record<string, unknown> {
  const parameters: Record<string, unknown>[] = []
  for (const location of PARAM_LOCATIONS) {
    for (const param of endpoint.params[location] ?? []) {
      if (!param.name) continue
      parameters.push(toOpenApiParameter(param, location))
    }
  }

  const definedPathParams = new Set(
    (endpoint.params.path ?? []).map((param) => param.name).filter(Boolean),
  )
  for (const name of pathParamNames(endpoint.path)) {
    if (definedPathParams.has(name)) continue
    parameters.push({
      name,
      in: 'path',
      required: true,
      schema: { type: 'string' },
    })
    definedPathParams.add(name)
  }

  const operation: Record<string, unknown> = {
    summary: endpoint.name,
    operationId: operationId(endpoint),
    responses: {},
  }

  if (endpoint.description) operation.description = endpoint.description
  if (endpoint.tags.length > 0) operation.tags = [...endpoint.tags]
  if (endpoint.status === 'deprecated') operation.deprecated = true
  if (parameters.length > 0) operation.parameters = parameters

  const contentType = BODY_CONTENT_TYPE[endpoint.bodyType]
  const hasBody =
    contentType &&
    endpoint.bodySchema &&
    Object.keys(endpoint.bodySchema).length > 0 &&
    endpoint.bodyType !== 'none'
  if (hasBody && contentType) {
    operation.requestBody = {
      required: true,
      content: {
        [contentType]: { schema: toOpenApiSchema(endpoint.bodySchema) },
      },
    }
  }

  const responses: Record<string, unknown> = {}
  for (const response of endpoint.responses) {
    responses[String(response.statusCode)] = toOpenApiResponse(response)
  }
  if (Object.keys(responses).length === 0) {
    responses['200'] = { description: '成功' }
  }
  operation.responses = responses

  return operation
}

/** 单接口的 OpenAPI 路径片段：{ "/users/{id}": { "get": {...} } } */
export function buildOpenApiFragment(endpoint: Endpoint): Record<string, unknown> {
  return {
    [toOpenApiPath(endpoint.path)]: {
      [endpoint.method.toLowerCase()]: buildOpenApiOperation(endpoint),
    },
  }
}

/** 完整 OpenAPI 3.0 文档 */
export function buildOpenApiDocument(input: OpenApiBuildInput): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const endpoint of input.endpoints) {
    const path = toOpenApiPath(endpoint.path)
    const item = paths[path] ?? {}
    item[endpoint.method.toLowerCase()] = buildOpenApiOperation(endpoint)
    paths[path] = item
  }

  const schemas: Record<string, unknown> = {}
  for (const model of input.models) {
    schemas[model.name] = toOpenApiSchema(model.schema)
  }

  const servers = (input.modules ?? [])
    .filter((module) => module.baseUrl)
    .map((module) => ({ url: module.baseUrl, description: module.name }))

  return {
    openapi: '3.0.3',
    info: {
      title: input.title,
      version: input.version ?? '1.0.0',
      ...(input.description ? { description: input.description } : {}),
    },
    ...(servers.length > 0 ? { servers } : {}),
    paths,
    components: { schemas },
  }
}
