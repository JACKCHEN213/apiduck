<template>
  <el-dialog
    :model-value="modelValue"
    :title="`导入${FORMAT_LABELS[format]}`"
    width="620px"
    append-to-body
    @update:model-value="(value: boolean) => emit('update:modelValue', value)"
  >
    <div class="format-row">
      <span class="conflict-label">文档格式</span>
      <el-radio-group v-model="format" size="small">
        <el-radio-button value="openapi">OpenAPI 3.0</el-radio-button>
        <el-radio-button value="swagger">Swagger 2.0</el-radio-button>
        <el-radio-button value="postman">Postman</el-radio-button>
        <el-radio-button value="yapi">YApi</el-radio-button>
      </el-radio-group>
    </div>

    <el-tabs v-model="activeSource" class="import-tabs">
      <el-tab-pane label="文件" name="file">
        <el-upload
          drag
          :auto-upload="false"
          :show-file-list="false"
          accept=".json,.yaml,.yml,application/json,text/yaml"
          :on-change="onFileChange"
        >
          <el-icon class="upload-icon"><UploadFilled /></el-icon>
          <div class="el-upload__text">
            拖拽{{ FORMAT_LABELS[format] }}文件到此处，或<em>点击选择</em>
          </div>
          <template #tip>
            <div class="form-hint">{{ formatHint }}</div>
          </template>
        </el-upload>
        <div v-if="fileName" class="file-status">
          <el-tag size="small" type="success" effect="plain">{{ fileName }}</el-tag>
          <span class="muted">{{ fileSizeText }}</span>
          <el-button size="small" text type="danger" @click="clearFile">移除</el-button>
        </div>
        <el-alert
          v-if="fileError"
          type="error"
          :closable="false"
          show-icon
          class="file-check"
          :title="fileError"
        />
        <div v-else-if="fileSummary" class="file-check file-check-ok">
          已识别：{{ fileSummary }}
        </div>
      </el-tab-pane>

      <el-tab-pane label="URL" name="url">
        <el-input
          v-model="url"
          placeholder="https://example.com/openapi.json"
          clearable
          class="url-field"
        />
        <div class="form-hint">由服务端拉取，仅支持 http / https，大小上限 200MB</div>
      </el-tab-pane>

      <el-tab-pane label="粘贴" name="paste">
        <el-input
          v-model="pasted"
          type="textarea"
          :rows="10"
          :placeholder="`粘贴${FORMAT_LABELS[format]}的文档内容`"
        />
      </el-tab-pane>
    </el-tabs>

    <div class="conflict-row">
      <span class="conflict-label">冲突策略</span>
      <el-radio-group v-model="conflict" size="small">
        <el-radio-button value="skip">跳过</el-radio-button>
        <el-radio-button value="overwrite">覆盖</el-radio-button>
        <el-radio-button value="create">新建</el-radio-button>
      </el-radio-group>
      <span class="muted">{{ conflictHint }}</span>
    </div>

    <el-alert
      v-if="result"
      type="success"
      :closable="false"
      show-icon
      class="result-alert"
      :title="`导入完成：${result.title} v${result.version}`"
    >
      <div class="result-body">
        <div>模块：{{ result.moduleName }}</div>
        <div>
          模型：新建 {{ result.models.created }} · 覆盖 {{ result.models.updated }} · 跳过
          {{ result.models.skipped }}
        </div>
        <div>
          接口：新建 {{ result.endpoints.created }} · 覆盖 {{ result.endpoints.updated }} · 跳过
          {{ result.endpoints.skipped }}
        </div>
        <div v-if="result.warnings.length > 0" class="result-warnings">
          告警：
          <ul>
            <li v-for="(warning, index) in result.warnings" :key="index">{{ warning }}</li>
          </ul>
        </div>
      </div>
    </el-alert>

    <el-alert
      v-if="errorMessage"
      type="error"
      :closable="false"
      show-icon
      :title="errorMessage"
      class="result-alert"
    />

    <div v-if="importing" class="import-progress">
      <el-progress
        :percentage="progressValue"
        :stroke-width="10"
        :indeterminate="phase === 'parse'"
        :striped="phase !== 'uploading'"
        :striped-flow="phase !== 'uploading'"
      />
      <span class="muted import-progress-text">{{ progressText }}</span>
    </div>

    <template #footer>
      <el-button size="small" @click="emit('update:modelValue', false)">关闭</el-button>
      <el-button
        size="small"
        type="primary"
        :loading="importing"
        :disabled="activeSource === 'file' && !!fileError"
        @click="submit"
      >
        开始导入
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { UploadFilled } from '@element-plus/icons-vue'
import type { ImportSummary } from '@apiduck/shared'
import { importOpenApiDocument, importPostmanDocument, importYApiDocument } from '@apiduck/shared'
import type { UploadFile } from 'element-plus'
import { ElMessage } from 'element-plus'
import { computed, ref, watch } from 'vue'

