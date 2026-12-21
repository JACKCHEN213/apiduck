import cors from '@fastify/cors'
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify'
import { config } from './config.js'
import { branchRoutes } from './routes/branches.js'
import { docSiteRoutes } from './routes/docs.js'
import { endpointRoutes } from './routes/endpoints.js'
import { environmentRoutes } from './routes/environments.js'
import { expectationRoutes } from './routes/expectations.js'
import { folderRoutes } from './routes/folders.js'
import { globalConfigRoutes } from './routes/globalConfig.js'
import { healthRoutes } from './routes/health.js'
import { mockRoutes } from './routes/mock.js'
import { modelRoutes } from './routes/models.js'
import { moduleRoutes } from './routes/modules.js'
import { projectRoutes } from './routes/projects.js'
import { proxyRoutes } from './routes/proxy.js'
import { publicDocRoutes } from './routes/public-docs.js'
import { testcaseRoutes } from './routes/testcases.js'
import { transferRoutes } from './routes/transfer.js'
import { treeRoutes } from './routes/tree.js'

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: config.logLevel } })

  // 错误处理器必须在注册子路由前设置，否则子上下文会沿用 Fastify 默认处理
  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error(error)
    const statusCode = error.statusCode && error.statusCode >= 400 ? error.statusCode : 500
    const message =
      statusCode === 500
        ? '服务器内部错误'
        : statusCode === 413
          ? '导入内容过大（上限 200MB），请精简文档后重试'
          : error.message
    reply.status(statusCode).send({
      error: {
        message,
        code: error.code ?? 'INTERNAL_ERROR',
      },
    })
  })

  app.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      error: {
        message: `路由不存在: ${request.method} ${request.url}`,
        code: 'NOT_FOUND',
      },
    })
  })

  await app.register(cors, { origin: true })
  await app.register(healthRoutes, { prefix: '/api' })
  await app.register(projectRoutes, { prefix: '/api' })
  await app.register(branchRoutes, { prefix: '/api' })
  await app.register(moduleRoutes, { prefix: '/api' })
  await app.register(folderRoutes, { prefix: '/api' })
  await app.register(endpointRoutes, { prefix: '/api' })
  await app.register(modelRoutes, { prefix: '/api' })
  await app.register(environmentRoutes, { prefix: '/api' })
  await app.register(globalConfigRoutes, { prefix: '/api' })
  await app.register(treeRoutes, { prefix: '/api' })
  await app.register(proxyRoutes, { prefix: '/api' })
  await app.register(testcaseRoutes, { prefix: '/api' })
  await app.register(expectationRoutes, { prefix: '/api' })
  await app.register(docSiteRoutes, { prefix: '/api' })
  await app.register(transferRoutes, { prefix: '/api' })
  // 公开 Mock 服务，挂在根路径 /mock/:projectId/*
  await app.register(mockRoutes)
  // 公开文档接口，挂在 /docs-api/:slug
  await app.register(publicDocRoutes)

  return app
}
