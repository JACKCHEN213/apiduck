import { describe, expect, it } from 'vitest'
import type { DataModel, Endpoint, JsonSchema, ModuleInfo } from './types.js'
import {
  buildOpenApiDocument,
  buildOpenApiFragment,
  buildOpenApiOperation,
  pathParamNames,
  toOpenApiPath,
  toOpenApiSchema,
} from './openapi.js'

function record(value: unknown): Record<string, unknown> {
  expect(typeof value).toBe('object')
  return value as Record<string, unknown>
}

function makeEndpoint(overrides: Partial<Endpoint> = {}): Endpoint {
  return {
    id: 'ep-1',
    projectId: 'project-1',
    folderId: null,
    moduleId: null,
    name: '查询用户',
    method: 'GET',
    path: '/users/:id',
    status: 'online',
    owner: null,
    tags: ['用户'],
    description: '根据 ID 查询用户',
    params: { query: [], path: [], header: [], cookie: [] },
    bodyType: 'none',
    bodySchema: {},
    responses: [],
    examples: {},
    version: '1.0.0',
    sort: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const nestedBody: JsonSchema = {
  type: 'object',
  required: ['user', 'items', 'meta'],
  properties: {
    user: { $ref: '#/models/User' },
    items: { type: 'array', items: { $ref: '#/models/Item' } },
    meta: {
      allOf: [
        { $ref: '#/models/Base' },
        { type: 'object', properties: { requestId: { type: 'string' } } },
      ],
    },
  },
}

describe('路径转换', () => {
  it('兼容 :id 与 {id} 写法', () => {
    expect(toOpenApiPath('/users/:id/orders/:orderId')).toBe('/users/{id}/orders/{orderId}')
    expect(toOpenApiPath('/users/{id}')).toBe('/users/{id}')
  })

  it('提取路径参数', () => {
    expect(pathParamNames('/users/:id/orders/{orderId}').sort()).toEqual(['id', 'orderId'])
  })
})

describe('toOpenApiSchema', () => {
  it('内部 $ref 改写为 components 指针并保留嵌套结构', () => {
    const converted = toOpenApiSchema(nestedBody)
    const properties = record(converted.properties)
    expect(record(properties.user).$ref).toBe('#/components/schemas/User')
    expect(record(record(properties.items).items).$ref).toBe('#/components/schemas/Item')
    expect((record(properties.meta).allOf as unknown[]).length).toBe(2)
    expect(converted.required).toEqual(['user', 'items', 'meta'])
  })

  it('mock 字段转换成 x-mock 扩展', () => {
    expect(toOpenApiSchema({ type: 'string', mock: '@cname' })['x-mock']).toBe('@cname')
  })

  it('数组型 type 转换为 nullable', () => {
    const converted = toOpenApiSchema({ type: ['string', 'null'] })
    expect(converted.type).toBe('string')
    expect(converted.nullable).toBe(true)
  })
})

describe('buildOpenApiOperation', () => {
  it('生成参数、请求体、两个状态码与三处模型引用', () => {
    const endpoint = makeEndpoint({
      method: 'POST',
      bodyType: 'json',
      bodySchema: nestedBody,
      params: {
        query: [
          {
            id: 'p-1',
            name: 'keyword',
            type: 'string',
            required: false,
            description: '搜索词',
            example: '张三',
            enum: ['张三', '李四'],
            min: 1,
            max: 20,
          },
        ],
        path: [],
        header: [{ id: 'p-2', name: 'X-Trace-Id', type: 'string', required: true }],
        cookie: [],
      },
      responses: [
        {
          id: 'r-200',
          statusCode: 200,
          name: '成功',
          schema: { $ref: '#/models/User' },
          example: '{"id":1,"name":"张三"}',
        },
        {
          id: 'r-400',
          statusCode: 400,
          name: '参数错误',
          headers: [{ id: 'h-1', name: 'X-Error-Code', type: 'string', required: false }],
          schema: {
            type: 'object',
            properties: { message: { type: 'string' }, code: { type: 'integer' } },
            required: ['message'],
          },
        },
      ],
    })

    const operation = buildOpenApiOperation(endpoint)
    const parameters = operation.parameters as Array<Record<string, unknown>>
    expect(parameters).toHaveLength(3)
    expect(parameters.find((item) => item.name === 'id')).toMatchObject({
      in: 'path',
      required: true,
    })
    expect(parameters.find((item) => item.name === 'keyword')).toMatchObject({
      in: 'query',
      required: false,
    })

    const requestBody = record(operation.requestBody)
    const content = record(record(requestBody.content)['application/json'])
    const schema = record(content.schema)
    expect(record(record(schema.properties).user).$ref).toBe('#/components/schemas/User')

    const responses = record(operation.responses)
    expect(Object.keys(responses)).toEqual(['200', '400'])
    expect(record(record(responses['200']).content)['application/json']).toMatchObject({
      example: { id: 1, name: '张三' },
    })
    expect(record(responses['400']).headers).toBeDefined()
  })

  it('没有响应定义时回退到 200', () => {
    const operation = buildOpenApiOperation(makeEndpoint())
    expect(record(operation.responses)['200']).toEqual({ description: '成功' })
  })

  it('none 请求体不生成 requestBody', () => {
    const operation = buildOpenApiOperation(
      makeEndpoint({ bodyType: 'none', bodySchema: { type: 'object' } }),
    )
    expect(operation.requestBody).toBeUndefined()
  })
})

describe('buildOpenApiDocument', () => {
  it('导出合法文档结构与组件模型', () => {
    const models: DataModel[] = [
      {
        id: 'm-1',
        projectId: 'project-1',
        name: 'User',
        description: '用户',
        schema: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'integer' }, name: { type: 'string' } },
        },
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]
    const modules: ModuleInfo[] = [
      { id: 'mo-1', projectId: 'project-1', name: '用户服务', baseUrl: 'https://api.example.com', sort: 0 },
    ]

    const document = buildOpenApiDocument({
      title: '演示项目',
      description: '示例',
      endpoints: [makeEndpoint({ moduleId: 'mo-1' })],
      models,
      modules,
    })

    expect(document.openapi).toBe('3.0.3')
    expect(record(document.info)).toMatchObject({ title: '演示项目', version: '1.0.0' })
    expect(document.servers).toEqual([{ url: 'https://api.example.com', description: '用户服务' }])
    expect(record(record(document.paths)['/users/{id}']).get).toBeDefined()
    expect(record(record(document.components).schemas)).toHaveProperty('User')

    const roundTrip = JSON.parse(JSON.stringify(document)) as Record<string, unknown>
    expect(roundTrip.paths).toBeDefined()
  })

  it('片段按路径与方法嵌套', () => {
    const fragment = buildOpenApiFragment(makeEndpoint({ method: 'DELETE', path: '/users/:id' }))
    expect(record(record(fragment)['/users/{id}']).delete).toBeDefined()
  })
})
