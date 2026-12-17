import type { ProjectSummary } from '@apiduck/shared'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { fetchProjects } from '@/api/projects'

export const useProjectStore = defineStore('project', () => {
  const projects = ref<ProjectSummary[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function load(): Promise<void> {
    loading.value = true
    error.value = null
    try {
      projects.value = await fetchProjects()
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : '项目加载失败'
    } finally {
      loading.value = false
    }
  }

  return { projects, loading, error, load }
})
