/** 后端代发 HTTP(S) 请求：超时、自签放行、重定向、Cookie Jar、multipart、10MB 截断。 */

import http from 'node:http'
import https from 'node:https'
import type { OutgoingHttpHeaders } from 'node:http'
import type {
  CookieInfo,
  FilePayload,
  KeyValue,
  ProxyRequestPayload,
  ProxyResponseData,
  ProxyResponseHeader,
} from '@apiduck/shared'
import { ApiError, badRequest } from '../utils/errors.js'

const MAX_BODY_BYTES = 10 * 1024 * 1024
const DEFAULT_TIMEOUT = 30_000
const MAX_REDIRECTS = 5

/** projectId -> (cookie name -> cookie) */
const cookieJar = new Map<string, Map<string, CookieInfo>>()

function jarFor(projectId: string): Map<string, CookieInfo> {
  let jar = cookieJar.get(projectId)
  if (!jar) {
    jar = new Map()
    cookieJar.set(projectId, jar)
  }
  return jar
}

export function getProjectCookies(projectId: string): CookieInfo[] {
  return [...jarFor(projectId).values()]
}

export function clearProjectCookies(projectId: string): void {
  cookieJar.delete(projectId)
}

interface ParsedCookie {
  cookie: CookieInfo
  expired: boolean
}

function parseSetCookie(raw: string): ParsedCookie | null {
  const segments = raw.split(';')
  const pair = segments.shift()
  if (!pair) return null
  const equalIndex = pair.indexOf('=')
  if (equalIndex <= 0) return null

  const cookie: CookieInfo = {
    name: pair.slice(0, equalIndex).trim(),
    value: pair.slice(equalIndex + 1).trim(),
  }
  if (!cookie.name) return null

  let expired = false
  let maxAge: number | null = null

  for (const segment of segments) {
    const index = segment.indexOf('=')
    const key = (index >= 0 ? segment.slice(0, index) : segment).trim().toLowerCase()
    const value = index >= 0 ? segment.slice(index + 1).trim() : ''

    if (key === 'domain') cookie.domain = value
    else if (key === 'path') cookie.path = value
    else if (key === 'expires') {
      cookie.expires = value
      if (Number.isFinite(Date.parse(value)) && Date.parse(value) < Date.now()) expired = true
    } else if (key === 'max-age') {
      const seconds = Number(value)
      if (Number.isFinite(seconds)) {
        maxAge = seconds
        if (seconds <= 0) expired = true
      }
    } else if (key === 'httponly') cookie.httpOnly = true
    else if (key === 'secure') cookie.secure = true
    else if (key === 'samesite') cookie.sameSite = value
  }

  if (maxAge !== null && maxAge > 0) {
    cookie.expires = new Date(Date.now() + maxAge * 1000).toISOString()
    expired = false
  }

  return { cookie, expired }
}

function updateJarFromHeaders(projectId: string, headers: ProxyResponseHeader[]): void {
  const jar = jarFor(projectId)
  for (const header of headers) {
    if (header.name.toLowerCase() !== 'set-cookie') continue
    const parsed = parseSetCookie(header.value)
    if (!parsed) continue
    if (parsed.expired) jar.delete(parsed.cookie.name)
    else jar.set(parsed.cookie.name, parsed.cookie)
  }
}

function buildCookieHeader(projectId: string, payload: ProxyRequestPayload): string {
  const merged = new Map<string, string>()
  if (payload.useCookieJar !== false) {
    for (const cookie of jarFor(projectId).values()) {
      merged.set(cookie.name, cookie.value)
    }
  }
  for (const cookie of payload.cookies ?? []) {
    const key = cookie.key.trim()
    if (cookie.enabled === false || !key) continue
    merged.set(key, cookie.value)
  }
  return [...merged.entries()].map(([name, value]) => `${name}=${value}`).join('; ')
}

interface BuiltBody {
  body?: Buffer
  contentType?: string
}

function escapeQuoted(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')
}

