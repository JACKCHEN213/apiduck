import { parseJson } from '@apiduck/shared'

interface ApiErrorBody {
  error?: {
    message?: string
    code?: string
  }
}

export class HttpError extends Error {
  readonly status: number
  readonly code?: string

  constructor(status: number, message: string, code?: string) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(`/api${path}`, { ...init, headers })
  const text = await response.text()
  const body = parseJson<unknown>(text, null)

  if (!response.ok) {
    const errorBody = body as ApiErrorBody | null
    const message = errorBody?.error?.message ?? `请求失败（${response.status}）`
    throw new HttpError(response.status, message, errorBody?.error?.code)
  }

  return body as T
}
