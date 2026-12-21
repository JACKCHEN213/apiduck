<template>
  <div class="debug-panel">
    <div class="debug-head">
      <span class="debug-title">调试与响应</span>
      <div class="debug-head-actions">
        <el-button size="small" text @click="historyDrawer = true">历史</el-button>
        <el-button v-if="endpoint" size="small" text @click="openTestcases">用例</el-button>
        <el-button
          v-if="endpoint"
          size="small"
          text
          :disabled="!lastRequest"
          @click="saveAsTestcase"
        >
          保存为用例
        </el-button>
        <el-button v-if="!endpoint" size="small" text @click="openSaveAsEndpoint">
          保存为接口
        </el-button>
      </div>
    </div>

    <div class="debug-scroll">
      <el-alert
        v-if="!endpoint"
        type="info"
        :closable="false"
        show-icon
        class="quick-tip"
        title="快捷调试模式：发送后可保存为接口"
      />

      <section class="request-block">
        <div class="url-row">
          <el-select v-model="method" size="small" class="method-select">
            <el-option v-for="item in HTTP_METHODS" :key="item" :label="item" :value="item" />
          </el-select>
          <el-input
            v-model="url"
            size="small"
            class="url-input"
            :class="{ 'has-error': Boolean(urlError) }"
            placeholder="输入 URL，支持变量"
            @keydown.ctrl.enter="send"
            @keydown.meta.enter="send"
          />
        </div>
        <div class="resolved-url" :class="{ error: Boolean(urlError) }">
          {{ urlError || `实际请求：${resolvedUrl}` }}
        </div>
        <div v-if="envGlobalsActive" class="env-globals-hint">
          已合并全局参数：Query {{ effectiveQuery.length - query.length }} · Header
          {{ effectiveHeaders.length - headers.length }} · Cookie
          {{ effectiveCookies.length - cookies.length }}
          <span class="muted">（同名参数以接口/目录为准）</span>
        </div>

        <el-alert
          v-if="unresolvedVariables.length > 0"
          type="warning"
          :closable="false"
          show-icon
          class="var-alert"
        >
          <template #title>未解析变量：{{ unresolvedVariables.join('、') }}</template>
        </el-alert>

        <el-tabs v-model="activeRequestTab" type="card" class="request-tabs">
          <el-tab-pane label="参数" name="params">
            <div class="section-label">Query</div>
            <KeyValueTable
              v-model="query"
              key-placeholder="参数名"
              value-placeholder="参数值"
              add-text="添加 Query"
            />
            <div class="section-label path-label">Path</div>
            <KeyValueTable
              v-model="pathParams"
              key-placeholder="名称"
              value-placeholder="值"
              add-text="添加 Path"
            />
          </el-tab-pane>

          <el-tab-pane label="Headers" name="headers">
            <KeyValueTable
              v-model="headers"
              key-placeholder="Header"
              value-placeholder="值"
              add-text="添加 Header"
            />
          </el-tab-pane>

          <el-tab-pane label="Body" name="body">
            <div class="body-toolbar">
              <el-select v-model="bodyType" size="small" class="body-type">
                <el-option
                  v-for="item in BODY_TYPES"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
              <span class="muted body-hint">{{ bodyType === 'none' ? '无请求体' : '' }}</span>
            </div>

            <JsonEditor
              v-if="bodyType === 'json'"
              v-model="bodyText"
              :height="200"
              language="json"
            />
            <el-input
              v-else-if="bodyType === 'xml' || bodyType === 'raw'"
              v-model="bodyText"
              type="textarea"
              :rows="7"
              placeholder="请求体内容"
            />
            <template v-else-if="bodyType === 'form-urlencoded' || bodyType === 'form-data'">
              <KeyValueTable
                v-model="formFields"
                key-placeholder="字段名"
                value-placeholder="字段值"
                add-text="添加字段"
              />
              <div v-if="bodyType === 'form-data'" class="file-block">
                <div class="section-label">文件</div>
                <div v-for="(file, index) in files" :key="index" class="file-row">
                  <el-input v-model="file.key" size="small" class="file-key" placeholder="字段名" />
                  <span class="file-name">{{ file.filename }}</span>
                  <el-button link size="small" type="danger" @click="files.splice(index, 1)">
                    移除
                  </el-button>
                </div>
                <el-upload
                  :auto-upload="false"
                  :show-file-list="false"
                  :on-change="onFileChange"
                  multiple
                >
                  <el-button size="small">
                    <el-icon><Upload /></el-icon> 选择文件
                  </el-button>
                </el-upload>
              </div>
            </template>
            <template v-else-if="bodyType === 'binary'">
              <div class="file-block">
                <div v-if="files.length > 0" class="file-row">
                  <span class="file-name">{{ files[0]?.filename }}</span>
                  <el-button link size="small" type="danger" @click="files.splice(0, 1)">
                    移除
                  </el-button>
                </div>
                <el-upload :auto-upload="false" :show-file-list="false" :on-change="onFileChange">
                  <el-button size="small">
                    <el-icon><Upload /></el-icon> 选择二进制文件
                  </el-button>
                </el-upload>
              </div>
            </template>
          </el-tab-pane>

          <el-tab-pane label="Cookies" name="cookies">
            <div class="cookie-toolbar">
              <el-switch v-model="useCookieJar" size="small" active-text="使用项目 Cookie Jar" />
              <el-button size="small" text @click="refreshJar">刷新</el-button>
              <el-button size="small" text type="danger" @click="clearJar">清空</el-button>
            </div>
            <KeyValueTable
              v-model="cookies"
              key-placeholder="Cookie 名"
              value-placeholder="值"
              add-text="添加 Cookie"
            />
            <div class="section-label jar-label">Jar 中已有</div>
            <div v-if="jarCookies.length === 0" class="muted empty-hint">暂无 Cookie</div>
            <div v-for="cookie in jarCookies" :key="cookie.name" class="jar-row">
              <span class="jar-name">{{ cookie.name }}</span>
              <span class="jar-value">{{ cookie.value }}</span>
            </div>
          </el-tab-pane>

          <el-tab-pane label="设置" name="settings">
            <el-form label-width="94px" size="small" label-position="left" @submit.prevent>
              <el-form-item label="超时（ms）">
                <el-input-number
                  v-model="timeout"
                  :min="1000"
                  :max="120000"
                  :step="1000"
                  controls-position="right"
                  class="full-width"
                />
              </el-form-item>
              <el-form-item label="自签证书">
                <el-switch v-model="selfSigned" />
              </el-form-item>
              <el-form-item label="跟随重定向">
                <el-switch v-model="followRedirects" />
              </el-form-item>
              <el-form-item label="Cookie Jar">
                <el-switch v-model="useCookieJar" />
              </el-form-item>
            </el-form>
          </el-tab-pane>
        </el-tabs>

        <div class="send-row">
          <el-button
            type="primary"
            size="small"
            :loading="sending"
            :disabled="!canSend"
            @click="send"
          >
            <el-icon><Promotion /></el-icon> 发送
          </el-button>
          <span class="muted shortcut-hint">Ctrl / Cmd + Enter</span>
        </div>
      </section>

      <section class="response-block">
        <div class="section-title-row">
          <span class="section-title">响应</span>
          <div v-if="lastResponse" class="response-meta">
            <el-tag :type="statusTagType(lastResponse.status)" size="small">
              {{ lastResponse.status }} {{ lastResponse.statusText }}
            </el-tag>
            <span class="muted">{{ lastResponse.duration }} ms</span>
            <span class="muted">{{ formatSize(lastResponse.bodySize) }}</span>
            <el-tag v-if="lastResponse.bodyTruncated" size="small" type="warning">已截断</el-tag>
          </div>
        </div>

        <el-empty v-if="!lastResponse" description="发送请求后在此查看响应" :image-size="56" />

        <template v-else>
          <el-tabs v-model="activeResponseTab" type="card" class="response-tabs">
            <el-tab-pane label="Pretty" name="pretty">
              <JsonEditor
                v-if="responseIsJson"
                :model-value="prettyBody"
                :height="260"
                language="json"
                :readonly="true"
              />
              <pre v-else class="raw-pre pretty-fallback">{{
                lastResponse.encoding === 'base64'
                  ? '二进制响应，请在 Raw 查看 base64'
                  : lastResponse.body
              }}</pre>
            </el-tab-pane>
            <el-tab-pane label="Raw" name="raw">
              <pre class="raw-pre">{{ lastResponse.body }}</pre>
            </el-tab-pane>
            <el-tab-pane label="Headers" name="headers">
              <el-table
                :data="lastResponse.headers"
                size="small"
                border
                max-height="260"
                empty-text="无响应头"
              >
                <el-table-column prop="name" label="Name" min-width="120" show-overflow-tooltip />
                <el-table-column prop="value" label="Value" min-width="160" show-overflow-tooltip />
              </el-table>
            </el-tab-pane>
            <el-tab-pane label="校验" name="validation">
              <div v-if="validation" class="validation-block">
                <el-alert
                  :type="validation.passed ? 'success' : 'warning'"
                  :closable="false"
                  show-icon
                >
                  <template #title>
                    {{
                      validation.passed
                        ? '响应结构与定义一致'
                        : `发现 ${validation.issues.length} 处差异`
                    }}
                    <span class="muted">（校验字段 {{ validation.checked }} 个）</span>
                  </template>
                </el-alert>
                <el-table
                  v-if="validation.issues.length > 0"
                  :data="validation.issues"
                  size="small"
                  border
                  max-height="240"
                >
                  <el-table-column label="字段路径" min-width="140" show-overflow-tooltip>
                    <template #default="{ row }">
                      <code class="issue-path">{{ row.path }}</code>
                    </template>
                  </el-table-column>
                  <el-table-column label="问题" width="72" align="center">
                    <template #default="{ row }">
                      <el-tag size="small" :type="issueTagType(row.type)">
                        {{ issueLabel(row.type) }}
                      </el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column prop="expected" label="期望" min-width="80" show-overflow-tooltip />
                  <el-table-column prop="actual" label="实际" min-width="80" show-overflow-tooltip />
                  <el-table-column prop="message" label="说明" min-width="150" show-overflow-tooltip />
                </el-table>
              </div>
              <el-alert
                v-else-if="validationSkipped"
                type="info"
                :closable="false"
                show-icon
                :title="validationSkipped"
              />
              <div v-else class="muted empty-hint">发送请求后自动校验</div>
            </el-tab-pane>
            <el-tab-pane label="Cookies" name="cookies">
              <div v-if="lastResponse.cookies.length === 0" class="muted empty-hint">
                响应未设置 Cookie
              </div>
              <el-table v-else :data="lastResponse.cookies" size="small" border max-height="240">
                <el-table-column prop="name" label="Name" min-width="110" show-overflow-tooltip />
                <el-table-column prop="value" label="Value" min-width="140" show-overflow-tooltip />
                <el-table-column prop="domain" label="Domain" min-width="100" show-overflow-tooltip />
              </el-table>
            </el-tab-pane>
          </el-tabs>
        </template>
      </section>
    </div>

    <el-drawer v-model="testcaseDrawer" title="用例" size="460px" append-to-body>
      <div class="drawer-toolbar">
        <el-button size="small" :loading="loadingTestcases" @click="loadTestcases">刷新</el-button>
      </div>
      <el-table v-loading="loadingTestcases" :data="testcases" size="small" empty-text="暂无用例">
        <el-table-column prop="name" label="名称" min-width="140" show-overflow-tooltip />
        <el-table-column label="创建时间" min-width="130">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="110">
          <template #default="{ row }">
            <el-button
              link
              size="small"
              :loading="runningTestcaseId === row.id"
              @click="rerunTestcase(row)"
            >
              复跑
            </el-button>
            <el-button link size="small" type="danger" @click="removeTestcase(row)">
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <p class="muted drawer-hint">复跑会使用保存时的请求快照，并用当前接口响应定义重新校验。</p>
    </el-drawer>

    <el-dialog v-model="saveEndpointDialog" title="保存为接口" width="460px" append-to-body>
      <el-form label-width="72px" size="small" @submit.prevent>
        <el-form-item label="名称" required>
          <el-input v-model="endpointForm.name" placeholder="接口名称" />
        </el-form-item>
        <div class="form-row">
          <el-form-item label="方法" class="row-item">
            <el-select v-model="endpointForm.method" class="full-width">
              <el-option v-for="item in HTTP_METHODS" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
          <el-form-item label="路径" class="row-item grow" required>
            <el-input v-model="endpointForm.path" placeholder="/api/health" />
          </el-form-item>
        </div>
        <el-form-item label="目录">
          <el-tree-select
            v-model="endpointForm.folderId"
            :data="folderOptions"
            node-key="id"
            value-key="id"
            :props="{ label: 'name', children: 'children' }"
            check-strictly
            clearable
            placeholder="根级"
            class="full-width"
          />
        </el-form-item>
        <el-form-item label="模块">
          <el-select v-model="endpointForm.moduleId" clearable placeholder="未绑定" class="full-width">
            <el-option v-for="item in modules" :key="item.id" :label="item.name" :value="item.id" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="saveEndpointDialog = false">取消</el-button>
        <el-button type="primary" :loading="savingEndpoint" @click="submitSaveAsEndpoint">
          创建
        </el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="historyDrawer" title="请求历史" size="420px" append-to-body>
      <div class="history-toolbar">
        <span class="muted">最近 {{ history.length }} 条 · 保存在本机浏览器</span>
        <el-button size="small" text :disabled="history.length === 0" @click="clearHistory">
          清空
        </el-button>
      </div>

      <el-empty v-if="history.length === 0" description="暂无请求历史" :image-size="64" />

      <div v-for="entry in history" :key="entry.id" class="history-item">
        <div class="history-line">
          <span class="method-badge" :class="`method-${entry.method.toLowerCase()}`">
            {{ entry.method }}
          </span>
          <span class="history-url" :title="entry.url">{{ entry.url }}</span>
        </div>
        <div class="history-meta">
          <el-tag v-if="entry.status" size="small" :type="historyStatusType(entry.status)">
            {{ entry.status }}
          </el-tag>
          <span v-else class="muted">失败</span>
          <span class="muted">{{ entry.duration }} ms</span>
          <span class="muted">{{ formatHistoryTime(entry.at) }}</span>
          <span class="history-actions">
            <el-button size="small" text @click="restoreHistory(entry)">载入</el-button>
            <el-button size="small" text type="danger" @click="removeHistory(entry.id)">
              删除
            </el-button>
          </span>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import {
  buildRequestUrl,
  HTTP_METHODS,
  resolveProxyRequest,
  resolveRequestScopes,
  tryParseJson,
  validateAgainstSchema,
} from '@apiduck/shared'
import type {
  BodyType,
  CookieInfo,
  ModelSchemaEntry,
  Endpoint,
  Environment,
  FilePayload,
  FolderInfo,
  GlobalParam,
  GlobalVariable,
  HttpMethod,
  JsonSchema,
  KeyValue,
  ModuleInfo,
  ParamDef,
  ProxyBodyType,
  ProxyRequestPayload,
  ProxyResponseData,
  Testcase,
  ValidationIssueType,
  ValidationResult,
} from '@apiduck/shared'
import { Promotion, Upload } from '@element-plus/icons-vue'
import type { UploadFile } from 'element-plus'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, reactive, ref, watch } from 'vue'

