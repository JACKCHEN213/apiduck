# Apiduck

本地优先的 API 设计、调试、Mock 与在线文档一体化工具（Apifox 的轻量 MVP）。

一个仓库同时包含前后端，开箱自带演示项目 `demo-project`，可直接走通「设计 → 调试 → Mock → 文档」全流程。

## 界面预览

**项目列表** — 多项目卡片、最近打开、新建项目

![项目列表](docs/screenshots/project-list.jpg)

**工作台** — 左侧接口目录 / 中间接口编辑器 / 右侧调试与 Mock 面板，三栏宽度均可拖动调整

![工作台](docs/screenshots/workbench.jpg)

**调试面板** — 发送请求后展示状态码、耗时与响应体（Monaco JSON 视图）

![调试面板](docs/screenshots/debug-response.jpg)

## 功能

- **API 设计**：模块 / 目录树、接口参数（Query / Path / Header / Cookie）、请求体、响应定义、数据模型与 `$ref` 引用校验、拖拽排序；支持目录级公共参数（Query / Header / Cookie，自动继承到子目录与接口）与树节点快捷操作（新建接口 / 子目录、删除）。
- **API 调试**：真实 HTTP 代理、多环境变量解析、Cookie Jar、断言校验、请求历史（本地保留最近 50 条）、「保存为接口 / 保存为用例」。
- **Mock**：基于接口响应 Schema 生成智能 Mock，支持多期望（条件匹配、优先级、延迟、状态码）。
- **自动化测试（基础）**：用例保存、按接口聚合的用例管理、单条 / 按接口 / 全部批量运行。
- **文档分享**：发布文档站点、密码访问（scrypt 哈希 + HMAC 令牌）、在线调试、实时读取最新接口。
- **导入导出**：OpenAPI 3.0 / Swagger 2 导入（文件 / URL / 粘贴，模型自动转换、冲突策略），导出 OpenAPI 3.0 与 Markdown。
- **工程化**：全局错误处理与空态 / 加载态、快捷键、最近打开项目、变更记录（只写不展示）。

## 环境要求

- Node.js >= 20
- pnpm 10（推荐通过 `corepack enable` 启用）

## 三步启动

```bash
# 1. 安装依赖
pnpm install

# 2. 初始化数据库并写入演示数据
pnpm db:generate && pnpm db:push && pnpm db:seed

# 3. 同时启动前后端
pnpm dev
```

> 第 2 步也可用一条命令 `pnpm setup` 完成（等价于 install + generate + push + seed）。

启动后：

| 入口 | 地址 |
| --- | --- |
| Web 工作台 | http://localhost:5173 |
| 后端健康检查 | http://localhost:3000/api/health |
| 演示文档（seed 已发布） | http://localhost:5173/docs/apiduck-demo |
| 演示 Mock | http://localhost:3000/mock/demo-project/users |

## 演示项目全流程

打开 http://localhost:5173/projects，进入 **Apiduck Demo**。

1. **设计**：左侧接口目录已包含 `用户管理 / 账号` 两个目录与「获取用户列表」「创建用户」接口；中间可直接编辑参数、Body、响应与数据模型，右侧可切到「OpenAPI 预览」。
2. **调试**：右上角选择环境（开发 / 测试 / 生产），在「调试」页发送请求；URL 支持 `{{变量}}`，可查看实际请求地址、响应、校验差异与请求历史。快捷键 `Ctrl / Cmd + Enter` 发送。
3. **Mock**：在右侧「Mock」页可查看接口的 Mock 地址，seed 已内置期望 `page=2 命中`。命令行验证：

   ```bash
   # 默认响应
   curl -i "http://localhost:3000/mock/demo-project/users"

   # 命中期望（响应头 x-mock-expectation 会标记命中的期望名）
   curl -i "http://localhost:3000/mock/demo-project/users?page=2"
   ```

