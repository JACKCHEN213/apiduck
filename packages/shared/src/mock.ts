/**
 * Mock 生成：JSON Schema → 智能 Mock 数据。
 *
 * 纯函数、无 IO，前后端共用。支持：
 * - 模型 `$ref` 递归展开（循环引用按深度截断）
 * - 字段级 `mock`（Mock.js 占位符语法，如 `@cname`、`@integer(1,1000)`）
 * - 字段名启发式（id → 自增/@guid，name → @cname，email → @email …）
 * - 数组长度、嵌套对象、组合模式 oneOf/anyOf/allOf
 */

import type { JsonSchema, MockCondition } from './types.js'
import type { ModelSchemaEntry } from './schema.js'
import { modelRefName } from './schema.js'

export interface MockGenerateOptions {
  models?: ModelSchemaEntry[]
  /** 默认数组长度，默认 3 */
  defaultArrayLength?: number
  /** $ref 递归深度上限，默认 16 */
  maxDepth?: number
}

interface GenerateContext {
  models: Map<string, JsonSchema>
  defaultArrayLength: number
  maxDepth: number
  refStack: Set<string>
}

// ============ 随机工具 ============

function randomInt(min: number, max: number): number {
  const lo = Math.ceil(min)
  const hi = Math.floor(max)
  if (hi < lo) return lo
  return Math.floor(Math.random() * (hi - lo + 1)) + lo
}

