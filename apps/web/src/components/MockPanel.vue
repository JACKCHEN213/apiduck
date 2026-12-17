<template>
  <div class="mock-panel">
    <div class="mock-head">
      <span class="mock-title">Mock</span>
    </div>

    <div class="mock-scroll">
      <el-empty v-if="!endpoint" description="请在左侧选择一个接口" :image-size="56" />

      <template v-else>
        <div class="url-row">
          <el-tag size="small" type="success" class="method-badge">{{ endpoint.method }}</el-tag>
          <el-input :model-value="mockUrl" readonly size="small" class="url-input" />
          <el-button size="small" :icon="CopyDocument" @click="copyMockUrl">复制</el-button>
        </div>
        <div class="muted url-hint">公开 Mock 地址，可直接在浏览器 / 前端代码中调用</div>

        <el-tabs v-model="activeTab" type="card" class="mock-tabs">
          <el-tab-pane label="预览" name="preview">
            <div class="section-title-row">
              <span class="section-title">默认响应（按 Schema 生成）</span>
              <el-button size="small" text @click="generateDefault">重新生成</el-button>
            </div>
            <JsonEditor :model-value="previewJson" :height="240" language="json" :readonly="true" />

            <div class="section-title-row call-row">
              <span class="section-title">调用 Mock 地址</span>
              <el-button size="small" type="primary" :loading="calling" @click="callMock">请求</el-button>
            </div>

            <div v-if="callResult" class="call-result">
              <div class="response-meta">
                <el-tag :type="statusTagType(callResult.status)" size="small">
                  {{ callResult.status }}
                </el-tag>
                <span class="muted">{{ callResult.duration }} ms</span>
                <el-tag v-if="callResult.expectation" size="small" type="warning">
                  命中期望：{{ callResult.expectation }}
                </el-tag>
              </div>
              <JsonEditor
                :model-value="callResult.body"
                :height="220"
                language="json"
                :readonly="true"
              />
              <details class="headers-details">
                <summary>响应头</summary>
                <pre class="raw-pre">{{ callResult.headersText }}</pre>
              </details>
            </div>
            <div v-else class="muted empty-hint">
              点击「请求」实际调用 Mock 地址，验证路径匹配与期望命中
            </div>
          </el-tab-pane>

          <el-tab-pane :label="`期望（${expectations.length}）`" name="expectations">
            <el-alert
              type="info"
              :closable="false"
              show-icon
              class="exp-tip"
              title="按优先级从高到低匹配，首个满足全部条件的期望生效，可覆盖状态码、延迟与响应体"
            />
            <div class="section-title-row">
              <span class="section-title">期望列表</span>
              <el-button size="small" type="primary" @click="openCreate">新建期望</el-button>
            </div>
            <el-table
              :data="expectations"
              size="small"
              border
              max-height="380"
              empty-text="暂无期望，默认按 Schema 生成"
            >
              <el-table-column label="名称" min-width="110" show-overflow-tooltip>
                <template #default="{ row }">
                  {{ (row as MockExpectation).name }}
                </template>
              </el-table-column>
              <el-table-column label="启用" width="60" align="center">
                <template #default="{ row }">
                  <el-switch
                    :model-value="(row as MockExpectation).enabled"
                    size="small"
                    @change="(value) => toggleEnabled(row as MockExpectation, Boolean(value))"
                  />
                </template>
              </el-table-column>
              <el-table-column prop="priority" label="优先级" width="70" align="center" />
              <el-table-column prop="statusCode" label="状态码" width="70" align="center" />
              <el-table-column label="条件" min-width="120" show-overflow-tooltip>
                <template #default="{ row }">
                  {{ conditionSummary((row as MockExpectation).conditions) }}
                </template>
              </el-table-column>
              <el-table-column label="操作" width="100" fixed="right">
                <template #default="{ row }">
                  <el-button size="small" text @click="openEdit(row as MockExpectation)">编辑</el-button>
                  <el-button size="small" text type="danger" @click="removeExp(row as MockExpectation)">
                    删除
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>
        </el-tabs>
      </template>
    </div>

    <el-dialog
      v-model="expDialogVisible"
      :title="editing ? '编辑期望' : '新建期望'"
      width="540px"
      append-to-body
    >
      <el-form label-width="80px" size="small">
        <el-form-item label="名称" required>
          <el-input v-model="form.name" placeholder="例如：page=2 命中" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="form.enabled" />
        </el-form-item>
        <el-form-item label="优先级">
          <el-input-number
            v-model="form.priority"
            :min="-1000"
            :max="1000"
            controls-position="right"
          />
          <span class="muted" style="margin-left: 8px">数值越大越优先</span>
        </el-form-item>
        <el-form-item label="状态码">
          <el-input-number
            v-model="form.statusCode"
            :min="100"
            :max="599"
            controls-position="right"
          />
        </el-form-item>
        <el-form-item label="延迟">
          <el-input-number
            v-model="form.delay"
            :min="0"
            :max="10000"
            :step="100"
            controls-position="right"
          />
          <span class="muted" style="margin-left: 8px">毫秒（0–10000）</span>
        </el-form-item>
        <el-form-item label="匹配条件">
          <div class="cond-rows">
            <div v-for="(cond, idx) in form.conditions" :key="idx" class="cond-row">
              <el-select v-model="cond.source" size="small" class="cond-source">
                <el-option label="Query" value="query" />
                <el-option label="Header" value="header" />
                <el-option label="Body" value="body" />
              </el-select>
              <el-input v-model="cond.key" size="small" placeholder="字段名" class="cond-key" />
              <el-select v-model="cond.operator" size="small" class="cond-op">
                <el-option label="等于" value="equals" />
                <el-option label="包含" value="contains" />
                <el-option label="正则" value="regex" />
              </el-select>
              <el-input v-model="cond.value" size="small" placeholder="值" class="cond-val" />
              <el-button size="small" text type="danger" @click="form.conditions.splice(idx, 1)">
                删除
              </el-button>
            </div>
            <el-button size="small" text @click="addCondition">+ 添加条件</el-button>
          </div>
        </el-form-item>
        <el-form-item label="响应覆盖">
          <JsonEditor v-model="responseText" :height="160" language="json" />
          <div class="muted">留空 <code>{}</code> 则按 Schema 自动生成；填写后整体覆盖响应体</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button size="small" @click="expDialogVisible = false">取消</el-button>
        <el-button size="small" type="primary" :loading="saving" @click="saveExpectation">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { CopyDocument } from '@element-plus/icons-vue'
