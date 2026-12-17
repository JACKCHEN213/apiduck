import { prisma } from '../src/db.js'

const projectId = 'demo-project'
const mainBranchId = 'demo-branch-main'
const moduleId = 'demo-module-user'
const rootFolderId = 'demo-folder-user'
const childFolderId = 'demo-folder-account'
const userModelId = 'demo-model-user'

const userSchema = {
  type: 'object',
  title: 'User',
  required: ['id', 'username'],
  properties: {
    id: { type: 'integer', format: 'int64', mock: '@integer(1, 1000)' },
    username: { type: 'string', description: '用户名', mock: '@cname' },
    email: { type: 'string', format: 'email', mock: '@email' },
    role: { type: 'string', enum: ['admin', 'member'], mock: '@pick(["admin","member"])' },
    createdAt: { type: 'string', format: 'date-time', mock: '@datetime' },
  },
}

const getUsersParams = {
  query: [
    {
      id: 'p-page',
      name: 'page',
      type: 'integer',
      required: false,
      defaultValue: '1',
      example: '1',
      description: '页码',
    },
    {
      id: 'p-size',
      name: 'size',
      type: 'integer',
      required: false,
      defaultValue: '20',
      example: '20',
      description: '每页条数',
    },
  ],
  path: [],
  header: [
    {
      id: 'p-auth',
      name: 'Authorization',
      type: 'string',
      required: true,
      example: 'Bearer {{token}}',
      description: '访问令牌',
    },
  ],
  cookie: [],
}

const getUsersResponses = [
  {
    id: 'r-200',
    statusCode: 200,
    name: '成功',
    description: '分页用户列表',
    schema: {
      type: 'object',
      properties: {
        code: { type: 'integer', example: 0 },
        message: { type: 'string', example: 'ok' },
        data: {
          type: 'object',
          properties: {
            total: { type: 'integer', example: 2 },
            items: { type: 'array', items: { $ref: '#/models/User' } },
          },
        },
      },
    },
    example: JSON.stringify(
      {
        code: 0,
        message: 'ok',
        data: {
          total: 2,
          items: [
            { id: 1, username: '张三', email: 'zhangsan@example.com', role: 'admin' },
            { id: 2, username: '李四', email: 'lisi@example.com', role: 'member' },
          ],
        },
      },
      null,
      2,
    ),
  },
  {
    id: 'r-401',
    statusCode: 401,
    name: '未授权',
    schema: {
      type: 'object',
      properties: {
        code: { type: 'integer', example: 401 },
        message: { type: 'string', example: '未授权' },
      },
    },
  },
]

const createUserBody = {
  type: 'object',
  required: ['username', 'email'],
  properties: {
    username: { type: 'string', description: '用户名', mock: '@cname' },
    email: { type: 'string', format: 'email', mock: '@email' },
    role: { type: 'string', enum: ['admin', 'member'], default: 'member' },
  },
}

/** 为存量项目补齐默认分支，并把没有分支归属的设计数据挂到默认分支 */
async function backfillBranches(): Promise<void> {
  const projects = await prisma.project.findMany({
    select: { id: true, activeBranchId: true },
  })

  for (const project of projects) {
    let branch = await prisma.branch.findFirst({
      where: { projectId: project.id, isDefault: true },
    })
    if (!branch) {
      branch =
        (await prisma.branch.findFirst({
          where: { projectId: project.id, name: 'main' },
        })) ??
        (await prisma.branch.create({
          data: { projectId: project.id, name: 'main', isDefault: true },
        }))
    }

    if (!project.activeBranchId) {
      await prisma.project.update({
        where: { id: project.id },
        data: { activeBranchId: branch.id },
      })
    }

    const where = { projectId: project.id, branchId: null }
    await prisma.module.updateMany({ where, data: { branchId: branch.id } })
    await prisma.folder.updateMany({ where, data: { branchId: branch.id } })
    await prisma.endpoint.updateMany({ where, data: { branchId: branch.id } })
    await prisma.dataModel.updateMany({ where, data: { branchId: branch.id } })
  }
}

