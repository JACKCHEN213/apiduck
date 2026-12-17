import { describe, expect, it } from 'vitest'
import { buildOpenApiDocument } from './openapi.js'
import { convertOpenApiSchema, importOpenApiDocument } from './openapi-import.js'
import { buildMarkdownDocument } from './openapi-markdown.js'
import type { DataModel, Endpoint } from './types.js'

const openapi3Doc = {
  openapi: '3.0.3',
  info: { title: '宠物商店', version: '2.1.0', description: '宠物相关接口' },
  servers: [{ url: 'https://api.pet.test/v1', description: '宠物服务' }],
  paths: {
    '/pets': {
      get: {
        summary: '宠物列表',
        tags: ['宠物'],
        parameters: [
          {
            name: 'page',
            in: 'query',
            required: false,
            description: '页码',
            schema: { type: 'integer', example: 1 },
          },
          { name: 'X-Trace', in: 'header', schema: { type: 'string' } },
        ],
        responses: {
          '200': {
            description: '成功',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/Pet' } },
                example: [{ id: 1, name: 'Tom' }],
              },
            },
          },
        },
      },
      post: {
        operationId: 'createPet',
        requestBody: {
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/Pet' } },
          },
        },
        responses: {
          '201': {
            description: '已创建',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/Pet' } },
            },
          },
        },
      },
    },
    '/pets/{petId}': {
      parameters: [{ name: 'petId', in: 'path', required: true, schema: { type: 'string' } }],
      get: {
        summary: '宠物详情',
        responses: { '200': { description: 'ok' } },
      },
    },
  },
  components: {
    schemas: {
      Pet: {
        type: 'object',
        description: '宠物',
        required: ['id', 'name'],
        properties: {
          id: { type: 'integer' },
          name: { type: 'string' },
          owner: { $ref: '#/components/schemas/Owner' },
        },
      },
      Owner: { type: 'object', properties: { id: { type: 'string' } } },
    },
  },
}

const swagger2Doc = {
  swagger: '2.0',
  info: { title: 'Legacy API', version: '1.2.0' },
  host: 'legacy.test',
  basePath: '/api',
  schemes: ['https'],
  paths: {
    '/login': {
      post: {
        consumes: ['application/x-www-form-urlencoded'],
        parameters: [
          { name: 'username', in: 'formData', type: 'string', required: true },
          { name: 'avatar', in: 'formData', type: 'file' },
        ],
        responses: {
          '200': {
            description: 'ok',
            schema: { $ref: '#/definitions/Token' },
            examples: { 'application/json': { token: 'abc' } },
          },
        },
      },
    },
    '/auth': {
      post: {
        parameters: [{ name: 'payload', in: 'body', schema: { $ref: '#/definitions/Credentials' } }],
        responses: { '204': { description: '无内容' } },
      },
    },
  },
  definitions: {
    Credentials: { type: 'object', properties: { user: { type: 'string' } } },
    Token: { type: 'object', properties: { token: { type: 'string' } } },
  },
}

describe('importOpenApiDocument（OpenAPI 3）', () => {
  it('转换模型、接口、参数与 $ref', () => {
    const bundle = importOpenApiDocument(openapi3Doc)

    expect(bundle.title).toBe('宠物商店')
    expect(bundle.version).toBe('2.1.0')
    expect(bundle.servers).toEqual(['https://api.pet.test/v1'])
    expect(bundle.serverTitle).toBe('宠物服务')
    expect(bundle.models.map((model) => model.name).sort()).toEqual(['Owner', 'Pet'])

    const pet = bundle.models.find((model) => model.name === 'Pet')
    expect(pet?.description).toBe('宠物')
    expect(pet?.schema.required).toEqual(['id', 'name'])
    expect(pet?.schema.properties?.owner.$ref).toBe('#/models/Owner')

    expect(bundle.endpoints).toHaveLength(3)
    const list = bundle.endpoints.find((item) => item.method === 'GET' && item.path === '/pets')
    expect(list?.name).toBe('宠物列表')
    expect(list?.tags).toEqual(['宠物'])
    expect(list?.params.query[0]).toMatchObject({
      name: 'page',
      type: 'integer',
      required: false,
      description: '页码',
      example: '1',
    })
    expect(list?.params.header[0].name).toBe('X-Trace')
    expect(list?.responses[0].schema?.type).toBe('array')
    expect(list?.responses[0].schema?.items?.$ref).toBe('#/models/Pet')
    expect(list?.responses[0].example).toContain('"Tom"')

    const create = bundle.endpoints.find((item) => item.method === 'POST')
    expect(create?.name).toBe('createPet')
    expect(create?.bodyType).toBe('json')
    expect(create?.bodySchema.$ref).toBe('#/models/Pet')
    expect(create?.responses[0].statusCode).toBe(201)

    const detail = bundle.endpoints.find((item) => item.path === '/pets/{petId}')
    expect(detail?.params.path.map((param) => param.name)).toEqual(['petId'])
    expect(detail?.params.path[0].required).toBe(true)
    expect(bundle.warnings).toHaveLength(0)
  })

  it('拒绝非法文档', () => {
    expect(() => importOpenApiDocument({})).toThrow(/OpenAPI/)
    expect(() => importOpenApiDocument(null)).toThrow(/JSON 对象/)
    expect(() => importOpenApiDocument({ openapi: '3.0.0', paths: {} })).not.toThrow()
  })
})

