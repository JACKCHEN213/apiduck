/** Postman Collection v2.1 导入 / 导出。 */

import { HTTP_METHODS } from './constants.js'
import { parseJson } from './json.js'
import { pathParamNames } from './openapi.js'
import type { OpenApiImportBundle, ImportedEndpoint } from './openapi-import.js'
import { inferSchemaFromSample } from './schema.js'
import {
  endpointGroupPath,
  isObject,
  objects,
  sampleForSchema,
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
  ResponseDef,
} from './types.js'
import type { OpenApiBuildInput } from './openapi.js'

const POSTMAN_SCHEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'

function readDescription(value: unknown): string {
  if (typeof value === 'string') return value
  if (isObject(value) && typeof value.content === 'string') return value.content
  return ''
}

// ============ 导出 ============

function paramValue(param: ParamDef): string {
  return param.example ?? param.defaultValue ?? ''
}

function formFields(schema: JsonSchema, multipart: boolean): JsonObject[] {
  return Object.entries(schema.properties ?? {}).map(([name, child]) => {
    const isFile = multipart && child.type === 'file'
    const field: JsonObject = {
      key: name,
      ...(isFile ? { type: 'file', src: '' } : { type: 'text', value: '' }),
    }
    if (!isFile) {
      const sample = sampleForSchema(child, [])
      field.value = sample === null || sample === undefined ? '' : String(sample)
    }
    if (child.description) field.description = child.description
    return field
  })
}

function buildRequestBody(
  endpoint: Endpoint,
  models: DataModel[],
): { body?: JsonObject; contentType?: string } {
  const schema = endpoint.bodySchema ?? {}
  switch (endpoint.bodyType) {
    case 'json':
    case 'graphql':
      return {
        body: {
          mode: 'raw',
          raw: JSON.stringify(sampleForSchema(schema, models) ?? {}, null, 2),
          options: { raw: { language: 'json' } },
        },
        contentType: 'application/json',
      }
    case 'xml':
      return { body: { mode: 'raw', raw: '', options: { raw: { language: 'xml' } } }, contentType: 'application/xml' }
    case 'raw':
      return { body: { mode: 'raw', raw: '' }, contentType: 'text/plain' }
    case 'binary':
      return { body: { mode: 'file', file: { src: '' } }, contentType: 'application/octet-stream' }
    case 'form-urlencoded':
      return {
        body: { mode: 'urlencoded', urlencoded: formFields(schema, false) },
        contentType: 'application/x-www-form-urlencoded',
      }
    case 'form-data':
      return {
        body: { mode: 'formdata', formdata: formFields(schema, true) },
        contentType: 'multipart/form-data',
      }
    default:
      return {}
  }
}

interface PostmanLeaf {
  name: string
  request: JsonObject
  response: unknown[]
}

interface GroupNode {
  folders: Map<string, GroupNode>
  leaves: PostmanLeaf[]
}

function createGroupNode(): GroupNode {
  return { folders: new Map(), leaves: [] }
}

function renderGroup(node: GroupNode): JsonObject[] {
  const items: JsonObject[] = []
  for (const [name, child] of node.folders) {
    items.push({ name, item: renderGroup(child) })
  }
  for (const leaf of node.leaves) {
    items.push({ name: leaf.name, request: leaf.request, response: leaf.response })
  }
  return items
}

function buildPostmanRequest(
  endpoint: Endpoint,
  models: DataModel[],
  baseUrl: string | null,
): JsonObject {
  const path = endpoint.path.startsWith('/') ? endpoint.path : `/${endpoint.path}`
  const query = (endpoint.params.query ?? [])
    .filter((param) => param.name)
    .map((param) => ({
      key: param.name,
      value: paramValue(param),
      ...(param.description ? { description: param.description } : {}),
    }))
  const queryString = query.map((item) => `${item.key}=${item.value}`).join('&')
  const suffix = queryString ? `?${queryString}` : ''
  const raw = baseUrl ? `{{baseUrl}}${path}${suffix}` : `${path}${suffix}`

  const url: JsonObject = {
    raw,
    ...(baseUrl ? { host: ['{{baseUrl}}'] } : {}),
    path: path.split('/').filter(Boolean),
    query,
    variable: pathParamNames(path).map((name) => ({ key: name, value: '' })),
  }

  const header = (endpoint.params.header ?? [])
    .filter((param) => param.name)
    .map((param) => ({
      key: param.name,
      value: paramValue(param),
      ...(param.description ? { description: param.description } : {}),
    }))

  const { body, contentType } = buildRequestBody(endpoint, models)
  if (contentType && !header.some((item) => item.key.toLowerCase() === 'content-type')) {
    header.push({ key: 'Content-Type', value: contentType })
  }

  const request: JsonObject = { method: endpoint.method, header, url }
  if (body) request.body = body
  if (endpoint.description) request.description = endpoint.description
  return request
}

