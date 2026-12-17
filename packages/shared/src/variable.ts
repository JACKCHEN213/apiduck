/** {{variable}} 占位符解析，作用域优先级从低到高排列。 */

export type VariableMap = Record<string, string | undefined>

export interface VariableScopes {
  /** 本地值：密钥等，不落库 */
  local?: VariableMap
  environment?: VariableMap
  global?: VariableMap
  project?: VariableMap
  /** 单次调试临时变量，优先级最高 */
  temporary?: VariableMap
}

export const SCOPE_ORDER = ['local', 'environment', 'global', 'project', 'temporary'] as const

export interface ResolveResult {
  value: string
  /** 解析失败、保留原文的变量名 */
  unresolved: string[]
}

const VARIABLE_PATTERN = /\{\{\s*([^{}\s]+)\s*\}\}/g
const MAX_RESOLVE_DEPTH = 5

/** 按优先级合并作用域，后者覆盖前者 */
export function mergeScopes(scopes: VariableScopes): Map<string, string> {
  const merged = new Map<string, string>()
  for (const scope of SCOPE_ORDER) {
    const map = scopes[scope]
    if (!map) continue
    for (const [key, value] of Object.entries(map)) {
      if (value !== undefined) merged.set(key, value)
    }
  }
  return merged
}

/**
 * 解析字符串中的 {{name}} 占位符。
 * 未定义的变量保留原文并记录到 unresolved，绝不静默替换为空串。
 */
export function resolveVariables(
  input: string,
  scopes: VariableScopes,
  maxDepth = MAX_RESOLVE_DEPTH,
): ResolveResult {
  const variables = mergeScopes(scopes)
  const unresolved = new Set<string>()
  let value = input

  for (let depth = 0; depth < maxDepth; depth += 1) {
    let changed = false
    value = value.replace(VARIABLE_PATTERN, (raw, name: string) => {
      const replacement = variables.get(name)
      if (replacement === undefined) {
        unresolved.add(name)
        return raw
      }
      if (replacement !== raw) changed = true
      return replacement
    })
    if (!changed) break
  }

  return { value, unresolved: Array.from(unresolved) }
}

/** 提取字符串中引用到的变量名 */
export function extractVariables(input: string): string[] {
  const names = new Set<string>()
  for (const match of input.matchAll(VARIABLE_PATTERN)) {
    const name = match[1]
    if (name) names.add(name)
  }
  return Array.from(names)
}
