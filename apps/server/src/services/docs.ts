/** 文档站服务：发布配置、密码校验与公开文档内容组装。 */

import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type {
  DocContent,
  DocEnvironment,
  DocPublicMeta,
  DocSite,
  DocTheme,
} from '@apiduck/shared'
import { parseJson } from '@apiduck/shared'
import type { DocSite as PrismaDocSite } from '@prisma/client'
import { prisma } from '../db.js'
import { mapEndpoint, mapFolder, mapGlobalParam, mapGlobalVariable, mapModel, mapModule } from '../mappers.js'
import { getActiveBranchId } from './branches.js'

/** 进程级密钥：服务重启后已解锁的 token 失效，需重新输入密码 */
const DOC_TOKEN_SECRET = randomBytes(32)

/** 公开文档中过滤掉名称敏感的变量，避免泄露令牌 */
const SENSITIVE_KEY = /pass(word|wd)?|secret|token|credential|private|auth|api[_-]?key/i

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

export function normalizeSlug(value: string): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '')
  return normalized
}

export function isValidSlug(value: string): boolean {
  return SLUG_PATTERN.test(value)
}

export function mapDocSite(row: PrismaDocSite): DocSite {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    slug: row.slug,
    hasPassword: Boolean(row.password),
    theme: parseJson<DocTheme>(row.theme, {}),
    isPublished: row.isPublished,
  }
}

// ============ 密码与 token ============

export function hashDocPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 32).toString('hex')
  return `scrypt:${salt}:${hash}`
}

export function verifyDocPassword(stored: string, password: string): boolean {
  const [algo, salt, hash] = stored.split(':')
  if (algo !== 'scrypt' || !salt || !hash) return false
  const expected = Buffer.from(hash, 'hex')
  const candidate = scryptSync(password, salt, 32)
  if (expected.length !== candidate.length) return false
  return timingSafeEqual(expected, candidate)
}

function docTokenFor(slug: string, storedPassword: string): string {
  return createHmac('sha256', DOC_TOKEN_SECRET).update(`${slug}:${storedPassword}`).digest('hex')
}

export function issueDocToken(slug: string, storedPassword: string): string {
  return docTokenFor(slug, storedPassword)
}

export function matchesDocToken(slug: string, storedPassword: string, token: string): boolean {
  const expected = Buffer.from(docTokenFor(slug, storedPassword), 'hex')
  const candidate = Buffer.from(token, 'hex')
  if (candidate.length !== expected.length) return false
  return timingSafeEqual(expected, candidate)
}

// ============ 查询 ============

export async function getDocSiteByProject(projectId: string): Promise<PrismaDocSite | null> {
  return prisma.docSite.findUnique({ where: { projectId } })
}

export async function getPublishedSite(slug: string): Promise<PrismaDocSite | null> {
  const site = await prisma.docSite.findUnique({ where: { slug } })
  if (!site || !site.isPublished) return null
  return site
}

/** 建议 slug：项目名转写，冲突时追加项目 id 后缀 */
export async function suggestSlug(name: string, projectId: string): Promise<string> {
  const base = normalizeSlug(name) || 'docs'
  const taken = await prisma.docSite.findUnique({ where: { slug: base } })
  if (!taken || taken.projectId === projectId) return base
  const suffix = normalizeSlug(projectId).slice(-6) || 'site'
  return `${base}-${suffix}`.slice(0, 63).replace(/-+$/g, '')
}

export async function getDocMeta(slug: string): Promise<DocPublicMeta | null> {
  const site = await getPublishedSite(slug)
  if (!site) return null

  const project = await prisma.project.findUnique({
    where: { id: site.projectId },
    select: { id: true, name: true, description: true },
  })
  if (!project) return null

  const branchId = await getActiveBranchId(project.id)
  const endpointCount = await prisma.endpoint.count({
    where: { projectId: project.id, branchId },
  })

  return {
    name: site.name,
    slug: site.slug,
    theme: parseJson<DocTheme>(site.theme, {}),
    hasPassword: Boolean(site.password),
    projectName: project.name,
    description: project.description,
    endpointCount,
  }
}

/** 组装公开文档内容：每次请求实时读库，与设计数据同源（取当前激活分支） */
export async function buildDocContent(site: PrismaDocSite): Promise<DocContent> {
  const branchId = await getActiveBranchId(site.projectId)
  const projectWhere = { projectId: site.projectId, branchId }

  const [project, folders, endpoints, models, modules, environments, globalVars, globalParams] =
    await Promise.all([
    prisma.project.findUnique({
      where: { id: site.projectId },
      select: { id: true, name: true, description: true, updatedAt: true },
    }),
    prisma.folder.findMany({
      where: projectWhere,
      orderBy: [{ sort: 'asc' }, { name: 'asc' }],
    }),
    prisma.endpoint.findMany({
      where: projectWhere,
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.dataModel.findMany({
      where: projectWhere,
      orderBy: [{ updatedAt: 'desc' }],
    }),
    prisma.module.findMany({
      where: projectWhere,
      orderBy: [{ sort: 'asc' }],
    }),
    prisma.environment.findMany({
      where: { projectId: site.projectId },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    }),
    prisma.globalVar.findMany({
      where: { projectId: site.projectId, isSecret: false },
      orderBy: [{ key: 'asc' }],
    }),
    prisma.globalParam.findMany({
      where: { projectId: site.projectId, enabled: true },
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
    }),
  ])

  if (!project) throw new Error(`项目不存在: ${site.projectId}`)

  const docEnvironments: DocEnvironment[] = environments.map((env) => {
    const rawVariables = parseJson<Record<string, string>>(env.variables, {})
    const variables: Record<string, string> = {}
    for (const [key, value] of Object.entries(rawVariables)) {
      if (!SENSITIVE_KEY.test(key)) variables[key] = value
    }
    return {
      id: env.id,
      name: env.name,
      isDefault: env.isDefault,
      baseUrls: parseJson<Record<string, string>>(env.baseUrls, {}),
      variables,
    }
  })

  return {
    site: {
      name: site.name,
      slug: site.slug,
      theme: parseJson<DocTheme>(site.theme, {}),
    },
    project: {
      id: project.id,
      name: project.name,
      description: project.description,
      updatedAt: project.updatedAt.toISOString(),
    },
    folders: folders.map(mapFolder),
    endpoints: endpoints.map(mapEndpoint),
    models: models.map(mapModel),
    modules: modules.map(mapModule),
    environments: docEnvironments,
    globalVariables: globalVars.map(mapGlobalVariable),
    globalParams: globalParams.map(mapGlobalParam),
  }
}
