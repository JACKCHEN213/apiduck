import type { ImportSummary } from '@apiduck/shared'
import { parseJson } from '@apiduck/shared'
import { HttpError } from './http'

export type ImportConflictStrategy = 'skip' | 'overwrite' | 'create'
export type ImportFormat = 'openapi' | 'swagger' | 'postman' | 'yapi'
export type ExportFormat = 'openapi' | 'swagger' | 'markdown' | 'postman' | 'yapi' | 'word' | 'pdf'

export interface ImportPayload {
  content?: string
  url?: string
  conflict: ImportConflictStrategy
}

export interface ImportProgressHandlers {
  /** 上传进度百分比（0-100） */
  onUploadProgress?: (percent: number) => void
  /** 服务端处理阶段：parse 解析文档 / write 写入接口 */
  onPhase?: (phase: 'parse' | 'write') => void
  /** 写入接口进度 */
  onWriteProgress?: (current: number, total: number) => void
}

interface ImportRecord {
  type: 'progress' | 'result' | 'error'
  phase?: string
  current?: number
  total?: number
  summary?: ImportSummary
  error?: { message?: string; code?: string }
}

/**
 * 导入文档（OpenAPI / Swagger / Postman / YApi）：XHR 负责上传进度，
 * 服务端以 NDJSON 流式返回处理进度，通过 onprogress 增量解析响应文本，最后一条为结果或错误。
 */
export function importDocument(
  projectId: string,
  format: ImportFormat,
  payload: ImportPayload,
  handlers: ImportProgressHandlers = {},
): Promise<ImportSummary> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `/api/projects/${projectId}/import/${format}`)
    xhr.setRequestHeader('Content-Type', 'application/json')

    const state: { result: ImportSummary | null; failure: HttpError | null } = {
      result: null,
      failure: null,
    }
    let offset = 0
    let buffer = ''

    const handleLine = (line: string) => {
      const text = line.trim()
      if (!text) return
      const record = parseJson<ImportRecord | null>(text, null)
      if (!record) return
      if (record.type === 'progress') {
        const phase = record.phase === 'write' ? 'write' : 'parse'
        handlers.onPhase?.(phase)
        if (
          phase === 'write' &&
          typeof record.current === 'number' &&
          typeof record.total === 'number'
        ) {
          handlers.onWriteProgress?.(record.current, record.total)
        }
      } else if (record.type === 'result' && record.summary) {
        state.result = record.summary
      } else if (record.type === 'error') {
        state.failure = new HttpError(400, record.error?.message ?? '导入失败', record.error?.code)
      }
    }

    const consume = () => {
      if (xhr.responseText.length <= offset) return
      buffer += xhr.responseText.slice(offset)
      offset = xhr.responseText.length
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) handleLine(line)
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        handlers.onUploadProgress?.(Math.round((event.loaded / event.total) * 100))
      }
    }
    xhr.onprogress = consume
    xhr.onerror = () => reject(new HttpError(0, '网络异常，导入请求未完成'))
    xhr.onload = () => {
      consume()
      if (buffer) handleLine(buffer)
      if (state.failure) {
        reject(state.failure)
        return
      }
      if (state.result) {
        resolve(state.result)
        return
      }
      // 兼容非流式响应
      const body = parseJson<ImportSummary | null>(xhr.responseText, null)
      if (xhr.status >= 200 && xhr.status < 300 && body) {
        resolve(body)
        return
      }
      const errorBody = parseJson<{ error?: { message?: string; code?: string } } | null>(
        xhr.responseText,
        null,
      )
      reject(
        new HttpError(
          xhr.status || 500,
          errorBody?.error?.message ?? `导入失败（${xhr.status}）`,
          errorBody?.error?.code,
        ),
      )
    }
    xhr.send(JSON.stringify({ ...payload, stream: true }))
  })
}

const EXPORT_FALLBACK_FILENAMES: Record<ExportFormat, string> = {
  openapi: 'export.openapi.json',
  swagger: 'export.swagger.json',
  markdown: 'export.md',
  postman: 'export.postman_collection.json',
  yapi: 'export.yapi.json',
  word: 'export.docx',
  pdf: 'export.pdf',
}

/** 下载导出文件，返回文件名与二进制内容（JSON / Markdown / Word / PDF 统一走 Blob） */
export async function fetchExport(
  projectId: string,
  format: ExportFormat,
): Promise<{ filename: string; blob: Blob }> {
  const response = await fetch(`/api/projects/${projectId}/export/${format}`)

  if (!response.ok) {
    const text = await response.text()
    let message = `导出失败（${response.status}）`
    try {
      const body = JSON.parse(text) as { error?: { message?: string } }
      message = body.error?.message ?? message
    } catch {
      // 保留默认提示
    }
    throw new HttpError(response.status, message)
  }

  const blob = await response.blob()
  const disposition = response.headers.get('content-disposition') ?? ''
  // 中文文件名由 filename* 携带（RFC 6266），filename 只是 ASCII 兜底
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1]
  const plain = /filename="([^"]+)"/.exec(disposition)?.[1]
  let filename = plain ?? EXPORT_FALLBACK_FILENAMES[format]
  if (encoded) {
    try {
      filename = decodeURIComponent(encoded)
    } catch {
      // 编码异常时保留兜底文件名
    }
  }
  return { filename, blob }
}
