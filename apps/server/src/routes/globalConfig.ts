import type { GlobalParam, GlobalParamLocation, GlobalVariable } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import { prisma } from '../db.js'
import { mapGlobalParam, mapGlobalVariable } from '../mappers.js'
import { logChange } from '../utils/changelog.js'
import { badRequest, conflict, notFound, requireText } from '../utils/errors.js'

const PARAM_LOCATIONS: GlobalParamLocation[] = ['header', 'cookie', 'query']

function requireLocation(value: unknown): GlobalParamLocation {
  if (value === undefined) return 'header'
  if (typeof value !== 'string' || !PARAM_LOCATIONS.includes(value as GlobalParamLocation)) {
    throw badRequest('参数位置必须是 header / cookie / query 之一')
  }
  return value as GlobalParamLocation
}

export const globalConfigRoutes: FastifyPluginAsync = async (app) => {
  // ============ 全局变量 ============
  app.post<{ Params: { id: string }; Body: Record<string, unknown> }>(
    '/projects/:id/global-variables',
    async (request, reply): Promise<GlobalVariable> => {
      const project = await prisma.project.findUnique({ where: { id: request.params.id } })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const key = requireText(body.key, '变量名')
      const value = body.value === undefined ? '' : String(body.value)
      const isSecret = body.isSecret === undefined ? false : Boolean(body.isSecret)

      const exists = await prisma.globalVar.findFirst({
        where: { projectId: project.id, key },
      })
      if (exists) throw conflict(`变量「${key}」已存在`)

      const row = await prisma.globalVar.create({
        data: { projectId: project.id, key, value, isSecret },
      })
      await logChange(project.id, 'globalVariable', row.id, 'create', { key })
      reply.status(201)
      return mapGlobalVariable(row)
    },
  )

  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>(
    '/global-variables/:id',
    async (request): Promise<GlobalVariable> => {
      const existing = await prisma.globalVar.findUnique({ where: { id: request.params.id } })
      if (!existing) throw notFound(`全局变量不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const data: { key?: string; value?: string; isSecret?: boolean } = {}
      if (body.key !== undefined) data.key = requireText(body.key, '变量名')
      if (body.value !== undefined) data.value = String(body.value)
      if (body.isSecret !== undefined) data.isSecret = Boolean(body.isSecret)

      if (data.key && data.key !== existing.key) {
        const dup = await prisma.globalVar.findFirst({
          where: { projectId: existing.projectId, key: data.key, id: { not: existing.id } },
        })
        if (dup) throw conflict(`变量「${data.key}」已存在`)
      }

      const row = await prisma.globalVar.update({ where: { id: existing.id }, data })
      await logChange(existing.projectId, 'globalVariable', row.id, 'update', {
        fields: Object.keys(data),
      })
      return mapGlobalVariable(row)
    },
  )

  app.delete<{ Params: { id: string } }>('/global-variables/:id', async (request) => {
    const existing = await prisma.globalVar.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound(`全局变量不存在: ${request.params.id}`)
    await prisma.globalVar.delete({ where: { id: existing.id } })
    await logChange(existing.projectId, 'globalVariable', existing.id, 'delete', {
      key: existing.key,
    })
    return { ok: true }
  })

  // ============ 全局参数 ============
  app.post<{ Params: { id: string }; Body: Record<string, unknown> }>(
    '/projects/:id/global-params',
    async (request, reply): Promise<GlobalParam> => {
      const project = await prisma.project.findUnique({ where: { id: request.params.id } })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const location = requireLocation(body.location)
      const key = requireText(body.key, '参数名')
      const value = body.value === undefined ? '' : String(body.value)
      const enabled = body.enabled === undefined ? true : Boolean(body.enabled)
      const description = body.description === undefined ? '' : String(body.description)
      const sort = body.sort === undefined ? 0 : Number(body.sort) || 0

      const row = await prisma.globalParam.create({
        data: { projectId: project.id, location, key, value, enabled, description, sort },
      })
      await logChange(project.id, 'globalParam', row.id, 'create', { location, key })
      reply.status(201)
      return mapGlobalParam(row)
    },
  )

  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>(
    '/global-params/:id',
    async (request): Promise<GlobalParam> => {
      const existing = await prisma.globalParam.findUnique({ where: { id: request.params.id } })
      if (!existing) throw notFound(`全局参数不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const data: {
        location?: string
        key?: string
        value?: string
        enabled?: boolean
        description?: string
        sort?: number
      } = {}
      if (body.location !== undefined) data.location = requireLocation(body.location)
      if (body.key !== undefined) data.key = requireText(body.key, '参数名')
      if (body.value !== undefined) data.value = String(body.value)
      if (body.enabled !== undefined) data.enabled = Boolean(body.enabled)
      if (body.description !== undefined) data.description = String(body.description)
      if (body.sort !== undefined) data.sort = Number(body.sort) || 0

      const row = await prisma.globalParam.update({ where: { id: existing.id }, data })
      await logChange(existing.projectId, 'globalParam', row.id, 'update', {
        fields: Object.keys(data),
      })
      return mapGlobalParam(row)
    },
  )

  app.delete<{ Params: { id: string } }>('/global-params/:id', async (request) => {
    const existing = await prisma.globalParam.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound(`全局参数不存在: ${request.params.id}`)
    await prisma.globalParam.delete({ where: { id: existing.id } })
    await logChange(existing.projectId, 'globalParam', existing.id, 'delete', {
      location: existing.location,
      key: existing.key,
    })
    return { ok: true }
  })
}
