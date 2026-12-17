/** JSON Schema 工具：样例推断、模型引用解析、循环引用检测。 */

import type { JsonSchema } from './types.js'

/** 内部模型引用的固定前缀，例如 #/models/User */
export const MODEL_REF_PREFIX = '#/models/'

/** 从 $ref 中取出模型名称；不是模型引用时返回 null */
export function modelRefName(schema: JsonSchema | undefined | null): string | null {
  const ref = schema?.$ref
  if (typeof ref !== 'string' || !ref.startsWith(MODEL_REF_PREFIX)) return null
  const name = ref.slice(MODEL_REF_PREFIX.length)
  return name ? name : null
}

export function modelRef(name: string): string {
  return `${MODEL_REF_PREFIX}${name}`
}

/** 解析粘贴的 JSON 样例，失败时抛出可读错误 */
export function parseJsonSample(text: string): unknown {
  if (!text.trim()) throw new Error('样例内容为空')
  try {
    return JSON.parse(text) as unknown
  } catch (cause) {
    throw new Error(`JSON 解析失败：${cause instanceof Error ? cause.message : String(cause)}`)
  }
}

const DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const URI_PATTERN = /^https?:\/\//
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function stringFormat(value: string): string | undefined {
  if (DATE_TIME_PATTERN.test(value)) return 'date-time'
  if (DATE_PATTERN.test(value)) return 'date'
  if (EMAIL_PATTERN.test(value)) return 'email'
  if (UUID_PATTERN.test(value)) return 'uuid'
  if (URI_PATTERN.test(value)) return 'uri'
  return undefined
}

/**
 * 从 JSON 样例递归推断 JSON Schema。
 * 对象的所有键都会标记为 required，数组取首个元素的类型。
 */
export function inferSchemaFromSample(sample: unknown): JsonSchema {
  if (sample === null) return { type: 'string', example: null }

  if (Array.isArray(sample)) {
    if (sample.length === 0) return { type: 'array', items: {} }
    const itemSchemas = sample.map((item) => inferSchemaFromSample(item))
    const distinct = new Set(itemSchemas.map((item) => JSON.stringify(item.type)))
    const items: JsonSchema =
      distinct.size === 1
        ? itemSchemas[0]
        : { oneOf: itemSchemas.map((item) => pruneExample(item)) }
    return { type: 'array', items }
  }

  if (typeof sample === 'object') {
    const properties: Record<string, JsonSchema> = {}
    for (const [key, value] of Object.entries(sample as Record<string, unknown>)) {
      properties[key] = inferSchemaFromSample(value)
    }
    const required = Object.keys(properties)
    if (required.length === 0) return { type: 'object', properties: {} }
    return { type: 'object', properties, required }
  }

  if (typeof sample === 'boolean') return { type: 'boolean', example: sample }
  if (typeof sample === 'number') {
    return { type: Number.isInteger(sample) ? 'integer' : 'number', example: sample }
  }
  const value = String(sample)
  const format = stringFormat(value)
  return format ? { type: 'string', format, example: value } : { type: 'string', example: value }
}

/** 组合模式里的分支不需要顶层 example，避免样例把分支污染 */
function pruneExample(schema: JsonSchema): JsonSchema {
  const copy = { ...schema }
  delete copy.example
  return copy
}

type SchemaVisitor = (schema: JsonSchema, path: string) => void

function walkSchema(schema: JsonSchema | undefined | null, visit: SchemaVisitor, path = ''): void {
  if (!schema || typeof schema !== 'object') return
  visit(schema, path)

  const children: Array<[string, JsonSchema | undefined]> = []
  if (schema.properties) {
    for (const [key, child] of Object.entries(schema.properties)) {
      children.push([`${path}.${key}`, child])
    }
  }
  if (schema.items) children.push([`${path}[]`, schema.items])
  for (const keyword of ['allOf', 'anyOf', 'oneOf'] as const) {
    const branches = schema[keyword]
    if (Array.isArray(branches)) {
      branches.forEach((branch, index) => children.push([`${path}.${keyword}[${index}]`, branch]))
    }
  }
  for (const [childPath, child] of children) walkSchema(child, visit, childPath)
}

