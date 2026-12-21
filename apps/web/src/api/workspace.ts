import type {
  DataModel,
  DataModelInput,
  Endpoint,
  EndpointInput,
  EndpointParams,
  Environment,
  EnvironmentInput,
  FolderInfo,
  GlobalParam,
  GlobalParamInput,
  GlobalVariable,
  ModelSchemaEntry,
  ModuleInfo,
  ProjectWorkspace,
  TreePosition,
} from '@apiduck/shared'
import { request } from './http'

export function fetchWorkspace(projectId: string): Promise<ProjectWorkspace> {
  return request<ProjectWorkspace>(`/projects/${projectId}/workspace`)
}

/** 模型 Schema 批量加载（引用解析 / 模型编辑时按需拉取） */
export function fetchModelSchemas(projectId: string): Promise<ModelSchemaEntry[]> {
  return request<ModelSchemaEntry[]>(`/projects/${projectId}/models/schemas`)
}

export function reorderTree(projectId: string, nodes: TreePosition[]): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/projects/${projectId}/tree/reorder`, {
    method: 'POST',
    body: JSON.stringify({ nodes }),
  })
}

export function createModule(
  projectId: string,
  input: { name: string; baseUrl?: string | null },
): Promise<ModuleInfo> {
  return request<ModuleInfo>(`/projects/${projectId}/modules`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateModule(
  id: string,
  input: { name?: string; baseUrl?: string | null },
): Promise<ModuleInfo> {
  return request<ModuleInfo>(`/modules/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function deleteModule(id: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/modules/${id}`, { method: 'DELETE' })
}

export function createFolder(
  projectId: string,
  input: { name: string; parentId?: string | null; params?: EndpointParams },
): Promise<FolderInfo> {
  return request<FolderInfo>(`/projects/${projectId}/folders`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateFolder(
  id: string,
  input: { name?: string; parentId?: string | null; params?: EndpointParams },
): Promise<FolderInfo> {
  return request<FolderInfo>(`/folders/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function deleteFolder(
  id: string,
): Promise<{ ok: true; folders: number; endpoints: number }> {
  return request<{ ok: true; folders: number; endpoints: number }>(`/folders/${id}`, {
    method: 'DELETE',
  })
}

export function createEndpoint(projectId: string, input: EndpointInput): Promise<Endpoint> {
  return request<Endpoint>(`/projects/${projectId}/endpoints`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

/** 接口详情：工作台按需加载，避免首屏下发全部大字段 */
export function fetchEndpoint(id: string): Promise<Endpoint> {
  return request<Endpoint>(`/endpoints/${id}`)
}

export function updateEndpoint(id: string, input: EndpointInput): Promise<Endpoint> {
  return request<Endpoint>(`/endpoints/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function deleteEndpoint(id: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/endpoints/${id}`, { method: 'DELETE' })
}

export function createModel(projectId: string, input: DataModelInput): Promise<DataModel> {
  return request<DataModel>(`/projects/${projectId}/models`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateModel(id: string, input: DataModelInput): Promise<DataModel> {
  return request<DataModel>(`/models/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function deleteModel(id: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/models/${id}`, { method: 'DELETE' })
}

export function createEnvironment(
  projectId: string,
  input: EnvironmentInput & { name: string },
): Promise<Environment> {
  return request<Environment>(`/projects/${projectId}/environments`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateEnvironment(id: string, input: EnvironmentInput): Promise<Environment> {
  return request<Environment>(`/environments/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function deleteEnvironment(id: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/environments/${id}`, { method: 'DELETE' })
}

// ============ 全局变量 ============
export function createGlobalVariable(
  projectId: string,
  input: { key: string; value?: string; isSecret?: boolean },
): Promise<GlobalVariable> {
  return request<GlobalVariable>(`/projects/${projectId}/global-variables`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateGlobalVariable(
  id: string,
  input: { key?: string; value?: string; isSecret?: boolean },
): Promise<GlobalVariable> {
  return request<GlobalVariable>(`/global-variables/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function deleteGlobalVariable(id: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/global-variables/${id}`, { method: 'DELETE' })
}

// ============ 全局参数 ============
export function createGlobalParam(
  projectId: string,
  input: GlobalParamInput,
): Promise<GlobalParam> {
  return request<GlobalParam>(`/projects/${projectId}/global-params`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateGlobalParam(
  id: string,
  input: GlobalParamInput,
): Promise<GlobalParam> {
  return request<GlobalParam>(`/global-params/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function deleteGlobalParam(id: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/global-params/${id}`, { method: 'DELETE' })
}
