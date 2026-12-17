<template>
  <div class="doc-page" :style="themeStyle">
    <header class="doc-header">
      <div class="doc-brand">
        <img v-if="isImageLogo" :src="logoValue" alt="logo" class="doc-logo-img" />
        <span v-else class="doc-logo">{{ logoValue || siteInitial }}</span>
        <div class="doc-brand-text">
          <div class="doc-site-name">{{ siteName }}</div>
          <div class="doc-project-name">{{ meta?.projectName }}</div>
        </div>
      </div>
      <div class="doc-header-right">
        <el-tag v-if="meta" size="small" effect="plain">{{ meta.endpointCount }} 个接口</el-tag>
        <el-button v-if="content" size="small" text @click="refresh">
          <el-icon><Refresh /></el-icon>
        </el-button>
        <span class="doc-powered">由 Apiduck 生成</span>
      </div>
    </header>

    <div v-if="loading" v-loading="true" class="doc-state" />

    <div v-else-if="errorMessage" class="doc-state">
      <el-result icon="warning" :title="errorMessage" sub-title="请确认链接是否正确，或联系文档维护人">
        <template #extra>
          <el-button size="small" @click="reloadAll">重试</el-button>
        </template>
      </el-result>
    </div>

    <div v-else-if="locked" class="doc-state doc-gate">
      <div class="gate-card">
        <div class="gate-logo">{{ logoValue || siteInitial }}</div>
        <h2>{{ meta?.name ?? 'API 文档' }}</h2>
        <p class="gate-hint">该文档已设置访问密码，请输入后查看</p>
        <el-input
          v-model="passwordInput"
          type="password"
          show-password
          placeholder="访问密码"
          size="large"
          @keyup.enter="unlock"
        />
        <el-button type="primary" size="large" class="gate-button" :loading="unlocking" @click="unlock">
          进入文档
        </el-button>
        <p v-if="gateError" class="gate-error">{{ gateError }}</p>
      </div>
    </div>

    <div v-else-if="content" class="doc-body">
      <aside class="doc-nav">
        <el-input v-model="search" size="small" placeholder="搜索接口名称 / 路径" clearable class="nav-search" />
        <div class="nav-list">
          <div v-for="group in groups" :key="group.key" class="nav-group">
            <div class="nav-group-title">{{ group.title }}</div>
            <button
              v-for="item in group.endpoints"
              :key="item.id"
              type="button"
              class="nav-item"
              :class="{ active: item.id === activeId }"
              @click="selectEndpoint(item.id)"
            >
              <span class="method-badge" :class="`method-${item.method.toLowerCase()}`">
                {{ item.method }}
              </span>
              <span class="nav-item-name">{{ item.name }}</span>
            </button>
          </div>
          <div v-if="groups.length === 0" class="nav-empty">没有匹配的接口</div>
        </div>
      </aside>

      <main ref="mainRef" class="doc-main">
        <template v-if="endpoint">
          <div class="endpoint-head">
            <div class="endpoint-title-row">
              <h1>{{ endpoint.name }}</h1>
              <el-tag v-if="endpoint.status === 'deprecated'" size="small" type="danger" effect="plain">
                已废弃
              </el-tag>
              <el-tag v-else-if="endpoint.status === 'developing'" size="small" type="warning" effect="plain">
                开发中
              </el-tag>
              <el-tag v-else size="small" type="success" effect="plain">已上线</el-tag>
              <el-tag size="small" type="info" effect="plain">v{{ endpoint.version }}</el-tag>
            </div>

            <div class="endpoint-meta">
              <span class="method-badge big" :class="`method-${endpoint.method.toLowerCase()}`">
                {{ endpoint.method }}
              </span>
              <code class="endpoint-path">{{ endpoint.path }}</code>
              <el-button size="small" text @click="copyText(endpoint.path, '路径已复制')">复制</el-button>
              <span v-if="folderPath" class="muted">{{ folderPath }}</span>
            </div>

            <div v-if="endpoint.tags.length" class="endpoint-tags">
              <el-tag v-for="tag in endpoint.tags" :key="tag" size="small" effect="plain">{{ tag }}</el-tag>
            </div>

            <!-- eslint-disable-next-line vue/no-v-html -- renderMarkdown 已转义全部 HTML，输出可信 -->
            <div v-if="descriptionHtml" class="md-body" v-html="descriptionHtml" />
          </div>

          <el-tabs v-model="activeTab" class="doc-tabs">
            <el-tab-pane label="接口文档" name="doc">
              <div v-if="paramGroups.length > 0" class="doc-section">
                <h2 class="section-heading">请求参数</h2>
                <template v-for="group in paramGroups" :key="group.location">
                  <h3 class="sub-heading">{{ group.label }}</h3>
                  <el-table :data="group.list" size="small" border class="param-table">
                    <el-table-column label="参数名" min-width="130">
                      <template #default="{ row }">
                        <code class="param-name">{{ (row as ParamDef).name }}</code>
                      </template>
                    </el-table-column>
                    <el-table-column label="类型" width="90">
                      <template #default="{ row }">
                        <span class="muted">{{ (row as ParamDef).type }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column label="必填" width="64" align="center">
                      <template #default="{ row }">
                        <span v-if="(row as ParamDef).required" class="required-mark">是</span>
                        <span v-else class="muted">否</span>
                      </template>
                    </el-table-column>
                    <el-table-column label="说明" min-width="150" show-overflow-tooltip>
                      <template #default="{ row }">
                        {{ (row as ParamDef).description || '—' }}
                      </template>
                    </el-table-column>
                    <el-table-column label="示例" min-width="110" show-overflow-tooltip>
                      <template #default="{ row }">
                        <code v-if="(row as ParamDef).example" class="example-text">
                          {{ (row as ParamDef).example }}
                        </code>
                        <span v-else class="muted">—</span>
                      </template>
                    </el-table-column>
                  </el-table>
                </template>
              </div>

              <div class="doc-section">
                <h2 class="section-heading">请求体</h2>
                <template v-if="endpoint.bodyType !== 'none'">
                  <div class="muted body-type-hint">Content-Type: {{ bodyTypeLabel }}</div>
                  <DocSchemaTable
                    v-if="hasBodySchema"
                    :schema="endpoint.bodySchema"
                    :models="content.models"
                    root-name="body"
                  />
                  <div v-else class="muted empty-hint">未定义请求体结构</div>
                </template>
                <div v-else class="muted empty-hint">该接口无请求体</div>
              </div>

              <div class="doc-section">
                <h2 class="section-heading">响应</h2>
                <el-tabs v-if="endpoint.responses.length > 0" v-model="activeResponseName" type="card">
                  <el-tab-pane
                    v-for="(def, index) in endpoint.responses"
                    :key="def.id"
                    :name="String(index)"
                    :label="`${def.statusCode}${def.name ? ' ' + def.name : ''}`"
                  >
                    <div class="response-pane">
                      <div class="response-head-row">
                        <el-tag size="small" :type="statusTagType(def.statusCode)">
                          {{ def.statusCode }}
                        </el-tag>
                        <span v-if="def.description" class="muted">{{ def.description }}</span>
                        <el-button
                          v-if="responseExamples[index]"
                          size="small"
                          text
                          @click="copyText(responseExamples[index], '示例已复制')"
                        >
                          复制示例
                        </el-button>
                      </div>
                      <div v-if="def.headers && def.headers.length" class="response-headers">
                        <h4 class="sub-heading">响应头</h4>
                        <el-table :data="def.headers" size="small" border>
                          <el-table-column label="Name" min-width="120">
                            <template #default="{ row }">{{ (row as ParamDef).name }}</template>
                          </el-table-column>
                          <el-table-column label="说明" min-width="150">
                            <template #default="{ row }">{{ (row as ParamDef).description || '—' }}</template>
                          </el-table-column>
                        </el-table>
                      </div>
                      <pre v-if="responseExamples[index]" class="example-pre">{{
                        responseExamples[index]
                      }}</pre>
                      <DocSchemaTable
                        v-else-if="def.schema && Object.keys(def.schema).length > 0"
                        :schema="def.schema"
                        :models="content.models"
                        root-name="response"
                      />
                      <div v-else class="muted empty-hint">未定义响应结构</div>
                    </div>
                  </el-tab-pane>
                </el-tabs>
                <div v-else class="muted empty-hint">未定义响应</div>
              </div>
            </el-tab-pane>

            <el-tab-pane label="在线调试" name="debug">
              <div class="debug-hint">
                <el-tag size="small" type="info" effect="plain">只读模式</el-tag>
                <span class="muted">可发送真实请求，不会修改接口定义</span>
              </div>

              <div class="debug-toolbar">
                <el-select v-model="debugEnvId" size="small" class="debug-env" placeholder="环境">
                  <el-option
                    v-for="env in content.environments"
                    :key="env.id"
                    :label="env.isDefault ? `${env.name}（默认）` : env.name"
                    :value="env.id"
                  />
                </el-select>
                <code class="debug-url">{{ resolvedUrl }}</code>
                <el-button size="small" text @click="copyText(resolvedUrl, 'URL 已复制')">复制</el-button>
              </div>

              <el-alert
                v-if="unresolvedVariables.length > 0"
                type="warning"
                :closable="false"
                show-icon
                class="debug-alert"
                :title="`未解析变量：${unresolvedVariables.join('、')}`"
              />

              <div v-if="debugBaseUrl" class="debug-base">
                <span class="muted">Base URL</span>
                <code>{{ debugBaseUrl }}</code>
              </div>
              <div v-else class="debug-base">
                <span class="muted">当前环境未配置 Base URL，请在下方直接填写完整地址</span>
              </div>

              <el-input
                v-model="urlOverride"
                size="small"
                class="debug-url-input"
                placeholder="完整请求地址（留空则按 Base URL + 路径拼接）"
              />

              <div class="debug-grid">
                <div v-for="group in debugGroups" :key="group.key" class="debug-field-group">
                  <div class="debug-group-title">{{ group.label }}</div>
                  <div v-for="(row, index) in group.rows" :key="`${group.key}-${index}`" class="debug-row">
                    <el-input v-model="row.key" size="small" class="debug-key" :placeholder="group.keyPlaceholder" />
                    <el-input v-model="row.value" size="small" class="debug-value" placeholder="值（支持 {{变量}}）" />
                    <el-button size="small" text type="danger" @click="group.rows.splice(index, 1)">
                      <el-icon><Delete /></el-icon>
                    </el-button>
                  </div>
                  <el-button size="small" text @click="group.rows.push({ key: '', value: '', enabled: true })">
                    + 添加
                  </el-button>
                </div>
              </div>

              <div v-if="endpoint.bodyType !== 'none'" class="debug-body">
                <div class="debug-group-title">
                  请求体
                  <span class="muted">（{{ bodyTypeLabel }}）</span>
                </div>
                <el-input v-model="bodyText" type="textarea" :rows="7" placeholder="请求体内容" />
              </div>

              <div class="debug-send-row">
                <el-button type="primary" size="small" :loading="sending" @click="send">
                  发送请求
                </el-button>
                <el-button size="small" text @click="resetDebug">重置</el-button>
              </div>

              <div class="debug-response">
                <template v-if="lastResponse">
                  <div class="response-head-row">
                    <el-tag size="small" :type="statusTagType(lastResponse.status)">
                      {{ lastResponse.status }} {{ lastResponse.statusText }}
                    </el-tag>
                    <span class="muted">{{ lastResponse.duration }} ms</span>
                    <span class="muted">{{ formatSize(lastResponse.bodySize) }}</span>
                    <el-tag v-if="lastResponse.bodyTruncated" size="small" type="warning">已截断</el-tag>
                  </div>
                  <pre class="example-pre">{{ prettyResponse }}</pre>
                  <el-collapse v-if="lastResponse.headers.length" class="response-collapse">
                    <el-collapse-item title="响应头" name="headers">
                      <div class="header-list">
                        <div v-for="item in lastResponse.headers" :key="item.name" class="header-row">
                          <code class="header-name">{{ item.name }}</code>
                          <span class="header-value">{{ item.value }}</span>
                        </div>
                      </div>
                    </el-collapse-item>
                  </el-collapse>
                </template>
                <div v-else class="muted empty-hint">发送请求后在此查看响应</div>
              </div>
            </el-tab-pane>
          </el-tabs>
        </template>

        <el-empty v-else description="请选择左侧接口查看文档" />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Delete, Refresh } from '@element-plus/icons-vue'
