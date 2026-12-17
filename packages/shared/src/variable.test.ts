import { describe, expect, it } from 'vitest'
import { extractVariables, mergeScopes, resolveVariables } from './variable.js'

describe('resolveVariables', () => {
  it('替换已定义变量', () => {
    const result = resolveVariables('{{baseUrl}}/users/{{id}}', {
      environment: { baseUrl: 'http://localhost:8080', id: '42' },
    })
    expect(result.value).toBe('http://localhost:8080/users/42')
    expect(result.unresolved).toEqual([])
  })

  it('未定义变量保留原文并上报', () => {
    const result = resolveVariables('{{baseUrl}}/users/{{missing}}', {
      environment: { baseUrl: 'http://localhost' },
    })
    expect(result.value).toBe('http://localhost/users/{{missing}}')
    expect(result.unresolved).toEqual(['missing'])
  })

  it('按作用域优先级覆盖：temporary > project > global > environment > local', () => {
    expect(
      mergeScopes({
        local: { host: 'local' },
        environment: { host: 'env' },
        global: { host: 'global' },
        project: { host: 'project' },
        temporary: { host: 'temporary' },
      }).get('host'),
    ).toBe('temporary')

    expect(
      mergeScopes({
        local: { host: 'local' },
        environment: { host: 'env' },
        global: { host: 'global' },
      }).get('host'),
    ).toBe('global')
  })

  it('支持变量值里再次引用变量（有深度限制）', () => {
    const result = resolveVariables('{{path}}', {
      environment: { path: '{{base}}/api', base: 'http://dev.local' },
    })
    expect(result.value).toBe('http://dev.local/api')
  })

  it('容忍占位符两侧空格', () => {
    expect(resolveVariables('{{ base }}', { environment: { base: 'x' } }).value).toBe('x')
  })
})

describe('extractVariables', () => {
  it('提取全部变量名并去重', () => {
    expect(extractVariables('{{a}}/{{b}}/{{a}}')).toEqual(['a', 'b'])
  })

  it('无占位符时返回空数组', () => {
    expect(extractVariables('http://localhost')).toEqual([])
  })
})
