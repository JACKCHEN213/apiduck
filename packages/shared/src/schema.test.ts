import { describe, expect, it } from 'vitest'
import type { JsonSchema } from './types.js'
import {
  buildModelRefGraph,
  collectModelRefs,
  detectCyclicModelRefs,
  findUnresolvedModelRefs,
  inferSchemaFromSample,
  modelRefName,
  parseJsonSample,
} from './schema.js'

describe('inferSchemaFromSample', () => {
  it('推断嵌套对象与数组', () => {
    const schema = inferSchemaFromSample({
      id: 1,
      name: '张三',
      tags: ['a', 'b'],
      profile: { email: 'a@b.com', active: true },
    })

    expect(schema.type).toBe('object')
    expect(schema.required).toEqual(['id', 'name', 'tags', 'profile'])
    expect(schema.properties?.id.type).toBe('integer')
    expect(schema.properties?.tags.type).toBe('array')
    expect(schema.properties?.tags.items?.type).toBe('string')
    expect(schema.properties?.profile.properties?.email.format).toBe('email')
    expect(schema.properties?.profile.required).toEqual(['email', 'active'])
  })

  it('空数组与 null 有稳定输出', () => {
    expect(inferSchemaFromSample([])).toEqual({ type: 'array', items: {} })
    expect(inferSchemaFromSample(null)).toEqual({ type: 'string', example: null })
  })

  it('识别常见字符串格式', () => {
    expect(inferSchemaFromSample('2026-01-02T03:04:05Z').format).toBe('date-time')
    expect(inferSchemaFromSample('2026-01-02').format).toBe('date')
    expect(inferSchemaFromSample('https://example.com').format).toBe('uri')
    expect(inferSchemaFromSample(12.5).type).toBe('number')
  })

  it('混合类型数组使用 oneOf', () => {
    const schema = inferSchemaFromSample([{ a: 1 }, 'text'])
    expect(schema.type).toBe('array')
    expect(Array.isArray(schema.items?.oneOf)).toBe(true)
  })
})

describe('parseJsonSample', () => {
  it('解析失败时抛出可读错误', () => {
    expect(() => parseJsonSample('{ bad')).toThrowError(/JSON 解析失败/)
  })
})

describe('模型引用', () => {
  it('解析 $ref 名称', () => {
    expect(modelRefName({ $ref: '#/models/User' })).toBe('User')
    expect(modelRefName({ $ref: '#/components/schemas/User' })).toBeNull()
    expect(modelRefName({ $ref: '#/models/' })).toBeNull()
    expect(modelRefName({})).toBeNull()
  })

  it('递归收集引用', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        owner: { $ref: '#/models/User' },
        list: { type: 'array', items: { $ref: '#/models/Order' } },
        combo: { oneOf: [{ $ref: '#/models/User' }, { $ref: '#/models/Payment' }] },
      },
    }
    expect(collectModelRefs(schema).sort()).toEqual(['Order', 'Payment', 'User'])
  })

  it('识别未解析引用', () => {
    expect(findUnresolvedModelRefs(['User', 'Missing'], ['User', 'Order'])).toEqual(['Missing'])
  })
})

describe('detectCyclicModelRefs', () => {
  it('检测间接循环', () => {
    const cycles = detectCyclicModelRefs([
      { name: 'A', schema: { type: 'object', properties: { b: { $ref: '#/models/B' } } } },
      { name: 'B', schema: { type: 'object', properties: { a: { $ref: '#/models/A' } } } },
    ])
    expect(cycles).toEqual(['A -> B -> A'])
  })

  it('检测自引用与更长循环', () => {
    const cycles = detectCyclicModelRefs([
      { name: 'Node', schema: { type: 'array', items: { $ref: '#/models/Node' } } },
      { name: 'A', schema: { type: 'object', properties: { b: { $ref: '#/models/B' } } } },
      { name: 'B', schema: { type: 'object', properties: { c: { $ref: '#/models/C' } } } },
      { name: 'C', schema: { type: 'object', properties: { a: { $ref: '#/models/A' } } } },
    ])
    expect(cycles).toEqual(expect.arrayContaining(['Node -> Node', 'A -> B -> C -> A']))
  })

  it('无环模型返回空数组', () => {
    const cycles = detectCyclicModelRefs([
      { name: 'User', schema: { type: 'object', properties: {} } },
      { name: 'Order', schema: { type: 'object', properties: { user: { $ref: '#/models/User' } } } },
    ])
    expect(cycles).toEqual([])
  })

  it('构建引用图并标记未解析引用', () => {
    const graph = buildModelRefGraph([
      { name: 'A', schema: { type: 'object', properties: { b: { $ref: '#/models/B' } } } },
    ])
    expect(graph.edges.get('A')).toEqual([])
    expect(graph.unresolved).toEqual(['B'])
  })
})
