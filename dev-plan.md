# 类 Apifox 接口管理平台 · 开发计划

> 编制日期：2026-11-06
> 功能基线：[apifox_function.md](file:///f:/web%20proj/apiduck/apifox_function.md)
> 已确定前提：Vue3 + TS 前后端分离 / 首版核心闭环 / SQLite 本地单机 / 单用户起步

---

## 一、产品定位与首版目标

**定位**：本地单机可运行的一体化接口工作台 —— 接口设计 → 调试 → Mock → 在线文档，一条主线闭环。

**首版（MVP）要跑通的一句话**：
> 新建项目 → 建目录与接口 → 可视化定义参数/响应/引用模型 → 选环境下发真实请求并自动校验 → 同一定义直接产出 Mock 服务 → 一键发布可在线调试的文档站。

**MVP 不做**（明确排除，避免范围膨胀）：

| 功能域 | 处理方式 |
| --- | --- |
| 自动化测试编排、压测、CI/CD | 仅保留「保存为用例」，编排放二期 |
| gRPC / Dubbo / WebSocket / SSE / SOAP | 仅 HTTP(S)，协议层预留抽象 |
| 代码生成 130+ 语言 | 二期，先做 curl + axios 两种 |
| 数据库直连、AI 能力、MCP Server | 三期 |
| 团队权限、SSO、私有化部署 | 单用户本地模式，数据库预留字段 |
| 20+ 格式导入 | MVP 只做 OpenAPI 3 / Swagger 2，其余二期 |

---

## 二、技术选型

| 层 | 选型 | 理由 |
| --- | --- | --- |
| 前端框架 | Vue 3 + TypeScript + Vite | 用户选定；构建快，组合式 API 适合复杂编辑器 |
| UI 组件 | Element Plus | 树、表格、表单、弹窗齐全，减少自研成本 |
| 状态管理 | Pinia | 模块化管理项目/接口/环境状态 |
| 路由 | Vue Router | 工作台/文档站分路由 |
| 代码编辑器 | Monaco Editor | JSON / Markdown / 脚本高亮与格式化 |
| 后端框架 | Fastify + TypeScript | 轻量、schema 校验内置、性能好，适合代理与 Mock 高频请求 |
| ORM | Prisma | 迁移与类型生成完善，SQLite 切换 PostgreSQL 成本低 |
| 数据库 | SQLite（WAL 模式） | 本地单机零部署；正式版可平滑迁 PostgreSQL |
| 请求执行 | Node 原生 undici | 由后端代发请求，规避浏览器 CORS |
| Mock 规则 | Mock.js | 与 Apifox 生态语法一致 |
| 校验 | Ajv + JSON Schema | 响应自动校验、参数校验复用同一套 schema |
| 工程化 | pnpm workspace + ESLint + Prettier + Vitest | 单仓多包，共享类型与核心算法 |
| 部署 | Docker Compose（web 静态 + server） | 本地一条命令启动 |

**关键架构决策**：浏览器不直连被测接口，所有真实请求走 `POST /api/proxy` 由后端代发。这样解决 CORS、Cookie 转发、超时控制、二进制下载，也为后续 Mock Recorder 铺路。

---

## 三、系统架构

```
┌───────────────────────────────────────────────┐
│ apps/web  Vue3 + Vite                          │
│  ├ 项目/接口工作台（设计、调试、用例）          │
│  ├ 文档站（公开只读 + 在线调试）                │
│  └ 状态：Pinia + 自动保存队列                   │
└───────────────────────┬───────────────────────┘
                        │ REST /api
┌───────────────────────▼───────────────────────┐
│ apps/server  Fastify                          │
│  ├ 资产服务：项目/目录/接口/模型/环境 CRUD      │
│  ├ 执行服务：/api/proxy（undici 代发 + 计时）   │
│  ├ Mock 服务：/mock/:projectId/*（公开）        │
│  ├ 文档服务：/docs-api/:slug（公开）            │
│  └ 导入导出：OpenAPI 双向转换                   │
└───────────────────────┬───────────────────────┘
                        │ Prisma
┌───────────────────────▼───────────────────────┐
│ SQLite（本地文件）                             │
└───────────────────────────────────────────────┘

packages/shared（前后端共用，纯函数无 IO）
  ├ types.ts              领域模型类型（单一事实源）
  ├ variable.ts           {{var}} 解析与作用域优先级
  ├ schema.ts             JSON Schema 工具（$ref 展开/合并/校验）
  ├ mock/                 schema → Mock.js 模板生成器
  ├ openapi/              Apifox 内部结构 ⇄ OpenAPI 3.0 双向映射
  └ validate.ts           响应与定义比对，输出差异列表
```

**作用域优先级**（与 Apifox 对齐，从低到高）：
本地值（浏览器本地存储，密钥不进库） < 环境变量 < 全局变量 < 项目参数 < 临时调试变量

---

## 四、数据模型（Prisma Schema 草案）

```prisma
Project      id, name, description, createdAt, updatedAt
Module       id, projectId, name, baseUrl, sort
Folder       id, projectId, parentId, name, sort          // 多级目录树
Endpoint     id, projectId, folderId, moduleId,
             name, method, path, status, owner, tags,
             description(md), params(JSON), bodyType, bodySchema(JSON),
             responses(JSON), examples(JSON), sort, version
Model        id, projectId, name, description, schema(JSON)  // 可复用数据模型
Environment  id, projectId, name, isDefault, baseUrls(JSON), variables(JSON)
GlobalVar    id, projectId, key, value, isSecret
Testcase     id, endpointId, name, requestSnapshot(JSON),
             assertions(JSON), createdAt
MockExpectation id, endpointId, name, enabled, priority,
                conditions(JSON), statusCode, delay, response(JSON)
DocSite      id, projectId, name, slug, password, theme(JSON), isPublished
ChangeLog    id, projectId, targetType, targetId, action, diff(JSON), createdAt
```

约定：
- SQLite 无 JSON 类型，统一用 `String` 存序列化 JSON，读写由仓储层封装。
- 所有资产表带 `updatedAt`，前端自动保存带版本号，冲突时提示而非静默覆盖。
- 为二期团队协作预留 `projectId` 维度的数据隔离，但 MVP 不引入用户表。

**自动保存策略**：编辑 800ms 防抖 → `PATCH` 局部字段 → 失败进重试队列并提示，不做全量覆盖写。

---

## 五、目录结构

```
apiduck/
├─ apps/
│  ├─ web/
│  │  ├─ src/api/           后端接口封装
│  │  ├─ src/stores/        project / endpoint / environment
│  │  ├─ src/views/         workbench(设计、调试、Mock、用例) / docs / settings
│  │  ├─ src/components/    ParamTable / SchemaEditor / BodyEditor /
│  │  │                     ResponseEditor / JsonViewer / ResponseDiff /
│  │  │                     EnvironmentSelect / FolderTree
│  │  └─ src/utils/
│  └─ server/
│     ├─ src/routes/        projects / endpoints / models / envs /
│     │                     proxy / mock / docs / io(import-export)
│     ├─ src/services/
│     ├─ src/repositories/
│     ├─ prisma/schema.prisma
│     └─ src/app.ts
├─ packages/shared/
├─ docker-compose.yml
├─ pnpm-workspace.yaml
└─ dev-plan.md
```

---

## 六、阶段拆解（按交付顺序，每阶段可独立验收）

### Phase 0 · 工程地基
- pnpm workspace、TS 严格模式、ESLint/Prettier、Vitest
- Fastify 骨架 + Prisma + SQLite 初始化 + seed 示例项目
- `packages/shared` 类型与空实现
- Docker Compose、本地一键启动脚本

**验收**：`pnpm dev` 同时拉起 web(5173) 与 server(3000)；健康检查通过；Prisma 迁移可从零建库。

---

### Phase 1 · 项目与接口资产（骨架层）
- 项目 CRUD、模块 CRUD、多级目录树（拖拽排序、移动）
- 接口 CRUD（名称/方法/路径/状态/负责人/标签/Markdown 说明）
- 数据模型 CRUD（JSON 编辑 + 字段树）
- 环境 CRUD（服务 baseUrl 按模块绑定、变量、默认环境）

**验收**：新建项目 → 建两级目录 → 建 3 个接口并挂模型 → 刷新后数据完整；树可拖拽且持久化。

---

### Phase 2 · 接口设计编辑器（核心难点）
- 参数表组件：Query / Path / Header / Cookie，字段含类型、必填、默认值、示例、校验规则（min/max/regex/enum）
- Body 编辑器：JSON / Form-urlencoded / Form-Data / Raw，JSON 走 Monaco + schema 联想
- 数据结构字段树：嵌套对象/数组、引用 Model（`$ref`）、oneOf/allOf/anyOf、字段级 Mock 规则
- 响应定义：多状态码 + 响应头 + 响应示例；请求/响应示例可一键「从实际响应回填」
- 模型引用解析与循环引用检测
- JSON 样例智能导入（粘贴 JSON → 自动推断 schema）

**验收**：可完整定义一个带嵌套 body、三处模型引用、两个状态码的接口；导出结构为合法 OpenAPI 3.0 片段；循环引用给出明确提示。

---

### Phase 3 · 调试与执行（主线闭环关键）
- `POST /api/proxy`：method/url(已解析)/headers/body/timeout，返回状态码、响应头、body、耗时、大小
- 变量解析：`{{var}}` 支持环境/全局/模块 BASE_URL，未解析变量高亮告警
- Cookie Jar（按项目内存级共享）、自定义 Header、超时与自签证书放行开关
- 响应视图：Pretty（JSON 折叠高亮）/ Raw / Headers / 预览 / 耗时与大小
- **自动校验**：用定义中的响应 schema 校验返回体，输出字段缺失/类型不符/多余字段差异列表
- 「保存为用例」：快照当前请求参数 + 断言结果
- 快捷调试模式（不建文档直接发请求），可反向保存为接口

**验收**：对真实测试服务发 GET/POST/文件上传请求成功；错误结构能定位到具体字段路径；用例可保存并复跑。

---

### Phase 4 · Mock 服务
- 路径匹配：`/mock/:projectId/:path` 支持 Path 参数、方法匹配、多候选排序
- 智能 Mock：字段名启发式（id→自增/`@guid`，name→`@cname`，email→`@email`，phone→`@phone`，time→`@datetime`，price→`@float`，image→`@image`）+ Mock.js 模板覆盖
- 模型 `$ref` 递归展开后生成，支持数组长度与嵌套
- 自定义期望：条件（query/header/body 精确、包含、正则）+ 优先级 + 延迟 + 状态码 + 覆盖响应体
- 文档变更后 Mock 实时生效（读库即时生成，不做缓存快照）
- Mock 地址一键复制、在线预览面板

**验收**：同一接口可按不同 query 命中不同期望；延迟与状态码生效；模型变更后 Mock 输出同步变化。

---

### Phase 5 · 文档发布与分享
- 发布配置：站点名、slug、访问密码（可选）、Logo/主题色
- 公开文档页：按目录渲染接口，含参数表、响应示例、Markdown 说明
- 文档内在线调试：复用 Phase 3 的 proxy 与变量解析（只读态限制）
- 文档页与设计数据实时同步（同库同源，无需二次导出）

**验收**：匿名浏览器打开 `/docs/:slug` 可读全量接口并在页面内成功发请求；带密码站点未授权不可读。

---

### Phase 6 · 导入 / 导出
- OpenAPI 3.0 / Swagger 2 导入：文件、URL、粘贴三种方式；模型自动转数据模型；冲突策略（跳过/覆盖/新建）
- 导出 OpenAPI 3.0（含 `$ref` 与 servers 映射）
- 导出 Markdown（接口清单 + 示例）
- 变更记录：导入/编辑写入 ChangeLog（MVP 仅记录，不做 diff UI）

**验收**：导入一个外部 OpenAPI 文件后接口/模型数量与引用关系正确，再导出可与原文件结构等价往返。

---

### Phase 7 · 收尾打磨
- 全局错误处理、空态、加载态、快捷键（Cmd/Ctrl+S、Cmd+Enter 发送）
- 请求历史、最近项目
- 基础用例管理列表（按接口聚合、批量跑）
- README + Docker 部署说明 + seed 演示数据

**验收**：全新机器按 README 三步启动，能用 seed 项目完成「设计→调试→Mock→文档」全流程。

---

## 七、功能清单映射（对基线文档的取舍）

| 基线章节 | MVP | 后续 |
| --- | --- | --- |
| 一、API 设计 | 1.1–1.5 全部（1.5 多分支仅预留字段） | 接口多版本分支对比 |
| 二、API 调试 | 2.1(HTTP)、2.2、2.3、2.4、2.5 的可视化断言/变量提取 | pm.* 脚本沙箱、多语言外部脚本、多协议 |
| 三、Mock | 智能 Mock、期望、延迟/状态码 | 自定义脚本 Mock、Runner 自托管、云端 Mock |
| 四、自动化测试 | 仅「保存为用例」 | 场景编排、数据驱动、并发压测、报告、CI |
| 五、文档分享 | 发布、密码、在线调试、主题色 | 自定义域名、API Hub、导航定制 |
| 六、环境管理 | 多环境、多前置 URL、变量作用域、额外参数 | 密钥云同步、团队共享策略 |
| 七、导入导出 | OpenAPI 3 / Swagger 2 | Postman/HAR/YApi 等 20+ 格式、IDEA 插件 |
| 八、代码生成 | 无 | curl / axios 起步，再扩模板体系 |
| 九、数据库 | 无 | 直连与 SQL 脚本 |
| 十、协作 | 变更记录（只写不展示） | 用户/角色/实时协同/通知 |
| 十一、AI | 无 | AI 生成文档/Mock/断言、MCP、A2A 调试 |
| 十二、平台 | 本地 + Docker | 私有化、SSO、开放 API |

---

## 八、关键技术方案与风险

| 风险点 | 方案 | 等级 |
| --- | --- | --- |
| 可视化 Schema 编辑器复杂度最高 | 先做「字段树 + 类型选择 + 引用下拉」最小可用版，复杂组合模式（oneOf/allOf）用 JSON 源码模式兜底 | 高 |
| 后端代发请求的 SSRF / 内网访问 | MVP 本地单机可接受；发布版加域名白名单与超时/大小上限（响应体截断 10MB） | 中 |
| OpenAPI 双向转换边界多 | 以 `packages/shared/openapi` 单一映射层为准，用「导入→导出」往返测试做回归 | 高 |
| Mock 匹配歧义（静态路径 vs Path 参数） | 匹配评分：静态段 > 参数段，方法一致优先，期望命中优先级最高 | 中 |
| 变量解析顺序与未定义变量 | 统一 resolver 单一入口，解析失败保留原文并标红，禁止静默空串 | 中 |
| SQLite 并发写（自动保存高频） | WAL 模式 + 单写队列 + 800ms 防抖合并，避免 `SQLITE_BUSY` | 中 |
| 大响应渲染卡顿 | 超过 1MB 走 Raw 视图并提示，Pretty 视图做懒加载折叠 | 低 |
| 模型循环引用 | 解析时维护访问栈，输出 `$ref` 而非无限展开；Mock 端按深度截断 | 中 |

---

## 九、后端接口清单（MVP）

```
GET    /api/health
GET    /api/projects                     POST /api/projects
GET    /api/projects/:id                 PATCH/DELETE /api/projects/:id
GET    /api/projects/:id/tree            // 目录+接口+模型聚合树
GET/POST /api/projects/:id/modules       PATCH/DELETE /api/modules/:id
POST   /api/folders                      PATCH/DELETE /api/folders/:id   // 含 move
GET/POST /api/projects/:id/endpoints     PATCH/DELETE /api/endpoints/:id
GET/POST /api/projects/:id/models        PATCH/DELETE /api/models/:id
GET/POST /api/projects/:id/envs          PATCH/DELETE /api/envs/:id
GET/POST /api/endpoints/:id/expectations PATCH/DELETE /api/expectations/:id
GET/POST /api/endpoints/:id/testcases    PATCH/DELETE /api/testcases/:id
POST   /api/proxy                        // 执行请求
POST   /api/import/openapi               POST /api/export/openapi
GET/POST /api/projects/:id/doc-site      PATCH /api/doc-site/:id
GET    /docs-api/:slug                   // 公开文档数据（含密码校验）
ANY    /mock/:projectId/*                // 公开 Mock 服务
```

---

## 十、验收与质量基线

- **单元测试**：`packages/shared` 的变量解析、schema 校验、Mock 生成、OpenAPI 映射覆盖率 ≥ 80%
- **接口测试**：proxy / mock / 导入导出三条主链路的集成测试
- **手工回归**：每次发版跑一遍 Phase 1→5 的端到端剧本（seed 项目）
- **性能底线**：接口树 2000 节点首屏 < 1s；Mock 单请求生成 < 50ms；自动保存不阻塞输入

---

## 十一、二期展望（MVP 稳定后）

1. 自动化测试：场景编排、数据驱动、并发压测、HTML 报告
2. 团队协作：用户体系、角色权限、实时协同（CRDT/锁）、变更通知
3. 代码生成：模板引擎 + curl/axios/Go/Java 模板
4. 协议扩展：WebSocket / SSE / gRPC
5. AI 能力：文档补全、Mock 增强、断言生成、MCP Server
6. 存储升级：SQLite → PostgreSQL，Docker 私有化部署方案
