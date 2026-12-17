/** 导出 Markdown 接口文档：接口清单 + 参数表 + 请求/响应示例（纯函数）。 */

import { sampleForSchema } from './transfer-utils.js'
import type { DataModel, Endpoint, ModuleInfo, ParamDef } from './types.js'

export interface MarkdownBuildInput {
  title: string
  description?: string | null
  version?: string
  endpoints: Endpoint[]
  models: DataModel[]
  modules?: ModuleInfo[]
}

const PARAM_LABELS: Record<'query' | 'path' | 'header' | 'cookie', string> = {
  query: 'Query',
  path: 'Path',
  header: 'Header',
  cookie: 'Cookie',
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

function escapeFence(content: string): string {
  return content.replace(/```/g, '\\`\\`\\`')
}

function jsonBlock(value: unknown): string {
  let text: string
  try {
    text = JSON.stringify(value, null, 2)
  } catch {
    text = String(value)
  }
  return ['```json', escapeFence(text), '```'].join('\n')
}

/** 响应示例以字符串保存时，尽量解析成 JSON 再格式化 */
function exampleBlock(text: string): string {
  const trimmed = text.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return jsonBlock(JSON.parse(trimmed) as unknown)
    } catch {
      // 非合法 JSON，按原文输出
    }
  }
  return ['```', escapeFence(text), '```'].join('\n')
}

function paramTable(params: ParamDef[]): string[] {
  const lines = ['| 参数名 | 类型 | 必填 | 说明 | 示例 |', '| --- | --- | --- | --- | --- |']
  for (const param of params) {
    lines.push(
      `| ${escapeCell(param.name)} | ${param.type} | ${param.required ? '是' : '否'} | ${escapeCell(
        param.description || '-',
      )} | ${escapeCell(param.example ?? param.defaultValue ?? '-')} |`,
    )
  }
  return lines
}

/** 生成 Markdown 文档字符串 */
export function buildMarkdownDocument(input: MarkdownBuildInput): string {
  const lines: string[] = []
  const models = input.models
  const endpoints = input.endpoints

  lines.push(`# ${input.title}`, '')
  lines.push(
    `> 版本 ${input.version ?? '1.0.0'} · 共 ${endpoints.length} 个接口 · ${models.length} 个数据模型`,
    '',
  )
  if (input.description) lines.push(input.description, '')

  const servers = (input.modules ?? []).filter((module) => module.baseUrl)
  if (servers.length > 0) {
    lines.push('## 服务地址', '')
    for (const module of servers) lines.push(`- **${module.name}**：\`${module.baseUrl}\``)
    lines.push('')
  }

  lines.push('## 接口清单', '')
  lines.push('| 方法 | 路径 | 名称 |', '| --- | --- | --- |')
  for (const endpoint of endpoints) {
    lines.push(
      `| ${endpoint.method} | \`${escapeCell(endpoint.path)}\` | ${escapeCell(endpoint.name)} |`,
    )
  }
  lines.push('')

  lines.push('## 接口详情', '')
  for (const endpoint of endpoints) {
    lines.push(`### ${endpoint.method} ${endpoint.path}`, '')
    lines.push(`**${endpoint.name}**`, '')
    if (endpoint.tags.length > 0) lines.push(`标签：${endpoint.tags.join(' / ')}`, '')
    if (endpoint.description) lines.push(endpoint.description, '')

    const paramSections = (['query', 'path', 'header', 'cookie'] as const)
      .map((location) => ({ location, params: endpoint.params[location] ?? [] }))
      .filter((section) => section.params.length > 0)
    if (paramSections.length > 0) {
      lines.push('#### 请求参数', '')
      for (const section of paramSections) {
        lines.push(`**${PARAM_LABELS[section.location]}**`, '')
        lines.push(...paramTable(section.params), '')
      }
    }

    if (endpoint.bodyType !== 'none') {
      lines.push(`#### 请求体（${endpoint.bodyType}）`, '')
      if (endpoint.bodySchema && Object.keys(endpoint.bodySchema).length > 0) {
        lines.push(jsonBlock(sampleForSchema(endpoint.bodySchema, models)), '')
      } else {
        lines.push('无请求体结构定义', '')
      }
    }

    lines.push('#### 响应', '')
    if (endpoint.responses.length === 0) {
      lines.push('未定义响应', '')
    } else {
      for (const response of endpoint.responses) {
        const title = [String(response.statusCode), response.name].filter(Boolean).join(' ')
        lines.push(`##### ${title}`, '')
        if (response.description) lines.push(response.description, '')

        let example = response.example
        if (!example && response.schema && Object.keys(response.schema).length > 0) {
          example = JSON.stringify(sampleForSchema(response.schema, models), null, 2)
        }
        if (example) lines.push(exampleBlock(example), '')
        if (!example && !response.schema) lines.push('无响应示例', '')
      }
    }
  }

  if (models.length > 0) {
    lines.push('## 数据模型', '')
    for (const model of models) {
      lines.push(`### ${model.name}`, '')
      if (model.description) lines.push(model.description, '')
      lines.push(jsonBlock(model.schema), '')
    }
  }

  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`
}
