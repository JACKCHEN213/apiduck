/** 调试代理的请求/响应类型、URL 构建、变量解析与响应 schema 校验。 */

import type { HttpMethod, JsonSchema } from './types.js'
import type { ModelSchemaEntry } from './schema.js'
import { modelRefName } from './schema.js'
import type { VariableScopes } from './variable.js'
import { resolveVariables } from './variable.js'

export interface KeyValue {
  key: string
  value: string
  enabled?: boolean
}

export type ProxyBodyType =
  | 'none'
  | 'json'
  | 'xml'
  | 'raw'
  | 'form-urlencoded'
  | 'form-data'
  | 'binary'

export interface FilePayload {
  key: string
  filename: string
  contentType?: string
  /** 文件内容（base64，不含 data: 前缀） */
  contentBase64: string
}

export interface ProxyRequestPayload {
  method: HttpMethod
  url: string
  headers?: KeyValue[]
  bodyType?: ProxyBodyType
  body?: string
  form?: KeyValue[]
  files?: FilePayload[]
  /** 毫秒，1–120000，默认 30000 */
  timeout?: number
  /** 是否放行自签证书，默认 true */
  selfSigned?: boolean
  /** 是否跟随 3xx，默认 true */
  followRedirects?: boolean
  cookies?: KeyValue[]
  /** 是否读写项目级 Cookie Jar，默认 true */
  useCookieJar?: boolean
}

export interface ProxyResponseHeader {
  name: string
  value: string
}

export interface CookieInfo {
  name: string
  value: string
  domain?: string
  path?: string
  expires?: string
  httpOnly?: boolean
  secure?: boolean
  sameSite?: string
}

export interface ProxyResponseData {
  status: number
  statusText: string
  headers: ProxyResponseHeader[]
  body: string
  encoding: 'text' | 'base64'
  bodySize: number
  bodyTruncated: boolean
  /** 毫秒 */
  duration: number
  url: string
  cookies: CookieInfo[]
}

export type ValidationIssueType = 'missing' | 'type' | 'extra' | 'enum' | 'format' | 'ref'

export interface ValidationIssue {
  path: string
  type: ValidationIssueType
  message: string
  expected?: string
  actual?: string
}

export interface ValidationResult {
  passed: boolean
  issues: ValidationIssue[]
  /** 实际校验的字段数量 */
  checked: number
}

export interface TestcaseRunResult {
  response: ProxyResponseData
  validation: ValidationResult | null
}

// ============ URL 构建 ============

export interface BuildUrlOptions {
  baseUrl?: string
  path: string
  pathParams?: KeyValue[]
  query?: KeyValue[]
}

function isAbsoluteUrl(value: string): boolean {
  return /^https?:\/\//i.test(value)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.+*?^${}()|[\]\\]/g, '\\$&')
}

function joinUrl(base: string, path: string): string {
  if (!path) return base
  if (path.startsWith('/')) return `${base.replace(/\/+$/, '')}${path}`
  return `${base.replace(/\/+$/, '')}/${path}`
}

/** 替换路径中的 :name 与 {name} 占位符 */
export function substitutePathParams(path: string, params: KeyValue[] = []): string {
  let result = path
  for (const param of params) {
    const key = param.key.trim()
    if (!key || param.enabled === false) continue
    const value = encodeURIComponent(param.value)
    result = result.replace(new RegExp(`:${escapeRegExp(key)}(?!\\w)`, 'g'), () => value)
    result = result.replace(new RegExp(`\\{${escapeRegExp(key)}\\}`, 'g'), () => value)
  }
  return result
}