/** 构建 Postman Collection v2.1 文档 */
export function buildPostmanCollection(input: OpenApiBuildInput): JsonObject {
  const baseUrl = (input.modules ?? []).find((module) => module.baseUrl)?.baseUrl ?? null
  const root = createGroupNode()

  for (const endpoint of input.endpoints) {
    const groupPath = endpointGroupPath(endpoint, input.folders ?? [])
    let node = root
    for (const segment of groupPath) {
      if (!node.folders.has(segment)) node.folders.set(segment, createGroupNode())
      node = node.folders.get(segment) as GroupNode
    }
    node.leaves.push({
      name: endpoint.name || `${endpoint.method} ${endpoint.path}`,
      request: buildPostmanRequest(endpoint, input.models, baseUrl),
      response: [],
    })
  }

  const collection: JsonObject = {
    info: {
      name: input.title,
      ...(input.description ? { description: input.description } : {}),
      schema: POSTMAN_SCHEMA,
    },
    item: renderGroup(root),
  }
  if (baseUrl) collection.variable = [{ key: 'baseUrl', value: baseUrl }]
  return collection
}

// ============ 导入 ============

interface ParsedUrl {
  path: string
  query: JsonObject[]
  variables: JsonObject[]
}

function parseQueryString(search: string): JsonObject[] {
  return search
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const index = pair.indexOf('=')
      const key = index >= 0 ? pair.slice(0, index) : pair
      const value = index >= 0 ? pair.slice(index + 1) : ''
      return { key: decodeURIComponent(key), value: decodeURIComponent(value) }
    })
    .filter((item) => item.key)
}

function parseUrlString(raw: string): ParsedUrl {
  // {{baseUrl}} 等变量先剔除，仅保留路径与查询
  const cleaned = raw.replace(/\{\{[^}]+\}\}/g, '')
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const url = new URL(cleaned)
      return {
        path: url.pathname || '/',
        query: parseQueryString(url.search.replace(/^\?/, '')),
        variables: [],
      }
    } catch {
      // 落入纯文本处理
    }
  }
  const [pathPart, search = ''] = cleaned.split('?')
  return {
    path: pathPart || '/',
    query: parseQueryString(search),
    variables: [],
  }
}

function parseUrl(raw: unknown): ParsedUrl {
  if (typeof raw === 'string') return parseUrlString(raw)
  if (!isObject(raw)) return { path: '/', query: [], variables: [] }

  const segments = Array.isArray(raw.path)
    ? raw.path.filter((item): item is string => typeof item === 'string')
    : []
  if (segments.length > 0) {
    return {
      path: `/${segments.join('/')}`.replace(/\/+/g, '/'),
      query: objects(raw.query),
      variables: objects(raw.variable),
    }
  }
  if (typeof raw.raw === 'string') {
    const parsed = parseUrlString(raw.raw)
    return { ...parsed, query: objects(raw.query).length > 0 ? objects(raw.query) : parsed.query }
  }
  return { path: '/', query: objects(raw.query), variables: objects(raw.variable) }
}

function paramsFromPostman(
  list: JsonObject[],
  makeId: () => string,
  keyField = 'key',
): ParamDef[] {
  const params: ParamDef[] = []
  for (const item of list) {
    if (item.disabled === true) continue
    const name = typeof item[keyField] === 'string' ? (item[keyField] as string) : ''
    if (!name) continue
    const param: ParamDef = { id: makeId(), name, type: 'string', required: false }
    if (item.value !== undefined && item.value !== null && item.value !== '') {
      param.example = String(item.value)
    }
    const description = readDescription(item.description)
    if (description) param.description = description
    params.push(param)
  }
  return params
}

function parseRequestBody(
  raw: unknown,
  warnings: string[],
): { bodyType: BodyType; bodySchema: JsonSchema } {
  if (!isObject(raw)) return { bodyType: 'none', bodySchema: {} }
  const mode = typeof raw.mode === 'string' ? raw.mode : ''

  if (mode === 'raw') {
    const text = typeof raw.raw === 'string' ? raw.raw : ''
    const language =
      isObject(raw.options) && isObject(raw.options.raw) && typeof raw.options.raw.language === 'string'
        ? raw.options.raw.language
        : ''
    const trimmed = text.trim()
    const looksJson = language === 'json' || trimmed.startsWith('{') || trimmed.startsWith('[')
    if (looksJson) {
      const sample = parseJson<unknown>(text, undefined)
      if (sample === undefined && trimmed) {
        warnings.push('请求体示例不是合法 JSON，已按空结构导入')
        return { bodyType: 'json', bodySchema: {} }
      }
      return { bodyType: 'json', bodySchema: sample === undefined ? {} : inferSchemaFromSample(sample) }
    }
    if (language === 'xml') return { bodyType: 'xml', bodySchema: {} }
    return { bodyType: 'raw', bodySchema: {} }
  }

  if (mode === 'urlencoded' || mode === 'formdata') {
    const fields = objects(mode === 'urlencoded' ? raw.urlencoded : raw.formdata)
    const properties: Record<string, JsonSchema> = {}
    for (const field of fields) {
      if (field.disabled === true) continue
      const name = typeof field.key === 'string' ? field.key : ''
      if (!name) continue
      const child: JsonSchema = { type: field.type === 'file' ? 'file' : 'string' }
      const description = readDescription(field.description)
      if (description) child.description = description
      if (typeof field.value === 'string' && field.value) child.example = field.value
      properties[name] = child
    }
    return {
      bodyType: mode === 'urlencoded' ? 'form-urlencoded' : 'form-data',
      bodySchema: { type: 'object', properties },
    }
  }

  if (mode === 'graphql') return { bodyType: 'graphql', bodySchema: {} }
  if (mode === 'file') return { bodyType: 'binary', bodySchema: {} }
  return { bodyType: 'none', bodySchema: {} }
}

