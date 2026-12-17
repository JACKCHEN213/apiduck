/** 安全的 JSON 读写工具，避免各处重复 try/catch。 */

export function parseJson<T>(text: string, fallback: T): T {
  if (!text) return fallback
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

export function stringifyJson(value: unknown, pretty = false): string {
  return JSON.stringify(value, null, pretty ? 2 : undefined)
}