/** 拼接 baseUrl/path、替换 Path 参数并追加 query */
export function buildRequestUrl(options: BuildUrlOptions): string {
  const { baseUrl = '', path, pathParams = [], query = [] } = options
  let result = path.trim()

  if (result && !isAbsoluteUrl(result) && baseUrl.trim()) {
    result = joinUrl(baseUrl.trim(), result)
  }
  result = substitutePathParams(result, pathParams)

  const pairs = query
    .filter((item) => item.enabled !== false && item.key.trim())
    .map((item) => `${encodeURIComponent(item.key.trim())}=${encodeURIComponent(item.value)}`)

  if (pairs.length > 0) {
    const hashIndex = result.indexOf('#')
    const hash = hashIndex >= 0 ? result.slice(hashIndex) : ''
    const beforeHash = hashIndex >= 0 ? result.slice(0, hashIndex) : result
    const separator = beforeHash.includes('?') ? '&' : '?'
    result = `${beforeHash}${separator}${pairs.join('&')}${hash}`
  }

  return result
}

// ============ 变量解析 ============

export interface RequestScopeOptions {
  environmentVariables?: Record<string, string>
  globalVariables?: Record<string, string>
  projectVariables?: Record<string, string>
  temporary?: Record<string, string>
  /** 当前模块的 Base URL，环境未定义 BASE_URL 时兜底 */
  moduleBaseUrl?: string
}

/** 组装请求调试使用的作用域，并补全 BASE_URL / module.baseUrl */
export function resolveRequestScopes(options: RequestScopeOptions): VariableScopes {
  const environment: Record<string, string> = { ...(options.environmentVariables ?? {}) }
  const moduleBaseUrl = options.moduleBaseUrl?.trim()
  if (moduleBaseUrl) {
    if (!environment['module.baseUrl']) environment['module.baseUrl'] = moduleBaseUrl
    if (!environment.BASE_URL) environment.BASE_URL = moduleBaseUrl
  }

  return {
    environment,
    global: options.globalVariables,
    project: options.projectVariables,
    temporary: options.temporary,
  }
}

export interface ResolveProxyResult {
  payload: ProxyRequestPayload
  /** 解析失败、保留原文的变量名 */
  unresolved: string[]
}

/** 解析请求中的全部 {{var}}，未解析变量保留原文并上报 */
export function resolveProxyRequest(
  payload: ProxyRequestPayload,
  scopes: VariableScopes,
): ResolveProxyResult {
  const unresolved = new Set<string>()

  const resolve = (value: string): string => {
    const result = resolveVariables(value, scopes)
    for (const name of result.unresolved) unresolved.add(name)
    return result.value
  }

  const resolvePairs = (pairs?: KeyValue[]): KeyValue[] | undefined =>
    pairs?.map((pair) => ({ ...pair, value: resolve(pair.value) }))

  const resolved: ProxyRequestPayload = {
    ...payload,
    url: resolve(payload.url),
    body: payload.body === undefined ? undefined : resolve(payload.body),
    headers: resolvePairs(payload.headers),
    cookies: resolvePairs(payload.cookies),
    form: resolvePairs(payload.form),
  }

  return { payload: resolved, unresolved: [...unresolved] }
}

// ============ 响应 schema 校验 ============

export interface ValidateOptions {
  models?: ModelSchemaEntry[]
  /** 是否把 properties 未声明的字段标为多余，默认 true */
  flagExtra?: boolean
  /** $ref 递归深度上限，默认 32 */
  maxDepth?: number
}

interface ValidationContext {
  models: Map<string, JsonSchema>
  issues: ValidationIssue[]
  checked: number
  maxDepth: number
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeTypes(type: JsonSchema['type']): string[] {
  if (!type) return []
  return Array.isArray(type) ? type : [type]
}

function valueType(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function matchesType(value: unknown, type: string): boolean {
  switch (type) {
    case 'string':
      return typeof value === 'string'
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value)
    case 'boolean':
      return typeof value === 'boolean'
    case 'object':
      return isPlainObject(value)
    case 'array':
      return Array.isArray(value)
    case 'file':
      return typeof value === 'string'
    default:
      return true
  }
}

const FORMAT_PATTERNS: Record<string, RegExp> = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  date: /^\d{4}-\d{2}-\d{2}$/,
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  uri: /^https?:\/\//i,
}

function checkFormat(value: string, format: string): string | null {
  if (format === 'date-time') {
    return Number.isNaN(Date.parse(value)) ? '不是合法的 date-time' : null
  }
  const pattern = FORMAT_PATTERNS[format]
  if (!pattern) return null
  return pattern.test(value) ? null : `不符合 ${format} 格式`
}

