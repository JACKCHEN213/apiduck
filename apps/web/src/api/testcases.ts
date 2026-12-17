import type {
  BatchRunSummary,
  Testcase,
  TestcaseRunResult,
  TestcaseWithEndpoint,
} from '@apiduck/shared'
import { request } from './http'

export interface TestcaseInput {
  name?: string
  requestSnapshot?: Record<string, unknown>
  assertions?: unknown[]
}

export function listTestcases(endpointId: string): Promise<Testcase[]> {
  return request<Testcase[]>(`/endpoints/${endpointId}/testcases`)
}

export function createTestcase(endpointId: string, input: TestcaseInput): Promise<Testcase> {
  return request<Testcase>(`/endpoints/${endpointId}/testcases`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateTestcase(id: string, input: TestcaseInput): Promise<Testcase> {
  return request<Testcase>(`/testcases/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function deleteTestcase(id: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/testcases/${id}`, { method: 'DELETE' })
}

export function runTestcase(id: string): Promise<TestcaseRunResult> {
  return request<TestcaseRunResult>(`/testcases/${id}/run`, { method: 'POST' })
}

export function listProjectTestcases(projectId: string): Promise<TestcaseWithEndpoint[]> {
  return request<TestcaseWithEndpoint[]>(`/projects/${projectId}/testcases`)
}

export function batchRunTestcases(
  projectId: string,
  ids?: string[],
): Promise<BatchRunSummary> {
  return request<BatchRunSummary>(`/projects/${projectId}/testcases/run`, {
    method: 'POST',
    body: JSON.stringify(ids && ids.length > 0 ? { ids } : {}),
  })
}
