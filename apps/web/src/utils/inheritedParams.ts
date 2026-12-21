import { EMPTY_DISABLED_INHERITED } from '@apiduck/shared'
import type {
  DisabledInherited,
  EndpointParams,
  Environment,
  FolderInfo,
  GlobalParam,
  KeyValue,
  ParamDef,
} from '@apiduck/shared'

/** 一条继承（公共）参数在展示区的形态 */
export interface InheritedParam {
  key: string
  value: string
  /** 来源描述，如「目录·公共模块」「环境·开发环境」「全局」 */
  source: string
  /** 接口是否主动禁用了该继承参数（禁用后仍展示，便于重新启用） */
  disabled?: boolean
}

export interface InheritedParamGroups {
  query: InheritedParam[]
  header: InheritedParam[]
  cookie: InheritedParam[]
}

type ParamLocation = 'query' | 'header' | 'cookie'

/** 把可能缺省的禁用配置归一化为完整结构 */
export function normalizeDisabled(disabled?: DisabledInherited): DisabledInherited {
  if (!disabled) return { ...EMPTY_DISABLED_INHERITED }
  return {
    query: Array.isArray(disabled.query) ? [...disabled.query] : [],
    header: Array.isArray(disabled.header) ? [...disabled.header] : [],
    cookie: Array.isArray(disabled.cookie) ? [...disabled.cookie] : [],
  }
}

/** 判断某位置的继承参数名是否被接口禁用（大小写不敏感） */
export function isInheritedDisabled(
  name: string,
  location: ParamLocation,
  disabled?: DisabledInherited,
): boolean {
  const list = disabled?.[location]
  if (!list || list.length === 0) return false
  const lower = name.trim().toLowerCase()
  if (!lower) return false
  return list.some((item) => item.trim().toLowerCase() === lower)
}

/** 目录链：根 → 当前 folderId（用于向上查找所有祖先目录） */
export function folderChain(folders: FolderInfo[], folderId: string | null): FolderInfo[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const chain: FolderInfo[] = []
  const seen = new Set<string>()
  let cursor: string | null = folderId
  while (cursor && !seen.has(cursor)) {
    const folder = byId.get(cursor)
    if (!folder) break
    seen.add(cursor)
    chain.unshift(folder)
    cursor = folder.parentId
  }
  return chain
}

function collectLocation(
  location: ParamLocation,
  own: ParamDef[],
  folderLayers: FolderInfo[],
  envPairs: KeyValue[] | undefined,
  envName: string,
  globalPairs: GlobalParam[],
  disabledSet: Set<string>,
): InheritedParam[] {
  const result: InheritedParam[] = []
  const seen = new Set<string>()

  // 本层已定义的同名参数不再展示（接口/目录同名优先）
  for (const def of own) {
    const key = def.name.trim()
    if (key) seen.add(key.toLowerCase())
  }

  // 优先级：目录（离当前近 → 远）> 环境 > 项目全局
  for (const folder of folderLayers) {
    for (const def of folder.params[location]) {
      const key = def.name.trim()
      if (!key) continue
      const lower = key.toLowerCase()
      if (seen.has(lower)) continue
      seen.add(lower)
      result.push({
        key,
        value: def.defaultValue ?? def.example ?? '',
        source: `目录·${folder.name}`,
        disabled: disabledSet.has(lower),
      })
    }
  }

  for (const pair of envPairs ?? []) {
    if (pair.enabled === false) continue
    const key = pair.key.trim()
    if (!key) continue
    const lower = key.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    result.push({
      key,
      value: pair.value,
      source: `环境·${envName}`,
      disabled: disabledSet.has(lower),
    })
  }

  for (const param of globalPairs) {
    const key = param.key.trim()
    if (!key) continue
    const lower = key.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    result.push({ key, value: param.value, source: '全局', disabled: disabledSet.has(lower) })
  }

  return result
}

/**
 * 汇总某个节点（接口 / 目录）会继承到的公共参数，按位置分组。
 * - 目录层：沿 folderId 向上的所有祖先目录（离当前近的同名参数优先）
 * - 环境层：当前选中环境的 globalQuery / globalHeaders / globalCookies
 * - 全局层：项目级 globalParams
 * - 已被本层（ownParams）同名覆盖的不展示
 * - 传入 disabled 时，对应行会标记 disabled（仍展示以便重新启用）
 */
export function collectInheritedParams(opts: {
  folders: FolderInfo[]
  folderId: string | null
  environment: Environment | null
  globalParams: GlobalParam[]
  ownParams: EndpointParams
  disabled?: DisabledInherited
}): InheritedParamGroups {
  const { folders, folderId, environment, globalParams, ownParams, disabled } = opts
  const chain = folderChain(folders, folderId)
  const nearFirst = [...chain].reverse() // 当前最近目录 → 根
  const envName = environment?.name ?? ''
  const byLocation = (location: ParamLocation) =>
    globalParams.filter((p) => p.location === location && p.enabled !== false)
  const disabledSetFor = (location: ParamLocation) =>
    new Set((disabled?.[location] ?? []).map((name) => name.trim().toLowerCase()).filter(Boolean))

  return {
    query: collectLocation(
      'query',
      ownParams.query,
      nearFirst,
      environment?.globalQuery,
      envName,
      byLocation('query'),
      disabledSetFor('query'),
    ),
    header: collectLocation(
      'header',
      ownParams.header,
      nearFirst,
      environment?.globalHeaders,
      envName,
      byLocation('header'),
      disabledSetFor('header'),
    ),
    cookie: collectLocation(
      'cookie',
      ownParams.cookie,
      nearFirst,
      environment?.globalCookies,
      envName,
      byLocation('cookie'),
      disabledSetFor('cookie'),
    ),
  }
}