import type {
  DocContent,
  DocPublicMeta,
  Endpoint,
  KeyValue,
  ParamDef,
  ProxyBodyType,
  ProxyRequestPayload,
  ProxyResponseData,
  ResponseDef,
} from '@apiduck/shared'
import {
  buildRequestUrl,
  generateMockFromSchema,
  resolveProxyRequest,
  resolveRequestScopes,
  tryParseJson,
} from '@apiduck/shared'
import { ElMessage } from 'element-plus'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { fetchDocContent, fetchDocMeta, unlockDoc } from '@/api/docs'
import { HttpError } from '@/api/http'
import { executeProxyRequest } from '@/api/proxy'
import DocSchemaTable from '@/components/DocSchemaTable.vue'
import { renderMarkdown } from '@/utils/markdown'

const route = useRoute()

const slug = computed(() => String(route.params.slug ?? ''))
const tokenKey = (): string => `apiduck-doc-token:${slug.value}`

const meta = ref<DocPublicMeta | null>(null)
const content = ref<DocContent | null>(null)
const loading = ref(true)
const errorMessage = ref('')
const locked = ref(false)
const passwordInput = ref('')
const gateError = ref('')
const unlocking = ref(false)
const token = ref('')

const search = ref('')
const activeId = ref('')
const activeTab = ref<'doc' | 'debug'>('doc')
const activeResponseName = ref('0')
const mainRef = ref<HTMLElement | null>(null)