import type {
  Endpoint,
  MockCondition,
  MockExpectation,
  ModelSchemaEntry,
  ResponseDef,
} from '@apiduck/shared'
import { generateMockFromSchema } from '@apiduck/shared'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, reactive, ref, watch } from 'vue'

import JsonEditor from '@/components/JsonEditor.vue'
import {
  createExpectation,
  deleteExpectation,
  listExpectations,
  updateExpectation,
  type ExpectationInput,
} from '@/api/expectations'

const props = defineProps<{
  projectId: string
  endpoint: Endpoint | null
  models: ModelSchemaEntry[]
}>()

const activeTab = ref<'preview' | 'expectations'>('preview')
const previewJson = ref('{}')
const calling = ref(false)
const callResult = ref<{
  status: number
  duration: number
  body: string
  headersText: string
  expectation: string
} | null>(null)

const expectations = ref<MockExpectation[]>([])
const expDialogVisible = ref(false)
const saving = ref(false)
const editing = ref<MockExpectation | null>(null)
const responseText = ref('{}')

const form = reactive({
  name: '',
  enabled: true,
  priority: 0,
  statusCode: 200,
  delay: 0,
  conditions: [] as MockCondition[],
})

const mockUrl = computed(() =>
  props.endpoint ? `/mock/${props.projectId}${props.endpoint.path}` : '',
)
const absoluteMockUrl = computed(() =>
  props.endpoint ? `${window.location.origin}/mock/${props.projectId}${props.endpoint.path}` : '',
)

