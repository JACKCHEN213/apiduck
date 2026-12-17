<template>
  <div class="response-editor">
    <div class="response-toolbar">
      <el-button size="small" type="primary" plain @click="addResponse">
        <el-icon><Plus /></el-icon> 添加响应
      </el-button>
      <span class="muted hint">按状态码定义多个响应，每个响应可独立编辑 schema 与示例</span>
    </div>

    <el-collapse v-if="responses.length > 0" v-model="activeNames" accordion>
      <el-collapse-item
        v-for="(response, index) in responses"
        :key="response.id"
        :name="response.id"
      >
        <template #title>
          <div class="collapse-title">
            <el-input-number
              v-model="response.statusCode"
              size="small"
              :controls="false"
              class="status-input"
              @change="emitResponses"
            />
            <el-input
              v-model="response.name"
              size="small"
              placeholder="响应名称"
              class="name-input"
              @blur="emitResponses"
            />
            <el-tag v-if="!activeNames.includes(response.id)" size="small" effect="plain" type="info">
              {{ response.headers?.length ?? 0 }} 头 · schema {{ response.schema?.$ref ? '引用' : response.schema && Object.keys(response.schema).length > 0 ? '已定义' : '空' }}
            </el-tag>
            <el-button
              link
              size="small"
              type="danger"
              :disabled="responses.length <= 1"
              @click.stop="removeResponse(index)"
            >
              删除
            </el-button>
          </div>
        </template>

        <div class="response-detail">
          <el-form label-width="72px" size="small" @submit.prevent>
            <el-form-item label="描述">
              <el-input
                v-model="response.description"
                type="textarea"
                :rows="2"
                placeholder="响应说明"
                @blur="emitResponses"
              />
            </el-form-item>
          </el-form>

          <section class="detail-section">
            <div class="detail-head">
              <h4>响应头</h4>
              <el-button link size="small" @click="addHeader(response)">
                <el-icon><Plus /></el-icon> 添加头
              </el-button>
            </div>
            <el-table :data="response.headers ?? []" size="small" border>
              <el-table-column label="名称" width="160">
                <template #default="{ row }">
                  <el-input v-model="row.name" size="small" @blur="emitResponses" />
                </template>
              </el-table-column>
              <el-table-column label="类型" width="110">
                <template #default="{ row }">
                  <el-select v-model="row.type" size="small" class="full-width" @change="emitResponses">
                    <el-option label="string" value="string" />
                    <el-option label="integer" value="integer" />
                    <el-option label="number" value="number" />
                    <el-option label="boolean" value="boolean" />
                  </el-select>
                </template>
              </el-table-column>
              <el-table-column label="值">
                <template #default="{ row }">
                  <el-input v-model="row.defaultValue" size="small" placeholder="示例值" @blur="emitResponses" />
                </template>
              </el-table-column>
              <el-table-column label="操作" width="56" align="center">
                <template #default="{ $index }">
                  <el-button link size="small" type="danger" @click="removeHeader(response, $index)">
                    删除
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </section>

          <section class="detail-section">
            <div class="detail-head">
              <h4>响应 Schema</h4>
              <el-button size="small" link @click="openSchemaSample(response)">
                <el-icon><DocumentAdd /></el-icon> 从样例推断
              </el-button>
            </div>
            <SchemaFieldTree
              :schema="response.schema ?? {}"
              :model-names="modelNames"
              :depth="0"
              :is-root="true"
              name="response"
              @update:schema="(s) => updateResponseSchema(index, s)"
            />
          </section>

          <section class="detail-section">
            <div class="detail-head">
              <h4>响应示例</h4>
            </div>
            <JsonEditor
              :model-value="response.example ?? ''"
              :height="160"
              language="json"
              @update:model-value="(v) => { response.example = v as string; emitResponses() }"
              @blur="emitResponses"
            />
          </section>
        </div>
      </el-collapse-item>
    </el-collapse>

    <el-empty v-else description="还没有响应定义，点击上方添加" :image-size="64" />

    <el-dialog v-model="sampleDialogVisible" title="从 JSON 样例推断响应 Schema" width="560px" append-to-body>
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
import type { FieldType, ResponseDef } from '@apiduck/shared'
import { inferSchemaFromSample } from '@apiduck/shared'
import { DocumentAdd, Plus } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { reactive, ref, watch } from 'vue'
import JsonEditor from './JsonEditor.vue'
import SchemaFieldTree from './SchemaFieldTree.vue'

const props = defineProps<{
  responses: ResponseDef[]
  modelNames: string[]
}>()

const emit = defineEmits<{
  (e: 'update:responses', value: ResponseDef[]): void
}>()

const responses = reactive<ResponseDef[]>(props.responses.map((item) => deepClone(item)))
const activeNames = ref<string[]>([])

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

watch(
  () => props.responses,
  (value) => {
    responses.length = 0
    for (const item of value) responses.push(deepClone(item))
  },
  { deep: false },
)

function emitResponses(): void {
  emit('update:responses', responses.map((item) => deepClone(item)))
}

function addResponse(): void {
  responses.push({
    id: `r-${Date.now()}`,
    statusCode: 200,
    name: '成功',
    headers: [],
    schema: { type: 'object', properties: {} },
    example: '',
  })
  emitResponses()
}

function removeResponse(index: number): void {
  responses.splice(index, 1)
  emitResponses()
}

function updateResponseSchema(index: number, schema: ResponseDef['schema']): void {
  responses[index].schema = schema
  emitResponses()
}

function addHeader(response: ResponseDef): void {
  const headers = response.headers ?? []
  headers.push({
    id: `h-${Date.now()}`,
    name: '',
    type: 'string' as FieldType,
    required: false,
  })
  response.headers = headers
  emitResponses()
}

function removeHeader(response: ResponseDef, index: number): void {
  const headers = response.headers ?? []
  headers.splice(index, 1)
  response.headers = headers
  emitResponses()
}

const sampleDialogVisible = ref(false)
const sampleText = ref('')
const editingIndex = ref<number>(-1)

function openSchemaSample(response: ResponseDef): void {
  const index = responses.indexOf(response)
  if (index < 0) return
  editingIndex.value = index
  sampleText.value = response.example ?? ''
  sampleDialogVisible.value = true
}

function applySample(): void {
  try {
    const sample = JSON.parse(sampleText.value) as unknown
    const inferred = inferSchemaFromSample(sample)
    if (editingIndex.value >= 0 && editingIndex.value < responses.length) {
      responses[editingIndex.value].schema = inferred
      emitResponses()
    }
    sampleDialogVisible.value = false
    ElMessage.success('Schema 已推断')
  } catch (cause) {
    ElMessage.error(`推断失败：${cause instanceof Error ? cause.message : String(cause)}`)
  }
}
</script>

<style scoped>
.response-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.response-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
}

.hint {
  font-size: 12px;
}

.collapse-title {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.status-input {
  width: 90px;
}

.name-input {
  width: 160px;
}

.response-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 12px 16px;
  background: #fafbfc;
  border-radius: 4px;
}

.detail-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.detail-head h4 {
  font-size: 13px;
  font-weight: 600;
  color: var(--ap-text-muted);
}

.full-width {
  width: 100%;
}
</style>
