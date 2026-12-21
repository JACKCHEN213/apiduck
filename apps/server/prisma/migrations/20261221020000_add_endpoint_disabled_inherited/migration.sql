-- AlterTable: 接口增加按位置禁用的继承参数名（JSON: DisabledInherited）
ALTER TABLE "Endpoint" ADD COLUMN "disabledInherited" TEXT NOT NULL DEFAULT '{}';