function pickResponseDef(): ResponseDef | undefined {
  const responses = props.endpoint?.responses ?? []
  return (
    responses.find((item) => item.statusCode === 200) ??
    responses.find((item) => item.statusCode >= 200 && item.statusCode < 300) ??
    responses[0]
  )
}

function generateDefault(): void {
  const def = pickResponseDef()
  if (!def?.schema || Object.keys(def.schema).length === 0) {
    previewJson.value = '{}'
    return
  }
  const modelEntries = props.models.map((model) => ({ name: model.name, schema: model.schema }))
  const value = generateMockFromSchema(def.schema, { models: modelEntries })
  previewJson.value = JSON.stringify(value, null, 2)
}

async function loadExpectations(): Promise<void> {
  if (!props.endpoint) {
    expectations.value = []
    return
  }
  try {
    expectations.value = await listExpectations(props.endpoint.id)
  } catch (error) {
    ElMessage.error(`加载期望失败：${(error as Error).message}`)
  }
}

watch(
  () => props.endpoint?.id,
  () => {
    callResult.value = null
    generateDefault()
    loadExpectations()
  },
  { immediate: true },
)

async function copyMockUrl(): Promise<void> {
  try {
    await navigator.clipboard.writeText(absoluteMockUrl.value)
    ElMessage.success('Mock 地址已复制')
  } catch {
    ElMessage.error('复制失败，请手动复制')
  }
}

function statusTagType(status: number): 'success' | 'warning' | 'danger' | 'info' {
  if (status >= 200 && status < 300) return 'success'
  if (status >= 300 && status < 400) return 'info'
  if (status >= 400 && status < 500) return 'warning'
  return 'danger'
}

