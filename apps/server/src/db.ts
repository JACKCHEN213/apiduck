import { PrismaClient } from '@prisma/client'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** 存储介质：默认 mysql，可通过环境变量 DB_PROVIDER=sqlite 切换 */
export const dbProvider = process.env.DB_PROVIDER === 'sqlite' ? 'sqlite' : 'mysql'

function createClient(): PrismaClient {
  if (dbProvider === 'mysql') return new PrismaClient()

  const databaseFile = path.join(serverRoot, 'prisma/dev.db')
  const clientEntry = path.join(serverRoot, 'prisma/sqlite/generated-client/index.js')
  try {
    const sqliteModule = createRequire(import.meta.url)(clientEntry) as {
      PrismaClient: new (options: { datasourceUrl: string }) => PrismaClient
    }
    return new sqliteModule.PrismaClient({ datasourceUrl: `file:${databaseFile}` })
  } catch {
    throw new Error(
      'SQLite 客户端未生成，请执行 pnpm db:generate（或 pnpm --filter @apiduck/server prisma:generate:sqlite）',
    )
  }
}

export const prisma = globalForPrisma.prisma ?? createClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}
