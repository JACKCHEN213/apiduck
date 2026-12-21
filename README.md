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
├── deploy/
│   ├── nginx.conf            # Docker 中 web 静态托管与反向代理
│   ├── nginx.apiduck.conf    # VPS 部署：Nginx 站点配置（/var/www/apiduck）
│   ├── apache2.apiduck.conf  # VPS 部署：Apache2 站点配置
│   └── ecosystem.config.cjs  # VPS 部署：PM2 后端进程配置
├── Dockerfile
└── docker-compose.yml
```

## 服务器部署（VPS / 裸机）

适用于在 Linux 服务器上直接部署（不使用 Docker）：前端静态产物由 Nginx / Apache 托管，后端 Node 服务由 systemd / pm2 守护，二者通过反向代理通信。默认部署路径为 `/var/www/apiduck/`。

### 1. 环境准备

- Node.js >= 20
- pnpm 10（推荐 `corepack enable` 启用）
- 数据库二选一：
  - **SQLite（推荐，零依赖）**：单文件存储，无需安装数据库，适合中小规模单机部署
  - **MySQL 8.0+**：默认存储介质，需提前建好库

### 2. 获取代码与安装依赖

```bash
git clone <你的仓库地址> apiduck
cd apiduck
pnpm install --frozen-lockfile
pnpm db:generate      # 生成 Prisma Client（同时生成 mysql 与 sqlite 客户端）
```

### 3. 配置环境变量

后端运行时**不自动加载** `.env`（全部读取 `process.env`），需通过进程管理器注入（见第 6 步）。先准备环境文件：

```bash
cp apps/server/.env.example apps/server/.env
```

按所选存储介质编辑 `apps/server/.env`：

**SQLite（推荐）**

```env
DB_PROVIDER="sqlite"
PORT=3000
HOST=0.0.0.0
NODE_ENV=production
```

> 切到 `sqlite` 后无需 `DATABASE_URL`，数据文件为 `apps/server/prisma/dev.db`。

**MySQL**（需先在 MySQL 中创建 `apiduck` 库，字符集 `utf8mb4`）

```env
DB_PROVIDER="mysql"
DATABASE_URL="mysql://用户名:密码@127.0.0.1:3306/apiduck"
PORT=3000
HOST=0.0.0.0
NODE_ENV=production
```

### 4. 初始化数据库

```bash
# SQLite
pnpm db:push:sqlite   # 把 schema 同步到 apps/server/prisma/dev.db
pnpm db:seed          # 写入演示数据（读取 apps/server/.env 中的 DB_PROVIDER）

# MySQL
pnpm db:push
pnpm db:seed
```

### 5. 构建

```bash
pnpm --filter @apiduck/web build      # 前端产物 → apps/web/dist
pnpm --filter @apiduck/server build   # 后端产物 → apps/server/dist
```

### 6. 部署前端并启动后端

**前端**：把 `apps/web/dist` 里的**内容**部署到 `/var/www/apiduck/`（注意是 dist 里的内容，不是 dist 目录本身，否则会出现 `/index.html` 重定向循环 500）：

```bash
sudo rm -rf /var/www/apiduck/*
sudo cp -r apps/web/dist/. /var/www/apiduck/
sudo chown -R www-data:www-data /var/www/apiduck   # CentOS/RHEL 改为 nginx:nginx
sudo chmod -R 755 /var/www/apiduck
ls -la /var/www/apiduck/index.html    # 必须能看到入口文件
```

**后端**：建议把代码放在 `/var/www/apiduck-backend/`（与前端静态目录分开），用 [PM2](https://pm2.keymetrics.io/) 守护进程。仓库已提供配置文件 [deploy/ecosystem.config.cjs](deploy/ecosystem.config.cjs)，它会从 `apps/server/.env` 读取环境变量并以 `NODE_ENV=production` 启动。

```bash
# 1. 安装 pm2（一次即可）
sudo npm install -g pm2

# 2. 确认 3000 端口空闲（若之前用 node 直接跑过，先停掉，避免端口冲突）
#    查看占用：sudo lsof -i:3000

# 3. 进入仓库根目录启动（配置内已用绝对路径，cwd 无关）
cd /var/www/apiduck-backend
pm2 start deploy/ecosystem.config.cjs

# 4. 持久化进程列表 + 设置开机自启
pm2 save
pm2 startup                 # 按提示复制输出的命令，用 sudo 执行一次

# 5. 查看状态与日志
pm2 status
pm2 logs apiduck
curl -s http://127.0.0.1:3000/api/health    # 应返回健康状态
```

常用操作：

```bash
pm2 reload apiduck    # 重新构建 dist 后零停机重载
pm2 restart apiduck   # 重启
pm2 stop apiduck      # 停止
pm2 delete apiduck    # 从 pm2 列表移除
```

> 也可用 systemd 管理（把 ecosystem 中的启动命令 `node --env-file=.env dist/index.js` 包进 systemd unit 即可），但 PM2 更便于查看日志、热重载与多进程管理。
> 如需更换监听端口，修改 `apps/server/.env` 中的 `PORT`，执行 `pm2 restart apiduck`，并同步修改下方反向代理配置里的目标端口。

### 7. 配置反向代理（Nginx / Apache）

直接使用仓库提供的站点配置，按文件顶部注释启用：

- Nginx：[deploy/nginx.apiduck.conf](deploy/nginx.apiduck.conf)
- Apache：[deploy/apache2.apiduck.conf](deploy/apache2.apiduck.conf)

默认反代目标为 `127.0.0.1:3000`。两份配置已处理：OpenAPI 导入的 200MB 请求体、`/api/` 的 NDJSON 流式进度（关缓冲）、SPA 路由回退、`/assets/` 长缓存。

### 8. 验证

```bash
curl -I http://127.0.0.1/            # 前端首页 → 200
curl -I http://127.0.0.1/projects    # SPA 路由 → 200（回退到 index.html）
curl -s http://127.0.0.1/api/health  # 后端健康检查
```

### 数据备份与重置

- **SQLite**：数据即 `apps/server/prisma/dev.db`，备份复制该文件即可；恢复时停服替换后重启服务。
- **重置演示数据**：停服后执行 `pnpm db:push`（或 `pnpm db:push:sqlite`）+ `pnpm db:seed`。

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
