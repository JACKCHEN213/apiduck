<template>
  <div class="kv-table">
    <el-table :data="modelValue" size="small" border empty-text="暂无数据" row-key="key">
      <el-table-column width="42" align="center">
        <template #default="{ row }">
          <el-checkbox
            :model-value="row.enabled !== false"
            @change="(value: string | number | boolean) => toggle(row, value)"
          />
        </template>
      </el-table-column>
      <el-table-column label="Key" min-width="100">
        <template #default="{ row }">
          <el-input
            v-model="row.key"
            size="small"
            :placeholder="keyPlaceholder"
            @blur="flush"
          />
        </template>
      </el-table-column>
      <el-table-column label="Value" min-width="120">
        <template #default="{ row }">
          <el-input
            v-model="row.value"
            size="small"
            :placeholder="valuePlaceholder"
            @blur="flush"
          />
        </template>
      </el-table-column>
      <el-table-column v-if="showDescription" label="说明" min-width="140">
        <template #default="{ row }">
          <el-input
            v-model="row.description"
            size="small"
            :placeholder="descriptionPlaceholder"
            @blur="flush"
          />
        </template>
      </el-table-column>
      <el-table-column width="54" align="center">
        <template #default="{ $index }">
          <el-button link size="small" type="danger" @click="remove($index)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
    <div class="kv-actions">
      <el-button size="small" @click="add">{{ addText }}</el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { KeyValue } from '@apiduck/shared'

const props = withDefaults(
  defineProps<{
    modelValue: KeyValue[]
    keyPlaceholder?: string
    valuePlaceholder?: string
    descriptionPlaceholder?: string
    addText?: string
    showDescription?: boolean
  }>(),
  {
    keyPlaceholder: '名称',
    valuePlaceholder: '值',
    descriptionPlaceholder: '说明（可选）',
    addText: '添加一行',
    showDescription: false,
  },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: KeyValue[]): void
}>()

function flush(): void {
  emit(
    'update:modelValue',
    props.modelValue.map((item) => ({ ...item })),
  )
}

function toggle(row: Record<string, unknown>, value: string | number | boolean): void {
  row.enabled = Boolean(value)
  flush()
}

function add(): void {
  emit('update:modelValue', [
    ...props.modelValue.map((item) => ({ ...item })),
    { key: '', value: '', enabled: true, description: '' },
  ])
}

function remove(index: number): void {
  const next = props.modelValue.map((item) => ({ ...item }))
  next.splice(index, 1)
  emit('update:modelValue', next)
}
</script>

<style scoped>
.kv-table {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

/* 撑满父容器：el-form-item__content 为 flex 布局，flex item 默认按内容收缩，
   需显式 100% 才能与同表单内的 el-input 等控件宽度一致 */
.kv-table :deep(.el-table) {
  width: 100%;
}

.kv-actions {
  display: flex;
  justify-content: flex-end;
}
</style>