/** 描述值，用于差异列表展示 */
export function describeValue(value: unknown): string {
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'
  if (Array.isArray(value)) return `array(${value.length})`
  if (typeof value === 'object') return 'object'
  if (typeof value === 'string') {
    return value.length > 60 ? `"${value.slice(0, 60)}…"` : `"${value}"`
  }
  return String(value)
}

function expectedLabel(schema: JsonSchema | undefined): string | undefined {
  if (!schema) return undefined
  if (isPlainObject(schema.properties)) return schema.items ? 'object | array' : 'object'
  if (schema.items) return 'array'
  const types = normalizeTypes(schema.type)
  return types.length > 0 ? types.join(' | ') : undefined
}

function pushIssue(
  ctx: ValidationContext,
  path: string,
  type: ValidationIssueType,
  message: string,
  expected?: string,
  actual?: string,
): void {
  ctx.issues.push({ path, type, message, expected, actual })
}

function runBranch(
  value: unknown,
  schema: JsonSchema,
  path: string,
  ctx: ValidationContext,
  refStack: Set<string>,
  flagExtra: boolean,
  depth: number,
): { passed: boolean; issues: ValidationIssue[] } {
  const branchCtx: ValidationContext = {
    models: ctx.models,
    issues: [],
    checked: 0,
    maxDepth: ctx.maxDepth,
  }
  validateNode(value, schema, path, branchCtx, refStack, flagExtra, depth)
  return { passed: branchCtx.issues.length === 0, issues: branchCtx.issues }
}

function validateCombination(
  value: unknown,
  schema: JsonSchema,
  path: string,
  ctx: ValidationContext,
  refStack: Set<string>,
  flagExtra: boolean,
  depth: number,
): void {
  if (Array.isArray(schema.allOf)) {
    for (const branch of schema.allOf) {
      validateNode(value, branch, path, ctx, refStack, flagExtra, depth)
    }
  }

  const oneOf = Array.isArray(schema.oneOf) ? schema.oneOf : null
  const anyOf = Array.isArray(schema.anyOf) ? schema.anyOf : null
  const branches = oneOf ?? anyOf
  if (!branches || branches.length === 0) return

  const results = branches.map((branch) =>
    runBranch(value, branch, path, ctx, refStack, flagExtra, depth),
  )
  const passedCount = results.filter((item) => item.passed).length

  if (oneOf && passedCount !== 1) {
    const detail = results
      .flatMap((item) => item.issues)
      .slice(0, 5)
      .map((item) => `${item.path} ${item.message}`)
      .join('；')
    pushIssue(
      ctx,
      path,
      'type',
      passedCount === 0
        ? `oneOf 无匹配分支${detail ? `：${detail}` : ''}`
        : `oneOf 匹配到 ${passedCount} 个分支，应只匹配一个`,
      `${branches.length} 个分支中恰好一个`,
      describeValue(value),
    )
    return
  }

  if (anyOf && passedCount === 0) {
    const detail = results
      .flatMap((item) => item.issues)
      .slice(0, 5)
      .map((item) => `${item.path} ${item.message}`)
      .join('；')
    pushIssue(
      ctx,
      path,
      'type',
      `anyOf 无匹配分支${detail ? `：${detail}` : ''}`,
      `${branches.length} 个分支之一`,
      describeValue(value),
    )
  }
}