import JsonEditor from '@/components/JsonEditor.vue'
import KeyValueTable from '@/components/KeyValueTable.vue'

import { executeProxyRequest, fetchProjectCookies, clearProjectCookies } from '@/api/proxy'
import { createTestcase, deleteTestcase, listTestcases, runTestcase } from '@/api/testcases'
import { createEndpoint } from '@/api/workspace'
import { isInheritedDisabled } from '@/utils/inheritedParams'

const props = defineProps<{
  projectId: string
  endpoint: Endpoint | null
  environment: Environment | null
  modules: ModuleInfo[]
  folders: FolderInfo[]
  models: ModelSchemaEntry[]
  globalVariables: GlobalVariable[]
  globalParams: GlobalParam[]
}>()

const emit = defineEmits<{
  (e: 'saved-endpoint', endpoint: Endpoint): void
}>()

const BODY_TYPES: Array<{ label: string; value: ProxyBodyType }> = [
  { label: 'none', value: 'none' },
  { label: 'JSON', value: 'json' },
  { label: 'XML', value: 'xml' },
  { label: 'Raw', value: 'raw' },
  { label: 'URL Encoded', value: 'form-urlencoded' },
  { label: 'Form Data', value: 'form-data' },
  { label: 'Binary', value: 'binary' },
]

