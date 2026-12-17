<template>
  <el-drawer
    :model-value="modelValue"
    title="发布文档"
    size="480px"
    @update:model-value="(value: boolean) => emit('update:modelValue', value)"
    @open="load"
  >
    <div v-loading="loading" class="publish-body">
      <el-alert
        v-if="site && !site.isPublished"
        type="info"
        :closable="false"
        show-icon
        title="文档尚未发布，匿名访问会返回 404"
        class="publish-alert"
      />

      <el-form label-width="86px" size="small" @submit.prevent>
        <el-form-item label="站点名称" required>
          <el-input v-model="form.name" maxlength="60" show-word-limit placeholder="文档站名称" />
        </el-form-item>

        <el-form-item label="访问地址" required>
          <el-input v-model="form.slug" placeholder="apiduck-demo">
            <template #prepend>/docs/</template>
          </el-input>
          <div class="form-hint">仅支持小写字母、数字与中划线</div>
        </el-form-item>

        <el-form-item label="主题色">
          <div class="color-row">
            <el-color-picker v-model="form.primaryColor" />
            <el-input v-model="form.primaryColor" class="color-input" placeholder="#1f6feb" />
          </div>
        </el-form-item>

        <el-form-item label="Logo">
          <el-input v-model="form.logo" maxlength="512" placeholder="文字 / Emoji / 图片 URL（留空则用站点首字）" />
        </el-form-item>

        <el-form-item label="访问密码">
          <div class="password-block">
            <el-tag v-if="site?.hasPassword" size="small" type="success" effect="plain" class="password-tag">
              已设置密码
            </el-tag>
            <el-input
              v-model="form.password"
              type="password"
              show-password
              :placeholder="site?.hasPassword ? '留空表示保持原密码' : '留空表示公开访问'"
              :disabled="form.clearPassword"
            />
            <el-checkbox v-if="site?.hasPassword" v-model="form.clearPassword">
              清除访问密码
            </el-checkbox>
          </div>
        </el-form-item>

        <el-form-item label="发布状态">
          <el-switch v-model="form.isPublished" active-text="已发布" inactive-text="未发布" />
        </el-form-item>
      </el-form>

      <div v-if="site" class="doc-link">
        <span class="muted">文档地址</span>
        <code class="doc-link-text">{{ docUrl }}</code>
        <el-button size="small" text @click="copyLink">复制</el-button>
        <el-button size="small" text :disabled="!site.isPublished" @click="openDoc">打开</el-button>
      </div>

      <div class="publish-footer">
        <el-button size="small" @click="emit('update:modelValue', false)">关闭</el-button>
        <el-button size="small" type="primary" :loading="saving" @click="save">保存发布配置</el-button>
      </div>
    </div>
  </el-drawer>
</template>

<script setup lang="ts">
import type { DocSite, DocSiteInput } from '@apiduck/shared'
import { ElMessage } from 'element-plus'
import { reactive, ref, watch } from 'vue'

import { getDocSite, updateDocSite } from '@/api/docs'

const props = defineProps<{
  modelValue: boolean
  projectId: string
  projectName: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'saved', site: DocSite): void
}>()

const loading = ref(false)
const saving = ref(false)
const site = ref<DocSite | null>(null)

const form = reactive({
  name: '',
  slug: '',
  primaryColor: '',
  logo: '',
  password: '',
  clearPassword: false,
  isPublished: false,
})

const docUrl = ref('')

function normalizeSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

function applySite(value: DocSite | null): void {
  site.value = value
  form.name = value?.name ?? props.projectName
  form.slug = value?.slug ?? (normalizeSlug(props.projectName) || 'docs')
  form.primaryColor = value?.theme.primaryColor ?? '#1f6feb'
  form.logo = value?.theme.logo ?? ''
  form.password = ''
  form.clearPassword = false
  form.isPublished = value?.isPublished ?? false
  docUrl.value = value ? `${window.location.origin}/docs/${value.slug}` : ''
}

async function load(): Promise<void> {
  loading.value = true
  try {
    const value = await getDocSite(props.projectId)
    applySite(value)
  } catch (error) {
    ElMessage.error(`加载发布配置失败：${(error as Error).message}`)
    applySite(null)
  } finally {
    loading.value = false
  }
}

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) void load()
  },
)

async function save(): Promise<void> {
  const name = form.name.trim()
  const slug = normalizeSlug(form.slug)
  if (!name) {
    ElMessage.warning('请填写站点名称')
    return
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)) {
    ElMessage.warning('访问地址需为 2–62 位小写字母、数字或中划线')
    return
  }

  const input: DocSiteInput = {
    name,
    slug,
    theme: { primaryColor: form.primaryColor.trim(), logo: form.logo.trim() },
    isPublished: form.isPublished,
  }
  if (form.clearPassword) {
    input.password = null
  } else if (form.password) {
    input.password = form.password
  }

  saving.value = true
  try {
    const saved = await updateDocSite(props.projectId, input)
    applySite(saved)
    ElMessage.success(saved.isPublished ? '发布配置已保存，文档已可访问' : '发布配置已保存')
    emit('saved', saved)
  } catch (error) {
    ElMessage.error(`保存失败：${(error as Error).message}`)
  } finally {
    saving.value = false
  }
}

async function copyLink(): Promise<void> {
  if (!docUrl.value) return
  try {
    await navigator.clipboard.writeText(docUrl.value)
    ElMessage.success('文档地址已复制')
  } catch {
    ElMessage.error('复制失败，请手动复制')
  }
}

function openDoc(): void {
  if (!site.value) return
  window.open(`/docs/${site.value.slug}`, '_blank')
}
</script>

<style scoped>
.publish-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.publish-alert {
  margin-bottom: 4px;
}

.form-hint {
  margin-top: 4px;
  font-size: 11px;
  color: var(--ap-text-muted);
}

.color-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}

.color-input {
  flex: 1;
  min-width: 0;
}

.password-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}

.password-tag {
  align-self: flex-start;
}

.doc-link {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 10px 12px;
  background: #f7f8fa;
  border: 1px solid var(--ap-border);
  border-radius: 6px;
}

.doc-link-text {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  word-break: break-all;
}

.publish-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 8px;
}

.muted {
  color: var(--ap-text-muted);
  font-size: 12px;
}
</style>