function randomFloat(min: number, max: number, decimals: number): number {
  const value = Math.random() * (max - min) + min
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function pick<T>(list: readonly T[]): T
function pick(list: string): string
function pick(list: readonly unknown[] | string): unknown {
  return list[Math.floor(Math.random() * list.length)]
}

// ============ Mock.js 占位符 ============

const CN_SURNAMES = '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜'
const CN_GIVEN = '伟芳娜秀英敏静丽强磊军洋勇艳杰娟涛明超秀兰霞平刚桂英文华健瑞峰'
const CN_WORDS = [
  '项目',
  '接口',
  '数据',
  '用户',
  '服务',
  '系统',
  '平台',
  '消息',
  '任务',
  '配置',
  '日志',
  '记录',
  '状态',
  '结果',
  '详情',
  '列表',
  '订单',
  '商品',
  '支付',
  '通知',
]
const CN_CITIES = ['北京', '上海', '广州', '深圳', '杭州', '成都', '武汉', '南京', '西安', '苏州']
const EN_FIRST = [
  'James',
  'Mary',
  'John',
  'Patricia',
  'Robert',
  'Jennifer',
  'Michael',
  'Linda',
  'William',
  'Elizabeth',
  'David',
  'Barbara',
]
const EN_LAST = [
  'Smith',
  'Johnson',
  'Williams',
  'Brown',
  'Jones',
  'Garcia',
  'Miller',
  'Davis',
  'Rodriguez',
  'Martinez',
]
const DOMAINS = ['example.com', 'test.com', 'demo.cn', 'mail.org', 'api.dev']
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

function cnChar(): string {
  return pick(CN_GIVEN)
}
function randomWord(len: number): string {
  let result = ''
  for (let i = 0; i < len; i += 1) result += pick(LETTERS)
  return result
}
function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

/** `@increment` 全局自增计数器；可通过 resetMockCounter 重置（测试用） */
let mockIncrement = 1
export function resetMockCounter(start = 1): void {
  mockIncrement = start
}

type PlaceholderFn = (args: string[], raw: string) => unknown

function parseNumber(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function parseJsonArray(raw: string): unknown[] {
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const PLACEHOLDERS: Record<string, PlaceholderFn> = {
  increment: () => mockIncrement++,
  id: () => randomInt(100000, 999999999),
  guid: () =>
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
      const r = (Math.random() * 16) | 0
      const v = ch === 'x' ? r : (r & 0x3) | 0x8
      return v.toString(16)
    }),
  integer: (args) => {
    if (args.length === 1) return randomInt(0, parseNumber(args[0], 100))
    return randomInt(parseNumber(args[0], 1), parseNumber(args[1], 100))
  },
  natural: (args) => {
    if (args.length === 1) return randomInt(0, parseNumber(args[0], 100))
    return randomInt(parseNumber(args[0], 0), parseNumber(args[1], 100))
  },
  float: (args) =>
    randomFloat(
      parseNumber(args[0], 0),
      parseNumber(args[1], 100),
      randomInt(parseNumber(args[2], 1), parseNumber(args[3], 2)),
    ),
  boolean: () => Math.random() > 0.5,
  string: (args) => {
    const len = args.length ? randomInt(parseNumber(args[0], 3), parseNumber(args[1] ?? args[0], 8)) : 6
    return randomWord(len)
  },
  word: (args) => randomWord(randomInt(parseNumber(args[0], 3), parseNumber(args[1] ?? args[0], 8))),
  cword: (args) => {
    const len = args.length
      ? randomInt(parseNumber(args[0], 2), parseNumber(args[1] ?? args[0], 4))
      : randomInt(2, 4)
    let result = ''
    for (let i = 0; i < len; i += 1) result += pick(CN_WORDS)
    return result
  },
  title: (args) => {
    const len = args.length ? parseNumber(args[0], 3) : randomInt(3, 6)
    let result = randomWord(1).toUpperCase()
    for (let i = 1; i < len; i += 1) result += ' ' + randomWord(randomInt(3, 7))
    return result
  },
  ctitle: (args) => {
    const len = args.length ? parseNumber(args[0], 3) : randomInt(2, 4)
    let result = ''
    for (let i = 0; i < len; i += 1) result += pick(CN_WORDS)
    return result
  },
  name: () => `${pick(EN_FIRST)} ${pick(EN_LAST)}`,
  cname: () => pick(CN_SURNAMES) + (Math.random() > 0.5 ? cnChar() : cnChar() + cnChar()),
  first: () => pick(EN_FIRST),
  last: () => pick(EN_LAST),
  cfirst: () => pick(CN_SURNAMES),
  clast: () => (Math.random() > 0.5 ? cnChar() : cnChar() + cnChar()),
  email: () => `${randomWord(randomInt(4, 9))}@${pick(DOMAINS)}`,
  phone: () => `1${randomInt(3, 9)}${randomInt(0, 9)}${Array.from({ length: 8 }, () => randomInt(0, 9)).join('')}`,
  url: () => `https://${pick(DOMAINS)}/${randomWord(randomInt(3, 8))}`,
  domain: () => pick(DOMAINS),
  ip: () =>
    [randomInt(1, 255), randomInt(0, 255), randomInt(0, 255), randomInt(1, 254)].join('.'),
  image: (args) => {
    const w = parseNumber(args[0], 200)
    const h = parseNumber(args[1], 200)
    return `https://picsum.photos/seed/${randomInt(1, 9999)}/${w}/${h}`
  },
  date: () => {
    const d = new Date(Date.now() - randomInt(0, 365) * 86400000)
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
  },
  time: () => `${pad2(randomInt(0, 23))}:${pad2(randomInt(0, 59))}:${pad2(randomInt(0, 59))}`,
  datetime: () => {
    const d = new Date(Date.now() - randomInt(0, 365) * 86400000 + randomInt(0, 86400) * 1000)
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
  },
  now: () => new Date().toISOString(),
  paragraph: (args) => {
    const count = args.length ? parseNumber(args[0], 2) : randomInt(2, 4)
    return Array.from({ length: count }, () => randomWord(randomInt(10, 30))).join('. ') + '.'
  },
  cparagraph: (args) => {
    const count = args.length ? parseNumber(args[0], 2) : randomInt(2, 4)
    return Array.from({ length: count }, () => Array.from({ length: randomInt(4, 8) }, () => pick(CN_WORDS)).join('')).join(
      '，',
    )
  },
  sentence: () => randomWord(1).toUpperCase() + randomWord(randomInt(6, 14)) + '.',
  csentence: () => Array.from({ length: randomInt(4, 9) }, () => pick(CN_WORDS)).join('') + '。',
  region: () => `${pick(CN_CITIES)}市`,
  province: () => pick(CN_CITIES),
  city: () => pick(CN_CITIES),
  county: () => `${pick(CN_CITIES)}市${pick(CN_CITIES)}区`,
  zip: () => String(randomInt(100000, 999999)),
  color: () => `#${Array.from({ length: 6 }, () => randomInt(0, 15).toString(16)).join('')}`,
  hex: (args) => {
    const len = args.length ? parseNumber(args[0], 6) : 6
    return Array.from({ length: len }, () => randomInt(0, 15).toString(16)).join('')
  },
  pick: (_args, raw) => {
    const arr = parseJsonArray(raw)
    return arr.length ? pick(arr) : ''
  },
  range: (args) => {
    const start = parseNumber(args[0], 0)
    const stop = parseNumber(args[1], start + 5)
    const step = Math.max(1, parseNumber(args[2], 1))
    const result: number[] = []
    for (let v = start; v < stop; v += step) result.push(v)
    return result
  },
}

const PLACEHOLDER_RE = /@(\w+)(?:\(([^)]*)\))?/g

/** 执行 Mock.js 占位符模板；未知占位符保留原文 */
export function evaluateMock(template: string): unknown {
  const trimmed = template.trim()
  const single = /^@(\w+)(?:\((.*)\))?$/.exec(trimmed)
  if (single) {
    return callPlaceholder(single[1], single[2] ?? '')
  }
  return template.replace(PLACEHOLDER_RE, (_match, name: string, args?: string) => {
    const value = callPlaceholder(name, args ?? '')
    if (value === null || value === undefined) return ''
    if (Array.isArray(value)) return value.join(',')
    return String(value)
  })
}

