/** YApi 导入 / 导出（YApi 平台的标准 JSON 导出结构：分类数组 + list 接口）。 */

import { HTTP_METHODS } from './constants.js'
import { parseJson } from './json.js'
import { toOpenApiSchema } from './openapi.js'
import type { OpenApiBuildInput } from './openapi.js'
import type { OpenApiImportBundle, ImportedEndpoint } from './openapi-import.js'
import { convertOpenApiSchema } from './openapi-import.js'
import { inferSchemaFromSample } from './schema.js'
import {
  endpointGroupPath,
  inlineModelRefs,
  isObject,
  objects,
  type JsonObject,
} from './transfer-utils.js'
import type {
  BodyType,
  DataModel,
  Endpoint,
  EndpointParams,
  HttpMethod,
  JsonSchema,
  ParamDef,
} from './types.js'

// ============ 导出 ============

function yapiParam(param: ParamDef): JsonObject {
  return {
    name: param.name,
    required: param.required ? '1' : '0',
    ...(param.description ? { desc: param.description } : {}),
    ...(param.example !== undefined || param.defaultValue !== undefined
      ? { example: param.example ?? param.defaultValue ?? '' }
      : {}),
  }
}

function inlineSchemaText(schema: JsonSchema | undefined, models: DataModel[]): string {
  if (!schema || Object.keys(schema).length === 0) return '{}'
  return JSON.stringify(toOpenApiSchema(inlineModelRefs(schema, models)))
}

function toYApiEndpoint(endpoint: Endpoint, models: DataModel[]): JsonObject {
  const api: JsonObject = {
    title: endpoint.name || `${endpoint.method} ${endpoint.path}`,
    path: endpoint.path,
    method: endpoint.method,
    status: endpoint.status === 'deprecated' ? 'deprecated' : 'done',
    desc: endpoint.description ?? '',
    req_query: (endpoint.params.query ?? []).filter((param) => param.name).map(yapiParam),
    req_headers: (endpoint.params.header ?? []).filter((param) => param.name).map(yapiParam),
    req_params: (endpoint.params.path ?? []).filter((param) => param.name).map(yapiParam),
    res_body_type: 'json',
    res_body: '{}',
  }

  const schema = endpoint.bodySchema ?? {}
  switch (endpoint.bodyType) {
    case 'json':
    case 'graphql':
      api.req_body_type = 'json'
      api.req_body_other = inlineSchemaText(schema, models)
      break
    case 'form-urlencoded':
    case 'form-data':
      api.req_body_type = 'form'
      api.req_body_form = Object.entries(schema.properties ?? {}).map(([name, child]) => ({
        name,
        type: child.type === 'file' ? 'file' : 'text',
        required: Array.isArray(schema.required) && schema.required.includes(name) ? '1' : '0',
        ...(child.description ? { desc: child.description } : {}),
        ...(child.example !== undefined ? { example: String(child.example) } : {}),
      }))
      break
    case 'raw':
    case 'xml':
    case 'binary':
      api.req_body_type = 'raw'
      api.req_body_other = ''
      break
    default:
      break
  }

  const response =
    endpoint.responses.find((item) => item.statusCode === 200) ?? endpoint.responses[0]
  if (response?.schema && Object.keys(response.schema).length > 0) {
    api.res_body = inlineSchemaText(response.schema, models)
  }
  return api
}

/** 构建 YApi 可导入的分类数组文档 */
export function buildYApiDocument(input: OpenApiBuildInput): JsonObject[] {
  const groups = new Map<string, Endpoint[]>()
  for (const endpoint of input.endpoints) {
    const category = endpointGroupPath(endpoint, input.folders ?? []).join('/') || '默认分类'
    if (!groups.has(category)) groups.set(category, [])
    groups.get(category)?.push(endpoint)
  }

  return [...groups.entries()].map(([name, endpoints]) => ({
    name,
    desc: '',
    list: endpoints.map((endpoint) => toYApiEndpoint(endpoint, input.models)),
  }))
}

// ============ 导入 ============

function yapiParams(list: JsonObject[], makeId: () => string, forceRequired = false): ParamDef[] {
  const params: ParamDef[] = []
  for (const item of list) {
    const name = typeof item.name === 'string' ? item.name : ''
    if (!name) continue
    const param: ParamDef = {
      id: makeId(),
      name,
      type: 'string',
      required: forceRequired || item.required === '1' || item.required === true,
    }
    if (typeof item.desc === 'string' && item.desc) param.description = item.desc
    if (item.example !== undefined && item.example !== null && item.example !== '') {
      param.example = String(item.example)
    }
    params.push(param)
  }
  return params
}

