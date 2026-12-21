-- AlterTable: 环境增加全局 Query 参数与全局 Header
ALTER TABLE "Environment" ADD COLUMN "globalQuery" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Environment" ADD COLUMN "globalHeaders" TEXT NOT NULL DEFAULT '[]';
