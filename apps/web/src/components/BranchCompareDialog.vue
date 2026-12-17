<template>
  <el-dialog
    :model-value="modelValue"
    title="分支对比与合并"
    width="820px"
    append-to-body
    @update:model-value="(value: boolean) => emit('update:modelValue', value)"
    @open="onOpen"
    @closed="onClosed"
  >
    <div class="compare-head">
      <el-select
        v-model="sourceBranchId"
        size="small"
        class="source-select"
        placeholder="选择源分支"
        :disabled="loading"
        @change="loadDiff"
      >
        <el-option
          v-for="branch in sourceOptions"
          :key="branch.id"
          :label="`${branch.name}（${branch.endpointCount} 接口）`"
          :value="branch.id"
        />
      </el-select>
      <span class="muted">→ 合并到<strong class="target-name">{{ targetBranchName }}</strong></span>
      <el-button size="small" text :loading="loading" :disabled="!sourceBranchId" @click="loadDiff">
        刷新
      </el-button>
    </div>

    <el-alert
      v-if="sourceOptions.length === 0"
      type="info"
      :closable="false"
      show-icon
      title="当前没有其他分支可比对，先新建一个分支并修改内容后再来合并。"
    />

    <div v-else v-loading="loading" class="compare-body">
      <el-empty
        v-if="!loading && totalCount === 0"
        description="两个分支内容一致，没有可合并的差异"
        :image-size="64"
      />

      <el-tabs v-else v-model="activeKind" class="diff-tabs">
        <el-tab-pane
          v-for="group in groups"
          :key="group.kind"
          :name="group.kind"
          :label="`${group.label}（${group.count}）`"
        >
          <template v-for="block in blocksOf(group)" :key="`${group.kind}-${block.action}`">
            <section v-if="block.items.length > 0" class="diff-section">
              <header class="diff-section-head">
                <el-tag :type="block.tagType" size="small" effect="light">{{ block.label }}</el-tag>
                <span class="muted">{{ block.items.length }} 项</span>
                <el-button link size="small" class="select-all" @click="toggleBlock(group, block)">
                  {{ blockAllSelected(group, block) ? '取消全选' : '全选' }}
                </el-button>
              </header>
              <div
                v-for="item in block.items"
                :key="`${block.action}-${item.key}`"
                class="diff-row"
              >
                <el-checkbox
                  :model-value="isSelected(group.kind, block.action, item.key)"
                  @change="(value) => toggle(group.kind, block.action, item.key, Boolean(value))"
                >
                  <span class="diff-name">{{ rowLabel(group.kind, item) }}</span>
                </el-checkbox>
                <span v-if="item.changedFields?.length" class="diff-fields">
                  {{ item.changedFields.join('、') }}
                </span>
                <span class="muted diff-detail">{{ item.detail ?? '' }}</span>
              </div>
            </section>
          </template>
        </el-tab-pane>
      </el-tabs>
    </div>

    <template #footer>
      <div class="footer-row">
        <span class="muted footer-hint">已选 {{ selectedCount }} 项；同名冲突以源分支覆盖目标分支</span>
        <div class="footer-actions">
          <el-button @click="close">取消</el-button>
          <el-button
            type="primary"
            :loading="merging"
            :disabled="selectedCount === 0 || loading"
            @click="submit"
          >
            合并所选
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import type {
  BranchDiff,
  BranchDiffItem,
  BranchDiffKind,
  BranchDiffSection,
  BranchInfo,
  BranchMergeItem,
  BranchMergeResult,
} from '@apiduck/shared'
import { ElMessage } from 'element-plus'
import { computed, ref } from 'vue'

import { compareBranches, mergeBranches } from '@/api/branches'

type DiffAction = 'add' | 'update' | 'remove'

interface DiffGroup {
  kind: BranchDiffKind
  label: string
  section: BranchDiffSection
  count: number
}

interface DiffBlock {
  action: DiffAction
  label: string
  tagType: 'success' | 'warning' | 'danger'
  items: BranchDiffItem[]
}