/** 服务端对中文期望名做了 URL 编码，避免非 Latin-1 响应头报错 */
function decodeHeaderValue(value: string | null): string {
  if (!value) return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

async function callMock(): Promise<void> {
  if (!props.endpoint) return
  calling.value = true
  callResult.value = null
  const method = props.endpoint.method
  const init: RequestInit = { method }
  if (!['GET', 'HEAD', 'DELETE'].includes(method)) {
    init.headers = { 'content-type': 'application/json' }
    init.body = '{}'
  }
  const start = performance.now()
  try {
    const response = await fetch(mockUrl.value, init)
    const text = await response.text()
    let body = text
    try {
      body = JSON.stringify(JSON.parse(text), null, 2)
    } catch {
      // 非 JSON，保留原文
    }
    const headers: string[] = []
    response.headers.forEach((value, key) => headers.push(`${key}: ${value}`))
    callResult.value = {
      status: response.status,
      duration: Math.round(performance.now() - start),
      body,
      headersText: headers.join('\n'),
      expectation: decodeHeaderValue(response.headers.get('x-mock-expectation')),
    }
  } catch (error) {
    ElMessage.error(`请求失败：${(error as Error).message}`)
  } finally {
    calling.value = false
  }
}

function conditionSummary(conditions: MockCondition[]): string {
  if (!conditions.length) return '无条件（默认命中）'
  return conditions
    .map((condition) => `${condition.source}.${condition.key} ${condition.operator} ${condition.value}`)
    .join(' 且 ')
}

function resetForm(): void {
  form.name = ''
  form.enabled = true
  form.priority = 0
  form.statusCode = 200
  form.delay = 0
  form.conditions = []
  responseText.value = '{}'
}

function openCreate(): void {
  editing.value = null
  resetForm()
  expDialogVisible.value = true
}

function openEdit(exp: MockExpectation): void {
  editing.value = exp
  form.name = exp.name
  form.enabled = exp.enabled
  form.priority = exp.priority
  form.statusCode = exp.statusCode
  form.delay = exp.delay
  form.conditions = exp.conditions.map((condition) => ({ ...condition }))
  responseText.value = JSON.stringify(exp.response ?? {}, null, 2)
  expDialogVisible.value = true
}

function addCondition(): void {
  form.conditions.push({ source: 'query', key: '', operator: 'equals', value: '' })
}

async function toggleEnabled(exp: MockExpectation, value: boolean): Promise<void> {
  try {
    await updateExpectation(exp.id, { enabled: value })
    exp.enabled = value
  } catch (error) {
    ElMessage.error(`更新失败：${(error as Error).message}`)
  }
}

async function saveExpectation(): Promise<void> {
  if (!form.name.trim()) {
    ElMessage.warning('请填写期望名称')
    return
  }
  let response: unknown = {}
  if (responseText.value.trim()) {
    try {
      response = JSON.parse(responseText.value)
    } catch {
      ElMessage.warning('响应覆盖必须是合法 JSON')
      return
    }
  }
  const payload: ExpectationInput = {
    name: form.name.trim(),
    enabled: form.enabled,
    priority: form.priority,
    statusCode: form.statusCode,
    delay: form.delay,
    conditions: form.conditions.filter((condition) => condition.key.trim()),
    response,
  }
  saving.value = true
  try {
    if (editing.value) {
      await updateExpectation(editing.value.id, payload)
    } else if (props.endpoint) {
      await createExpectation(props.endpoint.id, payload)
    }
    expDialogVisible.value = false
    ElMessage.success('已保存')
    await loadExpectations()
  } catch (error) {
    ElMessage.error(`保存失败：${(error as Error).message}`)
  } finally {
    saving.value = false
  }
}

async function removeExp(exp: MockExpectation): Promise<void> {
  await ElMessageBox.confirm(`确定删除期望「${exp.name}」？`, '提示', { type: 'warning' })
  try {
    await deleteExpectation(exp.id)
    ElMessage.success('已删除')
    await loadExpectations()
  } catch (error) {
    ElMessage.error(`删除失败：${(error as Error).message}`)
  }
}
</script>

<style scoped>
.mock-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--ap-surface);
}

.mock-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ap-border);
}

.mock-title {
  font-size: 14px;
  font-weight: 600;
}

.mock-scroll {
  flex: 1;
  overflow: auto;
  padding: 10px 12px;
}

.url-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.method-badge {
  flex-shrink: 0;
}

.url-input {
  flex: 1;
  min-width: 0;
}

.url-hint {
  margin: 4px 0 8px;
  font-size: 11px;
}

.mock-tabs {
  margin-top: 4px;
}

.section-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 6px 0 6px;
}

.section-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--ap-text);
}

.call-row {
  margin-top: 12px;
}

.call-result {
  margin-top: 6px;
}

.response-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.headers-details {
  margin-top: 8px;
}

.headers-details summary {
  cursor: pointer;
  font-size: 12px;
  color: var(--ap-text-muted);
}

.raw-pre {
  margin: 4px 0 0;
  padding: 8px;
  max-height: 140px;
  overflow: auto;
  background: var(--ap-bg);
  border: 1px solid var(--ap-border);
  border-radius: 4px;
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  white-space: pre-wrap;
  word-break: break-all;
}

.empty-hint {
  margin-top: 8px;
  font-size: 12px;
}

.exp-tip {
  margin-bottom: 8px;
}

.cond-rows {
  width: 100%;
}

.cond-row {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;
}

.cond-source {
  width: 84px;
}

.cond-key {
  width: 100px;
}

.cond-op {
  width: 76px;
}

.cond-val {
  flex: 1;
  min-width: 0;
}

.muted {
  color: var(--ap-text-muted);
  font-size: 12px;
}
</style>
