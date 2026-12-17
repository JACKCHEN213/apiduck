<template>
  <div class="field-tree" :class="`depth-${depth}`">
    <div class="field-row">
      <template v-if="!isRoot">
        <el-input
          v-model="draftName"
          size="small"
          placeholder="字段名"
          class="field-name"
          @blur="onNameChange"
        />
        <el-tag v-if="isRequired" size="small" type="danger" effect="plain">必填</el-tag>
      </template>
      <el-select
        v-model="typeSelection"
        size="small"
        class="field-type"
        :disabled="isRef || hasCombination"
        multiple
        collapse-tags
        collapse-tags-tooltip
        @change="onTypeChange"
      >
        <el-option
          v-for="type in ALLOWED_TYPES"
          :key="type"
          :label="type"
          :value="type"
        />
      </el-select>
      <el-select
        v-if="isRef || showRefSelector"
        v-model="refName"
        clearable
        size="small"
        placeholder="引用模型"
        class="field-ref"
        @change="onRefChange"
      >
        <el-option
          v-for="modelName in modelNames"
          :key="modelName"
          :label="modelName"
          :value="modelName"
        />
      </el-select>
      <el-input
        v-if="isPrimitive && !isRef"
        v-model="schemaDraft.format"
        size="small"
        placeholder="format"
        class="field-format"
        @blur="emitSchema"
      />
      <el-input
        v-model="schemaDraft.mock"
        size="small"
        placeholder="Mock (Mock.js)"
        class="field-mock"
        @blur="emitSchema"
      />
      <el-button
        v-if="!isRoot"
        link
        size="small"
        type="danger"
        @click="emit('remove')"
      >
        删除
      </el-button>
    </div>

    <div v-if="hasChildren" class="field-body">
      <!-- object properties -->
      <template v-if="activeType === 'object' && !isRef">
        <div class="children-list">
          <div
            v-for="(entry, idx) in propertyEntries"
            :key="entry[0]"
            class="child-wrap"
          >
            <SchemaFieldTree
              :schema="entry[1]"
              :model-names="modelNames"
              :depth="depth + 1"
              :name="entry[0]"
              :is-root="false"
              :is-required="isFieldRequired(entry[0])"
              @update:schema="(s) => onPropertyUpdate(entry[0], s)"
              @update:name="(newName) => onPropertyRename(entry[0], newName as string)"
              @remove="removeProperty(entry[0])"
            />
            <div v-if="idx === -1" />
          </div>
        </div>
        <el-button size="small" plain @click="addProperty">
          <el-icon><Plus /></el-icon> 添加字段
        </el-button>
      </template>

      <!-- array items -->
      <template v-if="activeType === 'array' && !isRef">
        <div class="array-items">
          <div class="array-label">元素类型 (items)</div>
          <SchemaFieldTree
            :schema="arrayItems"
            :model-names="modelNames"
            :depth="depth + 1"
            name="item"
            :is-root="false"
            :hide-ref="true"
            @update:schema="onItemsUpdate"
          />
        </div>
      </template>

      <!-- combinations -->
      <template v-if="hasCombination">
        <div class="combination">
          <el-radio-group v-model="combinationKeyword" size="small" @change="onCombinationChange">
            <el-radio-button label="none">无</el-radio-button>
            <el-radio-button label="oneOf">oneOf</el-radio-button>
            <el-radio-button label="allOf">allOf</el-radio-button>
            <el-radio-button label="anyOf">anyOf</el-radio-button>
          </el-radio-group>
          <div v-if="combinationKeyword !== 'none'" class="combination-branches">
            <div
              v-for="(branch, index) in combinationBranches"
              :key="index"
              class="branch-wrap"
            >
              <div class="branch-head">
                <span class="muted">分支 {{ index + 1 }}</span>
                <el-button
                  link
                  size="small"
                  type="danger"
                  :disabled="combinationBranches.length <= 1"
                  @click="removeBranch(index)"
                >
                  删除
                </el-button>
              </div>
              <SchemaFieldTree
                :schema="branch"
                :model-names="modelNames"
                :depth="depth + 1"
                :name="`branch-${index + 1}`"
                :is-root="false"
                @update:schema="(s) => onBranchUpdate(index, s)"
              />
            </div>
            <el-button size="small" plain @click="addBranch">
              <el-icon><Plus /></el-icon> 添加分支
            </el-button>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { FieldType, JsonSchema } from '@apiduck/shared'