const ISSUE_LABELS: Record<ValidationIssueType, string> = {
  missing: '缺失',
  type: '类型',
  extra: '多余',
  enum: '枚举',
  format: '格式',
  ref: '引用',
}

// ============ 请求状态 ============
const method = ref<HttpMethod>('GET')
const url = ref('')
const query = ref<KeyValue[]>([])
const pathParams = ref<KeyValue[]>([])
const headers = ref<KeyValue[]>([])
const cookies = ref<KeyValue[]>([])
const bodyType = ref<ProxyBodyType>('none')
const bodyText = ref('')
const formFields = ref<KeyValue[]>([])
const files = ref<FilePayload[]>([])
const timeout = ref(30000)
const selfSigned = ref(true)
const followRedirects = ref(true)
const useCookieJar = ref(true)

const activeRequestTab = ref<'params' | 'headers' | 'body' | 'cookies' | 'settings'>('params')
const activeResponseTab = ref<'pretty' | 'raw' | 'headers' | 'validation' | 'cookies'>('pretty')

const sending = ref(false)
const lastResponse = ref<ProxyResponseData | null>(null)
const lastRequest = ref<ProxyRequestPayload | null>(null)
const validation = ref<ValidationResult | null>(null)
const validationSkipped = ref('')
const jarCookies = ref<CookieInfo[]>([])