function validateNode(
  value: unknown,
  schema: JsonSchema | undefined,
  path: string,
  ctx: ValidationContext,
  refStack: Set<string>,
  flagExtra: boolean,
  depth: number,
): void {
  if (!schema || typeof schema !== 'object') return

  if (depth > ctx.maxDepth) {
    pushIssue(ctx, path, 'ref', `引用层级超过 ${ctx.maxDepth}，已停止展开`)
    return
  }

  if (typeof schema.$ref === 'string') {
    const name = modelRefName(schema)
    if (!name) {
      pushIssue(ctx, path, 'ref', `不支持的引用: ${schema.$ref}`)
      return
    }
    if (refStack.has(name)) return
    const model = ctx.models.get(name)
    if (!model) {
      pushIssue(ctx, path, 'ref', `模型不存在: ${name}`)
      return
    }
    const nextStack = new Set(refStack)
    nextStack.add(name)
    validateNode(value, model, path, ctx, nextStack, flagExtra, depth + 1)
    return
  }

  const types = normalizeTypes(schema.type)

  if (value === null) {
    if (types.length > 0 && !types.includes('null')) {
      pushIssue(
        ctx,
        path,
        'type',
        '字段类型不符',
        types.filter((item) => item !== 'null').join(' | '),
        'null',
      )
    }
    return
  }

  if (types.length > 0) {
    const allowed = types.filter((item) => item !== 'null')
    if (allowed.length > 0 && !allowed.some((type) => matchesType(value, type))) {
      pushIssue(ctx, path, 'type', '字段类型不符', allowed.join(' | '), valueType(value))
      return
    }
  }

  if (Array.isArray(schema.enum)) {
    const matched = schema.enum.some(
      (item) => JSON.stringify(item) === JSON.stringify(value),
    )
    if (!matched) {
      pushIssue(
        ctx,
        path,
        'enum',
        '字段值不在枚举范围内',
        schema.enum.map((item) => describeValue(item)).join(' | '),
        describeValue(value),
      )
    }
  }

  if (typeof value === 'string' && typeof schema.format === 'string') {
    const formatMessage = checkFormat(value, schema.format)
    if (formatMessage) {
      pushIssue(ctx, path, 'format', formatMessage, schema.format, describeValue(value))
    }
  }

  validateCombination(value, schema, path, ctx, refStack, flagExtra, depth)

  if (isPlainObject(value) && schema.properties) {
    const properties = schema.properties
    const required = Array.isArray(schema.required) ? schema.required : []

    for (const key of required) {
      if (!(key in value)) {
        pushIssue(
          ctx,
          `${path}.${key}`,
          'missing',
          '缺少必填字段',
          expectedLabel(properties[key]),
          'undefined',
        )
      }
    }

    for (const [key, childSchema] of Object.entries(properties)) {
      if (key in value) {
        validateNode(value[key], childSchema, `${path}.${key}`, ctx, refStack, flagExtra, depth)
      }
    }

    const additional = (schema as Record<string, unknown>).additionalProperties
    if (additional !== true && additional !== false && isPlainObject(additional)) {
      for (const key of Object.keys(value)) {
        if (key in properties) continue
        validateNode(
          value[key],
          additional as JsonSchema,
          `${path}.${key}`,
          ctx,
          refStack,
          flagExtra,
          depth,
        )
      }
    } else if (flagExtra && additional !== true) {
      for (const key of Object.keys(value)) {
        if (key in properties) continue
        pushIssue(
          ctx,
          `${path}.${key}`,
          'extra',
          '响应中存在定义未声明的字段',
          undefined,
          valueType(value[key]),
        )
      }
    }
  }

  if (Array.isArray(value) && schema.items) {
    value.forEach((item, index) => {
      validateNode(item, schema.items, `${path}[${index}]`, ctx, refStack, flagExtra, depth)
    })
  }

  if (schema.properties || schema.items) ctx.checked += 1
}

/** 用定义中的响应 schema 校验返回体，输出字段级差异 */
export function validateAgainstSchema(
  value: unknown,
  schema: JsonSchema,
  options: ValidateOptions = {},
): ValidationResult {
  const ctx: ValidationContext = {
    models: new Map((options.models ?? []).map((model) => [model.name, model.schema])),
    issues: [],
    checked: 0,
    maxDepth: options.maxDepth ?? 32,
  }

  validateNode(value, schema, '$', ctx, new Set(), options.flagExtra !== false, 0)

  return {
    passed: ctx.issues.length === 0,
    issues: ctx.issues,
    checked: ctx.checked,
  }
}

/** 安全解析 JSON；失败返回 undefined */
export function tryParseJson(text: string): unknown | undefined {
  if (!text.trim()) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}