import { Plus } from '@element-plus/icons-vue'
import { computed, reactive, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    schema: JsonSchema
    modelNames: string[]
    depth?: number
    name?: string
    isRoot?: boolean
    isRequired?: boolean
    hideRef?: boolean
  }>(),
  {
    depth: 0,
    name: '',
    isRoot: true,
    isRequired: false,
    hideRef: false,
  },
)

const emit = defineEmits<{
  (e: 'update:schema', schema: JsonSchema): void
  (e: 'update:name', name: string): void
  (e: 'remove'): void
}>()

const ALLOWED_TYPES: FieldType[] = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'file']

function cloneSchema(schema: JsonSchema): JsonSchema {
  const copy: JsonSchema = { ...schema }
  if (schema.properties) copy.properties = {}
  for (const [key, child] of Object.entries(schema.properties ?? {})) {
    copy.properties![key] = cloneSchema(child)
  }
  if (schema.items) copy.items = cloneSchema(schema.items)
  for (const keyword of ['allOf', 'anyOf', 'oneOf'] as const) {
    const branches = schema[keyword]
    if (Array.isArray(branches)) {
      copy[keyword] = branches.map((branch) => cloneSchema(branch))
    }
  }
  return copy
}

const schemaDraft = reactive<JsonSchema>(cloneSchema(props.schema))
const draftName = ref(props.name)

watch(
  () => props.schema,
  (value) => {
    Object.assign(schemaDraft, cloneSchema(value))
  },
  { deep: false },
)
watch(
  () => props.name,
  (value) => {
    draftName.value = value
  },
)

function emitSchema(): void {
  emit('update:schema', { ...schemaDraft })
}

const activeType = computed<FieldType | undefined>(() => {
  const type = schemaDraft.type
  if (Array.isArray(type)) {
    return type.find((t) => t !== 'null') as FieldType | undefined
  }
  return type as FieldType | undefined
})

const typeSelection = computed<FieldType[]>({
  get() {
    const type = schemaDraft.type
    if (Array.isArray(type)) {
      return type.filter((t) => t !== 'null') as FieldType[]
    }
    return type ? [type as FieldType] : []
  },
  set(values: FieldType[]) {
    if (values.length === 0) {
      delete schemaDraft.type
    } else if (values.length === 1) {
      schemaDraft.type = values[0]
    } else {
      schemaDraft.type = values
    }
    emitSchema()
  },
})

function onTypeChange(): void {
  // typeSelection 的 setter 已处理
}

const hasCombination = computed(() => {
  return (
    Array.isArray(schemaDraft.oneOf) ||
    Array.isArray(schemaDraft.allOf) ||
    Array.isArray(schemaDraft.anyOf)
  )
})

const combinationKeyword = ref<'none' | 'oneOf' | 'allOf' | 'anyOf'>(
  Array.isArray(schemaDraft.oneOf)
    ? 'oneOf'
    : Array.isArray(schemaDraft.allOf)
      ? 'allOf'
      : Array.isArray(schemaDraft.anyOf)
        ? 'anyOf'
        : 'none',
)

function onCombinationChange(newVal: string | number | boolean | undefined) {
  const keyword = (newVal ?? 'none') as 'none' | 'oneOf' | 'allOf' | 'anyOf'
  for (const k of ['oneOf', 'allOf', 'anyOf'] as const) delete schemaDraft[k]
  if (keyword !== 'none') {
    schemaDraft[keyword] = [{ type: 'object', properties: {} }]
  }
  emitSchema()
}

const combinationBranches = computed<JsonSchema[]>(() => {
  return (
    schemaDraft.oneOf ??
    schemaDraft.allOf ??
    schemaDraft.anyOf ??
    []
  ) as JsonSchema[]
})

function onBranchUpdate(index: number, updated: JsonSchema): void {
  const kw = combinationKeyword.value as 'oneOf' | 'allOf' | 'anyOf'
  const list = [...((schemaDraft[kw] as JsonSchema[]) ?? [])]
  list[index] = updated
  schemaDraft[kw] = list
  emitSchema()
}

function addBranch(): void {
  const kw = combinationKeyword.value as 'oneOf' | 'allOf' | 'anyOf'
  const list = [...((schemaDraft[kw] as JsonSchema[]) ?? [])]
  list.push({ type: 'object', properties: {} })
  schemaDraft[kw] = list
  emitSchema()
}

function removeBranch(index: number): void {
  const kw = combinationKeyword.value as 'oneOf' | 'allOf' | 'anyOf'
  const list = [...((schemaDraft[kw] as JsonSchema[]) ?? [])]
  list.splice(index, 1)
  schemaDraft[kw] = list
  emitSchema()
}

const propertyEntries = computed<Array<[string, JsonSchema]>>(() =>
  Object.entries(schemaDraft.properties ?? {}),
)