const testcaseDrawer = ref(false)
const testcases = ref<Testcase[]>([])
const loadingTestcases = ref(false)
const runningTestcaseId = ref<string | null>(null)

// ============ Base URL / 变量 ============
const activeModule = computed(
  () => props.modules.find((item) => item.id === props.endpoint?.moduleId) ?? null,
)

const baseUrl = computed(() => {
  const endpoint = props.endpoint
  if (!endpoint?.moduleId) return activeModule.value?.baseUrl ?? ''
  return props.environment?.baseUrls[endpoint.moduleId] ?? activeModule.value?.baseUrl ?? ''
})

const variableScopes = computed(() => {
  const globalVariables: Record<string, string> = {}
  for (const item of props.globalVariables) globalVariables[item.key] = item.value

  return resolveRequestScopes({
    environmentVariables: props.environment?.variables ?? {},
    globalVariables,
    moduleBaseUrl: baseUrl.value,
  })
})

/** 项目级全局参数按位置转成 KeyValue 列表（仅启用项） */
function globalParamsFor(location: GlobalParam['location']): KeyValue[] {
  return props.globalParams
    .filter((p) => p.location === location && p.enabled !== false && p.key.trim())
    .map((p) => ({ key: p.key, value: p.value, enabled: true, description: p.description }))
}

/** 合并多层全局参数：用户/接口/目录 > 环境全局 > 项目全局，同名后者仅补缺 */
function mergeGlobalPairs(user: KeyValue[], ...layers: Array<KeyValue[] | undefined>): KeyValue[] {
  let result = user.map((item) => ({ ...item }))
  for (const layer of layers) {
    if (!layer || layer.length === 0) continue
    const seen = new Set(
      result
        .filter((item) => item.enabled !== false && item.key.trim())
        .map((item) => item.key.trim().toLowerCase()),
    )
    for (const item of layer) {
      if (item.enabled === false) continue
      const key = item.key.trim()
      if (!key) continue
      if (seen.has(key.toLowerCase())) continue
      result.push({ ...item })
      seen.add(key.toLowerCase())
    }
  }
  return result
}

/** 接口主动禁用的继承参数配置 */
const disabledInherited = computed(() => props.endpoint?.disabledInherited)

function isDisabledAt(name: string, location: 'query' | 'header' | 'cookie'): boolean {
  return isInheritedDisabled(name, location, disabledInherited.value)
}

/** 从合并结果中移除「被接口禁用且非接口自有」的继承参数（接口自有的同名参数不受禁用影响） */
function stripDisabled(
  items: KeyValue[],
  location: 'query' | 'header' | 'cookie',
): KeyValue[] {
  const own = new Set(
    (props.endpoint?.params[location] ?? [])
      .map((def) => def.name.trim().toLowerCase())
      .filter(Boolean),
  )
  return items.filter((item) => {
    const key = item.key.trim()
    if (!key || !isDisabledAt(key, location)) return true
    return own.has(key.toLowerCase())
  })
}

const effectiveQuery = computed(() =>
  stripDisabled(
    mergeGlobalPairs(query.value, props.environment?.globalQuery, globalParamsFor('query')),
    'query',
  ),
)
const effectiveHeaders = computed(() =>
  stripDisabled(
    mergeGlobalPairs(headers.value, props.environment?.globalHeaders, globalParamsFor('header')),
    'header',
  ),
)
const effectiveCookies = computed(() =>
  stripDisabled(
    mergeGlobalPairs(cookies.value, props.environment?.globalCookies, globalParamsFor('cookie')),
    'cookie',
  ),
)

