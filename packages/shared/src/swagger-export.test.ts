import { describe, expect, it } from 'vitest'
import { importOpenApiDocument } from './openapi-import.js'
import { buildSwaggerDocument } from './swagger-export.js'
import type { DataModel, Endpoint, ModuleInfo } from './types.js'

function makeEndpoint(overrides: Partial<Endpoint> = {}): Endpoint {
  return {
    id: 'ep-1',
    projectId: 'project-1',
    folderId: null,
    moduleId: null,
    name: '创建用户',
    method: 'POST',
    path: '/users/:id',
    status: 'online',
    owner: null,
    tags: ['用户'],
    description: '创建账号',
    params: {
      query: [
        { id: 'q-1', name: 'keyword', type: 'string', required: false, description: '关键字', example: 'a' },
      ],
      path: [],
      header: [],
      cookie: [],
    },
    bodyType: 'json',
    bodySchema: { $ref: '#/models/User' },
    responses: [{ id: 'r-1', statusCode: 200, description: '成功', schema: { $ref: '#/models/User' } }],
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
      properties: { id: { type: 'integer' }, name: { type: ['string', 'null'] } },
    },
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
]

const modules: ModuleInfo[] = [
  { id: 'mod', projectId: 'project-1', name: '默认', baseUrl: 'https://api.example.com/v1', sort: 0 },
]

type JsonObject = Record<string, unknown>

describe('buildSwaggerDocument', () => {
  it('生成 swagger 2.0 基础结构、host/basePath 与 definitions', () => {
    const doc = buildSwaggerDocument({ title: 'Demo', endpoints: [makeEndpoint()], models, modules })
    expect(doc.swagger).toBe('2.0')
    expect(doc.host).toBe('api.example.com')
    expect(doc.basePath).toBe('/v1')
    expect(doc.schemes).toEqual(['https'])

    const definitions = doc.definitions as JsonObject
    const user = definitions.User as JsonObject
    expect(user).toBeTruthy()
    const properties = user.properties as JsonObject
    // nullable 降级为 x-nullable
    expect((properties.name as JsonObject)['x-nullable']).toBe(true)
  })

  it('requestBody 降级为 body 参数，$ref 指向 definitions', () => {
    const doc = buildSwaggerDocument({ title: 'Demo', endpoints: [makeEndpoint()], models, modules })
    const paths = doc.paths as JsonObject
    const operation = (paths['/users/{id}'] as JsonObject).post as JsonObject
    const parameters = operation.parameters as JsonObject[]

    const body = parameters.find((param) => param.in === 'body')
    expect((body?.schema as JsonObject).$ref).toBe('#/definitions/User')

    const keyword = parameters.find((param) => param.name === 'keyword')
    expect(keyword).toMatchObject({ in: 'query', type: 'string', description: '关键字' })
    expect(keyword?.['x-example']).toBe('a')
    expect(keyword?.schema).toBeUndefined()

    const responses = operation.responses as JsonObject
    expect(((responses['200'] as JsonObject).schema as JsonObject).$ref).toBe('#/definitions/User')
    expect(operation.consumes).toEqual(['application/json'])
  })

  it('表单请求体降级为 formData 参数', () => {
    const endpoint = makeEndpoint({
      path: '/files',
      bodyType: 'form-data',
      bodySchema: {
        type: 'object',
        required: ['file'],
        properties: { file: { type: 'file' }, remark: { type: 'string' } },
      },
    })
    const doc = buildSwaggerDocument({ title: 'Demo', endpoints: [endpoint], models: [], modules: [] })
    const paths = doc.paths as JsonObject
    const operation = (paths['/files'] as JsonObject).post as JsonObject
    const parameters = operation.parameters as JsonObject[]
    const file = parameters.find((param) => param.name === 'file')
    expect(file).toMatchObject({ in: 'formData', type: 'file', required: true })
    expect(parameters.find((param) => param.name === 'remark')).toMatchObject({ in: 'formData' })
    expect(operation.consumes).toEqual(['multipart/form-data'])
  })

  it('导出后可被 Swagger 2 导入解析（roundtrip）', () => {
    const doc = buildSwaggerDocument({ title: 'Demo', endpoints: [makeEndpoint()], models, modules })
    const bundle = importOpenApiDocument(doc)
    expect(bundle.endpoints).toHaveLength(1)
    expect(bundle.models.map((model) => model.name)).toEqual(['User'])
    expect(bundle.endpoints[0].bodySchema.$ref).toBe('#/models/User')
    expect(bundle.endpoints[0].responses[0].schema?.$ref).toBe('#/models/User')
    expect(bundle.servers).toEqual(['https://api.example.com/v1'])
  })
})
