import type { CookieInfo, ProxyRequestPayload, ProxyResponseData } from '@apiduck/shared'
import { request } from './http'

export function executeProxyRequest(
  projectId: string,
  payload: ProxyRequestPayload,
): Promise<ProxyResponseData> {
  return request<ProxyResponseData>('/proxy', {
    method: 'POST',
    body: JSON.stringify({ ...payload, projectId }),
  })
}

export function fetchProjectCookies(projectId: string): Promise<CookieInfo[]> {
  return request<CookieInfo[]>(`/projects/${projectId}/cookies`)
}

export function clearProjectCookies(projectId: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/projects/${projectId}/cookies`, { method: 'DELETE' })
}
