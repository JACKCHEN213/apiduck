/** OpenAPI 3.0 / Swagger 2 导入：把外部文档转换为内部接口与模型定义（纯函数）。 */

import { HTTP_METHODS } from './constants.js'
import { pathParamNames } from './openapi.js'
import type {
  BodyType,
  EndpointParams,
  EndpointStatus,
  FieldType,
  HttpMethod,
  JsonSchema,
  ParamDef,
  ParamLocation,
  ResponseDef,
} from './types.js'

export type ImportConflictStrategy = 'skip' | 'overwrite' | 'create'

export interface ImportedEndpoint {
  name: string
  method: HttpMethod
  path: string
  description: string
  tags: string[]
  status: EndpointStatus
  params: EndpointParams
  bodyType: BodyType
  bodySchema: JsonSchema
  responses: ResponseDef[]
  version: string
}

export interface ImportedModel {
  name: string
  description: string
  schema: JsonSchema
}

export interface OpenApiImportBundle {
  title: string
  description: string
  version: string
  /** 首个 server 的说明，用作模块名（没有时回退 title） */
  serverTitle: string
  servers: string[]
  models: ImportedModel[]
  endpoints: ImportedEndpoint[]
  warnings: string[]
}

export interface ImportSectionSummary {
  created: number
  updated: number
  skipped: number
}

export interface ImportSummary {
  title: string
  version: string
  moduleName: string
  models: ImportSectionSummary
  endpoints: ImportSectionSummary
  warnings: string[]
}

type JsonObject = Record<string, unknown>

const FIELD_TYPES = new Set<string>([
  'string',
  'number',
  'integer',
  'boolean',
  'object',
  'array',
  'file',
])

const METHOD_KEYS = HTTP_METHODS.map((method) => method.toLowerCase())

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function objects(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.filter(isObject) : []
}

function unescapePointer(value: string): string {
  return value.replace(/~1/g, '/').replace(/~0/g, '~')
}

/** 把外部 $ref 改写为内部 #/models/{name}；无法识别时返回 null */
function refToModelName(ref: string): string | null {
  const prefixes = ['#/components/schemas/', '#/definitions/']
  for (const prefix of prefixes) {
    if (ref.startsWith(prefix)) {
      const name = unescapePointer(ref.slice(prefix.length))
      return name || null
    }
  }
  return null
}

function toFieldType(value: unknown): FieldType {
  return typeof value === 'string' && FIELD_TYPES.has(value) ? (value as FieldType) : 'string'
}

function schemaTypeOf(schema: JsonObject): FieldType | undefined {
  const type = schema.type
  if (typeof type === 'string' && FIELD_TYPES.has(type)) return type as FieldType
  if (Array.isArray(type)) {
    const first = type.find((item) => typeof item === 'string' && FIELD_TYPES.has(item))
    return typeof first === 'string' ? (first as FieldType) : undefined
  }
  return undefined
}

/** 转换 JSON Schema（含 OpenAPI 3 / Swagger 2 的常见写法） */
export function convertOpenApiSchema(input: unknown, warnings: string[] = []): JsonSchema {
  if (!isObject(input)) return {}

  if (typeof input.$ref === 'string') {
    const name = refToModelName(input.$ref)
    if (name) return { $ref: `#/models/${name}` }
    warnings.push(`暂不支持的外部引用：${input.$ref}`)
    return {}
  }

  const schema: JsonSchema = {}
  const nullable = input.nullable === true

  const rawType = input.type
  let type: JsonSchema['type']
  if (typeof rawType === 'string') {
    if (FIELD_TYPES.has(rawType)) type = rawType as FieldType
    else if (rawType === 'null') type = ['string', 'null']
  } else if (Array.isArray(rawType)) {
    const filtered = rawType.filter(
      (item): item is FieldType | 'null' =>
        typeof item === 'string' && (FIELD_TYPES.has(item) || item === 'null'),
    )
    if (filtered.length > 0) type = filtered
  }

  if (type === undefined && isObject(input.properties)) type = 'object'
  if (type === undefined && isObject(input.items)) type = 'array'

  if (nullable) {
    if (typeof type === 'string') type = [type, 'null']
    else if (Array.isArray(type) && !type.includes('null')) type = [...type, 'null']
    else if (type === undefined) type = ['string', 'null']
  }

  if (type !== undefined) schema.type = type
  if (typeof input.title === 'string') schema.title = input.title
  if (typeof input.description === 'string') schema.description = input.description
  if (typeof input.format === 'string') schema.format = input.format
  if (typeof input['x-mock'] === 'string') schema.mock = input['x-mock']
  if (Array.isArray(input.enum)) schema.enum = [...input.enum]
  if (input.default !== undefined) schema.default = input.default
  if (input.example !== undefined) schema.example = input.example

  if (Array.isArray(input.required)) {
    const required = input.required.filter((item): item is string => typeof item === 'string')
    if (required.length > 0) schema.required = required
  }

  if (isObject(input.properties)) {
    const properties: Record<string, JsonSchema> = {}
    for (const [key, child] of Object.entries(input.properties)) {
      properties[key] = convertOpenApiSchema(child, warnings)
    }
    schema.properties = properties
  }

  if (input.items !== undefined) {
    schema.items = convertOpenApiSchema(input.items, warnings)
  }

  for (const keyword of ['allOf', 'anyOf', 'oneOf'] as const) {
    const branches = input[keyword]
    if (Array.isArray(branches)) {
      schema[keyword] = branches.map((branch) => convertOpenApiSchema(branch, warnings))
    }
  }

  return schema
}

