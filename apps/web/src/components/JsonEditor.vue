<template>
  <div class="json-editor" :style="{ height: `${height}px` }">
    <div ref="containerRef" class="editor-container"></div>
  </div>
</template>

<script setup lang="ts">
import * as monaco from 'monaco-editor/editor/editor.api'
import 'monaco-editor/language/json/monaco.contribution'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker?worker'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue: string
    height?: number
    language?: string
    readonly?: boolean
  }>(),
  {
    height: 240,
    language: 'json',
    readonly: false,
  },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'blur'): void
}>()

const containerRef = ref<HTMLElement | null>(null)
let editor: monaco.editor.IStandaloneCodeEditor | null = null
let suppressChange = false

// 每个 Monaco worker 单例的初始化标志，避免重复创建 Worker 实例
if (typeof window !== 'undefined') {
  const globalThis_ = window as unknown as { MonacoEnvironment?: { getWorker: (m: string, l: string) => Worker } }
  if (!globalThis_.MonacoEnvironment) {
    globalThis_.MonacoEnvironment = {
      getWorker(_moduleId: string, label: string) {
        if (label === 'json') return new JsonWorker()
        return new EditorWorker()
      },
    }
  }
}

function setJsonDiagnostics(): void {
  const languages = (monaco as unknown as { languages?: Record<string, unknown> }).languages
  const jsonLangs = languages?.json as { jsonDefaults?: { setDiagnosticsOptions: (o: Record<string, unknown>) => void } } | undefined
  jsonLangs?.jsonDefaults?.setDiagnosticsOptions({
    validate: true,
    allowComments: false,
    trailingCommas: 'ignore',
  })
}

function initEditor(): void {
  if (!containerRef.value) return

  setJsonDiagnostics()

  editor = monaco.editor.create(containerRef.value, {
    value: props.modelValue,
    language: props.language,
    readOnly: props.readonly,
    automaticLayout: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    fontSize: 12,
    wordWrap: 'on',
    theme: 'vs-light',
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace",
  })

  editor.onDidChangeModelContent(() => {
    if (suppressChange || !editor) return
    const value = editor.getValue()
    if (value !== props.modelValue) {
      emit('update:modelValue', value)
    }
  })

  editor.onDidBlurEditorText(() => {
    emit('blur')
  })
}

watch(
  () => props.modelValue,
  (value) => {
    if (!editor) return
    if (editor.getValue() === value) return
    suppressChange = true
    editor.setValue(value)
    suppressChange = false
  },
)

watch(
  () => props.readonly,
  (value) => {
    editor?.updateOptions({ readOnly: value })
  },
)

watch(
  () => props.language,
  (value) => {
    editor?.updateOptions({ language: value })
  },
)

onMounted(() => {
  initEditor()
})

onBeforeUnmount(() => {
  editor?.dispose()
  editor = null
})
</script>

<style scoped>
.json-editor {
  border: 1px solid var(--ap-border);
  border-radius: 4px;
  overflow: hidden;
  background: var(--ap-surface);
}

.editor-container {
  width: 100%;
  height: 100%;
}
</style>
