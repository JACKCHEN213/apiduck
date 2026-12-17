import { prisma } from '../db.js'

/** 记录资产变更；MVP 只写入快照，不做 diff 展示。 */
export async function logChange(
  projectId: string,
  targetType: string,
  targetId: string,
  action: string,
  diff: Record<string, unknown>,
): Promise<void> {
  await prisma.changeLog.create({
    data: {
      projectId,
      targetType,
      targetId,
      action,
      diff: JSON.stringify(diff),
    },
  })
}
