<template>
  <div class="body-editor">
    <div class="body-toolbar">
      <el-select
        v-model="bodyType"
        size="small"
        class="body-type"
        placeholder="Body 类型"
        @change="onTypeChange"
      >
        <el-option
          v-for="option in BODY_TYPE_OPTIONS"
          :key="option.value"
          :label="option.label"
          :value="option.value"
        />
      </el-select>

      <template v-if="isJsonLike">
        <el-radio-group v-model="editMode" size="small">
          <el-radio-button value="tree">字段树</el-radio-button>
          <el-radio-button value="json">JSON</el-radio-button>
        </el-radio-group>

        <div class="toolbar-spacer"></div>
        <el-button size="small" :disabled="sampleDialogVisible" @click="sampleDialogVisible = true">
          <el-icon><DocumentAdd /></el-icon> 从 JSON 样例导入
        </el-button>
      </template>
    </div>

    <div v-if="bodyType !== 'none'" class="body-content">
      <template v-if="isFormParam">
        <ParamTable
          :model-value="formParams"
          :location="'form'"
          :allow-empty="false"
          @update:model-value="replaceFormParams"
        />
      </template>

      <template v-else-if="isJsonLike && editMode === 'tree'">
        <SchemaFieldTree
          :schema="bodySchema"
          :model-names="modelNames"
          :depth="0"
          :is-root="true"
          name="body"
          @update:schema="onSchemaChange"
        />
      </template>

      <template v-else-if="isJsonLike && editMode === 'json'">
        <div class="json-edit-wrap">
          <JsonEditor
            v-model="jsonText"
            :height="360"
            language="json"
            @blur="onJsonUpdate"
          />
          <div class="json-edit-actions">
            <el-button size="small" @click="tryFormat">格式化</el-button>
            <el-button size="small" type="primary" :disabled="!validJson" @click="applyJson">
              应用
            </el-button>
            <span class="muted json-status">{{ jsonStatus }}</span>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="raw-wrap">
          <JsonEditor
            v-model="rawText"
            :height="300"
            language="plaintext"
          />
          <p class="drawer-hint muted">Raw 类型自由输入，不参与字段校验。</p>
        </div>
      </template>
    </div>

    <el-empty v-else description="无请求体" :image-size="64" />

    <el-dialog v-model="sampleDialogVisible" title="从 JSON 样例推断 Schema" width="560px" append-to-body>
      <p class="drawer-hint muted">粘贴一段 JSON 样例，自动推断字段类型、必填与格式。</p>
      <JsonEditor
        v-model="sampleText"
        :height="240"
        language="json"
      />
      <template #footer>
        <el-button @click="sampleDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="applySample">推断</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { BODY_TYPE_OPTIONS, inferSchemaFromSample } from '@apiduck/shared'
import type { BodyType, JsonSchema, ParamDef } from '@apiduck/shared'
import { DocumentAdd } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, reactive, ref, watch } from 'vue'
import JsonEditor from './JsonEditor.vue'
import ParamTable from './ParamTable.vue'
import SchemaFieldTree from './SchemaFieldTree.vue'

const props = defineProps<{
  bodyType: BodyType
  bodySchema: JsonSchema
  formParams?: ParamDef[]
  modelNames: string[]
}>()

const emit = defineEmits<{
  (e: 'update:bodyType', value: BodyType): void
  (e: 'update:bodySchema', value: JsonSchema): void
  (e: 'update:formParams', value: ParamDef[]): void
}>()

const bodyType = computed<BodyType>({
  get: () => props.bodyType,
  set: (value) => emit('update:bodyType', value),
})

const bodySchema = computed<JsonSchema>({
  get: () => props.bodySchema,
  set: (value) => emit('update:bodySchema', value),
})

const isJsonLike = computed(() => bodyType.value === 'json' || bodyType.value === 'xml')
const isFormParam = computed(
  () => bodyType.value === 'form-urlencoded' || bodyType.value === 'form-data',
)

const editMode = ref<'tree' | 'json'>('tree')
watch(isJsonLike, (value) => {
  if (!value) editMode.value = 'tree'
})

const formParams = reactive<ParamDef[]>(props.formParams ?? [])

function replaceFormParams(value: ParamDef[]): void {
  formParams.splice(0, formParams.length, ...value)
}
watch(
  () => props.formParams,
  (value) => {
    formParams.length = 0
    for (const item of value ?? []) formParams.push({ ...item })
  },
  { deep: false },
)
watch(formParams, (value) => emit('update:formParams', [...value]), { deep: true })

const jsonText = ref('')
const rawText = ref('')
const sampleText = ref('')
const sampleDialogVisible = ref(false)
const jsonStatus = ref('')

watch(bodySchema, (schema) => {
  try {
    jsonText.value = JSON.stringify(schema, null, 2)
    jsonStatus.value = ''
  } catch {
    jsonStatus.value = 'Schema 序列化失败'
  }
}, { immediate: true, deep: true })

const validJson = ref(true)

function validateJson(): void {
  validJson.value = true
  jsonStatus.value = ''
  if (!jsonText.value.trim()) {
    jsonStatus.value = '空内容'
    return
  }
  try {
    JSON.parse(jsonText.value) as unknown
  } catch (cause) {
    validJson.value = false
    jsonStatus.value = `JSON 不合法：${cause instanceof Error ? cause.message : String(cause)}`
  }
}

function onJsonUpdate(): void {
  validateJson()
}

function tryFormat(): void {
  try {
    const parsed = JSON.parse(jsonText.value) as unknown
    jsonText.value = JSON.stringify(parsed, null, 2)
    jsonStatus.value = '已格式化'
    validJson.value = true
  } catch (cause) {
    ElMessage.warning(`格式化失败：${cause instanceof Error ? cause.message : String(cause)}`)
  }
}

function applyJson(): void {
  try {
    const parsed = JSON.parse(jsonText.value) as JsonSchema
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('Schema 必须是一个 JSON 对象')
    }
    bodySchema.value = parsed
    editMode.value = 'tree'
    jsonStatus.value = '已应用'
  } catch (cause) {
    ElMessage.error(`应用失败：${cause instanceof Error ? cause.message : String(cause)}`)
  }
}

function applySample(): void {
  try {
    const sample = JSON.parse(sampleText.value) as unknown
    const inferred = inferSchemaFromSample(sample)
    bodySchema.value = inferred
    bodyType.value = 'json'
    editMode.value = 'tree'
    sampleDialogVisible.value = false
    ElMessage.success('Schema 已推断')
  } catch (cause) {
    ElMessage.error(`推断失败：${cause instanceof Error ? cause.message : String(cause)}`)
  }
}

function onSchemaChange(updated: JsonSchema): void {
  bodySchema.value = updated
}

function onTypeChange(value: BodyType): void {
  if (value === 'json' || value === 'xml') {
    if (!bodySchema.value || Object.keys(bodySchema.value).length === 0) {
      bodySchema.value = { type: 'object', properties: {} }
    }
  }
}
</script>

<style scoped>
.body-editor {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.body-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 限定 Body 类型下拉宽度，避免在 flex 行内被撑满挤占「字段树/JSON」与导入按钮 */
.body-type {
  width: 150px;
  flex-shrink: 0;
}

.toolbar-spacer {
  flex: 1;
}

.body-content {
  min-height: 200px;
  padding: 12px;
  border: 1px solid var(--ap-border);
  border-radius: 4px;
  background: #fafbfc;
}

.json-edit-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.json-edit-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.json-status {
  font-size: 12px;
}

.raw-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.drawer-hint {
  font-size: 12px;
  line-height: 1.6;
}
</style>
