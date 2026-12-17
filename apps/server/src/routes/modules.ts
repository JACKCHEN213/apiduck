import type { ModuleInfo } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import { prisma } from '../db.js'
import { mapModule } from '../mappers.js'
import { getActiveBranchId } from '../services/branches.js'
import { logChange } from '../utils/changelog.js'
import { badRequest, notFound, requireText } from '../utils/errors.js'

interface ModuleBody {
  name?: string
  baseUrl?: string | null
}

export const moduleRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Params: { id: string }; Body: ModuleBody }>(
    '/projects/:id/modules',
    async (request, reply): Promise<ModuleInfo> => {
      const project = await prisma.project.findUnique({ where: { id: request.params.id } })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)

      const name = requireText(request.body?.name, '模块名称')
      const baseUrl =
        typeof request.body?.baseUrl === 'string' ? request.body.baseUrl.trim() || null : null
      const branchId = await getActiveBranchId(project.id)

      const maxSort = await prisma.module.aggregate({
        where: { projectId: project.id, branchId },
        _max: { sort: true },
      })

      const row = await prisma.module.create({
        data: {
          projectId: project.id,
          branchId,
          name,
          baseUrl,
          sort: (maxSort._max.sort ?? -1) + 1,
        },
      })

      await logChange(project.id, 'module', row.id, 'create', { name, baseUrl })
      reply.status(201)
      return mapModule(row)
    },
  )

  app.patch<{ Params: { id: string }; Body: ModuleBody }>(
    '/modules/:id',
    async (request): Promise<ModuleInfo> => {
      const existing = await prisma.module.findUnique({ where: { id: request.params.id } })
      if (!existing) throw notFound(`模块不存在: ${request.params.id}`)

      const data: { name?: string; baseUrl?: string | null } = {}
      if (request.body?.name !== undefined) {
        data.name = requireText(request.body.name, '模块名称')
      }
      if (request.body?.baseUrl !== undefined) {
        if (request.body.baseUrl === null) {
          data.baseUrl = null
        } else if (typeof request.body.baseUrl !== 'string') {
          throw badRequest('baseUrl 格式不正确')
        } else {
          data.baseUrl = request.body.baseUrl.trim() || null
        }
      }

      const row = await prisma.module.update({ where: { id: existing.id }, data })
      await logChange(existing.projectId, 'module', row.id, 'update', data)
      return mapModule(row)
    },
  )

  app.delete<{ Params: { id: string } }>('/modules/:id', async (request) => {
    const existing = await prisma.module.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound(`模块不存在: ${request.params.id}`)

    await prisma.module.delete({ where: { id: existing.id } })
    await logChange(existing.projectId, 'module', existing.id, 'delete', { name: existing.name })
    return { ok: true }
  })
}
