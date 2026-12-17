import type { FastifyPluginAsync } from 'fastify'
import { resolveMock } from '../services/mock.js'

interface MockQuery {
  [key: string]: string | string[] | undefined
}

export const mockRoutes: FastifyPluginAsync = async (app) => {
  app.all<{ Params: { projectId: string }; Querystring: MockQuery }>(
    '/mock/:projectId/*',
    async (request, reply) => {
      const rest = (request.params as Record<string, string>)['*'] ?? ''
      const pathname = `/${rest}`

      const headers: Record<string, string | undefined> = {}
      for (const [key, value] of Object.entries(request.headers)) {
        headers[key] = typeof value === 'string' ? value : undefined
      }

      const resolved = await resolveMock({
        projectId: request.params.projectId,
        method: request.method,
        pathname,
        query: (request.query ?? {}) as MockQuery,
        headers,
        body: request.body,
      })

      if (resolved.delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, resolved.delay))
      }

      reply.code(resolved.statusCode)
      reply.headers(resolved.headers)
      return resolved.bodyString
    },
  )
}