const envGlobalsActive = computed(() => {
  const envCount =
    (props.environment?.globalQuery?.length ?? 0) +
    (props.environment?.globalHeaders?.length ?? 0) +
    (props.environment?.globalCookies?.length ?? 0)
  return envCount + props.globalParams.length > 0
})

const rawPayload = computed<ProxyRequestPayload>(() => ({
  method: method.value,
  url: buildRequestUrl({
    baseUrl: baseUrl.value,
    path: url.value,
    pathParams: pathParams.value,
    query: effectiveQuery.value,
  }),
  headers: effectiveHeaders.value,
  cookies: effectiveCookies.value,
  bodyType: bodyType.value,
  body: bodyText.value,
  form: formFields.value,
  files: files.value,
  timeout: timeout.value,
  selfSigned: selfSigned.value,
  followRedirects: followRedirects.value,
  useCookieJar: useCookieJar.value,
}))

const resolutionPreview = computed(() =>
  resolveProxyRequest(rawPayload.value, variableScopes.value),
)

const unresolvedVariables = computed(() => resolutionPreview.value.unresolved)
const resolvedUrl = computed(() => resolutionPreview.value.payload.url)

const urlError = computed(() => {
  const value = resolvedUrl.value
  if (!value) return '请填写请求 URL'
  if (/\{\{[^}]+\}\}/.test(value)) return '存在未解析变量'
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '仅支持 http/https'
    return ''
  } catch {
    return 'URL 格式不正确'
  }
})

const canSend = computed(() => !sending.value && !urlError.value)

const modelEntries = computed(() =>
  props.models.map((model) => ({ name: model.name, schema: model.schema })),
)

// ============ 响应展示 ============
const parsedResponse = computed(() => {
  const response = lastResponse.value
  if (!response || response.encoding !== 'text') return undefined
  return tryParseJson(response.body)
})

const responseIsJson = computed(() => parsedResponse.value !== undefined)

const prettyBody = computed(() => {
  const response = lastResponse.value
  if (!response) return ''
  if (response.encoding !== 'text') return response.body
  const parsed = parsedResponse.value
  return parsed === undefined ? response.body : JSON.stringify(parsed, null, 2)
})

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function statusTagType(status: number): 'success' | 'warning' | 'danger' | 'info' {
  if (status >= 200 && status < 300) return 'success'
  if (status >= 300 && status < 400) return 'warning'
  if (status >= 400) return 'danger'
  return 'info'
}

function issueLabel(type: ValidationIssueType): string {
  return ISSUE_LABELS[type] ?? type
}

function issueTagType(type: ValidationIssueType): 'danger' | 'warning' | 'info' {
  if (type === 'missing' || type === 'type') return 'danger'
  if (type === 'extra') return 'warning'
  return 'info'
}

// ============ 从接口同步请求参数 ============
function toPairs(defs: Array<{ name: string; example?: string; defaultValue?: string }>): KeyValue[] {
  return defs.map((def) => ({
    key: def.name,
    value: def.example ?? def.defaultValue ?? '',
    enabled: true,
  }))
}

/** 目录链（根 → 当前），用于合并目录级公共参数 */
function folderChain(folderId: string | null): FolderInfo[] {
  const byId = new Map(props.folders.map((folder) => [folder.id, folder]))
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

/** 合并两组参数，后者的同名参数覆盖前者，空名行保留 */
function mergeParamDefs(base: ParamDef[], own: ParamDef[]): ParamDef[] {
  const merged = base.map((item) => ({ ...item }))
  const indexByName = new Map<string, number>()
  merged.forEach((item, index) => {
    const name = item.name.trim()
    if (name) indexByName.set(name, index)
  })
  for (const item of own) {
    const name = item.name.trim()
    const index = name ? indexByName.get(name) : undefined
    if (index === undefined) {
      if (name) indexByName.set(name, merged.length)
      merged.push({ ...item })
    } else {
      merged[index] = { ...item }
    }
  }
  return merged
}

function sampleFromSchema(schema: JsonSchema | undefined, depth = 0): unknown {
  if (!schema || depth > 8) return null
  if (schema.example !== undefined) return schema.example
  if (schema.default !== undefined) return schema.default
  if (schema.$ref) return {}
  if (schema.properties) {
    const result: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(schema.properties)) {
      result[key] = sampleFromSchema(child, depth + 1)
    }
    return result
  }
  if (schema.type === 'array') return [sampleFromSchema(schema.items, depth + 1)]
  if (schema.type === 'integer' || schema.type === 'number') return 0
  if (schema.type === 'boolean') return false
  if (schema.type === 'string') return ''
  return {}
}

function toProxyBodyType(type: BodyType): ProxyBodyType {
  return type === 'graphql' ? 'raw' : type
}

