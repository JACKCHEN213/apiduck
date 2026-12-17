/**
 * 统一库表字符集/排序规则为 utf8mb4 / utf8mb4_0900_ai_ci。
 * prisma db push 默认生成 utf8mb4_unicode_ci，执行本脚本后即可统一。
 *
 * 用法：pnpm db:mysql:collation
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import mysql from 'mysql2/promise'

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  const text = readFileSync(path.join(serverRoot, '.env'), 'utf8')
  const match = text.match(/^DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/m)
  if (!match) throw new Error('未找到 DATABASE_URL')
  return match[1].trim()
}

const parsed = new URL(loadDatabaseUrl())
const database = decodeURIComponent(parsed.pathname.replace(/^\//, '')) || 'apiduck'

const connection = await mysql.createConnection({
  host: parsed.hostname,
  port: parsed.port ? Number(parsed.port) : 3306,
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database,
})

const CHARSET = 'utf8mb4'
const COLLATION = 'utf8mb4_0900_ai_ci'

try {
  // 字符集转换会触发外键列比较，先关闭外键检查，转换完成后恢复
  await connection.query('SET FOREIGN_KEY_CHECKS = 0')
  await connection.query(
    `ALTER DATABASE \`${database}\` DEFAULT CHARACTER SET ${CHARSET} COLLATE ${COLLATION}`,
  )

  const [rows] = await connection.query(
    `SELECT TABLE_NAME AS name, TABLE_COLLATION AS collation
       FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'`,
    [database],
  )

  for (const row of rows) {
    if (row.collation === COLLATION) continue
    await connection.query(
      `ALTER TABLE \`${row.name}\` CONVERT TO CHARACTER SET ${CHARSET} COLLATE ${COLLATION}`,
    )
    console.log(`[db] ${row.name}: ${row.collation ?? 'unknown'} -> ${COLLATION}`)
  }

  const [[check]] = await connection.query(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN TABLE_COLLATION = ? THEN 1 ELSE 0 END) AS matched
       FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'`,
    [COLLATION, database],
  )
  console.log(`[db] ${database}：${check.matched}/${check.total} 张表已使用 ${COLLATION}`)
} finally {
  await connection.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {})
  await connection.end()
}