const theme = computed(() => content.value?.site.theme ?? meta.value?.theme ?? {})
const siteName = computed(() => content.value?.site.name ?? meta.value?.name ?? 'API 文档')
const logoValue = computed(() => theme.value.logo?.trim() ?? '')
const isImageLogo = computed(() => /^https?:\/\//i.test(logoValue.value))
const siteInitial = computed(() => siteName.value.slice(0, 1).toUpperCase())
const themeStyle = computed<Record<string, string>>(() => ({
  '--doc-primary': theme.value.primaryColor || '#1f6feb',
}))

// ============ 加载与解锁 ============

async function loadContent(): Promise<void> {
  try {
    const data = await fetchDocContent(slug.value, token.value)
    content.value = data
    if (!data.environments.some((env) => env.id === debugEnvId.value)) {
      debugEnvId.value = (data.environments.find((env) => env.isDefault) ?? data.environments[0])?.id ?? ''
    }
    if (!data.endpoints.some((item) => item.id === activeId.value)) {
      activeId.value = data.endpoints[0]?.id ?? ''
    }
    resetDebug()
    activeResponseName.value = '0'
  } catch (error) {
    if (error instanceof HttpError && error.code === 'DOC_PASSWORD_REQUIRED') {
      locked.value = true
      token.value = ''
      sessionStorage.removeItem(tokenKey())
      return
    }
    errorMessage.value = error instanceof Error ? error.message : '文档加载失败'
  } finally {
    loading.value = false
  }
}

async function loadAll(): Promise<void> {
  loading.value = true
  errorMessage.value = ''
  locked.value = false
  try {
    meta.value = await fetchDocMeta(slug.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '文档不存在'
    loading.value = false
    return
  }

  token.value = sessionStorage.getItem(tokenKey()) ?? ''
  if (meta.value.hasPassword && !token.value) {
    locked.value = true
    loading.value = false
    return
  }
  await loadContent()
}

async function unlock(): Promise<void> {
  if (!passwordInput.value) {
    gateError.value = '请输入访问密码'
    return
  }
  unlocking.value = true
  gateError.value = ''
  try {
    const result = await unlockDoc(slug.value, passwordInput.value)
    token.value = result.token
    sessionStorage.setItem(tokenKey(), result.token)
    locked.value = false
    loading.value = true
    await loadContent()
    passwordInput.value = ''
  } catch (error) {
    gateError.value =
      error instanceof HttpError && error.code === 'DOC_PASSWORD_INVALID'
        ? '访问密码不正确'
        : ((error as Error).message ?? '解锁失败')
  } finally {
    unlocking.value = false
  }
}

async function refresh(): Promise<void> {
  loading.value = true
  await loadContent()
}

function reloadAll(): void {
  void loadAll()
}

onMounted(() => {
  void loadAll()
})

watch(
  () => route.params.slug,
  () => {
    meta.value = null
    content.value = null
    activeId.value = ''
    void loadAll()
  },
)

// ============ 导航 ============

interface NavGroup {
  key: string
  title: string
  endpoints: Endpoint[]
}

const folderPaths = computed(() => {
  const map = new Map<string, string>()
  const folders = content.value?.folders ?? []
  const byId = new Map(folders.map((item) => [item.id, item]))

  const pathOf = (id: string): string => {
    const segments: string[] = []
    let cursor = byId.get(id)
    let guard = 0
    while (cursor && guard < 20) {
      segments.unshift(cursor.name)
      cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined
      guard += 1
    }
    return segments.join(' / ')
  }

  for (const folder of folders) map.set(folder.id, pathOf(folder.id))
  return map
})

const groups = computed<NavGroup[]>(() => {
  const data = content.value
  if (!data) return []

  const keyword = search.value.trim().toLowerCase()
  const matches = (endpoint: Endpoint): boolean => {
    if (!keyword) return true
    return (
      endpoint.name.toLowerCase().includes(keyword) ||
      endpoint.path.toLowerCase().includes(keyword) ||
      endpoint.method.toLowerCase().includes(keyword)
    )
  }

  const buckets = new Map<string, NavGroup>()
  for (const endpoint of data.endpoints) {
    if (!matches(endpoint)) continue
    const title = endpoint.folderId ? (folderPaths.value.get(endpoint.folderId) ?? '未分组') : '根级接口'
    let bucket = buckets.get(title)
    if (!bucket) {
      bucket = { key: title, title, endpoints: [] }
      buckets.set(title, bucket)
    }
    bucket.endpoints.push(endpoint)
  }
  return [...buckets.values()]
})

const endpoint = computed<Endpoint | null>(
  () => content.value?.endpoints.find((item) => item.id === activeId.value) ?? null,
)

const folderPath = computed(() =>
  endpoint.value?.folderId ? (folderPaths.value.get(endpoint.value.folderId) ?? '') : '',
)

const descriptionHtml = computed(() => renderMarkdown(endpoint.value?.description ?? ''))

function selectEndpoint(id: string): void {
  activeId.value = id
  activeTab.value = 'doc'
  if (mainRef.value) mainRef.value.scrollTop = 0
}

// ============ 文档渲染 ============

const PARAM_LABELS: Record<'query' | 'path' | 'header' | 'cookie', string> = {
  query: 'Query 参数',
  path: 'Path 参数',
  header: 'Header 参数',
  cookie: 'Cookie 参数',
}

const paramGroups = computed(() => {
  const params = endpoint.value?.params
  if (!params) return []
  return (['query', 'path', 'header', 'cookie'] as const)
    .map((location) => ({ location, label: PARAM_LABELS[location], list: params[location] }))
    .filter((group) => group.list.length > 0)
})

const BODY_TYPE_LABELS: Record<ProxyBodyType | 'graphql', string> = {
  none: '无',
  json: 'application/json',
  xml: 'application/xml',
  raw: 'text/plain',
  'form-urlencoded': 'application/x-www-form-urlencoded',
  'form-data': 'multipart/form-data',
  binary: 'application/octet-stream',
  graphql: 'application/json（GraphQL）',
}

const bodyTypeLabel = computed(() =>
  endpoint.value ? (BODY_TYPE_LABELS[endpoint.value.bodyType] ?? endpoint.value.bodyType) : '',
)

const hasBodySchema = computed(
  () => Boolean(endpoint.value?.bodySchema && Object.keys(endpoint.value.bodySchema).length > 0),
)

const modelEntries = computed(() =>
  (content.value?.models ?? []).map((model) => ({ name: model.name, schema: model.schema })),
)

const responseExamples = computed<string[]>(() => {
  const responses: ResponseDef[] = endpoint.value?.responses ?? []
  return responses.map((def) => {
    if (def.example && def.example.trim()) return def.example
    if (def.schema && Object.keys(def.schema).length > 0) {
      return JSON.stringify(generateMockFromSchema(def.schema, { models: modelEntries.value }), null, 2)
    }
    return ''
  })
})

function statusTagType(status: number): 'success' | 'warning' | 'danger' | 'info' {
  if (status >= 200 && status < 300) return 'success'
  if (status >= 300 && status < 400) return 'info'
  if (status >= 400 && status < 500) return 'warning'
  return 'danger'
}

// ============ 在线调试 ============

const debugEnvId = ref('')
const urlOverride = ref('')
const queryRows = ref<KeyValue[]>([])
const pathRows = ref<KeyValue[]>([])
const headerRows = ref<KeyValue[]>([])
const cookieRows = ref<KeyValue[]>([])
const bodyText = ref('')
const sending = ref(false)
const lastResponse = ref<ProxyResponseData | null>(null)

const debugEnv = computed(() => {
  const envs = content.value?.environments ?? []
  return envs.find((env) => env.id === debugEnvId.value) ?? envs.find((env) => env.isDefault) ?? envs[0] ?? null
})

const endpointModule = computed(
  () => content.value?.modules.find((item) => item.id === endpoint.value?.moduleId) ?? null,
)

const debugBaseUrl = computed(() => {
  const current = endpoint.value
  if (!current) return ''
  const envUrl = debugEnv.value?.baseUrls[current.moduleId ?? ''] ?? ''
  return envUrl.trim() || endpointModule.value?.baseUrl?.trim() || ''
})

const debugUrl = computed(() => {
  const current = endpoint.value
  if (!current) return ''
  return buildRequestUrl({
    baseUrl: debugBaseUrl.value,
    path: current.path,
    pathParams: pathRows.value,
    query: queryRows.value,
  })
})

const debugScopes = computed(() =>
  resolveRequestScopes({
    environmentVariables: debugEnv.value?.variables ?? {},
    globalVariables: Object.fromEntries(
      (content.value?.globalVariables ?? []).map((item) => [item.key, item.value]),
    ),
    moduleBaseUrl: debugBaseUrl.value,
  }),
)

const resolvedPreview = computed(() => {
  const current = endpoint.value
  if (!current) return null
  return resolveProxyRequest(
    {
      method: current.method,
      url: urlOverride.value.trim() || debugUrl.value,
      headers: headerRows.value,
      cookies: cookieRows.value,
      body: bodyText.value || undefined,
    },
    debugScopes.value,
  )
})

const resolvedUrl = computed(() => resolvedPreview.value?.payload.url ?? '')
const unresolvedVariables = computed(() => resolvedPreview.value?.unresolved ?? [])

interface DebugGroup {
  key: string
  label: string
  keyPlaceholder: string
  rows: KeyValue[]
}

const debugGroups = computed<DebugGroup[]>(() => [
  { key: 'query', label: 'Query', keyPlaceholder: '参数名', rows: queryRows.value },
  { key: 'path', label: 'Path', keyPlaceholder: '名称', rows: pathRows.value },
  { key: 'headers', label: 'Headers', keyPlaceholder: 'Header', rows: headerRows.value },
  { key: 'cookies', label: 'Cookies', keyPlaceholder: 'Cookie', rows: cookieRows.value },
])

function toRows(params: ParamDef[]): KeyValue[] {
  return params.map((param) => ({
    key: param.name,
    value: param.example ?? param.defaultValue ?? '',
    enabled: true,
  }))
}

function buildBodyExample(current: Endpoint): string {
  if (current.bodyType !== 'json') return ''
  if (!current.bodySchema || Object.keys(current.bodySchema).length === 0) return ''
  return JSON.stringify(generateMockFromSchema(current.bodySchema, { models: modelEntries.value }), null, 2)
}

function resetDebug(): void {
  const current = endpoint.value
  if (!current) return
  urlOverride.value = ''
  queryRows.value = toRows(current.params.query)
  pathRows.value = toRows(current.params.path)
  headerRows.value = toRows(current.params.header)
  cookieRows.value = toRows(current.params.cookie)
  bodyText.value = buildBodyExample(current)
  lastResponse.value = null
}

watch(
  () => endpoint.value?.id,
  () => {
    activeResponseName.value = '0'
    resetDebug()
  },
)

function docsBodyType(value: Endpoint['bodyType']): ProxyBodyType {
  if (value === 'json' || value === 'xml' || value === 'raw') return value
  return 'none'
}

async function send(): Promise<void> {
  const current = endpoint.value
  const data = content.value
  const preview = resolvedPreview.value
  if (!current || !data || !preview) return
  if (!preview.payload.url.trim()) {
    ElMessage.warning('请求地址为空，请填写 Base URL 或完整地址')
    return
  }

  const bodyType = docsBodyType(current.bodyType)
  const payload: ProxyRequestPayload = {
    method: current.method,
    url: preview.payload.url.trim(),
    headers: (preview.payload.headers ?? []).filter((item) => item.key.trim() && item.enabled !== false),
    cookies: (preview.payload.cookies ?? []).filter((item) => item.key.trim() && item.enabled !== false),
    bodyType,
    body: bodyType === 'none' ? undefined : preview.payload.body,
    timeout: 30000,
    useCookieJar: true,
  }

  sending.value = true
  try {
    lastResponse.value = await executeProxyRequest(data.project.id, payload)
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    sending.value = false
  }
}

const prettyResponse = computed(() => {
  const response = lastResponse.value
  if (!response) return ''
  if (response.encoding === 'base64') return '（二进制响应，已省略内容）'
  const parsed = tryParseJson(response.body)
  if (parsed !== null || response.body.trim() === 'null') {
    return JSON.stringify(parsed, null, 2)
  }
  return response.body
})

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

async function copyText(text: string, message: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(message)
  } catch {
    ElMessage.error('复制失败，请手动复制')
  }
}
</script>

<style scoped>
.doc-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #f7f8fa;
  color: var(--ap-text);
}

