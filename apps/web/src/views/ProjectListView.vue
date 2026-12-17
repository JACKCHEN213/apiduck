<template>
  <section class="page">
    <header class="page-head">
      <div>
        <h1>项目</h1>
        <p class="muted">本地单机模式 · 数据存储在 apps/server/prisma/dev.db</p>
      </div>
      <el-button type="primary" @click="openCreate">新建项目</el-button>
    </header>

    <div v-if="recentProjects.length > 0" class="recent-row">
      <span class="recent-label">最近打开</span>
      <el-tag
        v-for="item in recentProjects"
        :key="item.id"
        class="recent-tag"
        effect="plain"
        @click="open(item.id)"
      >
        {{ item.name }}
      </el-tag>
    </div>

    <el-alert v-if="store.error" :title="store.error" type="error" show-icon :closable="false" />

    <div v-loading="store.loading" class="project-grid">
      <el-empty
        v-if="!store.loading && !store.error && store.projects.length === 0"
        class="empty"
        description="暂无项目，点击右上角「新建项目」开始"
      />

      <el-card
        v-for="project in store.projects"
        :key="project.id"
        class="project-card"
        shadow="hover"
        @click="open(project.id)"
      >
        <div class="card-head">
          <h2>{{ project.name }}</h2>
          <el-tag size="small" type="success" effect="plain">
            {{ project.endpointCount }} 接口
          </el-tag>
        </div>
        <p class="card-desc">{{ project.description || '暂无描述' }}</p>
        <div class="card-foot">
          <span>{{ project.modelCount }} 个模型 · {{ formatDate(project.updatedAt) }}</span>
          <div class="card-actions" @click.stop>
            <el-button link size="small" @click="openEdit(project)">编辑</el-button>
            <el-button link size="small" type="danger" @click="removeProject(project)">删除</el-button>
          </div>
        </div>
      </el-card>
    </div>

    <el-dialog
      v-model="dialogVisible"
      :title="editingId ? '编辑项目' : '新建项目'"
      width="460px"
      @closed="resetForm"
    >
      <el-form label-width="72px" @submit.prevent>
        <el-form-item label="名称" required>
          <el-input v-model="form.name" maxlength="60" show-word-limit placeholder="例如：订单服务" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            placeholder="可选，一句话说明项目用途"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import type { ProjectSummary } from '@apiduck/shared'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { createProject, deleteProject, updateProject } from '@/api/projects'
import { useProjectStore } from '@/stores/project'

const store = useProjectStore()
const router = useRouter()

const RECENT_KEY = 'apiduck:recent-projects'
const RECENT_LIMIT = 5

function readRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

const recentIds = ref<string[]>(readRecent())

const recentProjects = computed<ProjectSummary[]>(() =>
  recentIds.value
    .map((id) => store.projects.find((project) => project.id === id))
    .filter((project): project is ProjectSummary => Boolean(project)),
)

function rememberRecent(id: string): void {
  recentIds.value = [id, ...recentIds.value.filter((item) => item !== id)].slice(0, RECENT_LIMIT)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(recentIds.value))
  } catch {
    // 浏览器存储不可用时忽略
  }
}

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso))
}

function open(id: string): void {
  rememberRecent(id)
  void router.push(`/projects/${id}`)
}

const dialogVisible = ref(false)
const editingId = ref<string | null>(null)
const saving = ref(false)
const form = reactive({ name: '', description: '' })

function openCreate(): void {
  editingId.value = null
  form.name = ''
  form.description = ''
  dialogVisible.value = true
}

function openEdit(project: ProjectSummary): void {
  editingId.value = project.id
  form.name = project.name
  form.description = project.description ?? ''
  dialogVisible.value = true
}

function resetForm(): void {
  editingId.value = null
  form.name = ''
  form.description = ''
}

async function save(): Promise<void> {
  if (!form.name.trim()) {
    ElMessage.warning('请输入项目名称')
    return
  }

  saving.value = true
  try {
    const input = { name: form.name.trim(), description: form.description.trim() || null }
    const isEdit = Boolean(editingId.value)
    if (editingId.value) {
      await updateProject(editingId.value, input)
    } else {
      await createProject(input)
    }
    dialogVisible.value = false
    await store.load()
    ElMessage.success(isEdit ? '项目已更新' : '项目已创建')
  } catch (cause) {
    ElMessage.error(cause instanceof Error ? cause.message : '保存失败')
  } finally {
    saving.value = false
  }
}

async function removeProject(project: ProjectSummary): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `删除项目「${project.name}」？其目录、接口、模型与环境会一并删除。`,
      '删除项目',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }

  try {
    await deleteProject(project.id)
    await store.load()
    ElMessage.success('项目已删除')
  } catch (cause) {
    ElMessage.error(cause instanceof Error ? cause.message : '删除失败')
  }
}

onMounted(() => {
  void store.load()
})
</script>

<style scoped>
.recent-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.recent-label {
  font-size: 12px;
  color: var(--ap-text-muted);
}

.recent-tag {
  cursor: pointer;
}

.card-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.card-foot span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
