import type { MockCondition, MockExpectation } from '@apiduck/shared'
import { request } from './http'

export interface ExpectationInput {
  name: string
  enabled?: boolean
  priority?: number
  conditions?: MockCondition[]
  statusCode?: number
  delay?: number
  response?: unknown
}

export function listExpectations(endpointId: string): Promise<MockExpectation[]> {
  return request<MockExpectation[]>(`/endpoints/${endpointId}/expectations`)
}

export function createExpectation(
  endpointId: string,
  data: ExpectationInput,
): Promise<MockExpectation> {
  return request<MockExpectation>(`/endpoints/${endpointId}/expectations`, {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export function updateExpectation(
  id: string,
  data: Partial<ExpectationInput>,
): Promise<MockExpectation> {
  return request<MockExpectation>(`/expectations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  })
}

export function deleteExpectation(id: string): Promise<void> {
  return request<void>(`/expectations/${id}`, { method: 'DELETE' })
}
