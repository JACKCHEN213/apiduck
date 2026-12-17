import { describe, expect, it } from 'vitest'
import {
  buildRequestUrl,
  resolveProxyRequest,
  resolveRequestScopes,
  tryParseJson,
  validateAgainstSchema,
} from './proxy.js'
import type { ProxyRequestPayload } from './proxy.js'
import type { ModelSchemaEntry } from './schema.js'
import type { JsonSchema } from './types.js'

describe('buildRequestUrl', () => {
  it('拼接 baseUrl、替换 Path 参数并追加 query', () => {
    expect(
      buildRequestUrl({
        baseUrl: 'http://localhost:3000/',
        path: '/users/:id',
        pathParams: [{ key: 'id', value: '42 7' }],
        query: [
          { key: 'page', value: '1' },
          { key: 'empty', value: '', enabled: false },
        ],
      }),
    ).toBe('http://localhost:3000/users/42%207?page=1')
  })

  it('绝对 URL 忽略 baseUrl，并支持 {name} 占位', () => {
    expect(
      buildRequestUrl({
        baseUrl: 'http://ignored.local',
        path: 'https://api.example.com/users/{id}',
        pathParams: [{ key: 'id', value: 'abc' }],
      }),
    ).toBe('https://api.example.com/users/abc')
  })

  it('已有 query 时用 & 追加', () => {
    expect(
      buildRequestUrl({ path: 'http://x.local/a?token=1', query: [{ key: 'page', value: '2' }] }),
    ).toBe('http://x.local/a?token=1&page=2')
  })
})

describe('resolveRequestScopes', () => {
  it('环境未定义 BASE_URL 时用模块 baseUrl 兜底', () => {
    const scopes = resolveRequestScopes({
      environmentVariables: { token: 't' },
      moduleBaseUrl: 'http://localhost:3000',
    })
    expect(scopes.environment?.BASE_URL).toBe('http://localhost:3000')
    expect(scopes.environment?.['module.baseUrl']).toBe('http://localhost:3000')
  })

  it('环境已有 BASE_URL 时不被模块覆盖', () => {
    const scopes = resolveRequestScopes({
      environmentVariables: { BASE_URL: 'https://prod.local' },
      moduleBaseUrl: 'http://localhost:3000',
    })
    expect(scopes.environment?.BASE_URL).toBe('https://prod.local')
  })
})

describe('resolveProxyRequest', () => {
  const payload: ProxyRequestPayload = {
    method: 'GET',
    url: '{{BASE_URL}}/users/{{missing}}',
    headers: [{ key: 'Authorization', value: 'Bearer {{token}}' }],
    bodyType: 'json',
    body: '{"tenant":"{{tenantId}}"}',
  }

  it('解析 url/headers/body，并上报未解析变量', () => {
    const scopes = resolveRequestScopes({
      environmentVariables: { token: 'abc' },
      globalVariables: { tenantId: 'apiduck' },
      moduleBaseUrl: 'http://localhost:3000',
    })
    const result = resolveProxyRequest(payload, scopes)

    expect(result.payload.url).toBe('http://localhost:3000/users/{{missing}}')
    expect(result.payload.headers?.[0].value).toBe('Bearer abc')
    expect(result.payload.body).toBe('{"tenant":"apiduck"}')
    expect(result.unresolved).toEqual(['missing'])
  })
})

describe('validateAgainstSchema', () => {
  it('输出缺失字段、类型不符、格式错误与多余字段', () => {
    const schema: JsonSchema = {
      type: 'object',
      required: ['id', 'name'],
      properties: {
        id: { type: 'integer' },
        name: { type: 'string' },
        profile: {
          type: 'object',
          properties: { email: { type: 'string', format: 'email' } },
        },
      },
    }

    const result = validateAgainstSchema(
      { id: 'x', profile: { email: 'not-an-email' }, extra: 1 },
      schema,
    )

    expect(result.passed).toBe(false)
    expect(result.issues.some((item) => item.path === '$.id' && item.type === 'type')).toBe(true)
    expect(result.issues.some((item) => item.path === '$.name' && item.type === 'missing')).toBe(
      true,
    )
    expect(
      result.issues.some((item) => item.path === '$.profile.email' && item.type === 'format'),
    ).toBe(true)
    expect(result.issues.some((item) => item.path === '$.extra' && item.type === 'extra')).toBe(
      true,
    )
  })

  it('additionalProperties=true 时不报多余字段', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { id: { type: 'integer' } },
      additionalProperties: true,
    }
    const result = validateAgainstSchema({ id: 1, extra: true }, schema)
    expect(result.issues.some((item) => item.type === 'extra')).toBe(false)
  })

  it('展开模型 $ref 并定位数组元素路径', () => {
    const models: ModelSchemaEntry[] = [
      {
        name: 'User',
        schema: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'integer' } },
        },
      },
    ]
    const schema: JsonSchema = { type: 'array', items: { $ref: '#/models/User' } }
    const result = validateAgainstSchema([{ id: 1 }, { id: '2' }], schema, { models })

    expect(result.issues).toHaveLength(1)
    expect(result.issues[0].path).toBe('$[1].id')
    expect(result.issues[0].type).toBe('type')
  })

  it('循环引用的模型不会无限展开', () => {
    const models: ModelSchemaEntry[] = [
      {
        name: 'A',
        schema: {
          type: 'object',
          properties: { b: { $ref: '#/models/B' } },
        },
      },
      {
        name: 'B',
        schema: {
          type: 'object',
          properties: { a: { $ref: '#/models/A' } },
        },
      },
    ]
    const result = validateAgainstSchema(
      { b: { a: { b: { a: {} } } } },
      { $ref: '#/models/A' },
      { models },
    )
    expect(result.passed).toBe(true)
  })

  it('枚举与 oneOf 校验', () => {
    const enumResult = validateAgainstSchema('owner', {
      type: 'string',
      enum: ['admin', 'member'],
    })
    expect(enumResult.issues[0]?.type).toBe('enum')

    const oneOfResult = validateAgainstSchema(
      { b: 'hello' },
      {
        oneOf: [
          { type: 'object', required: ['a'], properties: { a: { type: 'string' } } },
          { type: 'object', required: ['b'], properties: { b: { type: 'string' } } },
        ],
      },
    )
    expect(oneOfResult.passed).toBe(true)
  })
})

describe('tryParseJson', () => {
  it('合法 JSON 返回解析值，非法返回 undefined', () => {
    expect(tryParseJson('{"a":1}')).toEqual({ a: 1 })
    expect(tryParseJson('not json')).toBeUndefined()
    expect(tryParseJson('')).toBeUndefined()
  })
})
