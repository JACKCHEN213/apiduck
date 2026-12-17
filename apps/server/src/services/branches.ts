/** 分支服务：默认分支维护、深拷贝新建、差异对比与勾选合并。 */

import type {
  BranchDiff,
  BranchDiffItem,
  BranchDiffKind,
  BranchDiffSection,
  BranchInfo,
  BranchMergeItem,
  BranchMergeResult,
} from '@apiduck/shared'
import type {
  DataModel as PrismaDataModel,
  Endpoint as PrismaEndpoint,
  Folder as PrismaFolder,
  Module as PrismaModule,
} from '@prisma/client'
import { prisma } from '../db.js'
import { mapBranch } from '../mappers.js'
import { purgeBranchData } from './purge.js'
import { logChange } from '../utils/changelog.js'
import { badRequest, conflict, notFound } from '../utils/errors.js'

export const MAIN_BRANCH_NAME = 'main'

const BRANCH_NAME_PATTERN = /^[A-Za-z0-9\u4e00-\u9fa5][\w\u4e00-\u9fa5./-]{0,39}$/

const branchInclude = {
  _count: { select: { endpoints: true, dataModels: true } },
} as const

export function normalizeBranchName(value: unknown): string {
  if (typeof value !== 'string') throw badRequest('分支名称格式不正确')
  const name = value.trim()
  if (!BRANCH_NAME_PATTERN.test(name)) {
    throw badRequest('分支名需以字母/数字/中文开头，可含 . _ / - ，不超过 40 个字符')
  }
  return name
}

export async function listBranches(projectId: string): Promise<BranchInfo[]> {
  const rows = await prisma.branch.findMany({
    where: { projectId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    include: branchInclude,
  })
  return rows.map(mapBranch)
}

async function getBranchRow(projectId: string, branchId: string) {
  const row = await prisma.branch.findFirst({
    where: { id: branchId, projectId },
    include: branchInclude,
  })
  if (!row) throw notFound(`分支不存在: ${branchId}`)
  return row
}

export async function getBranchOrThrow(projectId: string, branchId: string): Promise<BranchInfo> {
  return mapBranch(await getBranchRow(projectId, branchId))
}

/** 确保项目存在默认分支 main，并把无分支归属的历史数据挂到 main */
export async function ensureDefaultBranch(projectId: string): Promise<string> {
  const existing = await prisma.branch.findFirst({
    where: { projectId, name: MAIN_BRANCH_NAME },
    select: { id: true },
  })
  const branch =
    existing ??
    (await prisma.branch.create({
      data: { projectId, name: MAIN_BRANCH_NAME, isDefault: true },
      select: { id: true },
    }))

  await prisma.project.updateMany({
    where: { id: projectId, activeBranchId: null },
    data: { activeBranchId: branch.id },
  })

  const where = { projectId, branchId: null }
  await prisma.module.updateMany({ where, data: { branchId: branch.id } })
  await prisma.folder.updateMany({ where, data: { branchId: branch.id } })
  await prisma.endpoint.updateMany({ where, data: { branchId: branch.id } })
  await prisma.dataModel.updateMany({ where, data: { branchId: branch.id } })

  return branch.id
}

export async function getActiveBranchId(projectId: string): Promise<string> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, activeBranchId: true },
  })
  if (!project) throw notFound(`项目不存在: ${projectId}`)

  if (project.activeBranchId) {
    const branch = await prisma.branch.findUnique({
      where: { id: project.activeBranchId },
      select: { id: true },
    })
    if (branch) return branch.id
  }
  return ensureDefaultBranch(projectId)
}

// ============ 分支内容快照 ============

interface Snapshot {
  modules: PrismaModule[]
  folders: PrismaFolder[]
  endpoints: PrismaEndpoint[]
  models: PrismaDataModel[]
  folderPathById: Map<string, string>
  moduleNameById: Map<string, string>
}

async function loadSnapshot(branchId: string): Promise<Snapshot> {
  const [modules, folders, endpoints, models] = await Promise.all([
    prisma.module.findMany({ where: { branchId }, orderBy: [{ sort: 'asc' }] }),
    prisma.folder.findMany({ where: { branchId }, orderBy: [{ sort: 'asc' }, { name: 'asc' }] }),
    prisma.endpoint.findMany({ where: { branchId }, orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] }),
    prisma.dataModel.findMany({ where: { branchId }, orderBy: [{ name: 'asc' }] }),
  ])

  return {
    modules,
    folders,
    endpoints,
    models,
    folderPathById: buildFolderPaths(folders),
    moduleNameById: new Map(modules.map((row) => [row.id, row.name])),
  }
}

