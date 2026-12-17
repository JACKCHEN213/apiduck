import type { DocContent, DocPublicMeta, DocSite, DocSiteInput } from '@apiduck/shared'
import { HttpError, request } from './http'

interface PublicErrorBody {
  error?: {
    message?: string
    code?: string
  }
}

/** 公开文档接口不走 /api 前缀，单独封装以便读取错误码 */
async function publicRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')

  const response = await fetch(path, { ...init, headers })
  const text = await response.text()
  let body: unknown = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = null
  }

  if (!response.ok) {
    const payload = body as PublicErrorBody | null
    throw new HttpError(
      response.status,
      payload?.error?.message ?? `请求失败（${response.status}）`,
      payload?.error?.code,
    )
  }

  return body as T
}

export function getDocSite(projectId: string): Promise<DocSite | null> {
  return request<DocSite | null>(`/projects/${projectId}/doc-site`)
}

export function updateDocSite(projectId: string, input: DocSiteInput): Promise<DocSite> {
  return request<DocSite>(`/projects/${projectId}/doc-site`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export function fetchDocMeta(slug: string): Promise<DocPublicMeta> {
  return publicRequest<DocPublicMeta>(`/docs-api/${encodeURIComponent(slug)}/meta`)
}

export function unlockDoc(slug: string, password: string): Promise<{ token: string }> {
  return publicRequest<{ token: string }>(`/docs-api/${encodeURIComponent(slug)}/unlock`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  })
}

export function fetchDocContent(slug: string, token: string): Promise<DocContent> {
  const headers: Record<string, string> = {}
  if (token) headers['x-doc-token'] = token
  return publicRequest<DocContent>(`/docs-api/${encodeURIComponent(slug)}`, { headers })
}
