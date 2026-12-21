<template>
  <div class="param-table">
    <el-table
      :data="modelValue"
      size="small"
      border
      empty-text="暂无参数，点击下方添加"
      row-key="id"
    >
      <el-table-column label="名称" width="180">
        <template #default="{ row }">
          <el-input
            v-model="row.name"
            size="small"
            placeholder="参数名"
            @blur="flush"
          />
        </template>
      </el-table-column>

      <el-table-column label="类型" width="120">
        <template #default="{ row }">
          <el-select v-model="row.type" size="small" class="full-width" @change="flush">
            <el-option v-for="type in FIELD_TYPES" :key="type" :label="type" :value="type" />
          </el-select>
        </template>
      </el-table-column>

      <el-table-column label="必填" width="72" align="center">
        <template #default="{ row }">
          <el-switch v-model="row.required" size="small" @change="flush" />
        </template>
      </el-table-column>

      <el-table-column label="默认值" min-width="120">
        <template #default="{ row }">
          <el-input
            v-model="row.defaultValue"
            size="small"
            placeholder="可选"
            @blur="flush"
          />
        </template>
      </el-table-column>

      <el-table-column label="示例" min-width="120">
        <template #default="{ row }">
          <el-input v-model="row.example" size="small" placeholder="可选" @blur="flush" />
        </template>
      </el-table-column>

      <el-table-column label="描述" min-width="160">
        <template #default="{ row }">
          <el-input
            v-model="row.description"
            size="small"
            placeholder="可选"
            @blur="flush"
          />
        </template>
      </el-table-column>

      <el-table-column label="操作" width="64" align="center">
        <template #default="{ $index }">
          <el-button
            link
            size="small"
            type="danger"
            :disabled="modelValue.length <= 1 && $index === 0 && !allowEmpty"
            @click="removeParam($index)"
          >
            删除
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <div class="param-actions">
      <el-button size="small" @click="addParam">
        <el-icon><Plus /></el-icon> 添加参数
      </el-button>
      <span class="muted hint">提示：展开行可编辑枚举、min/max、正则校验规则</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { FieldType, ParamDef } from '@apiduck/shared'
import { Plus } from '@element-plus/icons-vue'

import { genId } from '@/utils/uuid'

const props = withDefaults(
  defineProps<{
    modelValue: ParamDef[]
    location?: string
    allowEmpty?: boolean
  }>(),
  { location: '', allowEmpty: false },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: ParamDef[]): void
}>()

const FIELD_TYPES: FieldType[] = ['string', 'number', 'integer', 'boolean', 'file']

function createParam(): ParamDef {
  return {
    id: genId(),
    name: '',
    type: 'string',
    required: false,
  }
}

function flush(): void {
  emit(
    'update:modelValue',
    props.modelValue.map((item) => ({ ...item })),
  )
}

function addParam(): void {
  emit('update:modelValue', [...props.modelValue.map((item) => ({ ...item })), createParam()])
}

function removeParam(index: number): void {
  const next = props.modelValue.map((item) => ({ ...item }))
  next.splice(index, 1)
  emit('update:modelValue', next)
}
</script>

<style scoped>
.param-table {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.param-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.param-actions .hint {
  font-size: 12px;
}

.full-width {
  width: 100%;
}
</style>
