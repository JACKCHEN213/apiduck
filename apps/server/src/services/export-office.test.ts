import { describe, expect, it } from 'vitest'
import type { DataModel, Endpoint } from '@apiduck/shared'
import { buildPdfBuffer } from './export-pdf.js'
import { buildWordBuffer } from './export-word.js'

const endpoint: Endpoint = {
  id: 'ep-1',
  projectId: 'project-1',
  folderId: null,
  moduleId: null,
  name: '创建用户',
  method: 'POST',
  path: '/users',
  status: 'online',
  owner: null,
  tags: ['用户'],
  description: '创建账号，返回用户 ID',
  params: {
    query: [{ id: 'q-1', name: 'source', type: 'string', required: true, description: '来源' }],
    path: [],
    header: [],
    cookie: [],
  },
  bodyType: 'json',
  bodySchema: {
    type: 'object',
    properties: { name: { type: 'string' }, age: { type: 'integer' } },
  },
  responses: [
    { id: 'r-1', statusCode: 200, description: '成功', schema: { $ref: '#/models/User' } },
  ],
  examples: {},
  version: '1.0.0',
  sort: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const models: DataModel[] = [
  {
    id: 'm-1',
    projectId: 'project-1',
    name: 'User',
    description: '用户模型',
    schema: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } } },
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
]

const input = {
  title: '示例项目（中文）',
  description: '包含中文描述的接口文档',
  endpoints: [endpoint],
  models,
  modules: [
    { id: 'mod', projectId: 'project-1', name: '默认模块', baseUrl: 'https://api.example.com', sort: 0 },
  ],
}

describe('Word 导出', () => {
  it('生成合法的 docx（ZIP 头）', async () => {
    const buffer = await buildWordBuffer(input)
    expect(buffer.length).toBeGreaterThan(1000)
    expect(buffer.subarray(0, 2).toString()).toBe('PK')
  })
})

describe('PDF 导出', () => {
  it('生成合法的 PDF（含中文内容）', async () => {
    const buffer = await buildPdfBuffer(input)
    expect(buffer.length).toBeGreaterThan(1000)
    expect(buffer.subarray(0, 5).toString()).toBe('%PDF-')
  }, 30000)
})
