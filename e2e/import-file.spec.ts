import { test, expect, type APIRequestContext } from '@playwright/test'

const API_BASE = 'http://localhost:3000'
const PROJECT_ID = 'demo-project'
const TEMP_MODULE = 'E2E 导入验证'
const TEMP_PATH = '/e2e/ping'
const TEMP_FOLDER = 'E2E 分组'

const VALID_SPEC = {
  openapi: '3.0.0',
  info: { title: 'E2E 导入测试', version: '1.0.0' },
  servers: [{ url: 'http://localhost:3000/e2e-import', description: TEMP_MODULE }],
  paths: {
    [TEMP_PATH]: {
      get: {
        summary: 'E2E 健康检查',
        tags: [TEMP_FOLDER],
        responses: { '200': { description: 'ok' } },
      },
    },
  },
}

/** 清理测试导入产生的临时接口、目录与模块，保证用例可重复执行 */
async function clearImportedData(request: APIRequestContext): Promise<void> {
  const response = await request.get(`${API_BASE}/api/projects/${PROJECT_ID}/workspace`)
  if (!response.ok()) return
  const workspace = (await response.json()) as {
    endpoints: { id: string; path: string }[]
    modules: { id: string; name: string }[]
    folders?: { id: string; name: string }[]
  }
  for (const endpoint of workspace.endpoints) {
    if (endpoint.path === TEMP_PATH) {
      await request.delete(`${API_BASE}/api/endpoints/${endpoint.id}`)
    }
  }
  for (const folder of workspace.folders ?? []) {
    if (folder.name === TEMP_FOLDER) {
      await request.delete(`${API_BASE}/api/folders/${folder.id}`)
    }
  }
  for (const item of workspace.modules) {
    if (item.name === TEMP_MODULE) {
      await request.delete(`${API_BASE}/api/modules/${item.id}`)
    }
  }
}

async function openImportDialog(page: import('@playwright/test').Page) {
  await page.goto(`/projects/${PROJECT_ID}`)
  await page.getByRole('button', { name: '导入', exact: true }).first().click()
  const dialog = page.locator('.el-overlay:visible .el-dialog')
  await expect(dialog).toBeVisible()
  return dialog
}

test.describe('文件导入', () => {
  test.beforeAll(async ({ request }) => {
    await clearImportedData(request)
  })

  test.afterAll(async ({ request }) => {
    await clearImportedData(request)
  })

  test('选择文件后自动校验并完成导入', async ({ page }) => {
    // 拖慢导入接口响应，便于观察进度提示
    await page.route('**/api/projects/*/import/openapi', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 800))
      await route.continue()
    })
    const dialog = await openImportDialog(page)

    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'e2e-openapi.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(VALID_SPEC)),
    })

    await expect(dialog.getByText(/已识别：E2E 导入测试 v1\.0\.0/)).toBeVisible()
    await dialog.getByRole('button', { name: '开始导入' }).click()
    await expect(dialog.getByText(/正在上传请求体|正在解析文档|正在写入接口/)).toBeVisible()
    await expect(dialog.getByText(/导入完成：E2E 导入测试 v1\.0\.0/)).toBeVisible()
    await expect(dialog.getByText(/接口：新建 1/)).toBeVisible()
    await page.unroute('**/api/projects/*/import/openapi')

    // 导入的接口按 tag 自动归入同名目录
    await dialog.getByRole('button', { name: '关闭', exact: true }).click()
    await expect(page.getByRole('treeitem', { name: /E2E 分组/ })).toBeVisible()
  })

  test('非法文件即时校验失败并禁用导入', async ({ page }) => {
    const dialog = await openImportDialog(page)

    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'bad-openapi.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"foo":"bar"}'),
    })

    await expect(
      dialog.getByText(/文件校验失败：不是有效的 OpenAPI 3 或 Swagger 2 文档/),
    ).toBeVisible()
    await expect(dialog.getByRole('button', { name: '开始导入' })).toBeDisabled()
  })
})