function callPlaceholder(name: string, rawArgs: string): unknown {
  const fn = PLACEHOLDERS[name]
  if (!fn) return `@${name}`
  const args = rawArgs
    ? rawArgs.split(',').map((item) => item.trim())
    : []
  return fn(args, rawArgs)
}

// ============ 字段名启发式 ============

function isIdField(key: string): boolean {
  return key === 'id' || key.endsWith('Id') || key.endsWith('_id') || key.endsWith('-id')
}

function schemaTypeOf(schema: JsonSchema): string | undefined {
  const type = schema.type
  return Array.isArray(type) ? type.find((t) => t !== 'null') : type
}

/** 根据字段名 / format / type 推断 Mock.js 占位符模板 */
export function heuristicMockTemplate(key: string, schema: JsonSchema): string {
  const lower = key.toLowerCase()
  const type = schemaTypeOf(schema) ?? 'string'

  if (schema.format) {
    switch (schema.format) {
      case 'email':
        return '@email'
      case 'date-time':
        return '@datetime'
      case 'date':
        return '@date'
      case 'uuid':
        return '@guid'
      case 'uri':
      case 'hostname':
        return '@url'
      case 'ipv4':
        return '@ip'
      case 'int64':
        return '@increment'
    }
  }

  if (isIdField(key)) return type === 'integer' || type === 'number' ? '@increment' : '@guid'

  if (lower.includes('name') || lower === 'username' || lower.includes('nickname')) return '@cname'
  if (lower.includes('email') || lower.includes('mail')) return '@email'
  if (lower.includes('phone') || lower.includes('mobile') || lower.includes('tel')) return '@phone'
  if (lower.includes('avatar') || lower.includes('image') || lower.includes('pic') || lower.includes('logo') || lower.includes('icon'))
    return '@image'
  if (lower.includes('url') || lower.includes('link')) return '@url'
  if (lower.includes('time') || lower.endsWith('_at') || lower.endsWith('at')) return '@datetime'
  if (lower.includes('price') || lower.includes('amount') || lower.includes('fee') || lower.includes('cost') || lower.includes('balance'))
    return '@float'
  if (lower.includes('title')) return '@ctitle'
  if (lower.includes('desc') || lower.includes('remark') || lower.includes('content') || lower.includes('note'))
    return '@cparagraph'
  if (lower.includes('address')) return '@county'
  if (lower.includes('ip')) return '@ip'
  if (lower.includes('status') || lower.includes('state')) return '@integer(0,5)'
  if (lower.includes('count') || lower.includes('total') || lower.includes('size') || lower.includes('num') || lower.includes('page'))
    return '@natural(1,100)'

  if (type === 'integer' || type === 'number') return '@natural(1,100)'
  if (type === 'boolean') return '@boolean'
  return '@cword(2,4)'
}

// ============ Schema → Mock ============

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function pickCombinationBranch(schema: JsonSchema): JsonSchema | undefined {
  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) return pick(schema.oneOf)
  if (Array.isArray(schema.anyOf) && schema.anyOf.length > 0) return pick(schema.anyOf)
  return undefined
}

function generateNode(
  schema: JsonSchema | undefined,
  ctx: GenerateContext,
  depth: number,
  key: string,
): unknown {
  if (!schema || typeof schema !== 'object') {
    return evaluateMock(heuristicMockTemplate(key, {}))
  }

  if (depth > ctx.maxDepth) return null

  if (typeof schema.$ref === 'string') {
    const name = modelRefName(schema)
    if (!name) return null
    if (ctx.refStack.has(name)) return {}
    const model = ctx.models.get(name)
    if (!model) return {}
    const nextStack = new Set(ctx.refStack)
    nextStack.add(name)
    return generateNode(model, ctx, depth + 1, name)
  }

  // allOf：合并各分支生成的对象
  if (Array.isArray(schema.allOf) && schema.allOf.length > 0) {
    const merged: Record<string, unknown> = {}
    for (const branch of schema.allOf) {
      const value = generateNode(branch, ctx, depth + 1, key)
      if (isPlainObject(value)) Object.assign(merged, value)
    }
    return merged
  }

  // oneOf / anyOf：随机取一个分支
  const branch = pickCombinationBranch(schema)
  if (branch) return generateNode(branch, ctx, depth + 1, key)

  if (typeof schema.mock === 'string' && schema.mock.trim()) {
    return evaluateMock(schema.mock)
  }

  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return pick(schema.enum)
  }

  const type = schemaTypeOf(schema)

  if (type === 'object' || schema.properties) {
    const result: Record<string, unknown> = {}
    if (schema.properties) {
      for (const [propKey, child] of Object.entries(schema.properties)) {
        result[propKey] = generateNode(child, ctx, depth + 1, propKey)
      }
    }
    return result
  }

  if (type === 'array' || schema.items) {
    const minItems = typeof schema.minItems === 'number' ? schema.minItems : 1
    const maxItems = typeof schema.maxItems === 'number' ? schema.maxItems : ctx.defaultArrayLength
    const length = randomInt(Math.max(1, minItems), Math.max(minItems, maxItems))
    return Array.from({ length }, () => generateNode(schema.items, ctx, depth + 1, key))
  }

  if (type === 'integer' || type === 'number') {
    const min = typeof schema.minimum === 'number' ? schema.minimum : 0
    const max = typeof schema.maximum === 'number' ? schema.maximum : 1000
    return type === 'integer' ? randomInt(min, max) : randomFloat(min, max, 2)
  }

  if (type === 'boolean') return Math.random() > 0.5

  if (type === 'string' || type === 'file') {
    return evaluateMock(heuristicMockTemplate(key, schema))
  }

  if (schema.default !== undefined) return schema.default
  if (schema.example !== undefined) return schema.example
  return null
}