import {
  importDocument,
  type ImportConflictStrategy,
  type ImportFormat,
} from '@/api/transfer'

const props = defineProps<{
  modelValue: boolean
  projectId: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'imported', summary: ImportSummary): void
}>()

const format = ref<ImportFormat>('openapi')
const FORMAT_LABELS: Record<ImportFormat, string> = {
  openapi: 'OpenAPI 3.0',
  swagger: 'Swagger 2.0',
  postman: 'Postman Collection',
  yapi: 'YApi',
}
const FORMAT_HINTS: Record<ImportFormat, string> = {
  openapi: '支持 OpenAPI 3.x 的 JSON / YAML 文件',
  swagger: '支持 Swagger 2.0 的 JSON / YAML 文件',
  postman: '支持 Postman Collection v2.x 的 JSON 文件',
  yapi: '支持 YApi 平台「数据导出」的 JSON 文件（分类数组）',
}
const formatHint = computed(() => FORMAT_HINTS[format.value])

const activeSource = ref<'file' | 'url' | 'paste'>('file')
const conflict = ref<ImportConflictStrategy>('skip')
const fileText = ref('')
const fileName = ref('')
const fileSize = ref(0)
/** 选中文件后的自动校验结果：校验失败时阻止导入 */
const fileError = ref('')
const fileSummary = ref('')
const url = ref('')
const pasted = ref('')
const importing = ref(false)
/** 导入进度：上传 → 服务端解析 → 逐个写入接口 */
const progressPercent = ref(0)
const phase = ref<'uploading' | 'parse' | 'write'>('uploading')
const writeCurrent = ref(0)
const writeTotal = ref(0)
const result = ref<ImportSummary | null>(null)
const errorMessage = ref('')

const progressValue = computed(() => {
  if (phase.value === 'uploading') return progressPercent.value
  if (phase.value === 'write' && writeTotal.value > 0) {
    return Math.round((writeCurrent.value / writeTotal.value) * 100)
  }
  return 100
})

const progressText = computed(() => {
  if (phase.value === 'uploading') return `正在上传请求体 ${progressPercent.value}%`
  if (phase.value === 'parse') return '正在解析文档…'
  return `正在写入接口 ${writeCurrent.value}/${writeTotal.value}`
})

const CONFLICT_HINTS: Record<ImportConflictStrategy, string> = {
  skip: '已存在的同名模型 / 同方法同路径接口保持不变',
  overwrite: '用导入内容覆盖已存在的模型与接口',
  create: '全部新建，同名模型自动追加「（导入）」后缀',
}

const conflictHint = computed(() => CONFLICT_HINTS[conflict.value])
const fileSizeText = computed(() =>
  fileSize.value > 1024 ? `${(fileSize.value / 1024).toFixed(1)} KB` : `${fileSize.value} B`,
)

/** 按当前格式解析并校验文档内容，返回可读摘要；失败时抛出带原因的 Error */
function inspectDocumentText(text: string): string {
  let document: unknown
  try {
    document = JSON.parse(text)
  } catch (error) {
    throw new Error(`JSON 解析失败：${(error as Error).message}`)
  }
  const bundle =
    format.value === 'postman'
      ? importPostmanDocument(document)
      : format.value === 'yapi'
        ? importYApiDocument(document)
        : importOpenApiDocument(document)
  const moduleName = bundle.serverTitle || bundle.title
  return `${bundle.title} v${bundle.version} · 模块「${moduleName}」· ${bundle.endpoints.length} 个接口 · ${bundle.models.length} 个模型`
}

/** 与服务端导入路由的 bodyLimit 保持一致 */
const MAX_IMPORT_BYTES = 200 * 1024 * 1024
/** 超过该体积时跳过前端解析校验，避免主线程卡顿，交由服务端校验 */
const PREVIEW_PARSE_LIMIT = 20 * 1024 * 1024

