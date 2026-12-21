<template>
  <el-drawer
    :model-value="visible"
    :with-header="false"
    size="960px"
    class="env-mgr-drawer"
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <div class="env-mgr">
      <header class="env-mgr-header">
        <span class="env-mgr-title">环境管理</span>
        <el-button link class="env-mgr-close" @click="visible = false">
          <el-icon><Close /></el-icon>
        </el-button>
      </header>

      <div class="env-mgr-body">
        <aside class="env-mgr-nav">
          <div class="nav-section">
            <div
              class="nav-item"
              :class="{ active: selection.type === 'module' }"
              @click="selection = { type: 'module' }"
            >
              <el-icon class="nav-icon"><Folder /></el-icon>
              <span>模块</span>
            </div>
            <div
              class="nav-item"
              :class="{ active: selection.type === 'global-variables' }"
              @click="selection = { type: 'global-variables' }"
            >
              <el-icon class="nav-icon"><Key /></el-icon>
              <span>全局变量</span>
            </div>
            <div
              class="nav-item"
              :class="{ active: selection.type === 'global-params' }"
              @click="selection = { type: 'global-params' }"
            >
              <el-icon class="nav-icon"><Setting /></el-icon>
              <span>全局参数</span>
            </div>
          </div>

          <div class="nav-section">
            <div class="nav-section-title">环境</div>
            <div
              v-for="env in store.environments"
              :key="env.id"
              class="nav-item env-item"
              :class="{ active: selection.type === 'environment' && selection.id === env.id }"
              @click="selection = { type: 'environment', id: env.id }"
            >
              <span class="env-dot" :class="{ default: env.isDefault }"></span>
              <span class="env-name">{{ env.name }}</span>
              <el-tag v-if="env.isDefault" size="small" type="success" effect="plain">默认</el-tag>
            </div>
            <div class="nav-item nav-add" @click="createNewEnv">
              <el-icon class="nav-icon"><Plus /></el-icon>
              <span>新建环境</span>
            </div>
          </div>
        </aside>

        <main class="env-mgr-content">
          <!-- 模块 -->
          <section v-if="selection.type === 'module'" class="pane">
            <div class="pane-head">
              <h3>模块</h3>
              <el-button size="small" type="primary" @click="openCreateModule">新建模块</el-button>
            </div>
            <el-table :data="store.modules" size="small" empty-text="暂无模块">
              <el-table-column prop="name" label="名称" width="180" />
              <el-table-column prop="baseUrl" label="Base URL" show-overflow-tooltip />
              <el-table-column label="操作" width="140">
                <template #default="{ row }">
                  <el-button link size="small" @click="openEditModule(row)">编辑</el-button>
                  <el-button link size="small" type="danger" @click="removeModule(row)">删除</el-button>
                </template>
              </el-table-column>
            </el-table>
            <div class="muted pane-hint">模块用于分组接口，并为每个环境配置独立的前置 URL。</div>
          </section>

          <!-- 全局变量 -->
          <section v-else-if="selection.type === 'global-variables'" class="pane">
            <div class="pane-head">
              <h3>全局变量</h3>
            </div>
            <div class="muted pane-hint">
              项目级变量，对所有环境生效；环境中同名变量优先。值支持引用其他变量。
            </div>
            <el-table :data="globalVarDraft" size="small" border row-key="id" empty-text="暂无全局变量">
              <el-table-column label="变量名" min-width="160">
                <template #default="{ row }">
                  <el-input v-model="row.key" size="small" placeholder="变量名" />
                </template>
              </el-table-column>
              <el-table-column label="值" min-width="220">
                <template #default="{ row }">
                  <el-input
                    v-model="row.value"
                    size="small"
                    :type="row.isSecret ? 'password' : 'text'"
                    placeholder="值，支持 {{var}}"
                    show-password
                  />
                </template>
              </el-table-column>
              <el-table-column label="加密" width="90" align="center">
                <template #default="{ row }">
                  <el-switch v-model="row.isSecret" size="small" />
                </template>
              </el-table-column>
              <el-table-column width="70" align="center">
                <template #default="{ $index }">
                  <el-button link size="small" type="danger" @click="removeGlobalVar($index)">删除</el-button>
                </template>
              </el-table-column>
            </el-table>
            <div class="kv-actions">
              <el-button size="small" @click="addGlobalVar">添加变量</el-button>
            </div>
          </section>

          <!-- 全局参数 -->
          <section v-else-if="selection.type === 'global-params'" class="pane">
            <div class="pane-head">
              <h3>全局参数</h3>
            </div>
            <div class="muted pane-hint">
              项目级参数，对该项目所有请求生效；接口/目录同名参数优先。
            </div>
            <el-tabs v-model="activeParamTab" class="param-tabs">
              <el-tab-pane label="Header" name="header">
                <KeyValueTable
                  :model-value="paramDrafts.header"
                  show-description
                  key-placeholder="Header 名"
                  value-placeholder="值，支持 {{var}}"
                  add-text="添加 Header"
                  @update:model-value="(v) => setParamRows('header', v)"
                />
              </el-tab-pane>
              <el-tab-pane label="Cookie" name="cookie">
                <KeyValueTable
                  :model-value="paramDrafts.cookie"
                  show-description
                  key-placeholder="Cookie 名"
                  value-placeholder="值，支持 {{var}}"
                  add-text="添加 Cookie"
                  @update:model-value="(v) => setParamRows('cookie', v)"
                />
              </el-tab-pane>
              <el-tab-pane label="Query" name="query">
                <KeyValueTable
                  :model-value="paramDrafts.query"
                  show-description
                  key-placeholder="参数名"
                  value-placeholder="值，支持 {{var}}"
                  add-text="添加 Query"
                  @update:model-value="(v) => setParamRows('query', v)"
                />
              </el-tab-pane>
            </el-tabs>
          </section>

          <!-- 环境 -->
          <section v-else-if="selection.type === 'environment' && currentEnvDraft" class="pane">
            <div class="pane-head env-head">
              <el-input
                v-model="currentEnvDraft.name"
                class="env-name-input"
                placeholder="环境名称，例如：正式环境"
              />
              <div class="env-head-actions">
                <el-switch
                  v-model="currentEnvDraft.isDefault"
                  size="small"
                  active-text="默认环境"
                />
                <el-button
                  v-if="!currentEnvDraft.isNew"
                  link
                  type="danger"
                  size="small"
                  @click="removeCurrentEnv"
                >
                  删除环境
                </el-button>
              </div>
            </div>

            <div class="pane-block">
              <h4>前置 URL</h4>
              <el-table
                v-if="store.modules.length"
                :data="store.modules"
                size="small"
                border
                row-key="id"
              >
                <el-table-column prop="name" label="模块" width="180" />
                <el-table-column label="前置 URL">
                  <template #default="{ row }">
                    <el-input
                      v-model="currentEnvDraft.baseUrls[row.id]"
                      size="small"
                      placeholder="https://api.example.com"
                    />
                  </template>
                </el-table-column>
              </el-table>
              <div v-else class="muted pane-hint">暂无模块，先到「模块」中新建。</div>
            </div>

            <div class="pane-block">
              <h4>环境变量</h4>
              <el-table
                :data="currentEnvDraft.variables"
                size="small"
                border
                row-key="key"
                empty-text="暂无环境变量"
              >
                <el-table-column label="变量名" min-width="160">
                  <template #default="{ row }">
                    <el-input v-model="row.key" size="small" placeholder="变量名" />
                  </template>
                </el-table-column>
                <el-table-column label="值" min-width="220">
                  <template #default="{ row }">
                    <el-input v-model="row.value" size="small" placeholder="值，支持 {{var}}" />
                  </template>
                </el-table-column>
                <el-table-column width="70" align="center">
                  <template #default="{ $index }">
                    <el-button link size="small" type="danger" @click="removeEnvVar($index)">删除</el-button>
                  </template>
                </el-table-column>
              </el-table>
              <div class="kv-actions">
                <el-button size="small" @click="addEnvVar">添加变量</el-button>
              </div>
            </div>

            <div class="pane-block">
              <h4>环境参数</h4>
              <div class="muted pane-hint">调试时自动附加到该环境下所有请求，接口/目录同名参数优先。</div>
              <el-tabs v-model="activeEnvParamTab" class="param-tabs">
                <el-tab-pane label="Header" name="header">
                  <KeyValueTable
                    v-model="currentEnvDraft.globalHeaders"
                    show-description
                    key-placeholder="Header 名"
                    value-placeholder="值，支持 {{var}}"
                    add-text="添加全局 Header"
                  />
                </el-tab-pane>
                <el-tab-pane label="Cookie" name="cookie">
                  <KeyValueTable
                    v-model="currentEnvDraft.globalCookies"
                    show-description
                    key-placeholder="Cookie 名"
                    value-placeholder="值，支持 {{var}}"
                    add-text="添加全局 Cookie"
                  />
                </el-tab-pane>
                <el-tab-pane label="Query" name="query">
                  <KeyValueTable
                    v-model="currentEnvDraft.globalQuery"
                    show-description
                    key-placeholder="参数名"
                    value-placeholder="值，支持 {{var}}"
                    add-text="添加全局 Query"
                  />
                </el-tab-pane>
              </el-tabs>
            </div>
          </section>
        </main>
      </div>

      <footer class="env-mgr-footer">
        <el-button @click="saveAndClose">保存并关闭</el-button>
        <el-button type="primary" :loading="saving" @click="saveActive">保存</el-button>
      </footer>
    </div>

    <!-- 模块编辑对话框 -->
    <el-dialog
      v-model="moduleDialogVisible"
      :title="moduleEditingId ? '编辑模块' : '新建模块'"
      width="460px"
      append-to-body
    >
      <el-form label-width="76px" size="small" @submit.prevent>
        <el-form-item label="名称" required>
          <el-input v-model="moduleForm.name" placeholder="例如：用户服务" />
        </el-form-item>
        <el-form-item label="Base URL">
          <el-input v-model="moduleForm.baseUrl" placeholder="https://api.example.com" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="moduleDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveModule">保存</el-button>
      </template>
    </el-dialog>
  </el-drawer>