/** 从 JSON Schema 生成 Mock 数据 */
export function generateMockFromSchema(
  schema: JsonSchema,
  options: MockGenerateOptions = {},
): unknown {
  const ctx: GenerateContext = {
    models: new Map((options.models ?? []).map((model) => [model.name, model.schema])),
    defaultArrayLength: options.defaultArrayLength ?? 3,
    maxDepth: options.maxDepth ?? 16,
    refStack: new Set(),
  }
  return generateNode(schema, ctx, 0, 'root')
}

// ============ 路径匹配 ============

export interface MockEndpointCandidate {
  id: string
  method: string
  path: string
}

export interface PathMatchResult {
  endpointId: string
  /** 静态段匹配越多分越高，用于多候选排序 */
  score: number
  params: Record<string, string>
}

function splitPath(path: string): string[] {
  return path.split('/').filter(Boolean)
}

function paramName(segment: string): string | null {
  const colon = /^:(\w+)$/.exec(segment)
  if (colon) return colon[1]
  const brace = /^\{(\w+)\}$/.exec(segment)
  return brace ? brace[1] : null
}

/** 在候选接口中匹配 method + path，静态段优先于参数段 */
export function matchMockPath(
  candidates: MockEndpointCandidate[],
  method: string,
  actualPath: string,
): PathMatchResult | null {
  const actual = splitPath(actualPath)
  const upperMethod = method.toUpperCase()
  let best: PathMatchResult | null = null

  for (const candidate of candidates) {
    if (candidate.method.toUpperCase() !== upperMethod) continue
    const segments = splitPath(candidate.path)
    if (segments.length !== actual.length) continue

    const params: Record<string, string> = {}
    let score = 0
    let matched = true
    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i]
      const value = actual[i] ?? ''
      const name = paramName(seg)
      if (name) {
        params[name] = safeDecode(value)
        score += 1
      } else if (seg.toLowerCase() === value.toLowerCase()) {
        score += 10
      } else {
        matched = false
        break
      }
    }
    if (!matched) continue
    if (!best || score > best.score) {
      best = { endpointId: candidate.id, score, params }
    }
  }
  return best
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

// ============ 条件匹配 ============

export interface MockConditionInput {
  query: Record<string, string | string[] | undefined>
  headers: Record<string, string | undefined>
  body: unknown
}

function conditionValue(condition: MockCondition, input: MockConditionInput): unknown {
  if (condition.source === 'query') {
    const value = input.query[condition.key]
    return Array.isArray(value) ? value[0] : value
  }
  if (condition.source === 'header') {
    for (const [key, value] of Object.entries(input.headers)) {
      if (key.toLowerCase() === condition.key.toLowerCase()) return value
    }
    return undefined
  }
  // body
  const body = input.body
  if (body === null || body === undefined) return undefined
  if (isPlainObject(body)) return body[condition.key]
  return body
}

function compareCondition(actual: unknown, condition: MockCondition): boolean {
  if (actual === undefined || actual === null) return false
  const text = String(actual)
  switch (condition.operator) {
    case 'equals':
      return text === condition.value
    case 'contains':
      return text.includes(condition.value)
    case 'regex':
      try {
        return new RegExp(condition.value).test(text)
      } catch {
        return false
      }
    default:
      return false
  }
}

/** 所有条件都满足（AND）；空条件组视为命中 */
export function matchMockConditions(
  conditions: MockCondition[],
  input: MockConditionInput,
): boolean {
  if (!conditions.length) return true
  return conditions.every((condition) => compareCondition(conditionValue(condition, input), condition))
}