function syncFromEndpoint(): void {
  const endpoint = props.endpoint
  if (!endpoint) {
    method.value = 'GET'
    url.value = ''
    query.value = []
    pathParams.value = []
    headers.value = []
    cookies.value = []
    bodyType.value = 'none'
    bodyText.value = ''
    formFields.value = []
    files.value = []
    return
  }

  method.value = endpoint.method
  url.value = buildRequestUrl({ baseUrl: baseUrl.value, path: endpoint.path })
  const chain = folderChain(endpoint.folderId)
  const folderQuery = chain.reduce<ParamDef[]>(
    (list, folder) =>
      mergeParamDefs(
        list,
        folder.params.query.filter((def) => !isDisabledAt(def.name, 'query')),
      ),
    [],
  )
  const folderHeader = chain.reduce<ParamDef[]>(
    (list, folder) =>
      mergeParamDefs(
        list,
        folder.params.header.filter((def) => !isDisabledAt(def.name, 'header')),
      ),
    [],
  )
  const folderCookie = chain.reduce<ParamDef[]>(
    (list, folder) =>
      mergeParamDefs(
        list,
        folder.params.cookie.filter((def) => !isDisabledAt(def.name, 'cookie')),
      ),
    [],
  )
  pathParams.value = toPairs(endpoint.params.path)
  query.value = toPairs(mergeParamDefs(folderQuery, endpoint.params.query))
  headers.value = toPairs(mergeParamDefs(folderHeader, endpoint.params.header))
  cookies.value = toPairs(mergeParamDefs(folderCookie, endpoint.params.cookie))
  bodyType.value = toProxyBodyType(endpoint.bodyType)
  bodyText.value =
    bodyType.value === 'json'
      ? JSON.stringify(sampleFromSchema(endpoint.bodySchema), null, 2)
      : ''
  formFields.value = []
  files.value = []
}

watch(
  () => props.endpoint?.id,
  () => {
    syncFromEndpoint()
    lastResponse.value = null
    lastRequest.value = null
    validation.value = null
    validationSkipped.value = ''
    testcases.value = []
    testcaseDrawer.value = false
  },
  { immediate: true },
)

watch(
  () => props.environment?.id,
  () => {
    if (props.endpoint) {
      url.value = buildRequestUrl({ baseUrl: baseUrl.value, path: props.endpoint.path })
    }
  },
)

// ============ 发送与校验 ============
function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : '操作失败'
}

function validateResponse(response: ProxyResponseData): void {
  validation.value = null
  validationSkipped.value = ''

  const endpoint = props.endpoint
  if (!endpoint) {
    validationSkipped.value = '快捷调试没有响应定义，跳过自动校验'
    return
  }
  const responseDef = endpoint.responses.find((item) => item.statusCode === response.status)
  if (!responseDef?.schema) {
    validationSkipped.value = `接口未定义状态码 ${response.status} 的响应结构`
    return
  }
  if (response.encoding !== 'text') {
    validationSkipped.value = '二进制响应不参与结构校验'
    return
  }
  const body = tryParseJson(response.body)
  if (body === undefined) {
    validationSkipped.value = '响应不是 JSON，跳过结构校验'
    return
  }

  validation.value = validateAgainstSchema(body, responseDef.schema, {
    models: modelEntries.value,
  })
}

async function refreshJar(): Promise<void> {
  try {
    jarCookies.value = await fetchProjectCookies(props.projectId)
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

async function clearJar(): Promise<void> {
  try {
    await clearProjectCookies(props.projectId)
    jarCookies.value = []
    ElMessage.success('项目 Cookie 已清空')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

async function send(): Promise<void> {
  if (sending.value) return
  if (urlError.value) {
    ElMessage.warning(urlError.value)
    return
  }

  sending.value = true
  const payload = resolutionPreview.value.payload
  try {
    const response = await executeProxyRequest(props.projectId, payload)
    lastResponse.value = response
    lastRequest.value = payload
    jarCookies.value = response.cookies
    activeResponseTab.value =
      response.encoding === 'text' && tryParseJson(response.body) !== undefined ? 'pretty' : 'raw'
    validateResponse(response)
    pushHistory(response.status, response.duration)
  } catch (cause) {
    pushHistory(0, 0)
    ElMessage.error(errorMessage(cause))
  } finally {
    sending.value = false
  }
}

watch([activeRequestTab, activeResponseTab], ([requestTab, responseTab]) => {
  if (requestTab === 'cookies' || responseTab === 'cookies') void refreshJar()
})

// ============ 请求历史 ============
interface HistorySnapshot {
  method: HttpMethod
  url: string
  query: KeyValue[]
  pathParams: KeyValue[]
  headers: KeyValue[]
  cookies: KeyValue[]
  bodyType: ProxyBodyType
  body: string
  timeout: number
  selfSigned: boolean
  followRedirects: boolean
  useCookieJar: boolean
}

interface HistoryEntry {
  id: string
  method: HttpMethod
  url: string
  status: number
  duration: number
  at: string
  snapshot: HistorySnapshot
}

const HISTORY_LIMIT = 50
const historyDrawer = ref(false)
const history = ref<HistoryEntry[]>([])

function historyKey(): string {
  return `apiduck:request-history:${props.projectId}`
}

function loadHistory(): void {
  try {
    const raw = localStorage.getItem(historyKey())
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    history.value = Array.isArray(parsed) ? (parsed as HistoryEntry[]) : []
  } catch {
    history.value = []
  }
}

function persistHistory(): void {
  try {
    localStorage.setItem(historyKey(), JSON.stringify(history.value.slice(0, HISTORY_LIMIT)))
  } catch {
    // 浏览器存储不可用时忽略
  }
}

function cloneRows(rows: KeyValue[]): KeyValue[] {
  return rows.map((item) => ({ ...item }))
}

function pushHistory(status: number, duration: number): void {
  const snapshot: HistorySnapshot = {
    method: method.value,
    url: url.value,
    query: cloneRows(query.value),
    pathParams: cloneRows(pathParams.value),
    headers: cloneRows(headers.value),
    cookies: cloneRows(cookies.value),
    bodyType: bodyType.value,
    body: bodyText.value,
    timeout: timeout.value,
    selfSigned: selfSigned.value,
    followRedirects: followRedirects.value,
    useCookieJar: useCookieJar.value,
  }

  history.value = [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      method: method.value,
      url: resolvedUrl.value || url.value,
      status,
      duration,
      at: new Date().toISOString(),
      snapshot,
    },
    ...history.value,
  ].slice(0, HISTORY_LIMIT)
  persistHistory()
}

function restoreHistory(entry: HistoryEntry): void {
  const snapshot = entry.snapshot
  method.value = snapshot.method
  url.value = snapshot.url
  query.value = cloneRows(snapshot.query)
  pathParams.value = cloneRows(snapshot.pathParams)
  headers.value = cloneRows(snapshot.headers)
  cookies.value = cloneRows(snapshot.cookies)
  bodyType.value = snapshot.bodyType
  bodyText.value = snapshot.body
  timeout.value = snapshot.timeout
  selfSigned.value = snapshot.selfSigned
  followRedirects.value = snapshot.followRedirects
  useCookieJar.value = snapshot.useCookieJar
  historyDrawer.value = false
  ElMessage.success('已载入历史请求')
}

function removeHistory(id: string): void {
  history.value = history.value.filter((item) => item.id !== id)
  persistHistory()
}

function clearHistory(): void {
  history.value = []
  persistHistory()
}

function historyStatusType(status: number): 'success' | 'warning' | 'danger' | 'info' {
  if (status >= 200 && status < 300) return 'success'
  if (status >= 300 && status < 400) return 'info'
  if (status >= 400 && status < 500) return 'warning'
  return 'danger'
}

function formatHistoryTime(value: string): string {
  return new Date(value).toLocaleString()
}

watch(() => props.projectId, loadHistory, { immediate: true })

// ============ 文件 ============
function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'))
    reader.readAsDataURL(file)
  })
}

