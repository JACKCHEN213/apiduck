/**
 * 生成唯一 ID。
 *
 * 优先使用 Web Crypto 的 randomUUID（仅在安全上下文 HTTPS/localhost 下可用），
 * 否则降级到基于 Math.random 的实现，避免在非安全上下文（如 HTTP IP 访问）下
 * 出现 `crypto.randomUUID is not a function` 运行时错误。
 */
export function genId(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0
    const v = ch === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}
