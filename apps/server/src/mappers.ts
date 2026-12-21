import type {
  BodyType,
  BranchInfo,
  DataModel,
  DataModelSummary,
  DisabledInherited,
  Endpoint,
  EndpointParams,
  EndpointStatus,
  EndpointSummary,
  Environment,
  FolderInfo,
  GlobalParam,
  GlobalVariable,
  HttpMethod,
  JsonSchema,
  MockCondition,
  MockExpectation,
  ModuleInfo,
  ResponseDef,
  Testcase,
} from '@apiduck/shared'
import { EMPTY_DISABLED_INHERITED, parseJson } from '@apiduck/shared'
import type {
  Branch as PrismaBranch,
  DataModel as PrismaDataModel,
  Endpoint as PrismaEndpoint,
  Environment as PrismaEnvironment,
  Folder as PrismaFolder,
  GlobalVar as PrismaGlobalVar,
  GlobalParam as PrismaGlobalParam,
  MockExpectation as PrismaMockExpectation,
  Module as PrismaModule,
  Testcase as PrismaTestcase,
} from '@prisma/client'

export const EMPTY_PARAMS: EndpointParams = { query: [], path: [], header: [], cookie: [] }

export type BranchRow = PrismaBranch & {
  _count: { endpoints: number; dataModels: number }
}

export function mapBranch(row: BranchRow): BranchInfo {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
    endpointCount: row._count.endpoints,
    modelCount: row._count.dataModels,
  }
}

export function mapModule(row: PrismaModule): ModuleInfo {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    baseUrl: row.baseUrl,
    sort: row.sort,
  }
}

export function mapFolder(row: PrismaFolder): FolderInfo {
  const params = parseJson<Partial<EndpointParams>>(row.params, {})
  return {
    id: row.id,
    projectId: row.projectId,
    parentId: row.parentId,
    name: row.name,
    params: {
      query: Array.isArray(params.query) ? params.query : [],
      path: Array.isArray(params.path) ? params.path : [],
      header: Array.isArray(params.header) ? params.header : [],
      cookie: Array.isArray(params.cookie) ? params.cookie : [],
    },
    sort: row.sort,
  }
}

export type EndpointSummaryRow = Pick<
  PrismaEndpoint,
  | 'id'
  | 'projectId'
  | 'folderId'
  | 'moduleId'
  | 'name'
  | 'method'
  | 'path'
  | 'status'
  | 'owner'
  | 'tags'
  | 'version'
  | 'sort'
  | 'createdAt'
  | 'updatedAt'
>

/** 列表摘要：不解析 params/bodySchema/responses 等大字段 */
export function mapEndpointSummary(row: EndpointSummaryRow): EndpointSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    folderId: row.folderId,
    moduleId: row.moduleId,
    name: row.name,
    method: row.method as HttpMethod,
    path: row.path,
    status: row.status as EndpointStatus,
    owner: row.owner,
    tags: parseJson<string[]>(row.tags, []),
    version: row.version,
    sort: row.sort,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function mapEndpoint(row: PrismaEndpoint): Endpoint {
  return {
    id: row.id,
    projectId: row.projectId,
    folderId: row.folderId,
    moduleId: row.moduleId,
    name: row.name,
    method: row.method as HttpMethod,
    path: row.path,
    status: row.status as EndpointStatus,
    owner: row.owner,
    tags: parseJson<string[]>(row.tags, []),
    description: row.description,
    params: parseJson<EndpointParams>(row.params, EMPTY_PARAMS),
    disabledInherited: parseJson<DisabledInherited>(row.disabledInherited, EMPTY_DISABLED_INHERITED),
    bodyType: row.bodyType as BodyType,
    bodySchema: parseJson<JsonSchema>(row.bodySchema, {}),
    responses: parseJson<ResponseDef[]>(row.responses, []),
    examples: parseJson<Record<string, string>>(row.examples, {}),
    version: row.version,
    sort: row.sort,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export type DataModelSummaryRow = Pick<
  PrismaDataModel,
  'id' | 'projectId' | 'name' | 'description' | 'updatedAt'
>

/** 模型列表摘要：不解析 schema */
export function mapDataModelSummary(row: DataModelSummaryRow): DataModelSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    description: row.description,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function mapModel(row: PrismaDataModel): DataModel {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    description: row.description,
    schema: parseJson<JsonSchema>(row.schema, {}),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function mapEnvironment(row: PrismaEnvironment): Environment {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    isDefault: row.isDefault,
    baseUrls: parseJson<Record<string, string>>(row.baseUrls, {}),
    variables: parseJson<Record<string, string>>(row.variables, {}),
    globalQuery: parseJson<Environment['globalQuery']>(row.globalQuery, []),
    globalHeaders: parseJson<Environment['globalHeaders']>(row.globalHeaders, []),
    globalCookies: parseJson<Environment['globalCookies']>(row.globalCookies, []),
  }
}

export function mapGlobalParam(row: PrismaGlobalParam): GlobalParam {
  return {
    id: row.id,
    projectId: row.projectId,
    location: row.location as GlobalParam['location'],
    key: row.key,
    value: row.value,
    enabled: row.enabled,
    description: row.description,
    sort: row.sort,
  }
}

export function mapGlobalVariable(row: PrismaGlobalVar): GlobalVariable {
  return {
    id: row.id,
    projectId: row.projectId,
    key: row.key,
    value: row.value,
    isSecret: row.isSecret,
  }
}

export function mapTestcase(row: PrismaTestcase): Testcase {
  return {
    id: row.id,
    endpointId: row.endpointId,
    name: row.name,
    requestSnapshot: parseJson<Record<string, unknown>>(row.requestSnapshot, {}),
    assertions: parseJson<unknown[]>(row.assertions, []),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function mapMockExpectation(row: PrismaMockExpectation): MockExpectation {
  return {
    id: row.id,
    endpointId: row.endpointId,
    name: row.name,
    enabled: row.enabled,
    priority: row.priority,
    conditions: parseJson<MockCondition[]>(row.conditions, []),
    statusCode: row.statusCode,
    delay: row.delay,
    response: parseJson<unknown>(row.response, {}),
  }
}