.doc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 60px;
  padding: 0 24px;
  background: var(--ap-surface);
  border-bottom: 1px solid var(--ap-border);
  flex-shrink: 0;
}

.doc-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.doc-logo,
.doc-logo-img {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--doc-primary);
  color: #fff;
  font-weight: 700;
  font-size: 16px;
  flex-shrink: 0;
  object-fit: cover;
}

.doc-brand-text {
  min-width: 0;
}

.doc-site-name {
  font-size: 16px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.doc-project-name {
  font-size: 12px;
  color: var(--ap-text-muted);
}

.doc-header-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.doc-powered {
  font-size: 12px;
  color: var(--ap-text-muted);
}

.doc-state {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.doc-gate {
  background: #f7f8fa;
}

.gate-card {
  width: 340px;
  padding: 32px 28px;
  background: var(--ap-surface);
  border: 1px solid var(--ap-border);
  border-radius: 12px;
  box-shadow: 0 8px 30px rgba(31, 35, 41, 0.08);
  text-align: center;
}

.gate-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: var(--doc-primary);
  color: #fff;
  font-weight: 700;
  font-size: 20px;
  margin-bottom: 12px;
}

.gate-card h2 {
  font-size: 18px;
  margin-bottom: 6px;
}

.gate-hint {
  font-size: 13px;
  color: var(--ap-text-muted);
  margin-bottom: 16px;
}

.gate-button {
  width: 100%;
  margin-top: 12px;
  margin-left: 0;
}

.gate-error {
  margin-top: 10px;
  font-size: 12px;
  color: var(--el-color-danger);
}

.doc-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
}

