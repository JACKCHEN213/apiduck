import { describe, expect, it } from 'vitest'
import {
  evaluateMock,
  generateMockFromSchema,
  heuristicMockTemplate,
  matchMockConditions,
  matchMockPath,
  resetMockCounter,
} from './mock.js'
import type { ModelSchemaEntry } from './schema.js'
import type { JsonSchema, MockCondition } from './types.js'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const IMAGE_RE = /^https:\/\/picsum\.photos\//
const CN_CHAR_RE = /[\u4e00-\u9fa5]/
const DATE_RE = /^\d{4}-\d{2}-\d{2}/

describe('evaluateMock', () => {
  it('执行单个占位符并返回强类型值', () => {
    resetMockCounter()
    expect(evaluateMock('@increment')).toBe(1)
    expect(evaluateMock('@increment')).toBe(2)
    expect(EMAIL_RE.test(String(evaluateMock('@email')))).toBe(true)
    const n = evaluateMock('@integer(1,10)')
    expect(typeof n).toBe('number')
    expect(n as number).toBeGreaterThanOrEqual(1)
    expect(n as number).toBeLessThanOrEqual(10)
    expect(['admin', 'member']).toContain(evaluateMock('@pick(["admin","member"])'))
    expect(typeof evaluateMock('@boolean')).toBe('boolean')
  })

  it('在字符串中内联替换占位符', () => {
    const value = String(evaluateMock('用户 @cname 的邮箱'))
    expect(value.startsWith('用户 ')).toBe(true)
    expect(value.endsWith('的邮箱')).toBe(true)
    expect(CN_CHAR_RE.test(value)).toBe(true)
  })

  it('未知占位符保留原文', () => {
    expect(evaluateMock('@notexists')).toBe('@notexists')
  })
})

describe('generateMockFromSchema', () => {
  it('按 properties 生成对象，字段级 mock 优先生效', () => {
    resetMockCounter(10)
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        id: { type: 'integer', mock: '@increment' },
        name: { type: 'string', mock: '@cname' },
        role: { type: 'string', enum: ['admin', 'member'] },
        active: { type: 'boolean' },
      },
    }
    const value = generateMockFromSchema(schema) as Record<string, unknown>
    expect(value.id).toBe(10)
    expect(typeof value.name).toBe('string')
    expect(CN_CHAR_RE.test(String(value.name))).toBe(true)
    expect(['admin', 'member']).toContain(value.role)
    expect(typeof value.active).toBe('boolean')
  })

  it('展开模型 $ref 并支持数组嵌套', () => {
    const models: ModelSchemaEntry[] = [
      {
        name: 'User',
        schema: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            username: { type: 'string' },
            email: { type: 'string', format: 'email' },
          },
        },
      },
    ]
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        total: { type: 'integer' },
        items: { type: 'array', items: { $ref: '#/models/User' } },
      },
    }
    const value = generateMockFromSchema(schema, { models }) as Record<string, unknown>
    expect(typeof value.total).toBe('number')
    expect(Array.isArray(value.items)).toBe(true)
    const first = (value.items as unknown[])[0] as Record<string, unknown>
    expect(typeof first.id).toBe('number')
    expect(EMAIL_RE.test(String(first.email))).toBe(true)
  })

  it('字段名启发式：email / avatar / createdAt / price', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        email: { type: 'string' },
        avatar: { type: 'string' },
        createdAt: { type: 'string' },
        price: { type: 'number' },
      },
    }
    const value = generateMockFromSchema(schema) as Record<string, unknown>
    expect(EMAIL_RE.test(String(value.email))).toBe(true)
    expect(IMAGE_RE.test(String(value.avatar))).toBe(true)
    expect(DATE_RE.test(String(value.createdAt))).toBe(true)
    expect(typeof value.price).toBe('number')
  })

  it('数组长度受 minItems / maxItems 约束', () => {
    const schema: JsonSchema = {
      type: 'array',
      minItems: 2,
      maxItems: 2,
      items: { type: 'string' },
    }
    const value = generateMockFromSchema(schema) as unknown[]
    expect(value).toHaveLength(2)
  })

  it('循环引用按深度截断，不爆栈', () => {
    const models: ModelSchemaEntry[] = [
      {
        name: 'Node',
        schema: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            child: { $ref: '#/models/Node' },
          },
        },
      },
    ]
    const value = generateMockFromSchema({ $ref: '#/models/Node' }, { models, maxDepth: 4 }) as Record<
      string,
      unknown
    >
    expect(typeof value.name).toBe('string')
    expect(() => JSON.stringify(value)).not.toThrow()
  })

  it('oneOf 随机分支与 allOf 合并', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        either: {
          oneOf: [
            { type: 'object', properties: { a: { type: 'integer' } } },
            { type: 'object', properties: { b: { type: 'string' } } },
          ],
        },
        both: {
          allOf: [
            { type: 'object', properties: { x: { type: 'integer', mock: '@integer(1,1)' } } },
            { type: 'object', properties: { y: { type: 'integer', mock: '@integer(2,2)' } } },
          ],
        },
      },
    }
    const value = generateMockFromSchema(schema) as Record<string, unknown>
    const either = value.either as Record<string, unknown>
    expect('a' in either || 'b' in either).toBe(true)
    const both = value.both as Record<string, unknown>
    expect(both.x).toBe(1)
    expect(both.y).toBe(2)
  })
})

