import { describe, expect, it } from 'vitest'
import { buildYApiDocument, importYApiDocument } from './yapi.js'
import type { DataModel, Endpoint } from './types.js'

function makeEndpoint(overrides: Partial<Endpoint> = {}): Endpoint {
  return {
    id: 'ep-1',
    projectId: 'project-1',
    folderId: null,
    moduleId: null,
    name: '创建用户',
    method: 'POST',
    path: '/users',
    status: 'online',
    owner: null,
    tags: [],
    description: '创建账号',
    params: { query: [], path: [], header: [], cookie: [] },
    bodyType: 'json',
    bodySchema: { $ref: '#/models/User' },
    responses: [{ id: 'r-1', statusCode: 200, schema: { $ref: '#/models/User' } }],
    examples: {},
    version: '1.0.0',
    sort: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const models: DataModel[] = [
  {
    id: 'm-1',
    projectId: 'project-1',
    name: 'User',
    description: '',
    schema: {
      type: 'object',
      properties: { id: { type: 'integer' }, name: { type: 'string' } },
    },
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
]

describe('importYApiDocument', () => {
  it('解析分类、参数、JSON Schema 请求体与响应体', () => {
    const bundle = importYApiDocument([
      {
        name: '用户',
        list: [
          {
            title: '创建用户',
            path: '/users',
            method: 'POST',
            desc: '创建账号',
            req_query: [{ name: 'source', required: '1', example: 'app' }],
            req_headers: [{ name: 'X-Token', required: '0' }],
            req_params: [],
            req_body_type: 'json',
            req_body_other: '{"type":"object","properties":{"name":{"type":"string"}}}',
            res_body_type: 'json',
            res_body: '{"type":"object","properties":{"id":{"type":"integer"}}}',
          },
          {
            title: '上传文件',
            path: '/files',
            method: 'POST',
            req_body_type: 'form',
            req_body_form: [{ name: 'file', type: 'file', required: '1' }],
          },
        ],
      },
    ])

    expect(bundle.endpoints).toHaveLength(2)
    const [created, upload] = bundle.endpoints
    expect(created.tags).toEqual(['用户'])
    expect(created.params.query[0]).toMatchObject({ name: 'source', required: true })
    expect(created.params.header[0]).toMatchObject({ name: 'X-Token', required: false })
    expect(created.bodyType).toBe('json')
    expect(created.bodySchema.properties?.name.type).toBe('string')
    expect(created.responses[0].schema?.properties?.id.type).toBe('integer')

    expect(upload.bodyType).toBe('form-data')
    expect(upload.bodySchema.properties?.file.type).toBe('file')
    expect(upload.bodySchema.required).toEqual(['file'])
  })

  it('响应体为纯 JSON 示例时推断结构', () => {
    const bundle = importYApiDocument([
      {
        name: '通用',
        list: [{ title: '查询', path: '/data', method: 'GET', res_body: '{"code":0,"msg":"ok"}' }],
      },
    ])
    expect(bundle.endpoints[0].responses[0].schema?.properties?.code.type).toBe('integer')
  })

  it('无效文档抛出可读错误', () => {
    expect(() => importYApiDocument({ foo: 1 })).toThrow('YApi')
  })
})

describe('buildYApiDocument', () => {
  it('按目录分组并内联模型引用', () => {
    const doc = buildYApiDocument({
      title: 'Demo',
      endpoints: [makeEndpoint({ folderId: 'f2' })],
      models,
      modules: [],
      folders: [
        { id: 'f1', parentId: null, name: '用户' },
        { id: 'f2', parentId: 'f1', name: '账号' },
      ],
    })

    expect(doc).toHaveLength(1)
    expect(doc[0].name).toBe('用户/账号')
    const api = (doc[0].list as Record<string, unknown>[])[0]
    expect(api.req_body_type).toBe('json')
    const body = JSON.parse(String(api.req_body_other)) as {
      properties: Record<string, { type: string }>
    }
    expect(body.properties.id.type).toBe('integer')
    expect(JSON.stringify(body)).not.toContain('$ref')
    const response = JSON.parse(String(api.res_body)) as {
      properties: Record<string, { type: string }>
    }
    expect(response.properties.name.type).toBe('string')
  })

  it('导出后可再导入（roundtrip）', () => {
    const doc = buildYApiDocument({
      title: 'Demo',
      endpoints: [makeEndpoint()],
      models,
      modules: [],
    })
    const bundle = importYApiDocument(doc)
    expect(bundle.endpoints).toHaveLength(1)
    expect(bundle.endpoints[0].path).toBe('/users')
    expect(bundle.endpoints[0].bodySchema.properties?.name.type).toBe('string')
  })
})