.doc-nav {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--ap-surface);
  border-right: 1px solid var(--ap-border);
}

.nav-search {
  margin: 12px;
  width: auto;
}

.nav-list {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding-bottom: 16px;
}

.nav-group-title {
  padding: 8px 16px 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.4px;
  color: var(--ap-text-muted);
  text-transform: uppercase;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 16px;
  border: none;
  background: transparent;
  cursor: pointer;
  text-align: left;
  font-size: 13px;
  color: var(--ap-text);
  border-left: 2px solid transparent;
}

.nav-item:hover {
  background: #f2f4f7;
}

.nav-item.active {
  background: color-mix(in srgb, var(--doc-primary) 8%, #fff);
  border-left-color: var(--doc-primary);
  color: var(--doc-primary);
  font-weight: 600;
}

.nav-item-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-empty {
  padding: 16px;
  font-size: 12px;
  color: var(--ap-text-muted);
}

.method-badge {
  flex-shrink: 0;
  min-width: 44px;
  text-align: center;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.4px;
  padding: 1px 5px;
  border-radius: 4px;
  color: #fff;
  background: #8a919f;
}

.method-badge.big {
  min-width: 56px;
  font-size: 11px;
  padding: 2px 8px;
}

.method-get { background: #2f9e44; }
.method-post { background: #1f6feb; }
.method-put { background: #d9480f; }
.method-patch { background: #9c36b5; }
.method-delete { background: #e03131; }
.method-head, .method-options { background: #495057; }

.doc-main {
  min-height: 0;
  overflow: auto;
  padding: 24px 32px 60px;
}

.endpoint-head {
  padding-bottom: 16px;
  border-bottom: 1px solid var(--ap-border);
}

.endpoint-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.endpoint-title-row h1 {
  font-size: 22px;
  font-weight: 700;
}

.endpoint-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
  flex-wrap: wrap;
}

.endpoint-path {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  background: #f2f4f7;
  padding: 3px 8px;
  border-radius: 4px;
}

.endpoint-tags {
  display: flex;
  gap: 6px;
  margin-top: 10px;
  flex-wrap: wrap;
}

.doc-tabs {
  margin-top: 12px;
}

.doc-section {
  margin-bottom: 28px;
}

.section-heading {
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 10px;
}

.sub-heading {
  font-size: 13px;
  font-weight: 600;
  color: var(--ap-text-muted);
  margin: 14px 0 6px;
}

.param-table {
  margin-bottom: 8px;
}

.param-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.required-mark {
  color: var(--el-color-danger);
  font-size: 12px;
}

.example-text {
  font-size: 11px;
  color: var(--ap-text-muted);
}

.body-type-hint {
  margin-bottom: 6px;
  font-size: 12px;
}

.response-pane {
  padding-top: 8px;
}

.response-head-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}

.response-headers {
  margin-bottom: 10px;
}

.example-pre {
  margin: 0;
  padding: 12px 14px;
  background: #0f172a;
  color: #e2e8f0;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.6;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  overflow: auto;
  max-height: 420px;
  white-space: pre;
}

.debug-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.debug-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.debug-env {
  width: 160px;
}

.debug-url {
  flex: 1;
  min-width: 200px;
  padding: 5px 10px;
  background: #f2f4f7;
  border-radius: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  word-break: break-all;
}

.debug-alert {
  margin-bottom: 12px;
}

.debug-base {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  margin-bottom: 8px;
}

.debug-base code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.debug-url-input {
  margin-bottom: 16px;
}

.debug-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 16px;
}

.debug-field-group {
  padding: 12px;
  background: var(--ap-surface);
  border: 1px solid var(--ap-border);
  border-radius: 6px;
}

.debug-group-title {
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 8px;
}

.debug-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.debug-key {
  width: 110px;
}

.debug-value {
  flex: 1;
  min-width: 0;
}

.debug-body {
  margin-top: 16px;
}

.debug-send-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 12px;
}

.debug-response {
  margin-top: 8px;
}

.response-collapse {
  margin-top: 10px;
}

.header-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.header-row {
  display: flex;
  gap: 10px;
  font-size: 12px;
  word-break: break-all;
}

.header-name {
  flex-shrink: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--ap-text-muted);
}

.header-value {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.md-body {
  margin-top: 14px;
  font-size: 13px;
  line-height: 1.75;
  color: var(--ap-text);
}

.md-body :deep(p) {
  margin: 0 0 8px;
}

.md-body :deep(h1),
.md-body :deep(h2),
.md-body :deep(h3),
.md-body :deep(h4) {
  margin: 14px 0 8px;
  font-weight: 700;
}

.md-body :deep(h1) { font-size: 18px; }
.md-body :deep(h2) { font-size: 16px; }
.md-body :deep(h3) { font-size: 14px; }

.md-body :deep(ul),
.md-body :deep(ol) {
  margin: 0 0 8px 20px;
}

.md-body :deep(code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: #f2f4f7;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.md-body :deep(.md-pre) {
  padding: 12px 14px;
  background: #0f172a;
  color: #e2e8f0;
  border-radius: 6px;
  overflow: auto;
  margin: 8px 0;
}

.md-body :deep(.md-pre code) {
  background: transparent;
  color: inherit;
  padding: 0;
}

.md-body :deep(blockquote) {
  margin: 8px 0;
  padding: 6px 12px;
  border-left: 3px solid var(--doc-primary);
  background: #f2f4f7;
  color: var(--ap-text-muted);
}

.md-body :deep(a) {
  color: var(--doc-primary);
}

.muted {
  color: var(--ap-text-muted);
  font-size: 12px;
}

.empty-hint {
  padding: 8px 0;
}

@media (max-width: 900px) {
  .doc-body {
    grid-template-columns: 1fr;
  }

  .doc-nav {
    display: none;
  }

  .doc-main {
    padding: 16px;
  }
}
</style>