/** 收集 schema 中直接引用的模型名（不递归展开模型本身） */
export function collectModelRefs(schema: JsonSchema | undefined | null): string[] {
  const names = new Set<string>()
  walkSchema(schema, (node) => {
    const name = modelRefName(node)
    if (name) names.add(name)
  })
  return [...names]
}

/** 收集一组 schema（body / responses / 模型）中的模型引用，去重 */
export function collectModelRefsFromSchemas(schemas: Array<JsonSchema | undefined | null>): string[] {
  const names = new Set<string>()
  for (const schema of schemas) {
    for (const name of collectModelRefs(schema)) names.add(name)
  }
  return [...names]
}

/** 过滤出项目中不存在的模型引用 */
export function findUnresolvedModelRefs(
  refs: string[],
  availableModels: Iterable<string>,
): string[] {
  const available = new Set(availableModels)
  return [...new Set(refs)].filter((name) => !available.has(name))
}

export interface ModelSchemaEntry {
  name: string
  schema: JsonSchema
}

export interface ModelRefGraph {
  /** 模型名 -> 该模型直接引用的模型名 */
  edges: Map<string, string[]>
  /** 指向不存在模型的引用 */
  unresolved: string[]
}

/** 构建模型引用图，用于循环检测与引用告警 */
export function buildModelRefGraph(models: ModelSchemaEntry[]): ModelRefGraph {
  const names = new Set(models.map((model) => model.name))
  const edges = new Map<string, string[]>()
  const unresolved = new Set<string>()

  for (const model of models) {
    const refs = collectModelRefs(model.schema).filter((name) => {
      if (names.has(name)) return true
      unresolved.add(name)
      return false
    })
    edges.set(model.name, refs)
  }

  return { edges, unresolved: [...unresolved] }
}

function canonicalCycle(cycle: string[]): string {
  const withoutLast = cycle.slice(0, -1)
  let bestIndex = 0
  for (let index = 1; index < withoutLast.length; index += 1) {
    if (withoutLast[index] < withoutLast[bestIndex]) bestIndex = index
  }
  const rotated = [...withoutLast.slice(bestIndex), ...withoutLast.slice(0, bestIndex)]
  return [...rotated, rotated[0]].join(' -> ')
}

/**
 * 检测模型之间的循环引用。
 * 返回每个循环的路径，例如 ["A -> B -> A", "A -> B -> C -> A"]，已按起点去重。
 */
export function detectCyclicModelRefs(models: ModelSchemaEntry[]): string[] {
  const { edges } = buildModelRefGraph(models)
  const visited = new Set<string>()
  const stack: string[] = []
  const onStack = new Set<string>()
  const cycles = new Set<string>()

  function dfs(name: string): void {
    visited.add(name)
    onStack.add(name)
    stack.push(name)

    for (const next of edges.get(name) ?? []) {
      if (!visited.has(next)) {
        dfs(next)
      } else if (onStack.has(next)) {
        const start = stack.indexOf(next)
        const cycle = [...stack.slice(start), next]
        cycles.add(canonicalCycle(cycle))
      }
    }

    stack.pop()
    onStack.delete(name)
  }

  for (const model of models) {
    if (!visited.has(model.name)) dfs(model.name)
  }

  return [...cycles]
}

/** 是否为组合模式（oneOf / allOf / anyOf） */
export function schemaCombination(schema: JsonSchema): 'allOf' | 'anyOf' | 'oneOf' | null {
  if (Array.isArray(schema.allOf)) return 'allOf'
  if (Array.isArray(schema.oneOf)) return 'oneOf'
  if (Array.isArray(schema.anyOf)) return 'anyOf'
  return null
}