async function onFileChange(uploadFile: UploadFile): Promise<void> {
  const raw = uploadFile.raw
  if (!raw) return
  try {
    const contentBase64 = await readFileAsBase64(raw)
    files.value.push({
      key: 'file',
      filename: raw.name,
      contentType: raw.type || undefined,
      contentBase64,
    })
    if (bodyType.value !== 'form-data' && bodyType.value !== 'binary') {
      bodyType.value = 'form-data'
    }
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

// ============ 用例 ============
function formatTime(value: string): string {
  return new Date(value).toLocaleString()
}

async function loadTestcases(): Promise<void> {
  const endpoint = props.endpoint
  if (!endpoint) return
  loadingTestcases.value = true
  try {
    testcases.value = await listTestcases(endpoint.id)
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    loadingTestcases.value = false
  }
}

async function openTestcases(): Promise<void> {
  if (!props.endpoint) return
  testcaseDrawer.value = true
  await loadTestcases()
}

async function saveAsTestcase(): Promise<void> {
  const endpoint = props.endpoint
  if (!endpoint) {
    ElMessage.warning('快捷调试请先保存为接口')
    return
  }
  if (!lastRequest.value) {
    ElMessage.warning('请先发送一次请求')
    return
  }

  let name = ''
  try {
    const result = await ElMessageBox.prompt('用例名称', '保存为用例', {
      inputValue: `${endpoint.name} ${new Date().toLocaleString()}`,
      confirmButtonText: '保存',
      cancelButtonText: '取消',
      inputValidator: (value: string) => Boolean(value?.trim()) || '请输入名称',
    })
    name = result.value.trim()
  } catch {
    return
  }

  try {
    await createTestcase(endpoint.id, {
      name,
      requestSnapshot: lastRequest.value as unknown as Record<string, unknown>,
      assertions: validation.value?.issues ?? [],
    })
    ElMessage.success('用例已保存')
    if (testcaseDrawer.value) await loadTestcases()
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

async function rerunTestcase(row: Record<string, unknown>): Promise<void> {
  const testcase = row as unknown as Testcase
  runningTestcaseId.value = testcase.id
  try {
    const result = await runTestcase(testcase.id)
    lastResponse.value = result.response
    lastRequest.value = testcase.requestSnapshot as unknown as ProxyRequestPayload
    validation.value = result.validation
    validationSkipped.value = result.validation ? '' : '该用例复跑时没有可用的响应结构定义'
    jarCookies.value = result.response.cookies
    activeResponseTab.value =
      result.response.encoding === 'text' &&
      tryParseJson(result.response.body) !== undefined
        ? 'pretty'
        : 'raw'
    ElMessage.success('用例复跑完成')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    runningTestcaseId.value = null
  }
}

async function removeTestcase(row: Record<string, unknown>): Promise<void> {
  const testcase = row as unknown as Testcase
  try {
    await ElMessageBox.confirm(`删除用例「${testcase.name}」？`, '删除用例', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await deleteTestcase(testcase.id)
    await loadTestcases()
    ElMessage.success('用例已删除')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

// ============ 快捷调试保存为接口 ============
interface FolderOption {
  id: string
  name: string
  children: FolderOption[]
}

const folderOptions = computed<FolderOption[]>(() => {
  const map = new Map<string, FolderOption>()
  for (const folder of props.folders) {
    map.set(folder.id, { id: folder.id, name: folder.name, children: [] })
  }
  const roots: FolderOption[] = []
  for (const folder of props.folders) {
    const node = map.get(folder.id)
    if (!node) continue
    const parent = folder.parentId ? map.get(folder.parentId) : null
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  return roots
})

const saveEndpointDialog = ref(false)
const savingEndpoint = ref(false)
const endpointForm = reactive({
  name: '',
  method: 'GET' as HttpMethod,
  path: '',
  folderId: null as string | null,
  moduleId: '',
})

function openSaveAsEndpoint(): void {
  endpointForm.name = ''
  endpointForm.method = method.value
  endpointForm.folderId = null
  endpointForm.moduleId = props.modules[0]?.id ?? ''
  try {
    endpointForm.path = new URL(resolvedUrl.value).pathname || '/'
  } catch {
    endpointForm.path = url.value || '/'
  }
  saveEndpointDialog.value = true
}

async function submitSaveAsEndpoint(): Promise<void> {
  if (!endpointForm.name.trim()) {
    ElMessage.warning('请输入接口名称')
    return
  }
  if (!endpointForm.path.trim()) {
    ElMessage.warning('请输入接口路径')
    return
  }

  savingEndpoint.value = true
  try {
    const created = await createEndpoint(props.projectId, {
      name: endpointForm.name.trim(),
      method: endpointForm.method,
      path: endpointForm.path.trim(),
      folderId: endpointForm.folderId,
      moduleId: endpointForm.moduleId || null,
    })
    saveEndpointDialog.value = false
    emit('saved-endpoint', created)
    ElMessage.success('接口已创建')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    savingEndpoint.value = false
  }
}

defineExpose({ send })
</script>

<style scoped>
.debug-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.debug-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--ap-border);
  flex-shrink: 0;
}

.debug-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ap-text-muted);
}

.debug-head-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.debug-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 10px 12px 20px;
}

.quick-tip {
  margin-bottom: 8px;
}

.url-row {
  display: flex;
  gap: 6px;
}

.method-select {
  width: 112px;
  flex-shrink: 0;
}

.method-select :deep(.el-select__selected-item) {
  font-size: 12px;
}

.url-input {
  flex: 1;
  min-width: 0;
}

.url-input.has-error :deep(.el-input__wrapper) {
  box-shadow: 0 0 0 1px #e03131 inset;
}

.resolved-url {
  margin-top: 6px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--ap-text-muted);
  word-break: break-all;
}

.resolved-url.error {
  color: #e03131;
}

.env-globals-hint {
  margin-top: 4px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--ap-text-muted);
}

.var-alert {
  margin-top: 8px;
}

.var-alert :deep(.el-alert__title) {
  font-size: 12px;
}

.request-tabs {
  margin-top: 8px;
}

.request-tabs :deep(.el-tabs__header) {
  margin-bottom: 8px;
}

.request-tabs :deep(.el-tabs__item) {
  height: 30px;
  line-height: 30px;
  padding: 0 10px;
  font-size: 12px;
}

.request-tabs :deep(.el-tabs__content) {
  overflow: visible;
}

.section-label {
  margin: 6px 0;
  font-size: 12px;
  color: var(--ap-text-muted);
}

.path-label,
.jar-label {
  margin-top: 12px;
}

.body-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.body-type {
  width: 150px;
}

.body-hint {
  font-size: 12px;
}

.file-block {
  margin-top: 10px;
}

.file-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.file-key {
  width: 110px;
  flex-shrink: 0;
}

.file-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
}