function paramFromRaw(raw: JsonObject, location: ParamLocation, makeId: () => string): ParamDef {
  const schemaSource = isObject(raw.schema) ? raw.schema : raw
  const type = schemaTypeOf(schemaSource)
  const param: ParamDef = {
    id: makeId(),
    name: typeof raw.name === 'string' ? raw.name : '',
    type: type ?? 'string',
    required: location === 'path' ? true : raw.required === true,
  }

  if (typeof raw.description === 'string' && raw.description) param.description = raw.description

  const example = schemaSource.example ?? raw.example
  if (example !== undefined && example !== null) param.example = String(example)

  const defaultValue = schemaSource.default ?? raw.default
  if (defaultValue !== undefined && defaultValue !== null) param.defaultValue = String(defaultValue)

  const enumValues = Array.isArray(schemaSource.enum)
    ? schemaSource.enum.map((item) => String(item))
    : Array.isArray(raw.enum)
      ? raw.enum.map((item) => String(item))
      : []
  if (enumValues.length > 0) param.enum = enumValues

  if (typeof schemaSource.minimum === 'number') param.min = schemaSource.minimum
  if (typeof schemaSource.maximum === 'number') param.max = schemaSource.maximum
  if (typeof schemaSource.pattern === 'string' && schemaSource.pattern) {
    param.pattern = schemaSource.pattern
  }

  return param
}

function contentTypeToBodyType(contentType: string): BodyType {
  const value = contentType.toLowerCase().split(';')[0].trim()
  if (value.includes('json')) return 'json'
  if (value.includes('x-www-form-urlencoded')) return 'form-urlencoded'
  if (value.includes('multipart/form-data')) return 'form-data'
  if (value.includes('xml')) return 'xml'
  if (value.includes('octet-stream')) return 'binary'
  if (value.startsWith('text/')) return 'raw'
  return 'json'
}

interface BodyResult {
  bodyType: BodyType
  bodySchema: JsonSchema
}

function extractRequestBody(
  operation: JsonObject,
  mergedParams: JsonObject[],
  swagger2: boolean,
  warnings: string[],
): BodyResult {
  const requestBody = operation.requestBody
  if (isObject(requestBody)) {
    const content = isObject(requestBody.content) ? requestBody.content : {}
    const entries = Object.entries(content).filter((entry): entry is [string, JsonObject] =>
      isObject(entry[1]),
    )
    if (entries.length === 0) return { bodyType: 'none', bodySchema: {} }
    const preferred = entries.find(([type]) => type.includes('json')) ?? entries[0]
    return {
      bodyType: contentTypeToBodyType(preferred[0]),
      bodySchema: convertOpenApiSchema(preferred[1].schema, warnings),
    }
  }

  if (!swagger2) return { bodyType: 'none', bodySchema: {} }

  const bodyParam = mergedParams.find((param) => param.in === 'body')
  if (bodyParam) {
    return { bodyType: 'json', bodySchema: convertOpenApiSchema(bodyParam.schema, warnings) }
  }

  const formParams = mergedParams.filter((param) => param.in === 'formData')
  if (formParams.length > 0) {
    const properties: Record<string, JsonSchema> = {}
    const required: string[] = []
    for (const param of formParams) {
      const name = typeof param.name === 'string' ? param.name : ''
      if (!name) continue
      const child: JsonSchema =
        param.type === 'file' ? { type: 'file' } : { type: toFieldType(param.type) }
      if (typeof param.description === 'string' && param.description) {
        child.description = param.description
      }
      properties[name] = child
      if (param.required === true) required.push(name)
    }
    const consumes = Array.isArray(operation.consumes)
      ? operation.consumes.map((item) => String(item))
      : []
    return {
      bodyType: consumes.some((item) => item.includes('multipart')) ? 'form-data' : 'form-urlencoded',
      bodySchema: { type: 'object', properties, ...(required.length > 0 ? { required } : {}) },
    }
  }

  return { bodyType: 'none', bodySchema: {} }
}