function buildFolderPaths(folders: PrismaFolder[]): Map<string, string> {
  const byId = new Map(folders.map((row) => [row.id, row]))
  const paths = new Map<string, string>()

  const resolve = (id: string, seen: Set<string>): string => {
    const cached = paths.get(id)
    if (cached !== undefined) return cached
    const folder = byId.get(id)
    if (!folder || seen.has(id)) return ''
    seen.add(id)
    const parentPath = folder.parentId ? resolve(folder.parentId, seen) : ''
    const path = parentPath ? `${parentPath}/${folder.name}` : folder.name
    paths.set(id, path)
    return path
  }

  for (const folder of folders) resolve(folder.id, new Set())
  return paths
}

function folderDepth(folders: PrismaFolder[], target: PrismaFolder): number {
  const byId = new Map(folders.map((row) => [row.id, row]))
  let depth = 0
  let cursor = target.parentId
  const seen = new Set<string>([target.id])
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    depth += 1
    cursor = byId.get(cursor)?.parentId ?? null
  }
  return depth
}

function sortByDepth(folders: PrismaFolder[], direction: 'asc' | 'desc'): PrismaFolder[] {
  return [...folders].sort((a, b) => {
    const diff = folderDepth(folders, a) - folderDepth(folders, b)
    return direction === 'asc' ? diff : -diff
  })
}

/** 统一路径写法，:id 与 {id} 视为同一路径 */
export function normalizeEndpointPath(path: string): string {
  const withColon = path.replace(/\{([^}/]+)\}/g, ':$1')
  const trimmed = withColon.replace(/\/+$/, '')
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
}

function endpointKey(endpoint: { method: string; path: string }): string {
  return `${endpoint.method.toUpperCase()} ${normalizeEndpointPath(endpoint.path)}`
}

function endpointItem(endpoint: PrismaEndpoint, folderPathById: Map<string, string>): BranchDiffItem {
  return {
    kind: 'endpoint',
    key: endpointKey(endpoint),
    name: endpoint.name,
    method: endpoint.method as BranchDiffItem['method'],
    path: endpoint.path,
    detail: endpoint.folderId ? folderPathById.get(endpoint.folderId) : undefined,
  }
}

// ============ 差异对比 ============

function sectionOf(added: BranchDiffItem[], modified: BranchDiffItem[], removed: BranchDiffItem[]) {
  return { added, modified, removed }
}

const ENDPOINT_FIELD_LABELS: Array<[keyof PrismaEndpoint, string]> = [
  ['name', '名称'],
  ['status', '状态'],
  ['owner', '负责人'],
  ['tags', '标签'],
  ['description', '说明'],
  ['params', '参数'],
  ['bodyType', '请求体类型'],
  ['bodySchema', '请求体结构'],
  ['responses', '响应'],
  ['examples', '示例'],
  ['version', '版本'],
]

function changedEndpointFields(source: PrismaEndpoint, target: PrismaEndpoint): string[] {
  const fields: string[] = []
  for (const [field, label] of ENDPOINT_FIELD_LABELS) {
    if (String(source[field] ?? '') !== String(target[field] ?? '')) fields.push(label)
  }
  return fields
}

