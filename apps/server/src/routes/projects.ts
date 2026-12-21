import type { ProjectInput, ProjectSummary, ProjectWorkspace } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import { prisma } from '../db.js'
import {
  mapDataModelSummary,
  mapEnvironment,
  mapEndpointSummary,
  mapFolder,
  mapGlobalParam,
  mapGlobalVariable,
  mapModule,
} from '../mappers.js'
import { ensureDefaultBranch, getActiveBranchId, listBranches } from '../services/branches.js'
import { purgeProjectData } from '../services/purge.js'
import { logChange } from '../utils/changelog.js'
import { badRequest, notFound, requireText } from '../utils/errors.js'

const projectSelect = {
  id: true,
  name: true,
  description: true,
  activeBranchId: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { endpoints: true, dataModels: true } },
} as const

type ProjectRow = {
  id: string
  name: string
  description: string | null
  activeBranchId: string | null
  createdAt: Date
  updatedAt: Date
  _count: { endpoints: number; dataModels: number }
}

interface BranchCountGroup {
  projectId: string
  branchId: string | null
  _count: { _all: number }
}

function mapProject(
  row: ProjectRow,
  counts?: { endpointCount: number; modelCount: number },
): ProjectSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    endpointCount: counts?.endpointCount ?? row._count.endpoints,
    modelCount: counts?.modelCount ?? row._count.dataModels,
  }
}

/** 按当前激活分支统计接口/模型数，避免新建分支后计数翻倍 */
function countInBranch(
  groups: BranchCountGroup[],
  project: ProjectRow,
  defaultBranchId: string | undefined,
): number {
  const target = project.activeBranchId ?? defaultBranchId ?? null
  let total = 0
  for (const group of groups) {
    if (group.projectId !== project.id) continue
    if ((group.branchId ?? null) === target) total += group._count._all
  }
  return total
}

async function summariesOf(rows: ProjectRow[]): Promise<ProjectSummary[]> {
  if (rows.length === 0) return []
  const ids = rows.map((row) => row.id)
  const [defaultBranches, endpointGroups, modelGroups] = await Promise.all([
    prisma.branch.findMany({
      where: { projectId: { in: ids }, isDefault: true },
      select: { id: true, projectId: true },
    }),
    prisma.endpoint.groupBy({
      by: ['projectId', 'branchId'],
      where: { projectId: { in: ids } },
      _count: { _all: true },
    }),
    prisma.dataModel.groupBy({
      by: ['projectId', 'branchId'],
      where: { projectId: { in: ids } },
      _count: { _all: true },
    }),
  ])

  const defaultByProject = new Map(defaultBranches.map((row) => [row.projectId, row.id]))
  return rows.map((row) => {
    const defaultBranchId = defaultByProject.get(row.id)
    return mapProject(row, {
      endpointCount: countInBranch(endpointGroups, row, defaultBranchId),
      modelCount: countInBranch(modelGroups, row, defaultBranchId),
    })
  })
}

async function projectSummary(row: ProjectRow): Promise<ProjectSummary> {
  const [summary] = await summariesOf([row])
  return summary ?? mapProject(row)
}

async function getProjectOrThrow(id: string): Promise<ProjectRow> {
  const row = await prisma.project.findUnique({ where: { id }, select: projectSelect })
  if (!row) throw notFound(`项目不存在: ${id}`)
  return row
}

export const projectRoutes: FastifyPluginAsync = async (app) => {
  app.get('/projects', async (): Promise<ProjectSummary[]> => {
    const rows = await prisma.project.findMany({
      orderBy: { updatedAt: 'desc' },
      select: projectSelect,
    })

    return summariesOf(rows)
  })

  app.post<{ Body: ProjectInput }>('/projects', async (request, reply) => {
    const name = requireText(request.body?.name, '项目名称')
    const description =
      typeof request.body?.description === 'string' ? request.body.description.trim() : null

    const row = await prisma.project.create({
      data: { name, description: description || null },
      select: projectSelect,
    })

    await ensureDefaultBranch(row.id)
    await logChange(row.id, 'project', row.id, 'create', { name, description })
    reply.status(201)
    return projectSummary(row)
  })

  app.get<{ Params: { id: string } }>('/projects/:id', async (request): Promise<ProjectSummary> => {
    return projectSummary(await getProjectOrThrow(request.params.id))
  })

  app.patch<{ Params: { id: string }; Body: ProjectInput }>(
    '/projects/:id',
    async (request): Promise<ProjectSummary> => {
      const existing = await getProjectOrThrow(request.params.id)
      const data: { name?: string; description?: string | null } = {}

      if (request.body?.name !== undefined) {
        data.name = requireText(request.body.name, '项目名称')
      }
      if (request.body?.description !== undefined) {
        if (request.body.description === null) {
          data.description = null
        } else {
          if (typeof request.body.description !== 'string') {
            throw badRequest('项目描述格式不正确')
          }
          data.description = request.body.description.trim() || null
        }
      }

      const row = await prisma.project.update({
        where: { id: existing.id },
        data,
        select: projectSelect,
      })

      await logChange(existing.id, 'project', existing.id, 'update', data)
      return projectSummary(row)
    },
  )

  app.delete<{ Params: { id: string } }>('/projects/:id', async (request) => {
    await getProjectOrThrow(request.params.id)
    // 显式清理设计数据，避免深层目录触发 MySQL 级联表数量上限（error 6575）
    await purgeProjectData(request.params.id)
    await prisma.project.delete({ where: { id: request.params.id } })
    return { ok: true }
  })

  app.get<{ Params: { id: string } }>(
    '/projects/:id/workspace',
    async (request): Promise<ProjectWorkspace> => {
      const project = await getProjectOrThrow(request.params.id)
      const activeBranchId = await getActiveBranchId(project.id)
      const branchFilter = { projectId: project.id, branchId: activeBranchId }

      const [modules, folders, endpoints, models, environments, globalVars, globalParams, branches] =
        await Promise.all([
          prisma.module.findMany({
            where: branchFilter,
            orderBy: [{ sort: 'asc' }],
          }),
          prisma.folder.findMany({
            where: branchFilter,
            orderBy: [{ sort: 'asc' }, { name: 'asc' }],
          }),
          prisma.endpoint.findMany({
            where: branchFilter,
            orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
            select: {
              id: true,
              projectId: true,
              folderId: true,
              moduleId: true,
              name: true,
              method: true,
              path: true,
              status: true,
              owner: true,
              tags: true,
              version: true,
              sort: true,
              createdAt: true,
              updatedAt: true,
            },
          }),
          prisma.dataModel.findMany({
            where: branchFilter,
            orderBy: [{ updatedAt: 'desc' }],
            select: {
              id: true,
              projectId: true,
              name: true,
              description: true,
              updatedAt: true,
            },
          }),
          prisma.environment.findMany({
            where: { projectId: project.id },
            orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
          }),
          prisma.globalVar.findMany({
            where: { projectId: project.id },
            orderBy: [{ key: 'asc' }],
          }),
          prisma.globalParam.findMany({
            where: { projectId: project.id },
            orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
          }),
          listBranches(project.id),
        ])

      return {
        project: await projectSummary(project),
        branches,
        activeBranchId,
        modules: modules.map(mapModule),
        folders: folders.map(mapFolder),
        endpoints: endpoints.map(mapEndpointSummary),
        models: models.map(mapDataModelSummary),
        environments: environments.map(mapEnvironment),
        globalVariables: globalVars.map(mapGlobalVariable),
        globalParams: globalParams.map(mapGlobalParam),
      }
    },
  )
}
