import { buildApp } from './app.js'
import { config } from './config.js'
import { prisma } from './db.js'

async function main() {
  const app = await buildApp()

  try {
    await app.listen({ port: config.port, host: config.host })
  } catch (error) {
    app.log.error(error)
    process.exit(1)
  }

  const shutdown = async (signal: string) => {
    app.log.info(`收到 ${signal}，正在关闭服务`)
    await app.close()
    await prisma.$disconnect()
    process.exit(0)
  }

  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
}

void main()
