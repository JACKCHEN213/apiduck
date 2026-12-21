import type {
  BranchInfo,
  DataModelSummary,
  Endpoint,
  EndpointSummary,
  Environment,
  FolderInfo,
  GlobalParam,
  GlobalVariable,
  JsonSchema,
  ModuleInfo,
  ProjectSummary,
} from '@apiduck/shared'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { fetchEndpoint, fetchModelSchemas, fetchWorkspace } from '@/api/workspace'

export const useWorkspaceStore = defineStore('workspace', () => {
  const project = ref<ProjectSummary | null>(null)
  const branches = ref<BranchInfo[]>([])
  const activeBranchId = ref('')
  const modules = ref<ModuleInfo[]>([])
  const folders = ref<FolderInfo[]>([])
  const endpoints = ref<EndpointSummary[]>([])
  /** 按需加载的接口详情缓存（key = endpoint id） */
  const endpointDetails = ref<Record<string, Endpoint>>({})
  const models = ref<DataModelSummary[]>([])
  /** 按需加载的模型 Schema 缓存（key = 模型名称），同时记录所属分支 */
  const modelSchemas = ref<Record<string, JsonSchema> | null>(null)
  const modelSchemasBranchId = ref('')
  let modelSchemasPromise: Promise<void> | null = null
  const environments = ref<Environment[]>([])
  const globalVariables = ref<GlobalVariable[]>([])
  const globalParams = ref<GlobalParam[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  const loadedProjectId = ref<string | null>(null)

  const activeBranch = computed(
    () => branches.value.find((branch) => branch.id === activeBranchId.value) ?? null,
  )

  async function load(projectId: string): Promise<void> {
    loading.value = true
    error.value = null
    try {
      const workspace = await fetchWorkspace(projectId)
      project.value = workspace.project
      branches.value = Array.isArray(workspace.branches) ? workspace.branches : []
      activeBranchId.value = workspace.activeBranchId ?? ''
      modules.value = workspace.modules
      folders.value = workspace.folders
      endpoints.value = workspace.endpoints
      models.value = workspace.models
      environments.value = workspace.environments
      globalVariables.value = workspace.globalVariables
      globalParams.value = workspace.globalParams
      // 分支切换后模型 Schema 缓存失效
      if (modelSchemasBranchId.value && modelSchemasBranchId.value !== activeBranchId.value) {
        modelSchemas.value = null
        modelSchemasBranchId.value = ''
      }
      loadedProjectId.value = projectId
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : '工作区加载失败'
    } finally {
      loading.value = false
    }
  }

  async function reload(): Promise<void> {
    if (loadedProjectId.value) {
      await load(loadedProjectId.value)
    }
  }

  /** 读取已缓存的接口详情 */
  function detailOf(id: string | null): Endpoint | null {
    if (!id) return null
    return endpointDetails.value[id] ?? null
  }

  function setEndpointDetail(detail: Endpoint): void {
    endpointDetails.value = { ...endpointDetails.value, [detail.id]: detail }
  }

  /** 按需拉取接口详情（params / schema / responses 等大字段） */
  async function loadEndpointDetail(id: string): Promise<Endpoint | null> {
    const cached = endpointDetails.value[id]
    if (cached) return cached
    const detail = await fetchEndpoint(id)
    setEndpointDetail(detail)
    return detail
  }

  /** 按需拉取当前分支所有模型 Schema（引用解析、模型编辑使用） */
  async function ensureModelSchemas(): Promise<void> {
    const projectId = loadedProjectId.value
    if (!projectId) return
    if (modelSchemas.value && modelSchemasBranchId.value === activeBranchId.value) return
    if (!modelSchemasPromise) {
      modelSchemasPromise = fetchModelSchemas(projectId)
        .then((entries) => {
          modelSchemas.value = Object.fromEntries(entries.map((entry) => [entry.name, entry.schema]))
          modelSchemasBranchId.value = activeBranchId.value
        })
        .finally(() => {
          modelSchemasPromise = null
        })
    }
    await modelSchemasPromise
  }

  /** 模型增删改后让 Schema 缓存失效，下次使用时重新拉取 */
  function invalidateModelSchemas(): void {
    modelSchemas.value = null
    modelSchemasBranchId.value = ''
  }

  function reset(): void {
    project.value = null
    branches.value = []
    activeBranchId.value = ''
    modules.value = []
    folders.value = []
    endpoints.value = []
    endpointDetails.value = {}
    models.value = []
    modelSchemas.value = null
    modelSchemasBranchId.value = ''
    environments.value = []
    globalVariables.value = []
    globalParams.value = []
    error.value = null
    loadedProjectId.value = null
  }

  return {
    project,
    branches,
    activeBranch,
    activeBranchId,
    modules,
    folders,
    endpoints,
    endpointDetails,
    models,
    modelSchemas,
    environments,
    globalVariables,
    globalParams,
    loading,
    error,
    loadedProjectId,
    load,
    reload,
    detailOf,
    setEndpointDetail,
    loadEndpointDetail,
    ensureModelSchemas,
    invalidateModelSchemas,
    reset,
  }
})

// 开发态 store 结构变化时直接整页刷新，避免旧实例缺少方法/字段导致 store.detailOf 之类的运行时报错
if (import.meta.hot) {
  import.meta.hot.accept(() => {
    window.location.reload()
  })
}
