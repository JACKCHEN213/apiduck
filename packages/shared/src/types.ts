/** 领域模型类型：前后端共用，接口返回结构以此为准。 */

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS'

/** 接口状态：开发中 / 已上线 / 已废弃 */
export type EndpointStatus = 'developing' | 'online' | 'deprecated'

export type BodyType =
  | 'none'
  | 'json'
  | 'xml'
  | 'form-urlencoded'
  | 'form-data'
  | 'raw'
  | 'binary'
  | 'graphql'

export type ParamLocation = 'query' | 'path' | 'header' | 'cookie'

export type FieldType = 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | 'file'

/** 参数定义（Query / Path / Header / Cookie 共用） */
export interface ParamDef {
  id: string
  name: string
  type: FieldType
  required: boolean
  description?: string
  example?: string
  defaultValue?: string
  /** 校验规则 */
  enum?: string[]
  min?: number
  max?: number
  pattern?: string
}

/** JSON Schema 子集，兼容 OpenAPI 3.0 常用字段 */
export interface JsonSchema {
  type?: FieldType | Array<FieldType | 'null'>
  title?: string
  description?: string
  properties?: Record<string, JsonSchema>
  items?: JsonSchema
  required?: string[]
  enum?: unknown[]
  format?: string
  default?: unknown
  example?: unknown
  /** 字段级 Mock 规则（Mock.js 语法） */
  mock?: string
  /** 内部模型引用，约定写法：#/models/{modelName} */
  $ref?: string
  allOf?: JsonSchema[]
  anyOf?: JsonSchema[]
  oneOf?: JsonSchema[]
  [key: string]: unknown
}

export interface EndpointParams {
  query: ParamDef[]
  path: ParamDef[]
  header: ParamDef[]
  cookie: ParamDef[]
}

/** 接口按位置主动禁用的继承（公共）参数名（接口可选择不应用某条继承参数） */
export interface DisabledInherited {
  query: string[]
  header: string[]
  cookie: string[]
}

export const EMPTY_DISABLED_INHERITED: DisabledInherited = {
  query: [],
  header: [],
  cookie: [],
}

export interface ResponseDef {
  id: string
  statusCode: number
  name?: string
  description?: string
  headers?: ParamDef[]
  schema?: JsonSchema
  example?: string
}

export interface ProjectSummary {
  id: string
  name: string
  description: string | null
  createdAt: string
  updatedAt: string
  endpointCount: number
  modelCount: number
}

export interface ModuleInfo {
  id: string
  projectId: string
  name: string
  baseUrl: string | null
  sort: number
}

export interface FolderInfo {
  id: string
  projectId: string
  parentId: string | null
  name: string
  /** 目录级公共参数，调试时合并到目录下所有接口 */
  params: EndpointParams
  sort: number
}

export interface Endpoint {
  id: string
  projectId: string
  folderId: string | null
  moduleId: string | null
  name: string
  method: HttpMethod
  path: string
  status: EndpointStatus
  owner: string | null
  tags: string[]
  description: string
  params: EndpointParams
  /** 接口按位置主动禁用的继承参数名（调试时不合并这些继承参数）；缺省视为空 */
  disabledInherited?: DisabledInherited
  bodyType: BodyType
  bodySchema: JsonSchema
  responses: ResponseDef[]
  examples: Record<string, string>
  version: string
  sort: number
  createdAt: string
  updatedAt: string
}

export interface DataModel {
  id: string
  projectId: string
  name: string
  description: string
  schema: JsonSchema
  updatedAt: string
}

/** 键值对（Query / Header / Cookie / 表单字段共用） */
export interface KeyValue {
  key: string
  value: string
  enabled?: boolean
  description?: string
}

export interface Environment {
  id: string
  projectId: string
  name: string
  isDefault: boolean
  /** moduleId -> baseUrl */
  baseUrls: Record<string, string>
  variables: Record<string, string>
  /** 环境级全局 Query 参数，调试时自动合并（接口/目录同名参数优先） */
  globalQuery: KeyValue[]
  /** 环境级全局 Header，调试时自动合并（接口/目录同名头优先） */
  globalHeaders: KeyValue[]
  /** 环境级全局 Cookie，调试时自动合并（接口/目录同名 Cookie 优先） */
  globalCookies: KeyValue[]
}

export interface GlobalVariable {
  id: string
  projectId: string
  key: string
  value: string
  isSecret: boolean
}

/** 全局参数的位置：Header / Cookie / Query */
export type GlobalParamLocation = 'header' | 'cookie' | 'query'

/** 项目级全局参数（对该项目所有请求生效，接口/目录同名参数优先） */
export interface GlobalParam {
  id: string
  projectId: string
  location: GlobalParamLocation
  key: string
  value: string
  enabled: boolean
  description: string
  sort: number
}

export interface Testcase {
  id: string
  endpointId: string
  name: string
  requestSnapshot: Record<string, unknown>
  assertions: unknown[]
  createdAt: string
  updatedAt: string
}

/** 用例管理列表项：附带所属接口信息 */
export interface TestcaseWithEndpoint extends Testcase {
  endpointName: string
  method: HttpMethod
  path: string
}

export interface BatchRunItem {
  testcaseId: string
  name: string
  endpointName: string
  ok: boolean
  status: number | null
  duration: number | null
  issueCount: number
  error: string | null
}

export interface BatchRunSummary {
  total: number
  passed: number
  failed: number
  items: BatchRunItem[]
}

export interface MockExpectation {
  id: string
  endpointId: string
  name: string
  enabled: boolean
  priority: number
  conditions: MockCondition[]
  statusCode: number
  delay: number
  response: unknown
}

export interface MockCondition {
  source: 'query' | 'header' | 'body'
  key: string
  operator: 'equals' | 'contains' | 'regex'
  value: string
}