async function onFileChange(file: UploadFile): Promise<void> {
  const raw = file.raw
  if (!raw) return
  fileName.value = raw.name
  fileSize.value = raw.size
  fileError.value = ''
  fileSummary.value = ''
  if (raw.size > MAX_IMPORT_BYTES) {
    fileText.value = ''
    fileError.value = '文件超过 200MB 上限，请精简后重试'
    return
  }
  try {
    const text = await raw.text()
    fileText.value = text
    fileSummary.value = /\.(ya?ml)$/i.test(raw.name)
      ? 'YAML 文件由服务端完成解析校验'
      : raw.size > PREVIEW_PARSE_LIMIT
        ? '文件较大，导入时由服务端完成解析校验'
        : inspectDocumentText(text)
  } catch (error) {
    fileText.value = ''
    fileError.value = `文件校验失败：${(error as Error).message}`
  }
}

function clearFile(): void {
  fileText.value = ''
  fileName.value = ''
  fileSize.value = 0
  fileError.value = ''
  fileSummary.value = ''
}

// 切换格式后重新校验已选文件，避免误报或漏报
watch(format, () => {
  if (!fileText.value || /\.(ya?ml)$/i.test(fileName.value)) return
  if (fileSize.value > PREVIEW_PARSE_LIMIT) return
  try {
    fileSummary.value = inspectDocumentText(fileText.value)
    fileError.value = ''
  } catch (error) {
    fileSummary.value = ''
    fileError.value = `文件校验失败：${(error as Error).message}`
  }
})

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    result.value = null
    errorMessage.value = ''
  },
)

async function submit(): Promise<void> {
  errorMessage.value = ''
  result.value = null

  const payload: { content?: string; url?: string; conflict: ImportConflictStrategy } = {
    conflict: conflict.value,
  }

  if (activeSource.value === 'file') {
    if (fileError.value) {
      ElMessage.warning('文件校验未通过，请重新选择')
      return
    }
    if (!fileText.value) {
      ElMessage.warning('请先选择文档文件')
      return
    }
    payload.content = fileText.value
  } else if (activeSource.value === 'url') {
    if (!url.value.trim()) {
      ElMessage.warning('请填写文档 URL')
      return
    }
    payload.url = url.value.trim()
  } else {
    if (!pasted.value.trim()) {
      ElMessage.warning(`请粘贴${FORMAT_LABELS[format.value]}内容`)
      return
    }
    if (new Blob([pasted.value]).size > MAX_IMPORT_BYTES) {
      ElMessage.warning('粘贴内容超过 200MB 上限，请精简后重试')
      return
    }
    payload.content = pasted.value
  }

  importing.value = true
  progressPercent.value = 0
  phase.value = 'uploading'
  writeCurrent.value = 0
  writeTotal.value = 0
  try {
    const summary = await importDocument(props.projectId, format.value, payload, {
      onUploadProgress: (percent) => {
        progressPercent.value = percent
      },
      onPhase: (next) => {
        phase.value = next
      },
      onWriteProgress: (current, total) => {
        writeCurrent.value = current
        writeTotal.value = total
      },
    })
    result.value = summary
    ElMessage.success(
      `导入完成：接口 +${summary.endpoints.created} / 模型 +${summary.models.created}`,
    )
    emit('imported', summary)
  } catch (error) {
    errorMessage.value = (error as Error).message
  } finally {
    importing.value = false
  }
}
</script>

<style scoped>
.import-tabs {
  min-height: 220px;
}

.upload-icon {
  font-size: 32px;
  color: var(--ap-text-muted);
  margin-bottom: 6px;
}

.url-field {
  margin-bottom: 6px;
}

.form-hint {
  margin-top: 6px;
  font-size: 11px;
  color: var(--ap-text-muted);
}

.file-status {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.file-check {
  margin-top: 10px;
}

.file-check-ok {
  font-size: 12px;
  color: var(--el-color-success);
}

.import-progress {
  margin-top: 12px;
}

.import-progress-text {
  display: block;
  margin-top: 6px;
  font-size: 12px;
}

.format-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.conflict-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--ap-border);
}

.conflict-label {
  font-size: 12px;
  font-weight: 600;
}

.result-alert {
  margin-top: 12px;
}

.result-body {
  font-size: 12px;
  line-height: 1.8;
}

.result-warnings ul {
  margin: 4px 0 0 18px;
}

.muted {
  color: var(--ap-text-muted);
  font-size: 12px;
}
</style>