export async function compareBranches(
  projectId: string,
  sourceBranchId: string,
  targetBranchId: string,
): Promise<BranchDiff> {
  if (sourceBranchId === targetBranchId) throw badRequest('请选择两个不同的分支进行对比')

  const [sourceInfo, targetInfo] = await Promise.all([
    getBranchOrThrow(projectId, sourceBranchId),
    getBranchOrThrow(projectId, targetBranchId),
  ])
  const [source, target] = await Promise.all([
    loadSnapshot(sourceBranchId),
    loadSnapshot(targetBranchId),
  ])

  // 模块
  const sourceModules = new Map(source.modules.map((row) => [row.name, row] as const))
  const targetModules = new Map(target.modules.map((row) => [row.name, row] as const))
  const moduleSection = sectionOf([], [], [])
  for (const [name, row] of sourceModules) {
    const other = targetModules.get(name)
    const item: BranchDiffItem = {
      kind: 'module',
      key: name,
      name,
      detail: row.baseUrl ?? undefined,
    }
    if (!other) {
      moduleSection.added.push(item)
      continue
    }
    const changed: string[] = []
    if ((row.baseUrl ?? '') !== (other.baseUrl ?? '')) changed.push('Base URL')
    if (changed.length > 0) moduleSection.modified.push({ ...item, changedFields: changed })
  }
  for (const [name, row] of targetModules) {
    if (!sourceModules.has(name)) {
      moduleSection.removed.push({
        kind: 'module',
        key: name,
        name,
        detail: row.baseUrl ?? undefined,
      })
    }
  }

  // 模型
  const sourceModels = new Map(source.models.map((row) => [row.name, row] as const))
  const targetModels = new Map(target.models.map((row) => [row.name, row] as const))
  const modelSection = sectionOf([], [], [])
  for (const [name, row] of sourceModels) {
    const other = targetModels.get(name)
    const item: BranchDiffItem = { kind: 'model', key: name, name, detail: row.description }
    if (!other) {
      modelSection.added.push(item)
      continue
    }
    const changed: string[] = []
    if ((row.description ?? '') !== (other.description ?? '')) changed.push('描述')
    if (row.schema !== other.schema) changed.push('字段结构')
    if (changed.length > 0) modelSection.modified.push({ ...item, changedFields: changed })
  }
  for (const [name, row] of targetModels) {
    if (!sourceModels.has(name)) {
      modelSection.removed.push({ kind: 'model', key: name, name, detail: row.description })
    }
  }

  // 目录
  const sourceFolders = new Map(
    source.folders.map((row) => [source.folderPathById.get(row.id) ?? row.name, row] as const),
  )
  const targetFolders = new Map(
    target.folders.map((row) => [target.folderPathById.get(row.id) ?? row.name, row] as const),
  )
  const folderSection = sectionOf([], [], [])
  for (const [path, row] of sourceFolders) {
    const other = targetFolders.get(path)
    const item: BranchDiffItem = { kind: 'folder', key: path, name: row.name, detail: path }
    if (!other) {
      folderSection.added.push(item)
      continue
    }
    if (row.params !== other.params) {
      folderSection.modified.push({ ...item, changedFields: ['公共参数'] })
    }
  }
  for (const [path, row] of targetFolders) {
    if (!sourceFolders.has(path)) {
      folderSection.removed.push({ kind: 'folder', key: path, name: row.name, detail: path })
    }
  }

  // 接口
  const sourceEndpoints = new Map(source.endpoints.map((row) => [endpointKey(row), row] as const))
  const targetEndpoints = new Map(target.endpoints.map((row) => [endpointKey(row), row] as const))
  const endpointSection = sectionOf([], [], [])
  for (const [key, row] of sourceEndpoints) {
    const other = targetEndpoints.get(key)
    const item = endpointItem(row, source.folderPathById)
    if (!other) {
      endpointSection.added.push(item)
      continue
    }
    const changed = changedEndpointFields(row, other)
    const sourceFolderPath = row.folderId ? source.folderPathById.get(row.folderId) ?? '' : ''
    const targetFolderPath = other.folderId ? target.folderPathById.get(other.folderId) ?? '' : ''
    if (sourceFolderPath !== targetFolderPath) changed.push('所属目录')
    if (changed.length > 0) endpointSection.modified.push({ ...item, changedFields: changed })
  }
  for (const [key, row] of targetEndpoints) {
    if (!sourceEndpoints.has(key)) {
      endpointSection.removed.push(endpointItem(row, target.folderPathById))
    }
  }

  const sortSection = (section: BranchDiffSection) => {
    for (const list of [section.added, section.modified, section.removed]) {
      list.sort((a, b) => a.key.localeCompare(b.key, 'zh-CN'))
    }
  }
  for (const section of [moduleSection, modelSection, folderSection, endpointSection]) {
    sortSection(section)
  }

  return {
    source: sourceInfo,
    target: targetInfo,
    modules: moduleSection,
    folders: folderSection,
    endpoints: endpointSection,
    models: modelSection,
  }
}

// ============ 合并 ============

interface MergeContext {
  projectId: string
  targetBranchId: string
  source: Snapshot
  target: Snapshot
  moduleIdByName: Map<string, string>
  folderIdByPath: Map<string, string>
  targetFolderPaths: Map<string, string>
}