/** 文档站主题：主题色与 Logo（文字或图片 URL） */
export interface DocTheme {
  primaryColor?: string
  logo?: string
}

export interface DocSite {
  id: string
  projectId: string
  name: string
  slug: string
  /** 是否设置了访问密码（密码内容不回传） */
  hasPassword: boolean
  theme: DocTheme
  isPublished: boolean
}

export interface DocSiteInput {
  name?: string
  slug?: string
  /** 不传表示保持原密码；null 或空串表示清除密码 */
  password?: string | null
  theme?: DocTheme
  isPublished?: boolean
}

/** 公开文档的站点概要：无需密码即可获取，用于渲染标题与密码门 */
export interface DocPublicMeta {
  name: string
  slug: string
  theme: DocTheme
  hasPassword: boolean
  projectName: string
  description: string | null
  endpointCount: number
}

/** 文档页可用的环境信息（变量已过滤敏感项） */
export interface DocEnvironment {
  id: string
  name: string
  isDefault: boolean
  baseUrls: Record<string, string>
  variables: Record<string, string>
}

/** 公开文档的完整内容快照，每次访问实时读库 */
export interface DocContent {
  site: { name: string; slug: string; theme: DocTheme }
  project: { id: string; name: string; description: string | null; updatedAt: string }
  folders: FolderInfo[]
  endpoints: Endpoint[]
  models: DataModel[]
  modules: ModuleInfo[]
  environments: DocEnvironment[]
  globalVariables: GlobalVariable[]
  globalParams: GlobalParam[]
}

/** 数据模型摘要：首屏只下发列表字段，Schema 按需加载 */
export interface DataModelSummary {
  id: string
  projectId: string
  name: string
  description: string
  updatedAt: string
}

/** 接口列表摘要：工作台首屏只下发列表所需字段，详情按需加载 */
export interface EndpointSummary {
  id: string
  projectId: string
  folderId: string | null
  moduleId: string | null
  name: string
  method: HttpMethod
  path: string
  status: EndpointStatus
  owner: string | null
  tags: string[]
  version: string
  sort: number
  createdAt: string
  updatedAt: string
}

/** 工作台一次性聚合返回的资产快照 */
export interface ProjectWorkspace {
  project: ProjectSummary
  /** 当前项目全部分支 */
  branches: BranchInfo[]
  /** 当前激活分支 id */
  activeBranchId: string
  modules: ModuleInfo[]
  folders: FolderInfo[]
  endpoints: EndpointSummary[]
  models: DataModelSummary[]
  environments: Environment[]
  globalVariables: GlobalVariable[]
  globalParams: GlobalParam[]
}

/** 项目分支：设计数据（模块/目录/接口/模型）按分支隔离 */
export interface BranchInfo {
  id: string
  projectId: string
  name: string
  isDefault: boolean
  createdAt: string
  /** 分支内接口数量 */
  endpointCount: number
  /** 分支内模型数量 */
  modelCount: number
}

export type BranchDiffKind = 'module' | 'folder' | 'endpoint' | 'model'

/** 分支差异项：key 为自然键（模块名 / 目录路径 / METHOD path / 模型名） */
export interface BranchDiffItem {
  kind: BranchDiffKind
  key: string
  name: string
  /** 接口方法 */
  method?: HttpMethod
  /** 接口路径 */
  path?: string
  /** 目录路径、模块 baseUrl 等补充说明 */
  detail?: string
  /** 修改项发生变化的字段 */
  changedFields?: string[]
}

export interface BranchDiffSection {
  added: BranchDiffItem[]
  modified: BranchDiffItem[]
  removed: BranchDiffItem[]
}

/** 源分支对比目标分支的差异：added 表示源有目标无 */
export interface BranchDiff {
  source: BranchInfo
  target: BranchInfo
  modules: BranchDiffSection
  folders: BranchDiffSection
  endpoints: BranchDiffSection
  models: BranchDiffSection
}

/** 待合并项：action 以源分支数据为准 */
export interface BranchMergeItem {
  kind: BranchDiffKind
  action: 'add' | 'update' | 'remove'
  key: string
}

export interface BranchMergeResult {
  applied: number
  modules: number
  folders: number
  endpoints: number
  models: number
}

/** 目录树拖拽/移动后的节点位置，用于批量持久化 */
export interface TreePosition {
  id: string
  type: 'folder' | 'endpoint'
  /** 父目录 id；根级为 null（接口在根级时即 folderId = null） */
  parentId: string | null
  sort: number
}

export interface ProjectInput {
  name: string
  description?: string | null
}

export interface ModuleInput {
  name?: string
  baseUrl?: string | null
}

export interface FolderInput {
  name?: string
  parentId?: string | null
}

export interface DataModelInput {
  name?: string
  description?: string
  schema?: JsonSchema
}

export interface EnvironmentInput {
  name?: string
  isDefault?: boolean
  baseUrls?: Record<string, string>
  variables?: Record<string, string>
  globalQuery?: KeyValue[]
  globalHeaders?: KeyValue[]
  globalCookies?: KeyValue[]
}

export interface GlobalParamInput {
  location?: GlobalParamLocation
  key?: string
  value?: string
  enabled?: boolean
  description?: string
  sort?: number
}

export interface EndpointInput {
  name?: string
  folderId?: string | null
  moduleId?: string | null
  method?: HttpMethod
  path?: string
  status?: EndpointStatus
  owner?: string | null
  tags?: string[]
  description?: string
  params?: EndpointParams
  disabledInherited?: DisabledInherited
  bodyType?: BodyType
  bodySchema?: JsonSchema
  responses?: ResponseDef[]
  examples?: Record<string, string>
  version?: string
  sort?: number
}