function stringifyExample(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return undefined
  }
}

function extractExamples(media: JsonObject): unknown {
  if (media.example !== undefined) return media.example
  if (isObject(media.examples)) {
    const first = Object.values(media.examples)[0]
    if (isObject(first) && 'value' in first) return first.value
    return first
  }
  return undefined
}

function extractResponses(
  operation: JsonObject,
  swagger2: boolean,
  warnings: string[],
  makeId: () => string,
): ResponseDef[] {
  const rawResponses = isObject(operation.responses) ? operation.responses : {}
  const result: ResponseDef[] = []
  const produces = Array.isArray(operation.produces)
    ? operation.produces.map((item) => String(item))
    : []

  for (const [statusKey, raw] of Object.entries(rawResponses)) {
    if (!isObject(raw)) continue
    const statusCode = statusKey === 'default' ? 200 : Number.parseInt(statusKey, 10)
    if (!Number.isFinite(statusCode)) {
      warnings.push(`忽略非数字响应码：${statusKey}`)
      continue
    }

    const response: ResponseDef = { id: makeId(), statusCode }
    if (statusKey === 'default') response.name = 'default'
    if (typeof raw.description === 'string' && raw.description) {
      response.description = raw.description
    }

    if (isObject(raw.headers)) {
      const headers: ParamDef[] = []
      for (const [name, headerRaw] of Object.entries(raw.headers)) {
        if (!isObject(headerRaw)) continue
        const source = isObject(headerRaw.schema) ? headerRaw.schema : headerRaw
        headers.push({
          id: makeId(),
          name,
          type: schemaTypeOf(source) ?? 'string',
          required: source.required === true,
          ...(typeof headerRaw.description === 'string'
            ? { description: headerRaw.description }
            : {}),
        })
      }
      if (headers.length > 0) response.headers = headers
    }

    if (isObject(raw.content)) {
      const entries = Object.entries(raw.content).filter((entry): entry is [string, JsonObject] =>
        isObject(entry[1]),
      )
      const preferred = entries.find(([type]) => type.includes('json')) ?? entries[0]
      if (preferred) {
        const schema = convertOpenApiSchema(preferred[1].schema, warnings)
        if (Object.keys(schema).length > 0) response.schema = schema
        const example = stringifyExample(extractExamples(preferred[1]))
        if (example !== undefined) response.example = example
      }
    } else if (swagger2) {
      if (raw.schema !== undefined) {
        const schema = convertOpenApiSchema(raw.schema, warnings)
        if (Object.keys(schema).length > 0) response.schema = schema
      }
      if (isObject(raw.examples)) {
        const contentType =
          produces.find((item) => item.includes('json')) ?? produces[0] ?? 'application/json'
        const value = raw.examples[contentType] ?? Object.values(raw.examples)[0]
        const example = stringifyExample(value)
        if (example !== undefined) response.example = example
      }
    }

    result.push(response)
  }

  result.sort((left, right) => left.statusCode - right.statusCode)
  return result
}

function operationName(operation: JsonObject, method: HttpMethod, path: string): string {
  if (typeof operation.summary === 'string' && operation.summary.trim()) {
    return operation.summary.trim()
  }
  if (typeof operation.operationId === 'string' && operation.operationId.trim()) {
    return operation.operationId.trim()
  }
  return `${method} ${path}`
}