describe('heuristicMockTemplate', () => {
  it('id 字段按类型返回自增或 guid', () => {
    expect(heuristicMockTemplate('id', { type: 'integer' })).toBe('@increment')
    expect(heuristicMockTemplate('userId', { type: 'string' })).toBe('@guid')
    expect(heuristicMockTemplate('parent_id', { type: 'string' })).toBe('@guid')
    expect(heuristicMockTemplate('grid', { type: 'string' })).not.toBe('@guid')
  })
})

describe('matchMockPath', () => {
  const candidates = [
    { id: 'e-static', method: 'GET', path: '/users/me' },
    { id: 'e-param', method: 'GET', path: '/users/:id' },
    { id: 'e-post', method: 'POST', path: '/users' },
    { id: 'e-brace', method: 'GET', path: '/orders/{id}' },
  ]

  it('静态段优先于参数段', () => {
    expect(matchMockPath(candidates, 'GET', '/users/me')?.endpointId).toBe('e-static')
    const match = matchMockPath(candidates, 'GET', '/users/42')
    expect(match?.endpointId).toBe('e-param')
    expect(match?.params.id).toBe('42')
  })

  it('方法不匹配时跳过', () => {
    expect(matchMockPath(candidates, 'DELETE', '/users/42')).toBeNull()
  })

  it('支持 {name} 风格路径参数', () => {
    expect(matchMockPath(candidates, 'GET', '/orders/7')?.params.id).toBe('7')
  })

  it('段数不同不匹配', () => {
    expect(matchMockPath(candidates, 'GET', '/users/42/orders')).toBeNull()
  })
})

describe('matchMockConditions', () => {
  const input = {
    query: { page: '2', keyword: 'apiduck' },
    headers: { 'x-tenant': 'demo' },
    body: { type: 'vip', name: '张三' },
  }

  it('equals / contains / regex', () => {
    const conditions: MockCondition[] = [
      { source: 'query', key: 'page', operator: 'equals', value: '2' },
      { source: 'query', key: 'keyword', operator: 'contains', value: 'duck' },
      { source: 'header', key: 'X-Tenant', operator: 'equals', value: 'demo' },
      { source: 'body', key: 'type', operator: 'regex', value: '^v' },
    ]
    expect(matchMockConditions(conditions, input)).toBe(true)
  })

  it('所有条件 AND，任一不满足则失败', () => {
    const conditions: MockCondition[] = [
      { source: 'query', key: 'page', operator: 'equals', value: '1' },
    ]
    expect(matchMockConditions(conditions, input)).toBe(false)
  })

  it('空条件组命中；缺失字段不命中', () => {
    expect(matchMockConditions([], input)).toBe(true)
    expect(
      matchMockConditions(
        [{ source: 'body', key: 'missing', operator: 'equals', value: 'x' }],
        input,
      ),
    ).toBe(false)
  })
})
