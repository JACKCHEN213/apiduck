/** 导入 / 导出共用的内部工具：分组路径、示例生成、模型引用内联等。 */

import { modelRefName } from './schema.js'
import type { DataModel, Endpoint, JsonSchema } from './types.js'

export type JsonObject = Record<string, unknown>

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function objects(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.filter(isObject) : []
}

/** 导出分组所需的最小目录信息 */
export interface FolderGroupRef {
  id: string
  parentId: string | null
  name: string
}

/** 接口的导出分组路径：优先目录树，其次第一个 tag 的「父/子」分段 */
export function endpointGroupPath(
  endpoint: Pick<Endpoint, 'folderId' | 'tags'>,
  folders: FolderGroupRef[] = [],
): string[] {
  if (endpoint.folderId && folders.length > 0) {
    const byId = new Map(folders.map((folder) => [folder.id, folder]))
    const names: string[] = []
    let cursor = byId.get(endpoint.folderId)
    let guard = 0
    while (cursor && guard < 32) {
      names.unshift(cursor.name)
      cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined
      guard += 1
    }
    if (names.length > 0) return names
  }
  const tag = endpoint.tags.map((item) => item.trim()).find(Boolean)
  if (!tag) return []
  return tag
    .split('/')
    .map((segment) => segment.trim())
    .filter(Boolean)
}

/** 生成确定性的示例值，保证多次导出结果稳定 */
export function sampleForSchema(
  schema: JsonSchema | undefined,
  models: DataModel[],
  depth = 0,
): unknown {
  if (!schema || depth > 6) return null

  const ref = modelRefName(schema)
  if (ref) {
    const model = models.find((item) => item.name === ref)
    return model ? sampleForSchema(model.schema, models, depth + 1) : {}
  }

  if (schema.example !== undefined) return schema.example
  if (schema.default !== undefined) return schema.default
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0]

  const branch = schema.oneOf?.[0] ?? schema.anyOf?.[0]
  if (branch) return sampleForSchema(branch, models, depth + 1)

  if (Array.isArray(schema.allOf)) {
    const merged: Record<string, unknown> = {}
    for (const part of schema.allOf) {
      const value = sampleForSchema(part, models, depth + 1)
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        Object.assign(merged, value as Record<string, unknown>)
      }
    }
    return merged
  }

  const type = Array.isArray(schema.type)
    ? schema.type.find((item) => item !== 'null')
    : schema.type

  if (type === 'object' || schema.properties) {
    const result: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      result[key] = sampleForSchema(child, models, depth + 1)
    }
    return result
  }

  if (type === 'array') return schema.items ? [sampleForSchema(schema.items, models, depth + 1)] : []
  if (type === 'integer' || type === 'number') return 0
  if (type === 'boolean') return false
  if (type === 'file') return '(binary)'
  return 'string'
}

/** 内联展开 #/models/{name} 引用（YApi 等不支持外部 $ref 的格式），循环引用限深 */
export function inlineModelRefs(
  schema: JsonSchema | undefined,
  models: DataModel[],
  depth = 0,
): JsonSchema {
  if (!schema || depth > 6) return {}

  const ref = modelRefName(schema)
  if (ref) {
    const model = models.find((item) => item.name === ref)
    return model ? inlineModelRefs(model.schema, models, depth + 1) : {}
  }

  const copy: JsonSchema = { ...schema }
  if (schema.properties) {
    const properties: Record<string, JsonSchema> = {}
    for (const [key, child] of Object.entries(schema.properties)) {
      properties[key] = inlineModelRefs(child, models, depth + 1)
    }
    copy.properties = properties
  }
  if (schema.items) copy.items = inlineModelRefs(schema.items, models, depth + 1)
  for (const keyword of ['allOf', 'anyOf', 'oneOf'] as const) {
    const branches = schema[keyword]
    if (Array.isArray(branches)) {
      copy[keyword] = branches.map((branch) => inlineModelRefs(branch, models, depth + 1))
    }
  }
  return copy
}