function emptySectionCount(): BranchMergeResult {
  return { applied: 0, modules: 0, folders: 0, endpoints: 0, models: 0 }
}

function pickItems(items: BranchMergeItem[], kind: BranchDiffKind): BranchMergeItem[] {
  return items.filter((item) => item && item.kind === kind)
}

function assertAction(action: unknown): 'add' | 'update' | 'remove' {
  if (action === 'add' || action === 'update' || action === 'remove') return action
  throw badRequest('合并项 action 不合法')
}

function assertKey(key: unknown): string {
  if (typeof key !== 'string' || !key.trim()) throw badRequest('合并项 key 不合法')
  return key.trim()
}

async function applyModuleItem(
  context: MergeContext,
  item: BranchMergeItem,
  result: BranchMergeResult,
): Promise<void> {
  const key = assertKey(item.key)
  const action = assertAction(item.action)
  const source = context.source.modules.find((row) => row.name === key)
  const target = context.target.modules.find((row) => row.name === key)

  if (action === 'remove') {
    if (!target) return
    await prisma.module.delete({ where: { id: target.id } })
    context.moduleIdByName.delete(key)
    result.modules += 1
    return
  }
  if (!source) throw badRequest(`源分支不存在模块: ${key}`)

  if (action === 'add') {
    if (target) return
    const row = await prisma.module.create({
      data: {
        projectId: context.projectId,
        branchId: context.targetBranchId,
        name: source.name,
        baseUrl: source.baseUrl,
        sort: source.sort,
      },
    })
    context.moduleIdByName.set(row.name, row.id)
    result.modules += 1
    return
  }

  if (!target) return
  await prisma.module.update({
    where: { id: target.id },
    data: { baseUrl: source.baseUrl, sort: source.sort },
  })
  result.modules += 1
}

async function applyModelItem(
  context: MergeContext,
  item: BranchMergeItem,
  result: BranchMergeResult,
): Promise<void> {
  const key = assertKey(item.key)
  const action = assertAction(item.action)
  const source = context.source.models.find((row) => row.name === key)
  const target = context.target.models.find((row) => row.name === key)

  if (action === 'remove') {
    if (!target) return
    await prisma.dataModel.delete({ where: { id: target.id } })
    result.models += 1
    return
  }
  if (!source) throw badRequest(`源分支不存在模型: ${key}`)

  if (action === 'add') {
    if (target) return
    await prisma.dataModel.create({
      data: {
        projectId: context.projectId,
        branchId: context.targetBranchId,
        name: source.name,
        description: source.description,
        schema: source.schema,
      },
    })
    result.models += 1
    return
  }

  if (!target) return
  await prisma.dataModel.update({
    where: { id: target.id },
    data: { description: source.description, schema: source.schema },
  })
  result.models += 1
}

/** 按路径补齐目标分支缺失的目录层级，返回目标分支中的目录 id */
async function ensureTargetFolder(context: MergeContext, path: string): Promise<string | null> {
  if (!path) return null
  const cached = context.folderIdByPath.get(path)
  if (cached) return cached

  const segments = path.split('/')
  let parentId: string | null = null
  let current = ''
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment
    const existing = context.folderIdByPath.get(current)
    if (existing) {
      parentId = existing
      continue
    }
    const sourceFolder = context.source.folders.find(
      (folder) => (context.source.folderPathById.get(folder.id) ?? '') === current,
    )
    const created: { id: string } = await prisma.folder.create({
      data: {
        projectId: context.projectId,
        branchId: context.targetBranchId,
        parentId,
        name: segment,
        params: sourceFolder?.params ?? '{}',
        sort: sourceFolder?.sort ?? 0,
      },
    })
    context.folderIdByPath.set(current, created.id)
    context.targetFolderPaths.set(created.id, current)
    parentId = created.id
  }
  return parentId
}