</template>

<script setup lang="ts">
import type { GlobalParamLocation, KeyValue, ModuleInfo } from '@apiduck/shared'
import { Close, Folder, Key, Plus, Setting } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, reactive, ref, watch } from 'vue'

import {
  createEnvironment,
  createGlobalParam,
  createGlobalVariable,
  createModule,
  deleteEnvironment,
  deleteGlobalParam,
  deleteGlobalVariable,
  deleteModule,
  updateEnvironment,
  updateGlobalParam,
  updateGlobalVariable,
  updateModule,
} from '@/api/workspace'
import KeyValueTable from '@/components/KeyValueTable.vue'
import { useWorkspaceStore } from '@/stores/workspace'
import { genId } from '@/utils/uuid'

const props = defineProps<{
  modelValue: boolean
  projectId: string
}>()
const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>()

const store = useWorkspaceStore()
const visible = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v),
})

const saving = ref(false)

type Selection =
  | { type: 'module' }
  | { type: 'global-variables' }
  | { type: 'global-params' }
  | { type: 'environment'; id: string }

const selection = ref<Selection>({ type: 'global-variables' })

// ============ 全局变量 draft ============
interface VarRow {
  id: string
  key: string
  value: string
  isSecret: boolean
  _new?: boolean
}
const globalVarDraft = ref<VarRow[]>([])