/** YApi 的 schema 字段：标准 JSON Schema 直接用，纯 JSON 示例则推断结构 */
function parseYApiSchemaText(text: unknown, warnings: string[], label: string): JsonSchema {
  if (typeof text !== 'string' || !text.trim()) return {}
  const parsed = parseJson<unknown>(text, undefined)
  if (parsed === undefined) {
    warnings.push(`${label} 不是合法 JSON，已按空结构导入`)
    return {}
  }
  if (isObject(parsed)) {
    const looksSchema =
      parsed.type !== undefined ||
      parsed.properties !== undefined ||
      parsed.$ref !== undefined ||
      parsed.items !== undefined ||
      parsed.allOf !== undefined ||
      parsed.anyOf !== undefined ||
      parsed.oneOf !== undefined
    if (looksSchema) {
      // 复用 OpenAPI schema 转换（YApi 使用标准 JSON Schema）
      return convertOpenApiSchema(parsed, warnings)
    }
  }
  return inferSchemaFromSample(parsed)
}

function parseYApiBody(api: JsonObject, warnings: string[]): { bodyType: BodyType; bodySchema: JsonSchema } {
  const type = typeof api.req_body_type === 'string' ? api.req_body_type : ''
  if (type === 'json') {
    return {
      bodyType: 'json',
      bodySchema: parseYApiSchemaText(api.req_body_other, warnings, '请求体'),
    }
  }
  if (type === 'form') {
    const properties: Record<string, JsonSchema> = {}
    const required: string[] = []
    for (const field of objects(api.req_body_form)) {
      const name = typeof field.name === 'string' ? field.name : ''
      if (!name) continue
      const child: JsonSchema = { type: field.type === 'file' ? 'file' : 'string' }
      if (typeof field.desc === 'string' && field.desc) child.description = field.desc
      if (field.example !== undefined && field.example !== null && field.example !== '') {
        child.example = String(field.example)
      }
      properties[name] = child
      if (field.required === '1' || field.required === true) required.push(name)
    }
    return {
      bodyType: 'form-data',
      bodySchema: { type: 'object', properties, ...(required.length > 0 ? { required } : {}) },
    }
  }
  if (type === 'raw') return { bodyType: 'raw', bodySchema: {} }
  return { bodyType: 'none', bodySchema: {} }
}

/** 解析 YApi 导出文档（分类数组，或单分类对象） */
export function importYApiDocument(input: unknown): OpenApiImportBundle {
  const categories = Array.isArray(input)
    ? input
    : isObject(input) && Array.isArray(input.list)
      ? [input]
      : null
  if (!categories) {
    throw new Error('不是有效的 YApi 导出文件（应为分类数组，或包含 list 字段的分类对象）')
  }

  const warnings: string[] = []
  let counter = 0
  const makeId = (): string => `imp-${++counter}`
  const endpoints: ImportedEndpoint[] = []

  for (const categoryRaw of categories) {
    if (!isObject(categoryRaw)) continue
    const categoryName =
      typeof categoryRaw.name === 'string' && categoryRaw.name.trim()
        ? categoryRaw.name.trim()
        : '默认分类'

    for (const api of objects(categoryRaw.list)) {
      const path = typeof api.path === 'string' && api.path.trim() ? api.path.trim() : ''
      if (!path) {
        warnings.push(`缺少 path，已跳过：${typeof api.title === 'string' ? api.title : '(未命名)'}`)
        continue
      }
      const method = (typeof api.method === 'string' ? api.method : 'GET').toUpperCase()
      if (!HTTP_METHODS.includes(method as HttpMethod)) {
        warnings.push(`不支持的请求方法 ${method}，已跳过：${path}`)
        continue
      }

      const params: EndpointParams = { query: [], path: [], header: [], cookie: [] }
      params.query = yapiParams(objects(api.req_query), makeId)
      params.header = yapiParams(objects(api.req_headers), makeId)
      params.path = yapiParams(objects(api.req_params), makeId, true)

      const body = parseYApiBody(api, warnings)
      const responseSchema = parseYApiSchemaText(api.res_body, warnings, `${method} ${path} 响应体`)

      endpoints.push({
        name:
          typeof api.title === 'string' && api.title.trim()
            ? api.title.trim()
            : `${method} ${path}`,
        method: method as HttpMethod,
        path,
        description:
          typeof api.desc === 'string'
            ? api.desc
            : typeof api.markdown === 'string'
              ? api.markdown
              : '',
        tags: [categoryName],
        status: api.status === 'deprecated' ? 'deprecated' : 'online',
        params,
        bodyType: body.bodyType,
        bodySchema: body.bodySchema,
        responses:
          Object.keys(responseSchema).length > 0
            ? [{ id: makeId(), statusCode: 200, schema: responseSchema }]
            : [],
        version: '1.0.0',
      })
    }
  }

  if (endpoints.length === 0) warnings.push('YApi 文档中没有可导入的接口')

  return {
    title: 'YApi 接口文档',
    description: '',
    version: '1.0.0',
    serverTitle: '',
    servers: [],
    models: [],
    endpoints,
    warnings,
  }
}
