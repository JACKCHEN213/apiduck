import {
  BODY_TYPE_OPTIONS,
  ENDPOINT_STATUS_OPTIONS,
  HTTP_METHODS,
  type Endpoint,
  type EndpointInput,
} from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import { prisma } from '../db.js'
import { mapEndpoint } from '../mappers.js'
import { getActiveBranchId } from '../services/branches.js'
import { logChange } from '../utils/changelog.js'
import { badRequest, notFound, requireText } from '../utils/errors.js'

async function assertFolder(
  projectId: string,
  branchId: string | null,
  folderId: string | null,
): Promise<void> {
  if (!folderId) return
  const folder = await prisma.folder.findUnique({ where: { id: folderId } })
  if (!folder || folder.projectId !== projectId || folder.branchId !== branchId) {
    throw badRequest(`目录不存在或不属于当前分支: ${folderId}`)
  }
}

async function assertModule(
  projectId: string,
  branchId: string | null,
  moduleId: string | null,
): Promise<void> {
  if (!moduleId) return
  const module_ = await prisma.module.findUnique({ where: { id: moduleId } })
  if (!module_ || module_.projectId !== projectId || module_.branchId !== branchId) {
    throw badRequest(`模块不存在或不属于当前分支: ${moduleId}`)
  }
}

function assertMethod(value: unknown): string {
  if (typeof value !== 'string' || !(HTTP_METHODS as string[]).includes(value)) {
    throw badRequest(`不支持的请求方法: ${String(value)}`)
  }
  return value
}

function assertStatus(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !ENDPOINT_STATUS_OPTIONS.some((option) => option.value === value)
  ) {
    throw badRequest(`不支持的接口状态: ${String(value)}`)
  }
  return value
}

function assertBodyType(value: unknown): string {
  if (typeof value !== 'string' || !BODY_TYPE_OPTIONS.some((option) => option.value === value)) {
    throw badRequest(`不支持的请求体类型: ${String(value)}`)
  }
  return value
}

function arrayFrom<T>(value: unknown): T[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) throw badRequest('字段格式不正确，应为数组')
  return value as T[]
}

