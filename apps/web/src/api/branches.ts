import type {
  BranchDiff,
  BranchInfo,
  BranchMergeItem,
  BranchMergeResult,
} from '@apiduck/shared'
import { request } from './http'

export interface BranchListResult {
  branches: BranchInfo[]
  activeBranchId: string
}

export function fetchBranches(projectId: string): Promise<BranchListResult> {
  return request<BranchListResult>(`/projects/${projectId}/branches`)
}

export function createBranch(
  projectId: string,
  input: { name: string; sourceBranchId?: string },
): Promise<BranchInfo> {
  return request<BranchInfo>(`/projects/${projectId}/branches`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function switchBranch(projectId: string, branchId: string): Promise<BranchInfo> {
  return request<BranchInfo>(`/projects/${projectId}/branches/${branchId}/switch`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function deleteBranch(projectId: string, branchId: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/projects/${projectId}/branches/${branchId}`, {
    method: 'DELETE',
  })
}

export function compareBranches(
  projectId: string,
  sourceBranchId: string,
  targetBranchId: string,
): Promise<BranchDiff> {
  const query = new URLSearchParams({ source: sourceBranchId, target: targetBranchId })
  return request<BranchDiff>(`/projects/${projectId}/branches/compare?${query.toString()}`)
}

export function mergeBranches(
  projectId: string,
  input: {
    sourceBranchId: string
    targetBranchId: string
    items: BranchMergeItem[]
  },
): Promise<BranchMergeResult> {
  return request<BranchMergeResult>(`/projects/${projectId}/branches/merge`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}