function isFieldRequired(key: string): boolean {
  return Array.isArray(schemaDraft.required) && schemaDraft.required.includes(key)
}

function onPropertyUpdate(key: string, updated: JsonSchema): void {
  schemaDraft.properties = { ...(schemaDraft.properties ?? {}), [key]: updated }
  emitSchema()
}

function onPropertyRename(oldName: string, newName: string): void {
  const trimmed = newName.trim()
  if (!trimmed || trimmed === oldName) return
  const properties: Record<string, JsonSchema> = {}
  for (const [key, value] of Object.entries(schemaDraft.properties ?? {})) {
    if (key === oldName) properties[trimmed] = value
    else properties[key] = value
  }
  schemaDraft.properties = properties
  if (Array.isArray(schemaDraft.required)) {
    schemaDraft.required = schemaDraft.required.map((item) =>
      item === oldName ? trimmed : item,
    )
  }
  emitSchema()
}

function removeProperty(key: string): void {
  const properties: Record<string, JsonSchema> = {}
  for (const [k, v] of Object.entries(schemaDraft.properties ?? {})) {
    if (k !== key) properties[k] = v
  }
  schemaDraft.properties = properties
  if (Array.isArray(schemaDraft.required)) {
    schemaDraft.required = schemaDraft.required.filter((item) => item !== key)
  }
  emitSchema()
}

function addProperty(): void {
  const properties = { ...(schemaDraft.properties ?? {}) }
  let base = `field_${Object.keys(properties).length + 1}`
  let name = base
  let counter = 1
  while (name in properties) {
    counter += 1
    name = `${base}_${counter}`
  }
  properties[name] = { type: 'string' }
  schemaDraft.properties = properties
  const required = Array.isArray(schemaDraft.required) ? [...schemaDraft.required] : []
  if (!required.includes(name)) required.push(name)
  schemaDraft.required = required
  emitSchema()
}

const arrayItems = computed<JsonSchema>(() => schemaDraft.items ?? { type: 'string' })

function onItemsUpdate(updated: JsonSchema): void {
  schemaDraft.items = updated
  emitSchema()
}

const isRef = computed(
  () => typeof schemaDraft.$ref === 'string' && schemaDraft.$ref!.length > 0,
)
const showRefSelector = computed(() => {
  if (props.hideRef) return false
  if (isRef.value) return true
  return activeType.value === 'object' || hasCombination.value
})
const isPrimitive = computed(() => {
  return (
    activeType.value === 'string' ||
    activeType.value === 'number' ||
    activeType.value === 'integer' ||
    activeType.value === 'boolean'
  )
})
const hasChildren = computed(() => {
  if (isRef.value) return false
  if (activeType.value === 'object') return true
  if (activeType.value === 'array') return true
  if (hasCombination.value) return true
  return false
})

const refName = computed<string>({
  get() {
    const ref = schemaDraft.$ref
    if (typeof ref !== 'string') return ''
    if (!ref.startsWith('#/models/')) return ''
    return ref.slice('#/models/'.length)
  },
  set(value: string) {
    if (!value) {
      delete schemaDraft.$ref
    } else {
      schemaDraft.$ref = `#/models/${value}`
    }
  },
})

function onRefChange(value: string): void {
  refName.value = value
  emitSchema()
}

function onNameChange(): void {
  emit('update:name', draftName.value)
}
</script>

<style scoped>
.field-tree {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: nowrap;
  min-width: 0;
}

/* 每个字段固定占一行：名称/类型给基准宽度但可收缩，format/mock 承接剩余空间 */
.field-name {
  flex: 0 1 130px;
  min-width: 0;
}

.field-type {
  flex: 0 1 150px;
  min-width: 0;
}

.field-ref {
  flex: 0 1 130px;
  min-width: 0;
}

.field-format {
  flex: 1 1 0;
  min-width: 0;
}

.field-mock {
  flex: 1 1 0;
  min-width: 0;
}

.field-row :deep(.el-tag),
.field-row :deep(.el-button) {
  flex-shrink: 0;
}

.field-body {
  margin-left: 20px;
  padding-left: 12px;
  border-left: 1px dashed var(--ap-border);
}

.children-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 6px;
}

.child-wrap {
  padding: 4px 0;
}

.array-items {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.array-label {
  font-size: 12px;
  color: var(--ap-text-muted);
}

.combination {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  background: #fafbfc;
  border-radius: 4px;
}

.combination-branches {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.branch-wrap {
  border: 1px solid var(--ap-border);
  border-radius: 4px;
  padding: 8px;
  background: var(--ap-surface);
}

.branch-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}
</style>
