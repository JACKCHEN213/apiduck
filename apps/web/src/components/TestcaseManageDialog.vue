<template>
  <el-dialog
    :model-value="modelValue"
    title="用例管理"
    width="780px"
    append-to-body
    @update:model-value="(value: boolean) => emit('update:modelValue', value)"
    @open="load"
  >
    <div class="toolbar">
      <span class="muted">共 {{ testcases.length }} 个用例，按接口聚合</span>
      <div class="toolbar-actions">
        <el-button size="small" text :loading="loading" @click="load">刷新</el-button>
        <el-button
          size="small"
          type="primary"
          :loading="runningAll"
          :disabled="testcases.length === 0"
          @click="runAll"
        >
          全部运行
        </el-button>
      </div>
    </div>

    <el-alert
      v-if="summary"
      :type="summary.failed === 0 ? 'success' : 'warning'"
      :closable="false"
      show-icon
      class="summary"
      :title="`运行完成：共 ${summary.total} · 通过 ${summary.passed} · 失败 ${summary.failed}`"
    />

    <el-table
      v-if="summary && summary.items.length > 0"
      :data="summary.items"
      size="small"
      border
      class="summary-table"
      max-height="200"
    >
      <el-table-column label="结果" width="70" align="center">
        <template #default="{ row }">
          <el-tag size="small" :type="(row as BatchRunItem).ok ? 'success' : 'danger'">
            {{ (row as BatchRunItem).ok ? '通过' : '失败' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="用例" min-width="150" show-overflow-tooltip>
        <template #default="{ row }">{{ (row as BatchRunItem).name }}</template>
      </el-table-column>
      <el-table-column label="状态码" width="80" align="center">
        <template #default="{ row }">
          {{ (row as BatchRunItem).status ?? '—' }}
        </template>
      </el-table-column>
      <el-table-column label="耗时" width="90" align="center">
        <template #default="{ row }">
          {{ (row as BatchRunItem).duration !== null ? `${(row as BatchRunItem).duration} ms` : '—' }}
        </template>
      </el-table-column>
      <el-table-column label="校验差异" width="90" align="center">
        <template #default="{ row }">{{ (row as BatchRunItem).issueCount }}</template>
      </el-table-column>
      <el-table-column label="错误" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="error-text">{{ (row as BatchRunItem).error || '' }}</span>
        </template>
      </el-table-column>
    </el-table>

    <div v-loading="loading" class="group-list">
      <el-empty
        v-if="!loading && testcases.length === 0"
        description="暂无用例，可在调试面板「保存为用例」"
        :image-size="64"
      />

      <div v-for="group in groups" :key="group.key" class="case-group">
        <div class="group-head">
          <span class="method-badge" :class="`method-${group.method.toLowerCase()}`">
            {{ group.method }}
          </span>
          <code class="group-path">{{ group.path }}</code>
          <span class="group-name">{{ group.endpointName }}</span>
          <span class="muted">{{ group.cases.length }} 个用例</span>
          <el-button
            size="small"
            text
            :loading="runningGroup === group.key"
            @click="runGroup(group)"
          >
            运行此接口
          </el-button>
        </div>

        <el-table :data="group.cases" size="small" border>
          <el-table-column label="用例名称" min-width="180" show-overflow-tooltip>
            <template #default="{ row }">{{ (row as TestcaseWithEndpoint).name }}</template>
          </el-table-column>
          <el-table-column label="更新时间" width="160">
            <template #default="{ row }">
              <span class="muted">{{ formatTime((row as TestcaseWithEndpoint).updatedAt) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="最近结果" width="120" align="center">
            <template #default="{ row }">
              <el-tag
                v-if="results[(row as TestcaseWithEndpoint).id]"
                size="small"
                :type="results[(row as TestcaseWithEndpoint).id].ok ? 'success' : 'danger'"
              >
                {{ results[(row as TestcaseWithEndpoint).id].ok ? '通过' : '失败' }}
              </el-tag>
              <span v-else class="muted">—</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="120" fixed="right">
            <template #default="{ row }">
              <el-button
                size="small"
                text
                :loading="runningCase === (row as TestcaseWithEndpoint).id"
                @click="runCase((row as TestcaseWithEndpoint).id)"
              >
                运行
              </el-button>
              <el-button size="small" text type="danger" @click="removeCase(row as TestcaseWithEndpoint)">
                删除
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import type { BatchRunItem, BatchRunSummary, TestcaseWithEndpoint } from '@apiduck/shared'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, ref } from 'vue'

import {
  batchRunTestcases,
  deleteTestcase,
  listProjectTestcases,
} from '@/api/testcases'

const props = defineProps<{
  modelValue: boolean
  projectId: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'changed'): void
}>()

interface CaseGroup {
  key: string
  method: string
  path: string
  endpointName: string
  cases: TestcaseWithEndpoint[]
}

const loading = ref(false)
const testcases = ref<TestcaseWithEndpoint[]>([])
const summary = ref<BatchRunSummary | null>(null)
const results = ref<Record<string, BatchRunItem>>({})
const runningAll = ref(false)
const runningGroup = ref('')
const runningCase = ref('')

const groups = computed<CaseGroup[]>(() => {
  const map = new Map<string, CaseGroup>()
  for (const item of testcases.value) {
    const key = `${item.method} ${item.path}`
    let group = map.get(key)
    if (!group) {
      group = {
        key,
        method: item.method,
        path: item.path,
        endpointName: item.endpointName,
        cases: [],
      }
      map.set(key, group)
    }
    group.cases.push(item)
  }
  return [...map.values()]
})

function formatTime(value: string): string {
  return new Date(value).toLocaleString()
}

async function load(): Promise<void> {
  loading.value = true
  try {
    testcases.value = await listProjectTestcases(props.projectId)
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    loading.value = false
  }
}

function applySummary(result: BatchRunSummary): void {
  summary.value = result
  const map: Record<string, BatchRunItem> = {}
  for (const item of result.items) map[item.testcaseId] = item
  results.value = map
}

function notifyResult(result: BatchRunSummary, prefix?: string): void {
  const text = `${prefix ? `${prefix}：` : ''}通过 ${result.passed} / ${result.total}`
  if (result.failed === 0) ElMessage.success(text)
  else ElMessage.warning(text)
}

async function runAll(): Promise<void> {
  runningAll.value = true
  try {
    const result = await batchRunTestcases(props.projectId)
    applySummary(result)
    notifyResult(result)
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    runningAll.value = false
  }
}

async function runGroup(group: CaseGroup): Promise<void> {
  runningGroup.value = group.key
  try {
    const result = await batchRunTestcases(
      props.projectId,
      group.cases.map((item) => item.id),
    )
    applySummary(result)
    notifyResult(result, group.endpointName)
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    runningGroup.value = ''
  }
}

async function runCase(id: string): Promise<void> {
  runningCase.value = id
  try {
    const result = await batchRunTestcases(props.projectId, [id])
    applySummary(result)
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    runningCase.value = ''
  }
}

async function removeCase(item: TestcaseWithEndpoint): Promise<void> {
  try {
    await ElMessageBox.confirm(`删除用例「${item.name}」？`, '删除用例', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }

  try {
    await deleteTestcase(item.id)
    ElMessage.success('已删除')
    emit('changed')
    await load()
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}
</script>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.summary {
  margin-bottom: 10px;
}

.summary-table {
  margin-bottom: 12px;
}

.error-text {
  color: var(--el-color-danger);
  font-size: 12px;
}

.group-list {
  min-height: 120px;
  max-height: 420px;
  overflow: auto;
}

.case-group {
  margin-bottom: 14px;
}

.group-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  flex-wrap: wrap;
}

.group-path {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.group-name {
  font-size: 13px;
  font-weight: 600;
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

.muted {
  color: var(--ap-text-muted);
  font-size: 12px;
}
</style>
