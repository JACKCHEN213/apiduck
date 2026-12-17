/**
 * 将 SQLite（apps/server/prisma/dev.db）中的存量数据迁移到 MySQL。
 *
 * 前置条件：
 *   1. 已执行 `pnpm db:mysql:create` 建库
 *   2. 已执行 `pnpm db:push` 在 MySQL 中建表
 *
 * 执行：pnpm --filter @apiduck/server db:mysql:migrate
 * 说明：按外键依赖顺序复制，保留原始 id 与时间戳；重复执行会跳过已存在的行。
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const require = createRequire(import.meta.url)

const sqliteEntry = path.join(serverRoot, 'prisma/sqlite/generated-client/index.js')
if (!existsSync(sqliteEntry)) {
  console.log('[migrate] 未找到 SQLite 客户端，先执行 prisma generate（sqlite schema）')
  const generated = spawnSync(
    process.execPath,
    [
      path.join(serverRoot, 'node_modules/prisma/build/index.js'),
      'generate',
      '--schema',
      'prisma/sqlite/schema.prisma',
    ],
    { cwd: serverRoot, stdio: 'inherit' },
  )
  if (generated.status !== 0) process.exit(generated.status ?? 1)
}

const { PrismaClient: SqliteClient } = require(sqliteEntry)
const { PrismaClient: MysqlClient } = require('@prisma/client')

const sqlite = new SqliteClient({
  datasourceUrl: `file:${path.join(serverRoot, 'prisma/dev.db')}`,
})
const mysql = new MysqlClient()

const BATCH_SIZE = 200

/** 分批写入，避免单条 SQL 过大；skipDuplicates 保证脚本可重复执行 */
async function copyRows(label, rows, write) {
  if (rows.length === 0) {
    console.log(`[migrate] ${label}: 0 行`)
    return
  }
  for (let index = 0; index < rows.length; index += BATCH_SIZE) {
    await write(rows.slice(index, index + BATCH_SIZE))
  }
  console.log(`[migrate] ${label}: ${rows.length} 行`)
}

/** 目录需要先父后子，按层级排序 */
function orderFolders(folders) {
  const byId = new Map(folders.map((row) => [row.id, row]))
  const depth = (folder) => {
    let level = 0
    let cursor = folder.parentId
    const seen = new Set([folder.id])
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor)
      level += 1
      cursor = byId.get(cursor)?.parentId ?? null
    }
    return level
  }
  return [...folders].sort((a, b) => depth(a) - depth(b))
}

async function main() {
  console.log('[migrate] 读取 SQLite 数据…')
  const [
    projects,
    branches,
    modules,
    folders,
    models,
    environments,
    globalVars,
    docSites,
    endpoints,
    testcases,
    mockExpectations,
    changeLogs,
  ] = await Promise.all([
    sqlite.project.findMany(),
    sqlite.branch.findMany(),
    sqlite.module.findMany(),
    sqlite.folder.findMany(),
    sqlite.dataModel.findMany(),
    sqlite.environment.findMany(),
    sqlite.globalVar.findMany(),
    sqlite.docSite.findMany(),
    sqlite.endpoint.findMany(),
    sqlite.testcase.findMany(),
    sqlite.mockExpectation.findMany(),
    sqlite.changeLog.findMany(),
  ])

  await copyRows('project', projects, (data) => mysql.project.createMany({ data, skipDuplicates: true }))
  await copyRows('branch', branches, (data) => mysql.branch.createMany({ data, skipDuplicates: true }))
  await copyRows('module', modules, (data) => mysql.module.createMany({ data, skipDuplicates: true }))
  await copyRows('dataModel', models, (data) =>
    mysql.dataModel.createMany({ data, skipDuplicates: true }),
  )
  await copyRows('environment', environments, (data) =>
    mysql.environment.createMany({ data, skipDuplicates: true }),
  )
  await copyRows('globalVar', globalVars, (data) =>
    mysql.globalVar.createMany({ data, skipDuplicates: true }),
  )
  await copyRows('docSite', docSites, (data) =>
    mysql.docSite.createMany({ data, skipDuplicates: true }),
  )
  await copyRows('folder', orderFolders(folders), (data) =>
    mysql.folder.createMany({ data, skipDuplicates: true }),
  )
  await copyRows('endpoint', endpoints, (data) =>
    mysql.endpoint.createMany({ data, skipDuplicates: true }),
  )
  await copyRows('testcase', testcases, (data) =>
    mysql.testcase.createMany({ data, skipDuplicates: true }),
  )
  await copyRows('mockExpectation', mockExpectations, (data) =>
    mysql.mockExpectation.createMany({ data, skipDuplicates: true }),
  )
  await copyRows('changeLog', changeLogs, (data) =>
    mysql.changeLog.createMany({ data, skipDuplicates: true }),
  )

  console.log('[migrate] 迁移完成')
}

try {
  await main()
} catch (cause) {
  console.error('[migrate] 迁移失败：', cause instanceof Error ? cause.message : cause)
  process.exitCode = 1
} finally {
  await sqlite.$disconnect()
  await mysql.$disconnect()
}