.cookie-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}

.empty-hint {
  padding: 8px 0;
  font-size: 12px;
}

.jar-row {
  display: flex;
  gap: 8px;
  padding: 4px 0;
  border-bottom: 1px dashed var(--ap-border);
  font-size: 12px;
}

.jar-name {
  flex-shrink: 0;
  font-weight: 600;
}

.jar-value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ap-text-muted);
}

.send-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 6px;
}

.shortcut-hint {
  font-size: 11px;
}

.response-block {
  margin-top: 18px;
  padding-top: 12px;
  border-top: 1px solid var(--ap-border);
}

.section-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.section-title {
  font-size: 13px;
  font-weight: 600;
}

.response-meta {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
}

.response-tabs {
  margin-top: 8px;
}

.response-tabs :deep(.el-tabs__item) {
  height: 30px;
  line-height: 30px;
  padding: 0 10px;
  font-size: 12px;
}

.response-tabs :deep(.el-tabs__content) {
  overflow: visible;
}

.raw-pre {
  max-height: 260px;
  margin: 0;
  padding: 10px;
  overflow: auto;
  background: #f8f9fb;
  border: 1px solid var(--ap-border);
  border-radius: 4px;
  font-size: 11px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}

.pretty-fallback {
  color: var(--ap-text-muted);
}

.validation-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.issue-path {
  font-size: 11px;
}

.full-width {
  width: 100%;
}

.drawer-toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 8px;
}

.drawer-hint {
  margin-top: 12px;
  font-size: 12px;
  line-height: 1.6;
}

.form-row {
  display: flex;
  gap: 10px;
}

.row-item {
  flex: 1;
  min-width: 0;
}

.row-item.grow {
  flex: 2;
}

.history-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.history-item {
  padding: 10px 0;
  border-bottom: 1px solid var(--ap-border);
}

.history-line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.history-url {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.history-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  flex-wrap: wrap;
}

.history-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
}

.method-badge {
  flex-shrink: 0;
  min-width: 46px;
  text-align: center;
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  color: #fff;
  background: #8a919f;
}

.method-get { background: #2f9e44; }
.method-post { background: #1f6feb; }
.method-put { background: #d9480f; }
.method-patch { background: #9c36b5; }
.method-delete { background: #e03131; }
.method-head, .method-options { background: #495057; }
</style>