function addGlobalVar(): void {
  globalVarDraft.value.push({ id: genId(), key: '', value: '', isSecret: false, _new: true })
}
function removeGlobalVar(index: number): void {
  globalVarDraft.value.splice(index, 1)
}

// ============ 全局参数 draft ============
interface ParamRow extends KeyValue {
  id: string
  location: GlobalParamLocation
  _new?: boolean
}
const paramDrafts = reactive<Record<GlobalParamLocation, ParamRow[]>>({
  header: [],
  cookie: [],
  query: [],
})
const activeParamTab = ref<GlobalParamLocation>('header')

function setParamRows(loc: GlobalParamLocation, rows: KeyValue[]): void {
  paramDrafts[loc] = rows.map((r) => {
    const row = r as ParamRow
    if (!row.id) {
      row.id = genId()
      row.location = loc
      row._new = true
    }
    row.location = loc
    return row
  })
}

function refreshParamDrafts(): void {
  const rows = store.globalParams
  paramDrafts.header = rows.filter((r) => r.location === 'header').map((r) => ({ ...r }))
  paramDrafts.cookie = rows.filter((r) => r.location === 'cookie').map((r) => ({ ...r }))
  paramDrafts.query = rows.filter((r) => r.location === 'query').map((r) => ({ ...r }))
}

