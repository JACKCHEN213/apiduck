import type { CookieInfo, ProxyRequestPayload, ProxyResponseData } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import {
  clearProjectCookies,
  executeProxy,
  getProjectCookies,
} from '../services/proxy.js'
import { badRequest } from '../utils/errors.js'

interface ProxyBody extends ProxyRequestPayload {
  projectId?: string
}

export const proxyRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Body: ProxyBody }>('/proxy', async (request): Promise<ProxyResponseData> => {
    const body = request.body
    if (!body || typeof body !== 'object') throw badRequest('请求参数不能为空')

    const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : ''
    if (!projectId) throw badRequest('缺少 projectId')
    if (typeof body.url !== 'string' || !body.url.trim()) throw badRequest('请求 URL 不能为空')
    if (typeof body.method !== 'string' || !body.method.trim()) throw badRequest('请求方法不能为空')

    return executeProxy({ ...body, url: body.url.trim() }, projectId)
  })

  app.get<{ Params: { id: string } }>(
    '/projects/:id/cookies',
    async (request): Promise<CookieInfo[]> => getProjectCookies(request.params.id),
  )

  app.delete<{ Params: { id: string } }>('/projects/:id/cookies', async (request) => {
    clearProjectCookies(request.params.id)
    return { ok: true }
  })
}