4. **文档**：右上角「发布文档」中已配置站点 `apiduck-demo` 且已发布，直接访问 http://localhost:5173/docs/apiduck-demo 即可阅读并在线调试；接口修改后文档实时同步。
5. **用例**：右上角「用例管理」按接口聚合展示用例，可单条运行、按接口运行或全部批量运行（seed 内置 2 条用例，均指向本地 Mock，开箱即可跑通）。

## 常用脚本

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 并行启动 server（:3000，tsx watch）与 web（:5173，Vite） |
| `pnpm build` | 构建全部包（server → tsup，web → vue-tsc + vite build） |
| `pnpm typecheck` | 全仓 TypeScript 检查 |
| `pnpm test` | 全仓单元测试（vitest） |
| `pnpm lint` | ESLint |
| `pnpm format` | Prettier 格式化 |
| `pnpm db:generate` | 生成 Prisma Client |
| `pnpm db:push` | 将 schema 同步到 SQLite |
| `pnpm db:seed` | 写入 / 重建演示数据 |
| `pnpm setup` | install + generate + push + seed 一键初始化 |
| `pnpm --filter @apiduck/server start` | 运行构建后的后端（`apps/server/dist/index.js`） |

## 快捷键

| 快捷键 | 作用 | 作用范围 |
| --- | --- | --- |
| `Ctrl / Cmd + S` | 保存当前接口 | 工作台已选中接口时 |
| `Ctrl / Cmd + Enter` | 发送请求 | 调试页 / URL 输入框 |

## 目录结构

```
apiduck/
├── apps/
│   ├── server/             # Fastify 5 + Prisma 6 + SQLite
│   │   ├── prisma/         # schema、seed、dev.db（本地生成，不入库）
│   │   └── src/
│   │       ├── routes/     # REST 路由（/api 前缀）+ /mock + /docs-api
│   │       └── services/   # 代理执行、Mock 匹配、文档发布
│   └── web/                # Vue 3 + Vite + Element Plus + Pinia
│       └── src/
│           ├── views/      # 项目列表、工作台、公开文档
│           ├── components/ # 调试面板、Mock、用例管理、导入导出等
│           ├── stores/     # Pinia 状态
│           └── api/        # 后端请求封装
├── packages/
│   └── shared/             # 纯函数与共享类型（含 vitest 单测）
├── deploy/nginx.conf       # Docker 中 web 静态托管与反向代理
├── Dockerfile
└── docker-compose.yml
```

## Docker 部署

```bash
docker compose up --build -d
```

- Web：http://localhost:8080
- 演示文档：http://localhost:8080/docs/apiduck-demo
- 演示 Mock：http://localhost:8080/mock/demo-project/users

组成：

- `server`：`node:22-alpine` 运行构建产物，监听容器内 `3000`；SQLite 数据放在命名卷 `apiduck-data`（挂载到 `/app/apps/server/prisma`），构建时已 `db:push + db:seed`。
- `web`：`nginx:alpine` 托管 `apps/web/dist`，并将 `/api`、`/mock`、`/docs-api` 反向代理到 `server:3000`（SPA 路由回退到 `index.html`）。

常用操作：

```bash
docker compose logs -f          # 查看日志
docker compose down             # 停止（保留数据卷）
docker compose down -v          # 停止并清空 SQLite 数据（再次启动会重新初始化）
```

后端支持的环境变量：`PORT`（默认 3000）、`HOST`（默认 0.0.0.0）、`LOG_LEVEL`（默认 info）、`NODE_ENV`。

## 本地数据与重置

SQLite 文件位于 `apps/server/prisma/dev.db`（已在 `.gitignore` 中）。需要恢复初始演示数据时：

```bash
pnpm db:push
pnpm db:seed
```

## 已知限制

- 单用户单机使用，无登录与权限体系。
- SQLite 存储，未做高并发与迁移版本管理（使用 `prisma db push`）。
- 自动化测试仅覆盖「保存为用例 + 批量运行」，无场景编排、数据驱动、并发压测与报告。
- 调试暂不支持 `pm.*` 脚本沙箱与多协议。
- 变更记录只写入、不提供 diff 展示。
- 导入支持 OpenAPI 3 / Swagger 2，暂不支持 Postman / HAR 等格式。
