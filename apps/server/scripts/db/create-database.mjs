/**
 * 创建 MySQL 数据库（字符集 utf8mb4 / 排序规则 utf8mb4_0900_ai_ci）。
 *
 * 用法：pnpm db:mysql:create
 * 连接信息取自 apps/server/.env 的 DATABASE_URL。
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import mysql from 'mysql2/promise'

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** 优先读环境变量，其次读 apps/server/.env */
function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  const envPath = path.join(serverRoot, '.env')
  const text = readFileSync(envPath, 'utf8')
  const match = text.match(/^DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/m)
  if (!match) throw new Error(`未在 ${envPath} 中找到 DATABASE_URL`)
  return match[1].trim()
}

const databaseUrl = loadDatabaseUrl()
const parsed = new URL(databaseUrl)
if (parsed.protocol !== 'mysql:') {
  throw new Error(`DATABASE_URL 不是 mysql 连接串：${databaseUrl}`)
}

const database = decodeURIComponent(parsed.pathname.replace(/^\//, '')) || 'apiduck'

const connection = await mysql.createConnection({
  host: parsed.hostname,
  port: parsed.port ? Number(parsed.port) : 3306,
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
})

try {
  const [[versionRow]] = await connection.query('SELECT VERSION() AS version')
  console.log(`[db] 已连接 MySQL ${versionRow.version}，准备创建数据库 ${database}`)

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` DEFAULT CHARACTER SET utf8mb4 DEFAULT COLLATE utf8mb4_0900_ai_ci`,
    )
  } catch (cause) {
    if (cause && cause.errno === 1273) {
      throw new Error(
        `当前 MySQL 不支持排序规则 utf8mb4_0900_ai_ci（需 8.0+）：${cause.sqlMessage ?? cause.message}`,
      )
    }
    throw cause
  }

  const [[row]] = await connection.query(
    `SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
       FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?`,
    [database],
  )
  console.log(`[db] ${database} 就绪：charset=${row.charset}, collation=${row.collation}`)
} finally {
  await connection.end()
}
