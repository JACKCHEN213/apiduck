import type { TreePosition } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import { prisma } from '../db.js'
import { getActiveBranchId } from '../services/branches.js'
import { logChange } from '../utils/changelog.js'
import { badRequest, notFound } from '../utils/errors.js'

interface ReorderBody {
  nodes?: TreePosition[]
}

export const treeRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Params: { id: string }; Body: ReorderBody }>(
    '/projects/:id/tree/reorder',
    async (request) => {
      const project = await prisma.project.findUnique({ where: { id: request.params.id } })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)

      const nodes = request.body?.nodes
      if (!Array.isArray(nodes)) throw badRequest('nodes 必须是数组')

      const branchId = await getActiveBranchId(project.id)
      const folders = await prisma.folder.findMany({ where: { projectId: project.id, branchId } })
      const folderIds = new Set(folders.map((item) => item.id))
      const endpoints = await prisma.endpoint.findMany({
        where: { projectId: project.id, branchId },
        select: { id: true },
      })
      const endpointIds = new Set(endpoints.map((item) => item.id))

      for (const node of nodes) {
        if (typeof node?.id !== 'string' || typeof node.sort !== 'number') {
          throw badRequest('节点格式不正确')
        }
        if (node.parentId && !folderIds.has(node.parentId)) {
          throw badRequest(`父目录不存在: ${node.parentId}`)
        }
        if (node.type === 'folder' && !folderIds.has(node.id)) {
          throw badRequest(`目录不存在: ${node.id}`)
        }
        if (node.type === 'endpoint' && !endpointIds.has(node.id)) {
          throw badRequest(`接口不存在: ${node.id}`)
        }
      }

      // 目录移动不能形成环
      const parentById = new Map(folders.map((item) => [item.id, item.parentId]))
      for (const node of nodes) {
        if (node.type !== 'folder') continue
        parentById.set(node.id, node.parentId)
        const seen = new Set<string>([node.id])
        let cursor = node.parentId
        while (cursor) {
          if (seen.has(cursor)) throw badRequest('目录层级不能形成环')
          seen.add(cursor)
          cursor = parentById.get(cursor) ?? null
        }
      }

      await prisma.$transaction(
        nodes.map((node) =>
          node.type === 'folder'
            ? prisma.folder.update({
                where: { id: node.id },
                data: { parentId: node.parentId, sort: node.sort },
              })
            : prisma.endpoint.update({
                where: { id: node.id },
                data: { folderId: node.parentId, sort: node.sort },
              }),
        ),
      )

      await logChange(project.id, 'tree', project.id, 'reorder', { count: nodes.length })
      return { ok: true }
    },
  )
}