// ============ 环境 draft ============
interface EnvDraft {
  id: string
  isNew: boolean
  name: string
  isDefault: boolean
  baseUrls: Record<string, string>
  variables: { key: string; value: string }[]
  globalQuery: KeyValue[]
  globalHeaders: KeyValue[]
  globalCookies: KeyValue[]
}
const envDrafts = reactive<Record<string, EnvDraft>>({})
const activeEnvParamTab = ref<GlobalParamLocation>('header')

function variablesToRows(vars: Record<string, string>): { key: string; value: string }[] {
  return Object.entries(vars).map(([key, value]) => ({ key, value }))
}

function createEnvDraft(): EnvDraft {
  return {
    id: '__new__',
    isNew: true,
    name: '',
    isDefault: store.environments.length === 0,
    baseUrls: {},
    variables: [],
    globalQuery: [],
    globalHeaders: [],
    globalCookies: [],
  }
}

function envDraftOf(id: string): EnvDraft {
  if (!envDrafts[id]) {
    if (id === '__new__') {
      envDrafts[id] = createEnvDraft()
      return envDrafts[id]
    }
    const env = store.environments.find((e) => e.id === id)
    if (!env) {
      envDrafts[id] = createEnvDraft()
      return envDrafts[id]
    }
    envDrafts[id] = {
      id: env.id,
      isNew: false,
      name: env.name,
      isDefault: env.isDefault,
      baseUrls: { ...env.baseUrls },
      variables: variablesToRows(env.variables),
      globalQuery: cloneKv(env.globalQuery),
      globalHeaders: cloneKv(env.globalHeaders),
      globalCookies: cloneKv(env.globalCookies),
    }
  }
  return envDrafts[id]
}

const currentEnvDraft = computed<EnvDraft | null>(() => {
  if (selection.value.type !== 'environment') return null
  return envDrafts[selection.value.id] ?? null
})

function createNewEnv(): void {
  envDrafts['__new__'] = createEnvDraft()
  selection.value = { type: 'environment', id: '__new__' }
}

function addEnvVar(): void {
  currentEnvDraft.value?.variables.push({ key: '', value: '' })
}
function removeEnvVar(index: number): void {
  currentEnvDraft.value?.variables.splice(index, 1)
}

// ============ 工具 ============
function cloneKv(rows: KeyValue[] | undefined): KeyValue[] {
  return (rows ?? []).map((item) => ({ ...item }))
}
function compactKv(rows: KeyValue[]): KeyValue[] {
  return rows
    .filter((item) => item.key.trim())
    .map((item) => ({
      key: item.key.trim(),
      value: item.value,
      enabled: item.enabled !== false,
      description: item.description ?? '',
    }))
}
function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : '操作失败'
}

// ============ 打开时重置 ============
function resetOnOpen(): void {
  globalVarDraft.value = store.globalVariables.map((r) => ({ ...r }))
  refreshParamDrafts()
  for (const k of Object.keys(envDrafts)) delete envDrafts[k]
  const first = store.environments[0]
  selection.value = first
    ? { type: 'environment', id: first.id }
    : { type: 'global-variables' }
}

watch(
  () => props.modelValue,
  (v) => {
    if (v) resetOnOpen()
  },
)

// 切换到某个环境时确保 draft 已加载
watch(
  selection,
  (sel) => {
    if (sel.type === 'environment') envDraftOf(sel.id)
  },
  { immediate: true },
)

