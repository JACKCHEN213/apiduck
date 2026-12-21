-- AlterTable: 环境增加全局 Cookie
ALTER TABLE "Environment" ADD COLUMN "globalCookies" TEXT NOT NULL DEFAULT '[]';

-- CreateTable: 项目级全局参数（Header / Cookie / Query）
CREATE TABLE "GlobalParam" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "location" TEXT NOT NULL DEFAULT 'header',
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT NOT NULL DEFAULT '',
    "sort" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "GlobalParam_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "GlobalParam_projectId_location_idx" ON "GlobalParam"("projectId", "location");
