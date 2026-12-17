/** 业务错误：由全局 errorHandler 统一转换为 { error: { message, code } }。 */
export class ApiError extends Error {
  readonly statusCode: number
  readonly code: string

  constructor(statusCode: number, message: string, code = 'BAD_REQUEST') {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code
  }
}

export function badRequest(message: string): ApiError {
  return new ApiError(400, message, 'BAD_REQUEST')
}

export function notFound(message: string): ApiError {
  return new ApiError(404, message, 'NOT_FOUND')
}

export function conflict(message: string): ApiError {
  return new ApiError(409, message, 'CONFLICT')
}

export function requireText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw badRequest(`${field}不能为空`)
  }
  return value.trim()
}
