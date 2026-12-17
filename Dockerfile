# syntax=docker/dockerfile:1

# ---------- 构建阶段 ----------
FROM node:22-alpine AS build
RUN apk add --no-cache openssl libc6-compat
RUN npm install -g pnpm@10.12.1
WORKDIR /app

# 先复制清单文件，最大化利用缓存
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm db:generate \
  && pnpm -r build \
  && pnpm db:push \
  && pnpm db:seed

# ---------- 后端运行阶段 ----------
FROM node:22-alpine AS server
RUN apk add --no-cache openssl libc6-compat
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0
WORKDIR /app

# 复制已构建的后端及其依赖（含 Prisma Client 与初始化好的 SQLite 演示库）
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/server ./apps/server

EXPOSE 3000
CMD ["node", "apps/server/dist/index.js"]

# ---------- 前端静态托管阶段 ----------
FROM nginx:1.27-alpine AS web
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
