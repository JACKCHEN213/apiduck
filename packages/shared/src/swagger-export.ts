/** 导出 Swagger 2.0：先构建内部 OpenAPI 3 文档，再降级为 Swagger 2 结构。 */

import { buildOpenApiDocument, type OpenApiBuildInput } from './openapi.js'
import { isObject, objects, type JsonObject } from './transfer-utils.js'

/** Swagger 2 不支持 nullable / components 引用，递归改写为 x-nullable 与 #/definitions */
function convertSchema(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(convertSchema)
  if (!isObject(input)) return input
  const result: JsonObject = {}
  for (const [key, value] of Object.entries(input)) {
    if (key === 'nullable') {
      if (value === true) result['x-nullable'] = true
      continue
    }
    if (key === '$ref' && typeof value === 'string') {
      result[key] = value.replace('#/components/schemas/', '#/definitions/')
      continue
    }
    result[key] = convertSchema(value)
  }
  return result
}

/** Swagger 2 的非 body 参数把 schema 字段平铺到参数本身 */
function flattenParameterSchema(schema: unknown): JsonObject {
  if (!isObject(schema)) return { type: 'string' }
  const result: JsonObject = {}
  for (const key of [
    'type',
    'format',
    'enum',
    'default',
    'minimum',
    'maximum',
    'pattern',
    'items',
  ] as const) {
    if (schema[key] !== undefined) result[key] = convertSchema(schema[key])
  }
  if (schema.example !== undefined) result['x-example'] = schema.example
  if (schema.nullable === true) result['x-nullable'] = true
  if (!result.type) result.type = 'string'
  return result
}

function convertOperation(operation: JsonObject): JsonObject {
  const parameters: JsonObject[] = []
  let consumes: string[] = []
  let produces: string[] = []

  for (const param of objects(operation.parameters)) {
    parameters.push({
      name: param.name,
      in: param.in,
      ...(param.required !== undefined ? { required: param.required } : {}),
      ...(typeof param.description === 'string' ? { description: param.description } : {}),
      ...flattenParameterSchema(param.schema),
    })
  }

  if (isObject(operation.requestBody)) {
    const content = isObject(operation.requestBody.content) ? operation.requestBody.content : {}
    const entries = Object.entries(content).filter((entry): entry is [string, JsonObject] =>
      isObject(entry[1]),
    )
    const preferred = entries.find(([type]) => type.includes('json')) ?? entries[0]
    if (preferred) {
      const [contentType, media] = preferred
      consumes = [contentType]
      const schema = media.schema
      if (contentType.includes('x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
        const source = isObject(schema) ? schema : {}
        const properties = isObject(source.properties) ? source.properties : {}
        const required = Array.isArray(source.required)
          ? source.required.filter((item): item is string => typeof item === 'string')
          : []
        for (const [name, child] of Object.entries(properties)) {
          parameters.push({
            name,
            in: 'formData',
            required: required.includes(name),
            ...(isObject(child) && typeof child.description === 'string'
              ? { description: child.description }
              : {}),
            ...flattenParameterSchema(child),
          })
        }
      } else {
        parameters.push({ name: 'body', in: 'body', required: true, schema: convertSchema(schema) })
      }
    }
  }

  const responses: JsonObject = {}
  for (const [code, raw] of Object.entries(isObject(operation.responses) ? operation.responses : {})) {
    if (!isObject(raw)) continue
    const response: JsonObject = { description: raw.description ?? '' }
    if (isObject(raw.headers)) {
      const headers: JsonObject = {}
      for (const [name, header] of Object.entries(raw.headers)) {
        if (!isObject(header)) continue
        headers[name] = {
          ...(typeof header.description === 'string' ? { description: header.description } : {}),
          ...flattenParameterSchema(header.schema),
        }
      }
      if (Object.keys(headers).length > 0) response.headers = headers
    }
    if (isObject(raw.content)) {
      const entries = Object.entries(raw.content).filter((entry): entry is [string, JsonObject] =>
        isObject(entry[1]),
      )
      const preferred = entries.find(([type]) => type.includes('json')) ?? entries[0]
      if (preferred) {
        const [contentType, media] = preferred
        produces = [contentType]
        if (media.schema !== undefined) response.schema = convertSchema(media.schema)
        if (media.example !== undefined) response.examples = { [contentType]: media.example }
      }
    }
    responses[code] = response
  }

  const result: JsonObject = {}
  for (const key of ['summary', 'description', 'operationId', 'tags', 'deprecated'] as const) {
    if (operation[key] !== undefined) result[key] = operation[key]
  }
  if (consumes.length > 0) result.consumes = consumes
  if (produces.length > 0) result.produces = produces
  if (parameters.length > 0) result.parameters = parameters
  result.responses = responses
  return result
}

function splitServerUrl(url: string): JsonObject {
  try {
    const parsed = new URL(url)
    const basePath = parsed.pathname.replace(/\/+$/, '')
    return {
      host: parsed.host,
      ...(basePath ? { basePath } : {}),
      schemes: [parsed.protocol.replace(/:$/, '')],
    }
  } catch {
    // 相对地址（如 /api）只能作为 basePath
    return { basePath: url }
  }
}

/** 构建完整 Swagger 2.0 文档 */
export function buildSwaggerDocument(input: OpenApiBuildInput): JsonObject {
  const openapi = buildOpenApiDocument(input)

  const paths: JsonObject = {}
  for (const [path, pathItem] of Object.entries(isObject(openapi.paths) ? openapi.paths : {})) {
    if (!isObject(pathItem)) continue
    const item: JsonObject = {}
    for (const [method, operation] of Object.entries(pathItem)) {
      if (isObject(operation)) item[method] = convertOperation(operation)
    }
    paths[path] = item
  }

  const components = isObject(openapi.components) ? openapi.components : {}
  const document: JsonObject = {
    swagger: '2.0',
    info: openapi.info,
  }

  const baseUrl = (input.modules ?? []).find((module) => module.baseUrl)?.baseUrl
  if (baseUrl) Object.assign(document, splitServerUrl(baseUrl))

  document.paths = paths
  document.definitions = convertSchema(isObject(components.schemas) ? components.schemas : {})
  return document
}
