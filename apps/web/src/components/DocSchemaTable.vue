<template>
  <div class="doc-schema-table">
    <el-table
      v-if="rows.length > 0"
      :data="rows"
      size="small"
      border
      :show-header="true"
      class="schema-table"
    >
      <el-table-column label="字段" min-width="160">
        <template #default="{ row }">
          <span class="field-name" :style="{ paddingLeft: `${row.depth * 14}px` }">
            <span class="field-text">{{ row.name }}</span>
          </span>
        </template>
      </el-table-column>
      <el-table-column label="类型" min-width="110">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" type="info">{{ row.type }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="必填" width="64" align="center">
        <template #default="{ row }">
          <span v-if="row.required" class="required-mark">是</span>
          <span v-else class="muted">否</span>
        </template>
      </el-table-column>
      <el-table-column label="说明" min-width="150" show-overflow-tooltip>
        <template #default="{ row }">
          <span v-if="row.description">{{ row.description }}</span>
          <span v-else class="muted">—</span>
        </template>
      </el-table-column>
      <el-table-column label="示例" min-width="120" show-overflow-tooltip>
        <template #default="{ row }">
          <code v-if="row.example" class="example-text">{{ row.example }}</code>
          <span v-else class="muted">—</span>
        </template>
      </el-table-column>
    </el-table>
    <div v-else class="muted empty-hint">未定义字段</div>
  </div>
</template>

<script setup lang="ts">
import type { DataModel, JsonSchema } from '@apiduck/shared'
import { modelRefName } from '@apiduck/shared'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    schema: JsonSchema
    models: DataModel[]
    rootName?: string
  }>(),
  { rootName: 'root' },
)

interface SchemaRow {
  key: string
  name: string
  depth: number
  type: string
  required: boolean
  description: string
  example: string
}

const MAX_DEPTH = 8

function typeText(schema: JsonSchema): string {
  if (Array.isArray(schema.type)) return schema.type.join(' | ')
  if (schema.type) return String(schema.type)
  if (schema.properties) return 'object'
  if (schema.items) return 'array'
  if (schema.oneOf) return 'oneOf'
  if (schema.anyOf) return 'anyOf'
  if (schema.allOf) return 'allOf'
  return 'any'
}

function exampleText(schema: JsonSchema): string {
  if (schema.example !== undefined) {
    return typeof schema.example === 'string' ? schema.example : JSON.stringify(schema.example)
  }
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return schema.enum.map((item) => String(item)).join(' | ')
  }
  if (schema.default !== undefined) return String(schema.default)
  return ''
}

function isRequired(schema: JsonSchema, key: string): boolean {
  return Array.isArray(schema.required) && schema.required.includes(key)
}

const rows = computed<SchemaRow[]>(() => {
  const result: SchemaRow[] = []

  const push = (row: Omit<SchemaRow, 'key'>): void => {
    result.push({ ...row, key: `${result.length}-${row.name}-${row.depth}` })
  }

  const walk = (
    schema: JsonSchema | undefined,
    depth: number,
    name: string,
    required: boolean,
    visited: Set<string>,
  ): void => {
    if (!schema || depth > MAX_DEPTH) return

    const refName = modelRefName(schema)
    if (refName) {
      const model = props.models.find((item) => item.name === refName)
      if (!model) {
        push({
          name,
          depth,
          type: refName,
          required,
          description: '引用的模型不存在',
          example: '',
        })
        return
      }
      const isCycle = visited.has(refName)
      push({
        name,
        depth,
        type: refName,
        required,
        description: isCycle ? '循环引用，展开已省略' : (model.description || schema.description || ''),
        example: '',
      })
      if (isCycle) return
      const nextVisited = new Set(visited)
      nextVisited.add(refName)
      walkProperties(model.schema, depth, nextVisited)
      return
    }

    push({
      name,
      depth,
      type: typeText(schema),
      required,
      description: schema.description ?? '',
      example: exampleText(schema),
    })

    walkProperties(schema, depth, visited)
  }

  const walkProperties = (
    schema: JsonSchema,
    depth: number,
    visited: Set<string>,
  ): void => {
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      walk(child, depth + 1, key, isRequired(schema, key), visited)
    }
    if (schema.items) walk(schema.items, depth + 1, '[items]', false, visited)
    for (const keyword of ['oneOf', 'anyOf', 'allOf'] as const) {
      const branches = schema[keyword]
      if (!Array.isArray(branches)) continue
      branches.forEach((branch, index) => {
        walk(branch, depth + 1, `${keyword}[${index + 1}]`, false, visited)
      })
    }
  }

  walk(props.schema, 0, props.rootName, false, new Set())
  return result
})
</script>

<style scoped>
.doc-schema-table {
  margin-top: 4px;
}

.field-name {
  display: inline-block;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.field-text {
  font-weight: 600;
}

.required-mark {
  color: var(--el-color-danger);
  font-size: 12px;
}

.example-text {
  font-size: 11px;
  color: var(--ap-text-muted);
  word-break: break-all;
}

.muted {
  color: var(--ap-text-muted);
  font-size: 12px;
}

.empty-hint {
  padding: 12px 0;
}
</style>
