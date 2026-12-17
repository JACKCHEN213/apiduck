/**
 * 大范围删除的统一清理逻辑。
 *
 * MySQL 对一条语句触发的级联链有「最多 30 张表」的限制（error 6575），
 * 深层目录树 + 接口 + 用例 + Mock 期望再叠加分支 / 项目级联时会超限，
 * 因此这里不依赖外键级联，改为在应用层按依赖顺序显式删除。
 */

import type { Prisma } from '@prisma/client'
import { prisma } from '../db.js'

const CHUNK_SIZE = 500

function chunk<T>(list: T[], size = CHUNK_SIZE): T[][] {
  const result: T[][] = []
  for (let index = 0; index < list.length; index += size) {
    result.push(list.slice(index, index + size))
  }
  return result
}

interface EndpointScope {
  projectId?: string
  branchId?: string
  folderId?: { in: string[] }
}

interface FolderScope {
  projectId?: string
  branchId?: string
  id?: { in: string[] }
}

/** 删除满足条件的接口及其用例 / Mock 期望，返回删除的接口数 */
async function purgeEndpoints(tx: Prisma.TransactionClient, where: EndpointScope): Promise<number> {
  const rows = await tx.endpoint.findMany({ where, select: { id: true } })
  const ids = rows.map((row) => row.id)
  for (const part of chunk(ids)) {
    await tx.mockExpectation.deleteMany({ where: { endpointId: { in: part } } })
    await tx.testcase.deleteMany({ where: { endpointId: { in: part } } })
    await tx.endpoint.deleteMany({ where: { id: { in: part } } })
  }
  return ids.length
}

/** 删除目录：先切断父子引用再删除，避免自引用外键逐层级联放大涉及的表数量 */
async function purgeFolders(tx: Prisma.TransactionClient, where: FolderScope): Promise<number> {
  const rows = await tx.folder.findMany({ where, select: { id: true } })
  const ids = rows.map((row) => row.id)
  for (const part of chunk(ids)) {
    await tx.folder.updateMany({ where: { id: { in: part } }, data: { parentId: null } })
    await tx.folder.deleteMany({ where: { id: { in: part } } })
  }
  return ids.length
}

export interface PurgeResult {
  folders: number
  endpoints: number
  models: number
  modules: number
}

/** 删除某个分支下的全部设计数据（目录 / 接口 / 模型 / 模块） */
export async function purgeBranchData(
  projectId: string,
  branchId: string,
): Promise<PurgeResult> {
  return prisma.$transaction(
    async (tx) => {
      const endpoints = await purgeEndpoints(tx, { projectId, branchId })
      const folders = await purgeFolders(tx, { projectId, branchId })
      const models = await tx.dataModel.deleteMany({ where: { projectId, branchId } })
      const modules = await tx.module.deleteMany({ where: { projectId, branchId } })
      return { endpoints, folders, models: models.count, modules: modules.count }
    },
    { timeout: 120_000 },
  )
}

/** 删除目录子树（含其中的接口），folderIds 需包含自身与所有子目录 */
export async function purgeFolderSubtree(folderIds: string[]): Promise<PurgeResult> {
  if (folderIds.length === 0) return { folders: 0, endpoints: 0, models: 0, modules: 0 }

  return prisma.$transaction(
    async (tx) => {
      const endpoints = await purgeEndpoints(tx, { folderId: { in: folderIds } })
      const folders = await purgeFolders(tx, { id: { in: folderIds } })
      return { endpoints, folders, models: 0, modules: 0 }
    },
    { timeout: 120_000 },
  )
}

/** 删除项目下的全部设计数据（项目记录本身由调用方删除） */
export async function purgeProjectData(projectId: string): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      await purgeEndpoints(tx, { projectId })
      await purgeFolders(tx, { projectId })
      await tx.dataModel.deleteMany({ where: { projectId } })
      await tx.module.deleteMany({ where: { projectId } })
    },
    { timeout: 120_000 },
  )
}