function buildMultipart(form: KeyValue[], files: FilePayload[]): BuiltBody {
  const boundary = `----apiduck${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`
  const chunks: Buffer[] = []

  for (const field of form) {
    const key = field.key.trim()
    if (field.enabled === false || !key) continue
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${escapeQuoted(key)}"\r\n\r\n`,
        'utf8',
      ),
    )
    chunks.push(Buffer.from(field.value, 'utf8'))
    chunks.push(Buffer.from('\r\n', 'utf8'))
  }

  for (const file of files) {
    if (!file.filename) continue
    const key = file.key.trim() || 'file'
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${escapeQuoted(key)}"; filename="${escapeQuoted(file.filename)}"\r\nContent-Type: ${file.contentType || 'application/octet-stream'}\r\n\r\n`,
        'utf8',
      ),
    )
    chunks.push(Buffer.from(file.contentBase64, 'base64'))
    chunks.push(Buffer.from('\r\n', 'utf8'))
  }

  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'))
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  }
}

function buildBody(payload: ProxyRequestPayload): BuiltBody {
  const bodyType = payload.bodyType ?? 'none'
  switch (bodyType) {
    case 'none':
      return {}
    case 'json':
      return {
        body: Buffer.from(payload.body ?? '', 'utf8'),
        contentType: 'application/json',
      }
    case 'xml':
      return { body: Buffer.from(payload.body ?? '', 'utf8'), contentType: 'application/xml' }
    case 'raw':
      return { body: Buffer.from(payload.body ?? '', 'utf8'), contentType: 'text/plain' }
    case 'form-urlencoded': {
      const params = new URLSearchParams()
      for (const item of payload.form ?? []) {
        if (item.enabled === false || !item.key.trim()) continue
        params.append(item.key.trim(), item.value)
      }
      return {
        body: Buffer.from(params.toString(), 'utf8'),
        contentType: 'application/x-www-form-urlencoded',
      }
    }
    case 'form-data':
      return buildMultipart(payload.form ?? [], payload.files ?? [])
    case 'binary': {
      const file = payload.files?.[0]
      if (!file) return {}
      return {
        body: Buffer.from(file.contentBase64, 'base64'),
        contentType: file.contentType || 'application/octet-stream',
      }
    }
    default:
      return {}
  }
}

function hasHeader(headers: OutgoingHttpHeaders, name: string): boolean {
  return Object.keys(headers).some((key) => key.toLowerCase() === name.toLowerCase())
}

function clampTimeout(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_TIMEOUT
  return Math.min(120_000, Math.max(1_000, Math.round(value)))
}

function toProxyError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : ''
  const message =
    error instanceof Error && error.message
      ? error.message
      : code || '未知错误'
  if (
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    /self[- ]signed certificate/i.test(message)
  ) {
    return new ApiError(
      502,
      '请求失败：目标站点使用自签名证书，请在「设置」中开启「自签证书」后重试',
      'PROXY_SELF_SIGNED',
    )
  }
  return new ApiError(502, `请求失败：${message}`, 'PROXY_ERROR')
}

function isTextualContentType(contentType: string): boolean {
  const value = contentType.toLowerCase()
  if (!value) return true
  return (
    value.includes('json') ||
    value.includes('xml') ||
    value.startsWith('text/') ||
    value.includes('javascript') ||
    value.includes('x-www-form-urlencoded')
  )
}

interface PerformOptions {
  url: string
  method: string
  headers: OutgoingHttpHeaders
  body?: Buffer
  timeout: number
  selfSigned: boolean
  followRedirects: boolean
  redirectCount?: number
}

interface RawResult {
  status: number
  statusText: string
  headers: ProxyResponseHeader[]
  body: Buffer
  bodySize: number
  bodyTruncated: boolean
  url: string
}