function parseResponses(list: JsonObject[], makeId: () => string): ResponseDef[] {
  const responses: ResponseDef[] = []
  for (const item of list) {
    const statusCode = typeof item.code === 'number' && Number.isFinite(item.code) ? item.code : 200
    const response: ResponseDef = { id: makeId(), statusCode }
    if (typeof item.name === 'string' && item.name) response.name = item.name

    const headers = paramsFromPostman(objects(item.header), makeId)
    if (headers.length > 0) response.headers = headers

    if (typeof item.body === 'string' && item.body.trim()) {
      response.example = item.body
      const sample = parseJson<unknown>(item.body, undefined)
      if (sample !== undefined) response.schema = inferSchemaFromSample(sample)
    }
    responses.push(response)
  }
  return responses.sort((left, right) => left.statusCode - right.statusCode)
}

/** 解析 Postman Collection v2.x（已 JSON.parse 的对象） */
export function importPostmanDocument(input: unknown): OpenApiImportBundle {
  if (!isObject(input)) throw new Error('Postman Collection 必须是 JSON 对象')
  const info = isObject(input.info) ? input.info : {}
  const schema = typeof info.schema === 'string' ? info.schema : ''
  if (!schema.includes('getpostman.com') && !Array.isArray(input.item)) {
    throw new Error('不是有效的 Postman Collection（缺少 info.schema / item 字段）')
  }

  const title =
    typeof info.name === 'string' && info.name.trim() ? info.name.trim() : 'Postman 接口文档'
  const description = readDescription(info.description)
  const warnings: string[] = []
  let counter = 0
  const makeId = (): string => `imp-${++counter}`

  const servers: string[] = []
  for (const variable of objects(input.variable)) {
    if (variable.key === 'baseUrl' && typeof variable.value === 'string' && variable.value.trim()) {
      servers.push(variable.value.trim())
      break
    }
  }

  const endpoints: ImportedEndpoint[] = []

  const walk = (items: JsonObject[], groupPath: string[]) => {
    for (const item of items) {
      const name = typeof item.name === 'string' ? item.name : ''
      if (Array.isArray(item.item)) {
        walk(objects(item.item), name ? [...groupPath, name] : groupPath)
        continue
      }
      if (!item.request) continue

      const request =
        typeof item.request === 'string'
          ? ({ method: 'GET', url: item.request } as JsonObject)
          : isObject(item.request)
            ? item.request
            : null
      if (!request) continue

      const method = (typeof request.method === 'string' ? request.method : 'GET').toUpperCase()
      if (!HTTP_METHODS.includes(method as HttpMethod)) {
        warnings.push(`不支持的请求方法 ${method}，已跳过：${name || '(未命名)'}`)
        continue
      }

      const parsed = parseUrl(request.url)
      const params: EndpointParams = { query: [], path: [], header: [], cookie: [] }
      params.query = paramsFromPostman(parsed.query, makeId)
      params.header = paramsFromPostman(objects(request.header), makeId)
      params.path = paramsFromPostman(parsed.variables, makeId).map((param) => ({
        ...param,
        required: true,
      }))
      for (const pathName of pathParamNames(parsed.path)) {
        if (!params.path.some((param) => param.name === pathName)) {
          params.path.push({ id: makeId(), name: pathName, type: 'string', required: true })
        }
      }

      const body = parseRequestBody(request.body, warnings)
      endpoints.push({
        name: name || `${method} ${parsed.path}`,
        method: method as HttpMethod,
        path: parsed.path,
        description: readDescription(request.description) || readDescription(item.description),
        tags: groupPath.length > 0 ? [groupPath.join('/')] : [],
        status: 'online',
        params,
        bodyType: body.bodyType,
        bodySchema: body.bodySchema,
        responses: parseResponses(objects(item.response), makeId),
        version: '1.0.0',
      })
    }
  }

  walk(objects(input.item), [])
  if (endpoints.length === 0) warnings.push('Collection 中没有可导入的请求')

  return {
    title,
    description,
    version: '1.0.0',
    serverTitle: '',
    servers,
    models: [],
    endpoints,
    warnings,
  }
}