async function applyFolderItem(
  context: MergeContext,
  item: BranchMergeItem,
  result: BranchMergeResult,
): Promise<void> {
  const key = assertKey(item.key)
  const action = assertAction(item.action)

  if (action === 'remove') {
    const targetId = context.folderIdByPath.get(key)
    if (!targetId) return
    // 已被父目录级联删除时忽略
    const exists = await prisma.folder.findUnique({ where: { id: targetId }, select: { id: true } })
    if (exists) await prisma.folder.delete({ where: { id: targetId } })
    result.folders += 1
    return
  }

  const sourceFolder = context.source.folders.find(
    (row) => (context.source.folderPathById.get(row.id) ?? '') === key,
  )
  if (!sourceFolder) throw badRequest(`源分支不存在目录: ${key}`)

  const existingId = context.folderIdByPath.get(key)
  if (action === 'add') {
    if (existingId) return
    await ensureTargetFolder(context, key)
    result.folders += 1
    return
  }

  if (!existingId) return
  await prisma.folder.update({
    where: { id: existingId },
    data: { params: sourceFolder.params, sort: sourceFolder.sort },
  })
  result.folders += 1
}

async function applyEndpointItem(
  context: MergeContext,
  item: BranchMergeItem,
  result: BranchMergeResult,
): Promise<void> {
  const key = assertKey(item.key)
  const action = assertAction(item.action)
  const source = context.source.endpoints.find((row) => endpointKey(row) === key)
  const target = context.target.endpoints.find((row) => endpointKey(row) === key)

  if (action === 'remove') {
    if (!target) return
    await prisma.endpoint.delete({ where: { id: target.id } })
    result.endpoints += 1
    return
  }
  if (!source) throw badRequest(`源分支不存在接口: ${key}`)

  const folderPath = source.folderId ? context.source.folderPathById.get(source.folderId) ?? '' : ''
  const folderId = await ensureTargetFolder(context, folderPath)
  const moduleName = source.moduleId ? context.source.moduleNameById.get(source.moduleId) : undefined
  const moduleId = moduleName ? context.moduleIdByName.get(moduleName) ?? null : null

  const data = {
    folderId,
    moduleId,
    name: source.name,
    method: source.method,
    path: source.path,
    status: source.status,
    owner: source.owner,
    tags: source.tags,
    description: source.description,
    params: source.params,
    bodyType: source.bodyType,
    bodySchema: source.bodySchema,
    responses: source.responses,
    examples: source.examples,
    version: source.version,
    sort: source.sort,
  }

  if (action === 'add') {
    if (target) return
    await prisma.endpoint.create({
      data: { projectId: context.projectId, branchId: context.targetBranchId, ...data },
    })
    result.endpoints += 1
    return
  }

  if (!target) return
  await prisma.endpoint.update({ where: { id: target.id }, data })
  result.endpoints += 1
}

export async function mergeBranch(
  projectId: string,
  sourceBranchId: string,
  targetBranchId: string,
  items: BranchMergeItem[],
): Promise<BranchMergeResult> {
  if (sourceBranchId === targetBranchId) throw badRequest('不能合并到同一个分支')
  if (!Array.isArray(items) || items.length === 0) throw badRequest('请选择需要合并的差异项')

  await Promise.all([
    getBranchOrThrow(projectId, sourceBranchId),
    getBranchOrThrow(projectId, targetBranchId),
  ])

  const [source, target] = await Promise.all([
    loadSnapshot(sourceBranchId),
    loadSnapshot(targetBranchId),
  ])

  const context: MergeContext = {
    projectId,
    targetBranchId,
    source,
    target,
    moduleIdByName: new Map(target.modules.map((row) => [row.name, row.id])),
    folderIdByPath: new Map(
      target.folders.map((row) => [target.folderPathById.get(row.id) ?? row.name, row.id]),
    ),
    targetFolderPaths: target.folderPathById,
  }

  const result = emptySectionCount()

  for (const item of pickItems(items, 'module')) await applyModuleItem(context, item, result)
  for (const item of pickItems(items, 'model')) await applyModelItem(context, item, result)

  // 目录：新增按层级由浅到深，删除由深到浅
  const folderItems = pickItems(items, 'folder')
  const folderAdds = folderItems.filter((item) => item.action !== 'remove')
  const folderRemoves = folderItems.filter((item) => item.action === 'remove')
  for (const item of folderAdds) await applyFolderItem(context, item, result)
  for (const item of folderRemoves) await applyFolderItem(context, item, result)

  for (const item of pickItems(items, 'endpoint')) await applyEndpointItem(context, item, result)

  result.applied =
    result.modules + result.folders + result.endpoints + result.models

  await logChange(projectId, 'branch', targetBranchId, 'merge', {
    sourceBranchId,
    applied: result.applied,
    modules: result.modules,
    folders: result.folders,
    endpoints: result.endpoints,
    models: result.models,
  })

  return result
}

