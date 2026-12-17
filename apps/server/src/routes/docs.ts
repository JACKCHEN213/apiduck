/** 文档发布配置（工作台侧，需要项目上下文）。 */

import type { DocSite, DocSiteInput, DocTheme } from '@apiduck/shared'
import { parseJson } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import { prisma } from '../db.js'
import {
  getDocSiteByProject,
  hashDocPassword,
  isValidSlug,
  mapDocSite,
  normalizeSlug,
  suggestSlug,
} from '../services/docs.js'
import { logChange } from '../utils/changelog.js'
import { badRequest, conflict, notFound, requireText } from '../utils/errors.js'

function normalizeTheme(value: unknown, base: DocTheme): DocTheme {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw badRequest('主题配置格式不正确')
  }
  const input = value as Record<string, unknown>
  const theme: DocTheme = { ...base }

  if (input.primaryColor !== undefined) {
    if (typeof input.primaryColor !== 'string' || !input.primaryColor.trim()) {
      delete theme.primaryColor
    } else {
      const color = input.primaryColor.trim()
      if (!/^#[0-9a-fA-F]{3,8}$/.test(color)) throw badRequest('主题色需为 #RRGGBB 形式')
      theme.primaryColor = color
    }
  }

  if (input.logo !== undefined) {
    if (typeof input.logo !== 'string' || !input.logo.trim()) {
      delete theme.logo
    } else {
      theme.logo = input.logo.trim().slice(0, 512)
    }
  }

  return theme
}

export const docSiteRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { id: string } }>('/projects/:id/doc-site', async (request): Promise<DocSite | null> => {
    const project = await prisma.project.findUnique({
      where: { id: request.params.id },
      select: { id: true },
    })
    if (!project) throw notFound(`项目不存在: ${request.params.id}`)

    const row = await getDocSiteByProject(project.id)
    return row ? mapDocSite(row) : null
  })

  app.put<{ Params: { id: string }; Body: DocSiteInput }>(
    '/projects/:id/doc-site',
    async (request): Promise<DocSite> => {
      const project = await prisma.project.findUnique({
        where: { id: request.params.id },
        select: { id: true, name: true },
      })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const existing = await getDocSiteByProject(project.id)

      const name =
        body.name !== undefined
          ? requireText(body.name, '站点名称')
          : (existing?.name ?? project.name)

      let slug: string
      if (body.slug !== undefined) {
        if (typeof body.slug !== 'string') throw badRequest('slug 格式不正确')
        slug = normalizeSlug(body.slug)
      } else if (existing) {
        slug = existing.slug
      } else {
        slug = await suggestSlug(name, project.id)
      }
      if (!slug || !isValidSlug(slug)) {
        throw badRequest('slug 只能包含小写字母、数字与中划线（2–62 位）')
      }

      const slugOwner = await prisma.docSite.findUnique({ where: { slug } })
      if (slugOwner && slugOwner.projectId !== project.id) {
        throw conflict(`slug 已被其他项目占用: ${slug}`)
      }

      let password: string | null | undefined
      if (body.password !== undefined) {
        if (body.password === null || body.password === '') {
          password = null
        } else if (typeof body.password === 'string') {
          password = hashDocPassword(body.password)
        } else {
          throw badRequest('访问密码格式不正确')
        }
      }

      const baseTheme = parseJson<DocTheme>(existing?.theme ?? '{}', {})
      const theme = body.theme !== undefined ? normalizeTheme(body.theme, baseTheme) : undefined
      const isPublished = typeof body.isPublished === 'boolean' ? body.isPublished : undefined

      const row = existing
        ? await prisma.docSite.update({
            where: { id: existing.id },
            data: {
              name,
              slug,
              ...(password !== undefined ? { password } : {}),
              ...(theme !== undefined ? { theme: JSON.stringify(theme) } : {}),
              ...(isPublished !== undefined ? { isPublished } : {}),
            },
          })
        : await prisma.docSite.create({
            data: {
              projectId: project.id,
              name,
              slug,
              password: password ?? null,
              theme: JSON.stringify(theme ?? {}),
              isPublished: isPublished ?? false,
            },
          })

      await logChange(project.id, 'doc-site', row.id, existing ? 'update' : 'create', {
        name: row.name,
        slug: row.slug,
        isPublished: row.isPublished,
        hasPassword: Boolean(row.password),
      })

      return mapDocSite(row)
    },
  )
}
