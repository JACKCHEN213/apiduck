/* eslint-disable @typescript-eslint/no-require-imports -- 该文件为 CommonJS 配置，需使用 require/module.exports 以兼容各版本 PM2 加载 */
// PM2 进程配置 —— 管理 Apiduck 后端服务
//
// 用法（在仓库根目录执行）：
//   pm2 start deploy/ecosystem.config.cjs   # 启动
//   pm2 logs apiduck                        # 查看实时日志
//   pm2 status                              # 查看状态
//   pm2 reload apiduck                      # 零停机重载（构建新 dist 后）
//   pm2 stop apiduck                        # 停止
//   pm2 save                                # 持久化当前进程列表
//   pm2 startup                             # 生成开机自启命令（按提示用 sudo 执行）
//
// 前置条件：
//   1. 已构建后端：pnpm --filter @apiduck/server build（生成 apps/server/dist/index.js）
//   2. 已生成 Prisma Client：pnpm db:generate
//   3. apps/server/.env 已配置（DB_PROVIDER / PORT / DATABASE_URL 等），见 README
//   4. 3000 端口未被占用（若之前用 node 直接跑过，先停掉再 pm2 start）
//
// 说明：本文件不含任何密钥，环境变量统一从 apps/server/.env 读取（--env-file）。
const path = require('node:path')

const serverDir = path.join(__dirname, '..', 'apps', 'server')

module.exports = {
  apps: [
    {
      name: 'apiduck',
      cwd: serverDir,
      script: 'dist/index.js',
      // 通过 --env-file 加载 apps/server/.env（Node >= 20.6 支持）
      node_args: '--env-file=.env',
      env: {
        NODE_ENV: 'production',
      },
      // 单实例即可；如需多核可改为 instances: 'max' + exec_mode: 'cluster'
      // （cluster 模式下需确认 Prisma 连接池能承受 instances 倍连接数）
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_restarts: 10,
      min_uptime: '10s',
      max_memory_restart: '500M',
      merge_logs: true,
      time: true,
    },
  ],
}
