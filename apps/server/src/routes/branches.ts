/** 分支管理：列表、新建（深拷贝）、切换、删除、对比与勾选合并。 */

import type { BranchDiff, BranchInfo, BranchMergeItem, BranchMergeResult } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import { prisma } from '../db.js'
import {
  compareBranches,
  createBranch,
  deleteBranch,
  getActiveBranchId,
  listBranches,
  mergeBranch,
  switchBranch,
} from '../services/branches.js'
import { badRequest, notFound } from '../utils/errors.js'

interface CreateBranchBody {
  name?: unknown
  sourceBranchId?: unknown
}

interface MergeBranchBody {
  sourceBranchId?: unknown
  targetBranchId?: unknown
  items?: unknown
}

interface CompareQuery {
  source?: string
  target?: string
}

async function assertProject(projectId: string): Promise<void> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  })
  if (!project) throw notFound(`项目不存在: ${projectId}`)
}

function requireId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw badRequest(`请提供${label}`)
  return value.trim()
}

export const branchRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { id: string } }>(
    '/projects/:id/branches',
    async (request): Promise<{ branches: BranchInfo[]; activeBranchId: string }> => {
      await assertProject(request.params.id)
      const [branches, activeBranchId] = await Promise.all([
        listBranches(request.params.id),
        getActiveBranchId(request.params.id),
      ])
      return { branches, activeBranchId }
    },
  )

  app.post<{ Params: { id: string }; Body: CreateBranchBody }>(
    '/projects/:id/branches',
    async (request, reply): Promise<BranchInfo> => {
      await assertProject(request.params.id)
      const body = request.body ?? {}
      const sourceBranchId =
        body.sourceBranchId === undefined || body.sourceBranchId === null
          ? undefined
          : requireId(body.sourceBranchId, '源分支')
      const branch = await createBranch(request.params.id, body.name, sourceBranchId)
      reply.status(201)
      return branch
    },
  )

  app.post<{ Params: { id: string; branchId: string } }>(
    '/projects/:id/branches/:branchId/switch',
    async (request): Promise<BranchInfo> => {
      await assertProject(request.params.id)
      return switchBranch(request.params.id, request.params.branchId)
    },
  )

  app.delete<{ Params: { id: string; branchId: string } }>(
    '/projects/:id/branches/:branchId',
    async (request): Promise<{ ok: true }> => {
      await assertProject(request.params.id)
      return deleteBranch(request.params.id, request.params.branchId)
    },
  )

  app.get<{ Params: { id: string }; Querystring: CompareQuery }>(
    '/projects/:id/branches/compare',
    async (request): Promise<BranchDiff> => {
      await assertProject(request.params.id)
      const source = requireId(request.query?.source, '源分支')
      const target =
        typeof request.query?.target === 'string' && request.query.target.trim()
          ? request.query.target.trim()
          : await getActiveBranchId(request.params.id)
      return compareBranches(request.params.id, source, target)
    },
  )

  app.post<{ Params: { id: string }; Body: MergeBranchBody }>(
    '/projects/:id/branches/merge',
    async (request): Promise<BranchMergeResult> => {
      await assertProject(request.params.id)
      const body = request.body ?? {}
      const sourceBranchId = requireId(body.sourceBranchId, '源分支')
      const targetBranchId = requireId(body.targetBranchId, '目标分支')
      if (!Array.isArray(body.items) || body.items.length === 0) {
        throw badRequest('请选择需要合并的差异项')
      }
      return mergeBranch(
        request.params.id,
        sourceBranchId,
        targetBranchId,
        body.items as BranchMergeItem[],
      )
    },
  )
}