// ============ 新建 / 切换 / 删除 ============

function orderFoldersByDepth(folders: PrismaFolder[]): PrismaFolder[] {
  return sortByDepth(folders, 'asc')
}

export async function createBranch(
  projectId: string,
  name: unknown,
  sourceBranchId?: string,
): Promise<BranchInfo> {
  const branchName = normalizeBranchName(name)
  const taken = await prisma.branch.findFirst({
    where: { projectId, name: branchName },
    select: { id: true },
  })
  if (taken) throw conflict(`分支已存在: ${branchName}`)

  const sourceId = sourceBranchId ?? (await getActiveBranchId(projectId))
  await getBranchOrThrow(projectId, sourceId)
  const source = await loadSnapshot(sourceId)

  const branch = await prisma.branch.create({
    data: { projectId, name: branchName },
    select: { id: true },
  })

  const moduleIds = new Map<string, string>()
  for (const sourceModule of source.modules) {
    const row = await prisma.module.create({
      data: {
        projectId,
        branchId: branch.id,
        name: sourceModule.name,
        baseUrl: sourceModule.baseUrl,
        sort: sourceModule.sort,
      },
    })
    moduleIds.set(sourceModule.id, row.id)
  }

  const folderIds = new Map<string, string>()
  for (const sourceFolder of orderFoldersByDepth(source.folders)) {
    const row = await prisma.folder.create({
      data: {
        projectId,
        branchId: branch.id,
        parentId: sourceFolder.parentId ? folderIds.get(sourceFolder.parentId) ?? null : null,
        name: sourceFolder.name,
        params: sourceFolder.params,
        sort: sourceFolder.sort,
      },
    })
    folderIds.set(sourceFolder.id, row.id)
  }

  for (const sourceEndpoint of source.endpoints) {
    await prisma.endpoint.create({
      data: {
        projectId,
        branchId: branch.id,
        folderId: sourceEndpoint.folderId
          ? folderIds.get(sourceEndpoint.folderId) ?? null
          : null,
        moduleId: sourceEndpoint.moduleId
          ? moduleIds.get(sourceEndpoint.moduleId) ?? null
          : null,
        name: sourceEndpoint.name,
        method: sourceEndpoint.method,
        path: sourceEndpoint.path,
        status: sourceEndpoint.status,
        owner: sourceEndpoint.owner,
        tags: sourceEndpoint.tags,
        description: sourceEndpoint.description,
        params: sourceEndpoint.params,
        bodyType: sourceEndpoint.bodyType,
        bodySchema: sourceEndpoint.bodySchema,
        responses: sourceEndpoint.responses,
        examples: sourceEndpoint.examples,
        version: sourceEndpoint.version,
        sort: sourceEndpoint.sort,
      },
    })
  }

  for (const sourceModel of source.models) {
    await prisma.dataModel.create({
      data: {
        projectId,
        branchId: branch.id,
        name: sourceModel.name,
        description: sourceModel.description,
        schema: sourceModel.schema,
      },
    })
  }

  await logChange(projectId, 'branch', branch.id, 'create', {
    name: branchName,
    sourceBranchId: sourceId,
    endpoints: source.endpoints.length,
    models: source.models.length,
  })

  return getBranchOrThrow(projectId, branch.id)
}

export async function switchBranch(projectId: string, branchId: string): Promise<BranchInfo> {
  const branch = await getBranchOrThrow(projectId, branchId)
  await prisma.project.update({
    where: { id: projectId },
    data: { activeBranchId: branch.id },
  })
  await logChange(projectId, 'branch', branch.id, 'switch', { name: branch.name })
  return branch
}

export async function deleteBranch(projectId: string, branchId: string): Promise<{ ok: true }> {
  const branch = await getBranchOrThrow(projectId, branchId)
  if (branch.isDefault) throw badRequest('默认分支不可删除')
  const activeBranchId = await getActiveBranchId(projectId)
  if (activeBranchId === branch.id) throw badRequest('请先切换到其他分支再删除')

  // 显式按依赖顺序清理，避免数据库级联链超过 MySQL 的表数量上限（error 6575）
  await purgeBranchData(projectId, branch.id)
  await prisma.branch.delete({ where: { id: branch.id } })
  await logChange(projectId, 'branch', branch.id, 'delete', { name: branch.name })
  return { ok: true }
}