export const endpointRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { id: string } }>('/endpoints/:id', async (request): Promise<Endpoint> => {
    const row = await prisma.endpoint.findUnique({ where: { id: request.params.id } })
    if (!row) throw notFound(`接口不存在: ${request.params.id}`)
    return mapEndpoint(row)
  })

  app.post<{ Params: { id: string }; Body: EndpointInput }>(
    '/projects/:id/endpoints',
    async (request, reply): Promise<Endpoint> => {
      const project = await prisma.project.findUnique({ where: { id: request.params.id } })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const name = requireText(body.name, '接口名称')
      const path = requireText(body.path, '接口路径')
      const method = body.method === undefined ? 'GET' : assertMethod(body.method)
      const status = body.status === undefined ? 'developing' : assertStatus(body.status)
      const bodyType = body.bodyType === undefined ? 'none' : assertBodyType(body.bodyType)
      const folderId = body.folderId ?? null
      const moduleId = body.moduleId ?? null
      const branchId = await getActiveBranchId(project.id)

      await assertFolder(project.id, branchId, folderId)
      await assertModule(project.id, branchId, moduleId)

      const maxSort = await prisma.endpoint.aggregate({
        where: { projectId: project.id, branchId, folderId },
        _max: { sort: true },
      })

      const row = await prisma.endpoint.create({
        data: {
          projectId: project.id,
          branchId,
          folderId,
          moduleId,
          name,
          method,
          path,
          status,
          owner: body.owner ?? null,
          tags: JSON.stringify(body.tags ?? []),
          description: body.description ?? '',
          params: JSON.stringify(body.params ?? { query: [], path: [], header: [], cookie: [] }),
          disabledInherited: JSON.stringify(
            body.disabledInherited ?? { query: [], header: [], cookie: [] },
          ),
          bodyType,
          bodySchema: JSON.stringify(body.bodySchema ?? {}),
          responses: JSON.stringify(body.responses ?? []),
          examples: JSON.stringify(body.examples ?? {}),
          version: body.version ?? '1.0.0',
          sort: (maxSort._max.sort ?? -1) + 1,
        },
      })

      await logChange(project.id, 'endpoint', row.id, 'create', { name, method, path })
      reply.status(201)
      return mapEndpoint(row)
    },
  )

  app.patch<{ Params: { id: string }; Body: EndpointInput }>(
    '/endpoints/:id',
    async (request): Promise<Endpoint> => {
      const existing = await prisma.endpoint.findUnique({ where: { id: request.params.id } })
      if (!existing) throw notFound(`接口不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const data: {
        name?: string
        folderId?: string | null
        moduleId?: string | null
        method?: string
        path?: string
        status?: string
        owner?: string | null
        tags?: string
        description?: string
        params?: string
        disabledInherited?: string
        bodyType?: string
        bodySchema?: string
        responses?: string
        examples?: string
        version?: string
        sort?: number
      } = {}

      if (body.name !== undefined) data.name = requireText(body.name, '接口名称')
      if (body.path !== undefined) data.path = requireText(body.path, '接口路径')
      if (body.method !== undefined) data.method = assertMethod(body.method)
      if (body.status !== undefined) data.status = assertStatus(body.status)
      if (body.bodyType !== undefined) data.bodyType = assertBodyType(body.bodyType)
      if (body.folderId !== undefined) {
        await assertFolder(existing.projectId, existing.branchId, body.folderId)
        data.folderId = body.folderId
      }
      if (body.moduleId !== undefined) {
        await assertModule(existing.projectId, existing.branchId, body.moduleId)
        data.moduleId = body.moduleId
      }
      if (body.owner !== undefined) data.owner = body.owner
      if (body.description !== undefined) {
        if (typeof body.description !== 'string') throw badRequest('接口说明格式不正确')
        data.description = body.description
      }
      if (body.tags !== undefined) data.tags = JSON.stringify(arrayFrom<string>(body.tags) ?? [])
      if (body.params !== undefined) {
        if (typeof body.params !== 'object' || body.params === null) {
          throw badRequest('参数定义格式不正确')
        }
        data.params = JSON.stringify(body.params)
      }
      if (body.disabledInherited !== undefined) {
        if (typeof body.disabledInherited !== 'object' || body.disabledInherited === null) {
          throw badRequest('禁用继承参数格式不正确')
        }
        data.disabledInherited = JSON.stringify(body.disabledInherited)
      }
      if (body.bodySchema !== undefined) {
        if (typeof body.bodySchema !== 'object' || body.bodySchema === null) {
          throw badRequest('请求体结构格式不正确')
        }
        data.bodySchema = JSON.stringify(body.bodySchema)
      }
      if (body.responses !== undefined) {
        data.responses = JSON.stringify(arrayFrom<unknown>(body.responses) ?? [])
      }
      if (body.examples !== undefined) {
        if (typeof body.examples !== 'object' || body.examples === null) {
          throw badRequest('示例格式不正确')
        }
        data.examples = JSON.stringify(body.examples)
      }
      if (body.version !== undefined) data.version = requireText(body.version, '版本号')
      if (body.sort !== undefined) data.sort = body.sort

      const row = await prisma.endpoint.update({ where: { id: existing.id }, data })
      await logChange(existing.projectId, 'endpoint', row.id, 'update', {
        fields: Object.keys(data),
      })
      return mapEndpoint(row)
    },
  )

  app.delete<{ Params: { id: string } }>('/endpoints/:id', async (request) => {
    const existing = await prisma.endpoint.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound(`接口不存在: ${request.params.id}`)

    await prisma.endpoint.delete({ where: { id: existing.id } })
    await logChange(existing.projectId, 'endpoint', existing.id, 'delete', {
      name: existing.name,
      method: existing.method,
      path: existing.path,
    })
    return { ok: true }
  })
}