async function main() {
  await backfillBranches()

  // 重复执行时先清空演示项目（关系级联删除）
  await prisma.project.deleteMany({ where: { id: projectId } })

  await prisma.project.create({
    data: {
      id: projectId,
      name: 'Apiduck Demo',
      description: '工程骨架演示项目：用户中心服务，用于验证设计 → 调试 → Mock → 文档主线。',
      activeBranchId: mainBranchId,
      branches: {
        create: [{ id: mainBranchId, name: 'main', isDefault: true }],
      },
      modules: {
        create: [
          {
            id: moduleId,
            branchId: mainBranchId,
            name: '用户服务',
            baseUrl: 'http://localhost:3000',
            sort: 0,
          },
        ],
      },
      dataModels: {
        create: [
          {
            id: userModelId,
            branchId: mainBranchId,
            name: 'User',
            description: '用户信息模型',
            schema: JSON.stringify(userSchema),
          },
        ],
      },
      environments: {
        create: [
          {
            id: 'env-dev',
            name: '开发环境',
            isDefault: true,
            baseUrls: JSON.stringify({ [moduleId]: 'http://localhost:3000' }),
            variables: JSON.stringify({ token: 'demo-token', BASE_URL: 'http://localhost:3000' }),
          },
          {
            id: 'env-test',
            name: '测试环境',
            isDefault: false,
            baseUrls: JSON.stringify({ [moduleId]: 'http://test.api.local' }),
            variables: JSON.stringify({ token: 'test-token', BASE_URL: 'http://test.api.local' }),
          },
          {
            id: 'env-prod',
            name: '生产环境',
            isDefault: false,
            baseUrls: JSON.stringify({ [moduleId]: 'https://api.example.com' }),
            variables: JSON.stringify({ token: '', BASE_URL: 'https://api.example.com' }),
          },
        ],
      },
      globalVars: {
        create: [{ key: 'tenantId', value: 'apiduck', isSecret: false }],
      },
      docSite: {
        create: {
          name: 'Apiduck 演示文档',
          slug: 'apiduck-demo',
          isPublished: true,
          theme: JSON.stringify({ primaryColor: '#1f6feb', logo: '' }),
        },
      },
      changeLogs: {
        create: [
          {
            targetType: 'project',
            targetId: projectId,
            action: 'seed',
            diff: JSON.stringify({ message: '初始化演示项目' }),
          },
        ],
      },
    },
  })

  await prisma.folder.create({
    data: { id: rootFolderId, projectId, branchId: mainBranchId, name: '用户管理', sort: 0 },
  })
  await prisma.folder.create({
    data: {
      id: childFolderId,
      projectId,
      branchId: mainBranchId,
      parentId: rootFolderId,
      name: '账号',
      sort: 0,
    },
  })

  await prisma.endpoint.create({
    data: {
      id: 'demo-endpoint-list-users',
      projectId,
      branchId: mainBranchId,
      folderId: childFolderId,
      moduleId,
      name: '获取用户列表',
      method: 'GET',
      path: '/users',
      status: 'online',
      owner: 'demo',
      tags: JSON.stringify(['用户']),
      description: '按分页参数返回用户列表，支持 `page` / `size`。',
      params: JSON.stringify(getUsersParams),
      bodyType: 'none',
      bodySchema: JSON.stringify({}),
      responses: JSON.stringify(getUsersResponses),
      examples: JSON.stringify({}),
      version: '1.0.0',
      sort: 0,
    },
  })

  await prisma.endpoint.create({
    data: {
      id: 'demo-endpoint-create-user',
      projectId,
      branchId: mainBranchId,
      folderId: childFolderId,
      moduleId,
      name: '创建用户',
      method: 'POST',
      path: '/users',
      status: 'developing',
      owner: 'demo',
      tags: JSON.stringify(['用户']),
      description: '创建单个用户，请求体为 JSON。',
      params: JSON.stringify({ query: [], path: [], header: [], cookie: [] }),
      bodyType: 'json',
      bodySchema: JSON.stringify(createUserBody),
      responses: JSON.stringify([
        {
          id: 'r-201',
          statusCode: 201,
          name: '创建成功',
          schema: { type: 'object', properties: { id: { type: 'integer' } } },
        },
        {
          id: 'r-400',
          statusCode: 400,
          name: '参数错误',
          schema: {
            type: 'object',
            properties: {
              code: { type: 'integer', example: 400 },
              message: { type: 'string' },
            },
          },
        },
      ]),
      examples: JSON.stringify({}),
      version: '1.0.0',
      sort: 0,
    },
  })

  // Mock 期望：page=2 时返回自定义结果，便于演示期望命中
  await prisma.mockExpectation.create({
    data: {
      id: 'demo-expectation-page2',
      endpointId: 'demo-endpoint-list-users',
      name: 'page=2 命中',
      enabled: true,
      priority: 10,
      conditions: JSON.stringify([
        { source: 'query', key: 'page', operator: 'equals', value: '2' },
      ]),
      statusCode: 200,
      delay: 200,
      response: JSON.stringify({
        code: 0,
        message: '命中 page=2 期望',
        data: { total: 0, items: [] },
      }),
    },
  })

  // 演示用例：均指向 Mock 服务，保证本地开箱即可批量跑通
  const testcaseSnapshot = {
    method: 'GET',
    url: 'http://localhost:3000/mock/demo-project/users',
    headers: [
      { key: 'Authorization', value: 'Bearer demo-token', enabled: true },
    ],
    cookies: [],
    bodyType: 'none',
    timeout: 30000,
    useCookieJar: true,
    selfSigned: false,
    followRedirects: true,
  }

  await prisma.testcase.create({
    data: {
      id: 'demo-testcase-default',
      endpointId: 'demo-endpoint-list-users',
      name: 'Mock 默认响应',
      requestSnapshot: JSON.stringify(testcaseSnapshot),
      assertions: JSON.stringify([]),
    },
  })

  await prisma.testcase.create({
    data: {
      id: 'demo-testcase-page2',
      endpointId: 'demo-endpoint-list-users',
      name: 'Mock page=2 期望命中',
      requestSnapshot: JSON.stringify({
        ...testcaseSnapshot,
        url: 'http://localhost:3000/mock/demo-project/users?page=2',
      }),
      assertions: JSON.stringify([]),
    },
  })

  console.log('Demo project seeded:', projectId)
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
