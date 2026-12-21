import type { Environment, EnvironmentInput, KeyValue } from '@apiduck/shared'
import type { FastifyPluginAsync } from 'fastify'
import type { Prisma } from '@prisma/client'
import { prisma } from '../db.js'
import { mapEnvironment } from '../mappers.js'
import { logChange } from '../utils/changelog.js'
import { badRequest, notFound, requireText } from '../utils/errors.js'

function objectFrom(value: unknown, field: string): Record<string, string> | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw badRequest(`${field}格式不正确`)
  }
  return value as Record<string, string>
}

function kvArrayFrom(value: unknown, field: string): KeyValue[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    throw badRequest(`${field}格式不正确`)
  }
  return value.map((item, index) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw badRequest(`${field}[${index}]格式不正确`)
    }
    const row = item as Record<string, unknown>
    return {
      key: String(row.key ?? ''),
      value: String(row.value ?? ''),
      enabled: row.enabled === undefined ? true : Boolean(row.enabled),
    }
  })
}

export const environmentRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Params: { id: string }; Body: EnvironmentInput }>(
    '/projects/:id/environments',
    async (request, reply): Promise<Environment> => {
      const project = await prisma.project.findUnique({ where: { id: request.params.id } })
      if (!project) throw notFound(`项目不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const name = requireText(body.name, '环境名称')
      const baseUrls = objectFrom(body.baseUrls, 'baseUrls') ?? {}
      const variables = objectFrom(body.variables, 'variables') ?? {}
      const globalQuery = kvArrayFrom(body.globalQuery, 'globalQuery') ?? []
      const globalHeaders = kvArrayFrom(body.globalHeaders, 'globalHeaders') ?? []
      const globalCookies = kvArrayFrom(body.globalCookies, 'globalCookies') ?? []
      const count = await prisma.environment.count({ where: { projectId: project.id } })
      const isDefault = body.isDefault ?? count === 0

      const row = await prisma.$transaction(async (tx) => {
        if (isDefault) {
          await tx.environment.updateMany({
            where: { projectId: project.id },
            data: { isDefault: false },
          })
        }
        return tx.environment.create({
          data: {
            projectId: project.id,
            name,
            isDefault,
            baseUrls: JSON.stringify(baseUrls),
            variables: JSON.stringify(variables),
            globalQuery: JSON.stringify(globalQuery),
            globalHeaders: JSON.stringify(globalHeaders),
            globalCookies: JSON.stringify(globalCookies),
          },
        })
      })

      await logChange(project.id, 'environment', row.id, 'create', { name, isDefault })
      reply.status(201)
      return mapEnvironment(row)
    },
  )

  app.patch<{ Params: { id: string }; Body: EnvironmentInput }>(
    '/environments/:id',
    async (request): Promise<Environment> => {
      const existing = await prisma.environment.findUnique({ where: { id: request.params.id } })
      if (!existing) throw notFound(`环境不存在: ${request.params.id}`)

      const body = request.body ?? {}
      const data: Prisma.EnvironmentUpdateInput = {}
      if (body.name !== undefined) data.name = requireText(body.name, '环境名称')
      if (body.isDefault !== undefined) data.isDefault = Boolean(body.isDefault)
      const baseUrls = objectFrom(body.baseUrls, 'baseUrls')
      if (baseUrls !== undefined) data.baseUrls = JSON.stringify(baseUrls)
      const variables = objectFrom(body.variables, 'variables')
      if (variables !== undefined) data.variables = JSON.stringify(variables)
      const globalQuery = kvArrayFrom(body.globalQuery, 'globalQuery')
      if (globalQuery !== undefined) data.globalQuery = JSON.stringify(globalQuery)
      const globalHeaders = kvArrayFrom(body.globalHeaders, 'globalHeaders')
      if (globalHeaders !== undefined) data.globalHeaders = JSON.stringify(globalHeaders)
      const globalCookies = kvArrayFrom(body.globalCookies, 'globalCookies')
      if (globalCookies !== undefined) data.globalCookies = JSON.stringify(globalCookies)

      const row = await prisma.$transaction(async (tx) => {
        if (data.isDefault === true) {
          await tx.environment.updateMany({
            where: { projectId: existing.projectId, id: { not: existing.id } },
            data: { isDefault: false },
          })
        }
        return tx.environment.update({ where: { id: existing.id }, data })
      })

      await logChange(existing.projectId, 'environment', row.id, 'update', {
        fields: Object.keys(data),
      })
      return mapEnvironment(row)
    },
  )

  app.delete<{ Params: { id: string } }>('/environments/:id', async (request) => {
    const existing = await prisma.environment.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound(`环境不存在: ${request.params.id}`)

    await prisma.environment.delete({ where: { id: existing.id } })

    if (existing.isDefault) {
      const next = await prisma.environment.findFirst({ where: { projectId: existing.projectId } })
      if (next) {
        await prisma.environment.update({ where: { id: next.id }, data: { isDefault: true } })
      }
    }

    await logChange(existing.projectId, 'environment', existing.id, 'delete', {
      name: existing.name,
    })
    return { ok: true }
  })
}
