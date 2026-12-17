import type { BodyType, EndpointStatus, HttpMethod, ParamLocation } from './types.js'

export const HTTP_METHODS: HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
]

export const ENDPOINT_STATUS_OPTIONS: Array<{ value: EndpointStatus; label: string }> = [
  { value: 'developing', label: '开发中' },
  { value: 'online', label: '已上线' },
  { value: 'deprecated', label: '已废弃' },
]

export const BODY_TYPE_OPTIONS: Array<{ value: BodyType; label: string }> = [
  { value: 'none', label: 'none' },
  { value: 'json', label: 'JSON' },
  { value: 'xml', label: 'XML' },
  { value: 'form-urlencoded', label: 'Form' },
  { value: 'form-data', label: 'Form-Data' },
  { value: 'raw', label: 'Raw' },
  { value: 'binary', label: 'Binary' },
  { value: 'graphql', label: 'GraphQL' },
]

export const PARAM_LOCATIONS: ParamLocation[] = ['query', 'path', 'header', 'cookie']