describe('importOpenApiDocument（Swagger 2）', () => {
  it('转换 host/basePath、formData、body 参数与响应示例', () => {
    const bundle = importOpenApiDocument(swagger2Doc)

    expect(bundle.servers).toEqual(['https://legacy.test/api'])
    expect(bundle.models.map((model) => model.name).sort()).toEqual(['Credentials', 'Token'])

    const login = bundle.endpoints.find((item) => item.path === '/login')
    expect(login?.bodyType).toBe('form-urlencoded')
    expect(login?.bodySchema.properties?.username).toEqual({ type: 'string' })
    expect(login?.bodySchema.properties?.avatar).toEqual({ type: 'file' })
    expect(login?.bodySchema.required).toEqual(['username'])
    expect(login?.responses[0].schema?.$ref).toBe('#/models/Token')
    expect(login?.responses[0].example).toContain('"token"')

    const auth = bundle.endpoints.find((item) => item.path === '/auth')
    expect(auth?.bodyType).toBe('json')
    expect(auth?.bodySchema.$ref).toBe('#/models/Credentials')
    expect(auth?.responses[0].statusCode).toBe(204)
  })
})

describe('convertOpenApiSchema', () => {
  it('保留 nullable 与组合模式', () => {
    const schema = convertOpenApiSchema({
      type: 'object',
      properties: {
        name: { type: 'string', nullable: true },
        choice: { oneOf: [{ type: 'string' }, { type: 'integer' }] },
      },
    })
    expect(schema.properties?.name.type).toEqual(['string', 'null'])
    expect(schema.properties?.choice.oneOf).toHaveLength(2)
  })
})

// ============ 往返测试 ============

const ISO = '2026-01-01T00:00:00.000Z'

const roundtripModels: DataModel[] = [
  {
    id: 'm1',
    projectId: 'p1',
    name: 'User',
    description: '用户',
    schema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'integer' },
        email: { type: 'string', format: 'email' },
      },
    },
    updatedAt: ISO,
  },
]

const roundtripEndpoint: Endpoint = {
  id: 'e1',
  projectId: 'p1',
  folderId: null,
  moduleId: null,
  name: '获取用户',
  method: 'GET',
  path: '/users/:id',
  status: 'online',
  owner: null,
  tags: ['用户'],
  description: '根据 ID 获取用户',
  params: {
    query: [{ id: 'p1', name: 'verbose', type: 'boolean', required: false, example: 'true' }],
    path: [],
    header: [],
    cookie: [],
  },
  bodyType: 'none',
  bodySchema: {},
  responses: [
    { id: 'r1', statusCode: 200, description: '成功', schema: { $ref: '#/models/User' } },
  ],
  examples: {},
  version: '1.0.0',
  sort: 0,
  createdAt: ISO,
  updatedAt: ISO,
}

function endpointsFromBundle(
  bundle: ReturnType<typeof importOpenApiDocument>,
): Endpoint[] {
  return bundle.endpoints.map((item, index) => ({
    id: `e-${index}`,
    projectId: 'p1',
    folderId: null,
    moduleId: null,
    name: item.name,
    method: item.method,
    path: item.path,
    status: item.status,
    owner: null,
    tags: item.tags,
    description: item.description,
    params: item.params,
    bodyType: item.bodyType,
    bodySchema: item.bodySchema,
    responses: item.responses,
    examples: {},
    version: item.version,
    sort: index,
    createdAt: ISO,
    updatedAt: ISO,
  }))
}

describe('导入 → 导出往返', () => {
  it('结构与 $ref 等价', () => {
    const first = buildOpenApiDocument({
      title: '往返测试',
      version: '1.0.0',
      endpoints: [roundtripEndpoint],
      models: roundtripModels,
      modules: [
        { id: 'mod1', projectId: 'p1', name: '默认', baseUrl: 'https://api.test', sort: 0 },
      ],
    })

    const bundle = importOpenApiDocument(first)
    expect(bundle.endpoints).toHaveLength(1)
    expect(bundle.endpoints[0].path).toBe('/users/{id}')
    expect(bundle.models.map((model) => model.name)).toEqual(['User'])

    const second = buildOpenApiDocument({
      title: bundle.title,
      version: bundle.version,
      endpoints: endpointsFromBundle(bundle),
      models: bundle.models.map((model, index) => ({
        id: `m-${index}`,
        projectId: 'p1',
        name: model.name,
        description: model.description,
        schema: model.schema,
        updatedAt: ISO,
      })),
      modules: bundle.servers.map((baseUrl, index) => ({
        id: `mod-${index}`,
        projectId: 'p1',
        name: '默认',
        baseUrl,
        sort: index,
      })),
    })

    expect(second).toEqual(first)
  })
})

describe('buildMarkdownDocument', () => {
  it('输出清单、参数表与示例', () => {
    const markdown = buildMarkdownDocument({
      title: '往返测试',
      version: '1.0.0',
      description: '示例项目',
      endpoints: [roundtripEndpoint],
      models: roundtripModels,
      modules: [
        { id: 'mod1', projectId: 'p1', name: '默认', baseUrl: 'https://api.test', sort: 0 },
      ],
    })

    expect(markdown).toContain('# 往返测试')
    expect(markdown).toContain('| GET | `/users/:id` | 获取用户 |')
    expect(markdown).toContain('**Query**')
    expect(markdown).toContain('##### 200')
    expect(markdown).toContain('```json')
    expect(markdown).toContain('"email": "string"')
    expect(markdown).toContain('## 数据模型')
  })
})