// ============ 保存 ============
async function saveActive(): Promise<void> {
  const sel = selection.value
  if (sel.type === 'module') {
    ElMessage.info('模块通过对话框单独保存')
    return
  }
  if (sel.type === 'global-variables') {
    await saveGlobalVars()
    return
  }
  if (sel.type === 'global-params') {
    await saveGlobalParams()
    return
  }
  if (sel.type === 'environment') {
    await saveEnvDraft()
  }
}

async function saveAndClose(): Promise<void> {
  await saveActive()
  visible.value = false
}

async function saveGlobalVars(): Promise<void> {
  saving.value = true
  try {
    const storeRows = store.globalVariables
    const draftById = new Map(globalVarDraft.value.map((r) => [r.id, r]))
    for (const r of storeRows) {
      if (!draftById.has(r.id)) await deleteGlobalVariable(r.id)
    }
    const byId = new Map(storeRows.map((r) => [r.id, r]))
    for (const r of globalVarDraft.value) {
      if (!r.key.trim()) continue
      if (r._new) {
        await createGlobalVariable(props.projectId, {
          key: r.key.trim(),
          value: r.value,
          isSecret: r.isSecret,
        })
      } else {
        const orig = byId.get(r.id)
        if (
          !orig ||
          orig.key !== r.key.trim() ||
          orig.value !== r.value ||
          orig.isSecret !== r.isSecret
        ) {
          await updateGlobalVariable(r.id, {
            key: r.key.trim(),
            value: r.value,
            isSecret: r.isSecret,
          })
        }
      }
    }
    await store.reload()
    globalVarDraft.value = store.globalVariables.map((r) => ({ ...r }))
    ElMessage.success('全局变量已保存')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}

async function saveGlobalParams(): Promise<void> {
  saving.value = true
  try {
    const allRows = [...paramDrafts.header, ...paramDrafts.cookie, ...paramDrafts.query]
    const storeRows = store.globalParams
    for (const r of storeRows) {
      const found = allRows.some((d) => d.id === r.id)
      if (!found) await deleteGlobalParam(r.id)
    }
    const byId = new Map(storeRows.map((r) => [r.id, r]))
    for (const r of allRows) {
      if (!r.key.trim()) continue
      const payload = {
        location: r.location,
        key: r.key.trim(),
        value: r.value,
        enabled: r.enabled !== false,
        description: r.description ?? '',
      }
      if (r._new) {
        await createGlobalParam(props.projectId, payload)
      } else {
        const orig = byId.get(r.id)
        if (
          !orig ||
          orig.location !== r.location ||
          orig.key !== r.key.trim() ||
          orig.value !== r.value ||
          orig.enabled !== payload.enabled ||
          orig.description !== payload.description
        ) {
          await updateGlobalParam(r.id, payload)
        }
      }
    }
    await store.reload()
    refreshParamDrafts()
    ElMessage.success('全局参数已保存')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}

async function saveEnvDraft(): Promise<void> {
  const draft = currentEnvDraft.value
  if (!draft) return
  if (!draft.name.trim()) {
    ElMessage.warning('请输入环境名称')
    return
  }
  saving.value = true
  try {
    const variables: Record<string, string> = {}
    for (const v of draft.variables) {
      if (v.key.trim()) variables[v.key.trim()] = v.value
    }
    const payload = {
      name: draft.name.trim(),
      isDefault: draft.isDefault,
      baseUrls: draft.baseUrls,
      variables,
      globalQuery: compactKv(draft.globalQuery),
      globalHeaders: compactKv(draft.globalHeaders),
      globalCookies: compactKv(draft.globalCookies),
    }
    let createdId: string | null = null
    if (draft.isNew) {
      const created = await createEnvironment(props.projectId, payload)
      createdId = created.id
    } else {
      await updateEnvironment(draft.id, payload)
    }
    delete envDrafts[draft.id]
    await store.reload()
    if (createdId) {
      envDraftOf(createdId)
      selection.value = { type: 'environment', id: createdId }
    }
    ElMessage.success('环境已保存')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}

async function removeCurrentEnv(): Promise<void> {
  const draft = currentEnvDraft.value
  if (!draft || draft.isNew) {
    delete envDrafts['__new__']
    selection.value = store.environments[0]
      ? { type: 'environment', id: store.environments[0].id }
      : { type: 'global-variables' }
    return
  }
  try {
    await ElMessageBox.confirm(`删除环境「${draft.name}」？`, '删除环境', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await deleteEnvironment(draft.id)
    delete envDrafts[draft.id]
    await store.reload()
    selection.value = store.environments[0]
      ? { type: 'environment', id: store.environments[0].id }
      : { type: 'global-variables' }
    ElMessage.success('环境已删除')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

// ============ 模块管理 ============
const moduleDialogVisible = ref(false)
const moduleEditingId = ref<string | null>(null)
const moduleForm = reactive({ name: '', baseUrl: '' })

function openCreateModule(): void {
  moduleEditingId.value = null
  moduleForm.name = ''
  moduleForm.baseUrl = ''
  moduleDialogVisible.value = true
}
function openEditModule(row: Record<string, unknown>): void {
  const m = row as unknown as ModuleInfo
  moduleEditingId.value = m.id
  moduleForm.name = m.name
  moduleForm.baseUrl = m.baseUrl ?? ''
  moduleDialogVisible.value = true
}
async function saveModule(): Promise<void> {
  if (!moduleForm.name.trim()) {
    ElMessage.warning('请输入模块名称')
    return
  }
  saving.value = true
  try {
    if (moduleEditingId.value) {
      await updateModule(moduleEditingId.value, {
        name: moduleForm.name.trim(),
        baseUrl: moduleForm.baseUrl.trim() || null,
      })
    } else {
      await createModule(props.projectId, {
        name: moduleForm.name.trim(),
        baseUrl: moduleForm.baseUrl.trim() || null,
      })
    }
    moduleDialogVisible.value = false
    await store.reload()
    ElMessage.success('模块已保存')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}
async function removeModule(row: Record<string, unknown>): Promise<void> {
  const m = row as unknown as ModuleInfo
  try {
    await ElMessageBox.confirm(`删除模块「${m.name}」？关联接口会保留但不再绑定模块。`, '删除模块', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await deleteModule(m.id)
    await store.reload()
    ElMessage.success('模块已删除')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}
</script>

<style scoped>
.env-mgr {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.env-mgr-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.env-mgr-title {
  font-size: 16px;
  font-weight: 600;
}
.env-mgr-close {
  padding: 4px;
}

.env-mgr-body {
  flex: 1;
  display: flex;
  min-height: 0;
}

.env-mgr-nav {
  width: 220px;
  flex-shrink: 0;
  border-right: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  padding: 12px 8px;
  overflow-y: auto;
}
.nav-section + .nav-section {
  margin-top: 18px;
}
.nav-section-title {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  padding: 4px 10px 6px;
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  color: var(--el-text-color-regular);
  user-select: none;
}
.nav-item:hover {
  background: var(--el-fill-color);
}
.nav-item.active {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-weight: 600;
}
.nav-icon {
  font-size: 15px;
}
.env-item {
  justify-content: flex-start;
}
.env-item .env-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.env-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--el-color-info-light-5);
  flex-shrink: 0;
}
.env-dot.default {
  background: var(--el-color-success);
}
.nav-add {
  color: var(--el-color-primary);
}

.env-mgr-content {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  padding: 20px 24px;
}
.pane {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.pane-head h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}
.pane-hint {
  font-size: 12px;
  margin-top: -4px;
}
.pane-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pane-block h4 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}
.env-head {
  gap: 12px;
}
.env-name-input {
  max-width: 320px;
}
.env-head-actions {
  display: flex;
  align-items: center;
  gap: 14px;
}
.kv-actions {
  display: flex;
  justify-content: flex-end;
}
.param-tabs :deep(.el-tabs__content) {
  padding-top: 8px;
}

.env-mgr-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 12px 20px;
  border-top: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
}

:deep(.env-mgr-drawer .el-drawer__body) {
  padding: 0;
  display: flex;
  flex-direction: column;
}
</style>
