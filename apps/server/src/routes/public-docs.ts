/** 公开文档接口：匿名可访问，带密码的站点需先解锁换取 token。 */

import type { DocContent, DocPublicMeta } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import {
  buildDocContent,
  getDocMeta,
  getPublishedSite,
  issueDocToken,
  matchesDocToken,
  verifyDocPassword,
} from '../services/docs.js'
import { ApiError, badRequest, notFound } from '../utils/errors.js'

const DOC_TOKEN_HEADER = 'x-doc-token'

export const publicDocRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { slug: string } }>('/docs-api/:slug/meta', async (request): Promise<DocPublicMeta> => {
    const meta = await getDocMeta(request.params.slug)
    if (!meta) throw notFound('文档不存在或未发布')
    return meta
  })

  app.post<{ Params: { slug: string }; Body: { password?: unknown } }>(
    '/docs-api/:slug/unlock',
    async (request): Promise<{ token: string }> => {
      const site = await getPublishedSite(request.params.slug)
      if (!site) throw notFound('文档不存在或未发布')
      if (!site.password) return { token: '' }

      const password = request.body?.password
      if (typeof password !== 'string' || !password) throw badRequest('请输入访问密码')
      if (!verifyDocPassword(site.password, password)) {
        throw new ApiError(401, '访问密码不正确', 'DOC_PASSWORD_INVALID')
      }
      return { token: issueDocToken(site.slug, site.password) }
    },
  )

  app.get<{ Params: { slug: string } }>('/docs-api/:slug', async (request): Promise<DocContent> => {
    const site = await getPublishedSite(request.params.slug)
    if (!site) throw notFound('文档不存在或未发布')

    if (site.password) {
      const header = request.headers[DOC_TOKEN_HEADER]
      const token = Array.isArray(header) ? header[0] : header
      if (!token || !matchesDocToken(site.slug, site.password, token)) {
        throw new ApiError(401, '该文档需要访问密码', 'DOC_PASSWORD_REQUIRED')
      }
    }

    return buildDocContent(site)
  })
}
