import { describe, expect, it } from 'vitest'
import { buildPostmanCollection, importPostmanDocument } from './postman.js'
import type { DataModel, Endpoint } from './types.js'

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

type JsonObject = Record<string, unknown>
function asItems(value: unknown): JsonObject[] {
  return value as JsonObject[]
}

describe('importPostmanDocument', () => {
  it('解析嵌套目录、参数、JSON 请求体与响应样例', () => {
    const collection = {
      info: {
        name: '商城 API',
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
      },
      variable: [{ key: 'baseUrl', value: 'https://api.example.com' }],
      item: [
        {
          name: '用户',
          item: [
            {
              name: '账号',
              item: [
                {
                  name: '创建用户',
                  request: {
                    method: 'POST',
                    header: [{ key: 'X-Token', value: 'abc', description: '令牌' }],
                    url: {
                      raw: '{{baseUrl}}/users?source=app',
                      path: ['users'],
                      query: [{ key: 'source', value: 'app' }],
                    },
                    body: {
                      mode: 'raw',
                      raw: '{"name":"张三","age":18}',
                      options: { raw: { language: 'json' } },
                    },
                    description: '创建账号',
                  },
                  response: [
                    { name: '成功', code: 200, header: [], body: '{"id":1,"name":"张三"}' },
                  ],
                },
              ],
            },
          ],
        },
        {
          name: '健康检查',
          request: { method: 'GET', url: 'https://api.example.com/health' },
          response: [],
        },
      ],
    }

    const bundle = importPostmanDocument(collection)
    expect(bundle.title).toBe('商城 API')
    expect(bundle.servers).toEqual(['https://api.example.com'])
    expect(bundle.endpoints).toHaveLength(2)

    const [created, health] = bundle.endpoints
    expect(created.method).toBe('POST')
    expect(created.path).toBe('/users')
    expect(created.tags).toEqual(['用户/账号'])
    expect(created.description).toBe('创建账号')
    expect(created.params.query[0]).toMatchObject({ name: 'source', example: 'app' })
    expect(created.params.header[0]).toMatchObject({ name: 'X-Token', example: 'abc' })
    expect(created.bodyType).toBe('json')
    expect(created.bodySchema.properties?.name.type).toBe('string')
    expect(created.bodySchema.properties?.age.type).toBe('integer')
    expect(created.responses[0].statusCode).toBe(200)
    expect(created.responses[0].schema?.properties?.id.type).toBe('integer')

    expect(health.method).toBe('GET')
    expect(health.path).toBe('/health')
  })

  it('解析 formdata、urlencoded 并跳过 disabled 字段', () => {
    const bundle = importPostmanDocument({
      info: { name: 'Demo', schema: 'x/getpostman.com/v2.1.0' },
      item: [
        {
          name: '上传',
          request: {
            method: 'POST',
            url: '/files',
            body: {
              mode: 'formdata',
              formdata: [
                { key: 'file', type: 'file' },
                { key: 'remark', value: '备注', type: 'text' },
                { key: 'ignored', disabled: true, type: 'text' },
              ],
            },
          },
        },
        {
          name: '登录',
          request: {
            method: 'POST',
            url: '/login',
            body: {
              mode: 'urlencoded',
              urlencoded: [{ key: 'username', value: 'admin' }],
            },
          },
        },
      ],
    })

    const [upload, login] = bundle.endpoints
    expect(upload.bodyType).toBe('form-data')
    expect(upload.bodySchema.properties?.file.type).toBe('file')
    expect(upload.bodySchema.properties?.remark).toBeTruthy()
    expect(upload.bodySchema.properties?.ignored).toBeUndefined()
    expect(login.bodyType).toBe('form-urlencoded')
    expect(login.bodySchema.properties?.username.example).toBe('admin')
  })

  it('无效文档抛出可读错误', () => {
    expect(() => importPostmanDocument({})).toThrow('Postman')
    expect(() => importPostmanDocument('text')).toThrow('JSON 对象')
  })
})

describe('buildPostmanCollection', () => {
  it('按目录树分组并生成 baseUrl 变量与请求体示例', () => {
    const endpoint = makeEndpoint({
      folderId: 'f2',
      method: 'POST',
      path: '/users',
      bodyType: 'json',
      bodySchema: { $ref: '#/models/User' },
      params: {
        query: [
          { id: 'q', name: 'verbose', type: 'boolean', required: false, example: 'true' },
        ],
        path: [],
        header: [],
        cookie: [],
      },
    })
    const doc = buildPostmanCollection({
      title: 'Demo',
      endpoints: [endpoint],
      models,
      modules: [
        { id: 'mod', projectId: 'project-1', name: '默认', baseUrl: 'https://api.example.com', sort: 0 },
      ],
      folders: [
        { id: 'f1', parentId: null, name: '用户' },
        { id: 'f2', parentId: 'f1', name: '账号' },
      ],
    })

    expect(doc.variable).toEqual([{ key: 'baseUrl', value: 'https://api.example.com' }])
    const rootItems = asItems(doc.item)
    expect(rootItems[0].name).toBe('用户')
    const account = asItems(rootItems[0].item)[0]
    expect(account.name).toBe('账号')
    const leaf = asItems(account.item)[0]
    const request = leaf.request as JsonObject
    const url = request.url as JsonObject
    expect(url.raw).toBe('{{baseUrl}}/users?verbose=true')
    const body = request.body as JsonObject
    expect(JSON.parse(String(body.raw))).toEqual({ id: 0, name: 'string' })
  })

  it('导出后可再导入（roundtrip）', () => {
    const doc = buildPostmanCollection({
      title: 'Demo',
      endpoints: [makeEndpoint()],
      models: [],
      modules: [],
    })
    const bundle = importPostmanDocument(doc)
    expect(bundle.endpoints).toHaveLength(1)
    expect(bundle.endpoints[0].path).toBe('/users/:id')
    expect(bundle.endpoints[0].tags).toEqual(['用户'])
    expect(bundle.endpoints[0].params.path[0]).toMatchObject({ name: 'id', required: true })
  })
})