const props = defineProps<{
  modelValue: boolean
  projectId: string
  targetBranchId: string
  branches: BranchInfo[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  merged: [result: BranchMergeResult]
}>()

const sourceBranchId = ref('')
const activeKind = ref<BranchDiffKind>('endpoint')
const diff = ref<BranchDiff | null>(null)
const loading = ref(false)
const merging = ref(false)
const selected = ref<Set<string>>(new Set())

const sourceOptions = computed(() =>
  props.branches.filter((branch) => branch.id !== props.targetBranchId),
)

const targetBranchName = computed(
  () => props.branches.find((branch) => branch.id === props.targetBranchId)?.name ?? '当前分支',
)

const groups = computed<DiffGroup[]>(() => {
  const data = diff.value
  if (!data) return []
  const build = (kind: BranchDiffKind, label: string, section: BranchDiffSection): DiffGroup => ({
    kind,
    label,
    section,
    count: section.added.length + section.modified.length + section.removed.length,
  })
  return [
    build('endpoint', '接口', data.endpoints),
    build('folder', '目录', data.folders),
    build('model', '模型', data.models),
    build('module', '模块', data.modules),
  ]
})

const totalCount = computed(() => groups.value.reduce((sum, group) => sum + group.count, 0))

const selectedCount = computed(() => selected.value.size)

function blocksOf(group: DiffGroup): DiffBlock[] {
  return [
    { action: 'add', label: '仅在源分支', tagType: 'success', items: group.section.added },
    { action: 'update', label: '两边不同', tagType: 'warning', items: group.section.modified },
    { action: 'remove', label: '仅在目标分支', tagType: 'danger', items: group.section.removed },
  ]
}

function rowLabel(kind: BranchDiffKind, item: BranchDiffItem): string {
  if (kind === 'endpoint') return `${item.method ?? ''} ${item.path ?? item.key}`.trim()
  return item.name
}

function selectionId(kind: BranchDiffKind, action: DiffAction, key: string): string {
  return `${kind}:${action}:${key}`
}

function isSelected(kind: BranchDiffKind, action: DiffAction, key: string): boolean {
  return selected.value.has(selectionId(kind, action, key))
}

function toggle(kind: BranchDiffKind, action: DiffAction, key: string, checked: boolean): void {
  const id = selectionId(kind, action, key)
  const next = new Set(selected.value)
  if (checked) next.add(id)
  else next.delete(id)
  selected.value = next
}

function blockAllSelected(group: DiffGroup, block: DiffBlock): boolean {
  return (
    block.items.length > 0 &&
    block.items.every((item) => isSelected(group.kind, block.action, item.key))
  )
}

function toggleBlock(group: DiffGroup, block: DiffBlock): void {
  const shouldSelect = !blockAllSelected(group, block)
  const next = new Set(selected.value)
  for (const item of block.items) {
    const id = selectionId(group.kind, block.action, item.key)
    if (shouldSelect) next.add(id)
    else next.delete(id)
  }
  selected.value = next
}

function resetSelection(): void {
  const next = new Set<string>()
  for (const group of groups.value) {
    for (const item of group.section.added) next.add(selectionId(group.kind, 'add', item.key))
    for (const item of group.section.modified) {
      next.add(selectionId(group.kind, 'update', item.key))
    }
  }
  selected.value = next
}

async function loadDiff(): Promise<void> {
  if (!sourceBranchId.value) {
    diff.value = null
    return
  }
  loading.value = true
  try {
    diff.value = await compareBranches(
      props.projectId,
      sourceBranchId.value,
      props.targetBranchId,
    )
    resetSelection()
  } catch (cause) {
    ElMessage.error(cause instanceof Error ? cause.message : '分支对比失败')
    diff.value = null
  } finally {
    loading.value = false
  }
}

function onOpen(): void {
  diff.value = null
  selected.value = new Set()
  activeKind.value = 'endpoint'
  sourceBranchId.value = sourceOptions.value[0]?.id ?? ''
  void loadDiff()
}

function onClosed(): void {
  diff.value = null
  selected.value = new Set()
}

function selectedItems(): BranchMergeItem[] {
  const items: BranchMergeItem[] = []
  for (const raw of selected.value) {
    const [kind, action, ...rest] = raw.split(':')
    const key = rest.join(':')
    if (!kind || !action || !key) continue
    items.push({
      kind: kind as BranchDiffKind,
      action: action as DiffAction,
      key,
    })
  }
  return items
}

async function submit(): Promise<void> {
  const items = selectedItems()
  if (items.length === 0 || !sourceBranchId.value) return

  merging.value = true
  try {
    const result = await mergeBranches(props.projectId, {
      sourceBranchId: sourceBranchId.value,
      targetBranchId: props.targetBranchId,
      items,
    })
    ElMessage.success(`已合并 ${result.applied} 项变更`)
    emit('merged', result)
    emit('update:modelValue', false)
  } catch (cause) {
    ElMessage.error(cause instanceof Error ? cause.message : '合并失败')
  } finally {
    merging.value = false
  }
}

function close(): void {
  emit('update:modelValue', false)
}
</script>

<style scoped>
.compare-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.source-select {
  width: 220px;
}

.target-name {
  margin-left: 4px;
  color: var(--ap-text);
}

.compare-body {
  min-height: 220px;
}

.diff-tabs :deep(.el-tabs__content) {
  max-height: 46vh;
  overflow: auto;
  padding-right: 4px;
}

.diff-section {
  margin-bottom: 14px;
}

.diff-section-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0 6px;
  border-bottom: 1px dashed var(--ap-border);
  margin-bottom: 4px;
}

.select-all {
  margin-left: auto;
}

.diff-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 0;
}

.diff-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.diff-fields {
  font-size: 11px;
  color: #d46b08;
}

.diff-detail {
  margin-left: auto;
  font-size: 11px;
  max-width: 40%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.footer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.footer-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.footer-hint {
  font-size: 12px;
}
</style>
