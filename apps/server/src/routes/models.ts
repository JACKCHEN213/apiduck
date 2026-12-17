import type { DataModel, DataModelInput, JsonSchema, ModelSchemaEntry } from '@apiduck/shared'
import { parseJson } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import { prisma } from '../db.js'
import { mapModel } from '../mappers.js'
import { getActiveBranchId } from '../services/branches.js'
import { logChange } from '../utils/changelog.js'
import { badRequest, notFound, requireText } from '../utils/errors.js'

export const modelRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Params: { id: string }; Body: DataModelInput }>(
    '/projects/:id/models',
    async (request, reply): Promise<DataModel> => {
      const project = await prisma.project.findUnique({ where: { id: request.params.id } })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const name = requireText(body.name, '模型名称')
      if (body.schema !== undefined && (typeof body.schema !== 'object' || body.schema === null)) {
        throw badRequest('模型结构格式不正确')
      }

      const row = await prisma.dataModel.create({
        data: {
          projectId: project.id,
          branchId: await getActiveBranchId(project.id),
          name,
          description: body.description ?? '',
          schema: JSON.stringify(body.schema ?? {}),
        },
      })

      await logChange(project.id, 'model', row.id, 'create', { name })
      reply.status(201)
      return mapModel(row)
    },
  )

  app.patch<{ Params: { id: string }; Body: DataModelInput }>(
    '/models/:id',
    async (request): Promise<DataModel> => {
      const existing = await prisma.dataModel.findUnique({ where: { id: request.params.id } })
      if (!existing) throw notFound(`模型不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const data: { name?: string; description?: string; schema?: string } = {}
      if (body.name !== undefined) data.name = requireText(body.name, '模型名称')
      if (body.description !== undefined) {
        if (typeof body.description !== 'string') throw badRequest('模型描述格式不正确')
        data.description = body.description
      }
      if (body.schema !== undefined) {
        if (typeof body.schema !== 'object' || body.schema === null) {
          throw badRequest('模型结构格式不正确')
        }
        data.schema = JSON.stringify(body.schema)
      }

      const row = await prisma.dataModel.update({ where: { id: existing.id }, data })
      await logChange(existing.projectId, 'model', row.id, 'update', {
        fields: Object.keys(data),
      })
      return mapModel(row)
    },
  )

  /** 引用解析 / 模型编辑所需的 Schema 批量按需加载 */
  app.get<{ Params: { id: string } }>(
    '/projects/:id/models/schemas',
    async (request): Promise<ModelSchemaEntry[]> => {
      const project = await prisma.project.findUnique({ where: { id: request.params.id } })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)

      const branchId = await getActiveBranchId(project.id)
      const rows = await prisma.dataModel.findMany({
        where: { projectId: project.id, branchId },
        orderBy: [{ name: 'asc' }],
        select: { name: true, schema: true },
      })
      return rows.map((row) => ({
        name: row.name,
        schema: parseJson<JsonSchema>(row.schema, {}),
      }))
    },
  )

  app.delete<{ Params: { id: string } }>('/models/:id', async (request) => {
    const existing = await prisma.dataModel.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound(`模型不存在: ${request.params.id}`)

    await prisma.dataModel.delete({ where: { id: existing.id } })
    await logChange(existing.projectId, 'model', existing.id, 'delete', {
      name: existing.name,
    })
    return { ok: true }
  })
}
