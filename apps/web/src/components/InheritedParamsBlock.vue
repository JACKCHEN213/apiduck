<script setup lang="ts">
import type { InheritedParam } from '@/utils/inheritedParams'

withDefaults(
  defineProps<{
    items: InheritedParam[]
    title?: string
    /** 是否显示「启用」开关（仅接口可禁用继承参数，目录视图传 false） */
    showToggle?: boolean
  }>(),
  {
    title: '继承的公共参数',
    showToggle: true,
  },
)

const emit = defineEmits<{
  /** 切换某条继承参数的启用状态；key 为参数名，enabled 为是否启用 */
  toggle: [key: string, enabled: boolean]
}>()

function rowClassName({ row }: { row: InheritedParam }): string {
  return row.disabled ? 'is-disabled' : ''
}
</script>

<template>
  <div v-if="items.length" class="inherited-params-block">
    <div class="inherited-head">
      <span class="inherited-title">{{ title }}</span>
      <el-tag size="small" type="info" effect="plain" class="inherited-tag">继承</el-tag>
      <el-tooltip
        content="这些参数会自动合并到当前节点的调试请求中；接口/目录中的同名参数会覆盖它们。可通过「启用」开关让当前接口不应用某条继承参数；参数值请到对应来源处修改（环境管理 / 目录公共参数 / 全局参数）。"
        placement="top"
      >
        <span class="inherited-hint">说明</span>
      </el-tooltip>
    </div>
    <el-table
      :data="items"
      size="small"
      border
      class="inherited-table"
      :row-class-name="rowClassName"
    >
      <el-table-column label="名称" prop="key" min-width="180" />
      <el-table-column label="值" min-width="200">
        <template #default="{ row }">
          <span class="inherited-value">{{ row.value || '—' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="来源" width="200">
        <template #default="{ row }">
          <el-tag size="small" type="info" effect="plain">{{ row.source }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column v-if="showToggle" label="启用" width="90" align="center">
        <template #default="{ row }">
          <el-switch
            :model-value="!row.disabled"
            size="small"
            @change="(val: boolean | string | number) => emit('toggle', row.key, !!val)"
          />
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<style scoped>
.inherited-params-block {
  margin-top: 12px;
}
.inherited-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.inherited-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}
.inherited-tag {
  font-weight: 400;
}
.inherited-hint {
  font-size: 12px;
  color: var(--el-color-primary);
  cursor: help;
  text-decoration: underline dotted;
}
.inherited-table :deep(.el-table__cell) {
  background-color: var(--el-fill-color-lighter);
}
.inherited-table :deep(.el-table__row.is-disabled .el-table__cell) {
  opacity: 0.5;
  text-decoration: line-through;
  text-decoration-color: var(--el-text-color-disabled);
}
.inherited-value {
  font-family: var(--el-font-family);
  color: var(--el-text-color-regular);
  word-break: break-all;
}
</style>
