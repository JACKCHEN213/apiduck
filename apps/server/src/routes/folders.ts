import type { EndpointParams, FolderInfo, ParamDef } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import { prisma } from '../db.js'
import { mapFolder } from '../mappers.js'
import { getActiveBranchId } from '../services/branches.js'
import { purgeFolderSubtree } from '../services/purge.js'
import { logChange } from '../utils/changelog.js'
import { badRequest, notFound, requireText } from '../utils/errors.js'

interface FolderBody {
  name?: string
  parentId?: string | null
  params?: unknown
}

/** 目录级公共参数：query/header/cookie 会合并到子接口请求 */
function normalizeParams(value: unknown): EndpointParams {
  if (value === undefined) return { query: [], path: [], header: [], cookie: [] }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw badRequest('公共参数格式不正确')
  }
  const source = value as Record<string, unknown>
  const pick = (key: keyof EndpointParams): ParamDef[] => {
    const list = source[key]
    if (list === undefined) return []
    if (!Array.isArray(list)) throw badRequest(`公共参数 ${key} 应为数组`)
    return list as ParamDef[]
  }
  return { query: pick('query'), path: pick('path'), header: pick('header'), cookie: pick('cookie') }
}

async function ensureProject(projectId: string): Promise<void> {
  const project = await prisma.project.findUnique({ where: { id: projectId } })
  if (!project) throw notFound(`项目不存在: ${projectId}`)
}

/** 校验父目录合法：同项目、同分支、存在、且不能形成环。 */
async function assertParent(
  projectId: string,
  branchId: string | null,
  parentId: string | null,
  selfId?: string,
): Promise<void> {
  if (!parentId) return

  const parent = await prisma.folder.findUnique({ where: { id: parentId } })
  if (!parent || parent.projectId !== projectId || parent.branchId !== branchId) {
    throw badRequest(`父目录不存在或不属于当前分支: ${parentId}`)
  }

  if (!selfId) return
  if (parentId === selfId) throw badRequest('不能把目录移动到自身之下')

  let cursor: string | null = parent.parentId
  while (cursor) {
    if (cursor === selfId) throw badRequest('不能把目录移动到自己的子目录下')
    const next: { parentId: string | null } | null = await prisma.folder.findUnique({
      where: { id: cursor },
      select: { parentId: true },
    })
    cursor = next?.parentId ?? null
  }
}

async function nextSort(
  projectId: string,
  branchId: string,
  parentId: string | null,
): Promise<number> {
  const max = await prisma.folder.aggregate({
    where: { projectId, branchId, parentId },
    _max: { sort: true },
  })
  return (max._max.sort ?? -1) + 1
}

export const folderRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Params: { id: string }; Body: FolderBody }>(
    '/projects/:id/folders',
    async (request, reply): Promise<FolderInfo> => {
      await ensureProject(request.params.id)
      const branchId = await getActiveBranchId(request.params.id)
      const name = requireText(request.body?.name, '目录名称')
      const parentId =
        request.body?.parentId === undefined || request.body.parentId === null
          ? null
          : request.body.parentId

      await assertParent(request.params.id, branchId, parentId)

      const row = await prisma.folder.create({
        data: {
          projectId: request.params.id,
          branchId,
          parentId,
          name,
          params: JSON.stringify(normalizeParams(request.body?.params)),
          sort: await nextSort(request.params.id, branchId, parentId),
        },
      })

      await logChange(request.params.id, 'folder', row.id, 'create', { name, parentId })
      reply.status(201)
      return mapFolder(row)
    },
  )

  app.patch<{ Params: { id: string }; Body: FolderBody }>(
    '/folders/:id',
    async (request): Promise<FolderInfo> => {
      const existing = await prisma.folder.findUnique({ where: { id: request.params.id } })
      if (!existing) throw notFound(`目录不存在: ${request.params.id}`)

      const data: { name?: string; parentId?: string | null; params?: string; sort?: number } = {}
      if (request.body?.name !== undefined) {
        data.name = requireText(request.body.name, '目录名称')
      }
      if (request.body?.params !== undefined) {
        data.params = JSON.stringify(normalizeParams(request.body.params))
      }
      if (request.body?.parentId !== undefined) {
        const parentId = request.body.parentId
        await assertParent(existing.projectId, existing.branchId, parentId, existing.id)
        if (parentId !== existing.parentId) {
          data.parentId = parentId
          data.sort = await nextSort(
            existing.projectId,
            existing.branchId ?? (await getActiveBranchId(existing.projectId)),
            parentId,
          )
        }
      }

      const row = await prisma.folder.update({ where: { id: existing.id }, data })
      await logChange(existing.projectId, 'folder', row.id, 'update', data)
      return mapFolder(row)
    },
  )

  app.delete<{ Params: { id: string } }>('/folders/:id', async (request) => {
    const existing = await prisma.folder.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound(`目录不存在: ${request.params.id}`)

    // 收集整棵子树（含自身）：删除目录时其下所有接口与子目录一并删除
    const all = await prisma.folder.findMany({
      where: { projectId: existing.projectId, branchId: existing.branchId },
      select: { id: true, parentId: true },
    })
    const childrenOf = new Map<string, string[]>()
    for (const folder of all) {
      if (!folder.parentId) continue
      const list = childrenOf.get(folder.parentId)
      if (list) list.push(folder.id)
      else childrenOf.set(folder.parentId, [folder.id])
    }
    const subtree: string[] = []
    const queue = [existing.id]
    while (queue.length > 0) {
      const id = queue.shift() as string
      subtree.push(id)
      const children = childrenOf.get(id)
      if (children) queue.push(...children)
    }

    // 先删接口、再删目录；不依赖数据库级联，避免深层目录触发 MySQL 表数量上限（error 6575）
    const removed = await purgeFolderSubtree(subtree)

    await logChange(existing.projectId, 'folder', existing.id, 'delete', {
      name: existing.name,
      folders: removed.folders,
      endpoints: removed.endpoints,
    })
    return { ok: true, folders: removed.folders, endpoints: removed.endpoints }
  })
}