/** 解析 OpenAPI 3 / Swagger 2 文档（已 JSON.parse 的对象） */
export function importOpenApiDocument(input: unknown): OpenApiImportBundle {
  if (!isObject(input)) throw new Error('OpenAPI 内容必须是 JSON 对象')

  const swagger2 = typeof input.swagger === 'string' && input.swagger.startsWith('2')
  const openapi3 = typeof input.openapi === 'string' && input.openapi.startsWith('3')
  if (!swagger2 && !openapi3) {
    throw new Error('不是有效的 OpenAPI 3 或 Swagger 2 文档（缺少 openapi / swagger 字段）')
  }

  const warnings: string[] = []
  let counter = 0
  const makeId = (): string => `imp-${++counter}`

  const info = isObject(input.info) ? input.info : {}
  const title =
    typeof info.title === 'string' && info.title.trim() ? info.title.trim() : '导入的接口文档'
  const version =
    typeof info.version === 'string' && info.version.trim() ? info.version.trim() : '1.0.0'
  const description = typeof info.description === 'string' ? info.description : ''

  const servers: string[] = []
  let serverTitle = ''
  if (openapi3) {
    for (const server of objects(input.servers)) {
      if (typeof server.url === 'string' && server.url.trim()) servers.push(server.url.trim())
      if (!serverTitle && typeof server.description === 'string') {
        serverTitle = server.description.trim()
      }
    }
  } else {
    const host = typeof input.host === 'string' ? input.host.trim() : ''
    const basePath = typeof input.basePath === 'string' ? input.basePath.trim() : ''
    if (host) {
      const schemes = Array.isArray(input.schemes) ? input.schemes : []
      const scheme = typeof schemes[0] === 'string' ? schemes[0] : 'http'
      servers.push(`${scheme}://${host}${basePath}`)
    }
  }

  const components = isObject(input.components) ? input.components : {}
  const schemaSource = openapi3
    ? isObject(components.schemas)
      ? components.schemas
      : {}
    : isObject(input.definitions)
      ? input.definitions
      : {}

  const models: ImportedModel[] = Object.entries(schemaSource).map(([name, schema]) => ({
    name,
    description:
      isObject(schema) && typeof schema.description === 'string' ? schema.description : '',
    schema: convertOpenApiSchema(schema, warnings),
  }))

  const paths = isObject(input.paths) ? input.paths : {}
  const endpoints: ImportedEndpoint[] = []

  for (const [path, pathItemRaw] of Object.entries(paths)) {
    if (!isObject(pathItemRaw)) continue
    const pathItem = pathItemRaw

    for (const methodKey of METHOD_KEYS) {
      const operationRaw = pathItem[methodKey]
      if (!isObject(operationRaw)) continue
      const operation = operationRaw
      const method = methodKey.toUpperCase() as HttpMethod

      const mergedParams = [...objects(pathItem.parameters), ...objects(operation.parameters)]
      const params: EndpointParams = { query: [], path: [], header: [], cookie: [] }

      for (const rawParam of mergedParams) {
        const location = rawParam.in
        if (location === 'query' || location === 'path' || location === 'header' || location === 'cookie') {
          const param = paramFromRaw(rawParam, location, makeId)
          if (param.name) params[location].push(param)
        }
      }

      for (const name of pathParamNames(path)) {
        if (!params.path.some((param) => param.name === name)) {
          params.path.push({ id: makeId(), name, type: 'string', required: true })
        }
      }

      const body = extractRequestBody(operation, mergedParams, swagger2, warnings)
      const responses = extractResponses(operation, swagger2, warnings, makeId)

      endpoints.push({
        name: operationName(operation, method, path),
        method,
        path,
        description: typeof operation.description === 'string' ? operation.description : '',
        tags: Array.isArray(operation.tags)
          ? operation.tags.filter((tag): tag is string => typeof tag === 'string')
          : [],
        status: operation.deprecated === true ? 'deprecated' : 'online',
        params,
        bodyType: body.bodyType,
        bodySchema: body.bodySchema,
        responses,
        version,
      })
    }
  }

  if (endpoints.length === 0) warnings.push('文档中没有可导入的接口（paths 为空）')

  return { title, description, version, serverTitle, servers, models, endpoints, warnings }
}