function sendOnce(options: PerformOptions): Promise<RawResult> {
  return new Promise((resolve, reject) => {
    let url: URL
    try {
      url = new URL(options.url)
    } catch {
      reject(badRequest(`URL 格式不正确: ${options.url}`))
      return
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      reject(badRequest('仅支持 http/https 请求'))
      return
    }

    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const fail = (error: unknown): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      reject(toProxyError(error))
    }

    const transport = url.protocol === 'https:' ? https : http
    const request = transport.request(
      url,
      {
        method: options.method,
        headers: options.headers,
        rejectUnauthorized: !options.selfSigned,
      },
      (response) => {
        const headerPairs: ProxyResponseHeader[] = []
        for (let index = 0; index < response.rawHeaders.length; index += 2) {
          headerPairs.push({
            name: response.rawHeaders[index] ?? '',
            value: response.rawHeaders[index + 1] ?? '',
          })
        }

        const chunks: Buffer[] = []
        let size = 0
        let truncated = false

        const succeed = (): void => {
          if (settled) return
          settled = true
          if (timer) clearTimeout(timer)
          resolve({
            status: response.statusCode ?? 0,
            statusText: response.statusMessage ?? '',
            headers: headerPairs,
            body: Buffer.concat(chunks),
            bodySize: size,
            bodyTruncated: truncated,
            url: url.toString(),
          })
        }

        response.on('data', (chunk: Buffer) => {
          if (settled) return
          size += chunk.length
          if (size > MAX_BODY_BYTES) {
            const remaining = MAX_BODY_BYTES - (size - chunk.length)
            if (remaining > 0) chunks.push(chunk.subarray(0, remaining))
            truncated = true
            response.destroy()
            succeed()
            return
          }
          chunks.push(chunk)
        })
        response.on('end', succeed)
        response.on('close', succeed)
        response.on('error', fail)
      },
    )

    const timerId = setTimeout(() => {
      request.destroy(new ApiError(504, '请求超时', 'PROXY_TIMEOUT'))
    }, options.timeout)
    timer = timerId

    request.on('error', fail)
    if (options.body && options.body.byteLength > 0) request.write(options.body)
    request.end()
  })
}

async function performRequest(options: PerformOptions): Promise<RawResult> {
  const result = await sendOnce(options)

  if (options.followRedirects && result.status >= 300 && result.status < 400) {
    const location = result.headers.find((item) => item.name.toLowerCase() === 'location')?.value
    if (location && (options.redirectCount ?? 0) < MAX_REDIRECTS) {
      const method = result.status === 303 ? 'GET' : options.method
      const headers: OutgoingHttpHeaders = { ...options.headers }
      const body = method === 'GET' || method === 'HEAD' ? undefined : options.body
      if (!body) {
        delete headers['Content-Length']
        delete headers['Content-Type']
      }
      return performRequest({
        ...options,
        url: new URL(location, options.url).toString(),
        method,
        headers,
        body,
        redirectCount: (options.redirectCount ?? 0) + 1,
      })
    }
  }

  return result
}

/** 代发一次请求；projectId 用于隔离 Cookie Jar */
export async function executeProxy(
  payload: ProxyRequestPayload,
  projectId: string,
): Promise<ProxyResponseData> {
  const startedAt = Date.now()
  const built = buildBody(payload)
  const headers: OutgoingHttpHeaders = {}

  for (const header of payload.headers ?? []) {
    const key = header.key.trim()
    if (header.enabled === false || !key) continue
    headers[key] = header.value
  }

  if (built.contentType && !hasHeader(headers, 'content-type')) {
    headers['Content-Type'] = built.contentType
  }
  const cookieHeader = buildCookieHeader(projectId, payload)
  if (cookieHeader && !hasHeader(headers, 'cookie')) headers['Cookie'] = cookieHeader
  if (built.body && built.body.byteLength > 0) headers['Content-Length'] = built.body.byteLength

  const result = await performRequest({
    url: payload.url,
    method: payload.method.toUpperCase(),
    headers,
    body: built.body,
    timeout: clampTimeout(payload.timeout),
    selfSigned: payload.selfSigned !== false,
    followRedirects: payload.followRedirects !== false,
  })

  updateJarFromHeaders(projectId, result.headers)

  const contentType =
    result.headers.find((item) => item.name.toLowerCase() === 'content-type')?.value ?? ''
  const textual = isTextualContentType(contentType)

  return {
    status: result.status,
    statusText: result.statusText,
    headers: result.headers,
    body: result.body.toString(textual ? 'utf8' : 'base64'),
    encoding: textual ? 'text' : 'base64',
    bodySize: result.bodySize,
    bodyTruncated: result.bodyTruncated,
    duration: Date.now() - startedAt,
    url: result.url,
    cookies: getProjectCookies(projectId),
  }
}
