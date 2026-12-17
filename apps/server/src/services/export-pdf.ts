/** PDF 导出：pdfkit 渲染文档块，使用随包携带的 Noto Sans SC 中文字体。 */

import { buildDocumentBlocks, type DocBlock, type DocumentBuildInput } from '@apiduck/shared'
import { existsSync } from 'node:fs'
import path from 'node:path'
import PDFDocument from 'pdfkit'

const MARGIN = 50
const FONT_PATH = path.resolve(process.cwd(), 'assets/fonts/NotoSansSC-Regular.otf')

const HEADING_SIZES: Record<1 | 2 | 3 | 4, number> = { 1: 22, 2: 16, 3: 13, 4: 11 }

/** 表格列宽策略：接口清单与参数表按内容特点分配，其余均分 */
function columnWidths(headers: string[], total: number): number[] {
  if (headers.length === 3 && headers[0] === '方法') {
    return [50, total * 0.42, total - 50 - total * 0.42]
  }
  if (headers.length === 5) {
    return [total * 0.18, total * 0.12, total * 0.08, total * 0.38, total * 0.24]
  }
  return headers.map(() => total / headers.length)
}

export async function buildPdfBuffer(input: DocumentBuildInput): Promise<Buffer> {
  if (!existsSync(FONT_PATH)) {
    throw new Error(`PDF 导出缺少中文字体文件：${FONT_PATH}`)
  }

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
    bufferPages: true,
    info: { Title: input.title },
  })

  const chunks: Buffer[] = []
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  doc.registerFont('cjk', FONT_PATH)
  doc.font('cjk')

  const contentWidth = (): number => doc.page.width - MARGIN * 2
  const ensureSpace = (height: number): void => {
    if (doc.y + height > doc.page.height - MARGIN) doc.addPage()
  }

  const renderHeading = (block: Extract<DocBlock, { kind: 'heading' }>): void => {
    const size = HEADING_SIZES[block.level]
    ensureSpace(size * 2.5)
    doc.moveDown(block.level === 1 ? 0 : 0.6)
    doc.fontSize(size).fillColor('#1f2329').text(block.text, { width: contentWidth() })
    doc.moveDown(0.4)
  }

  const renderParagraph = (text: string): void => {
    ensureSpace(16)
    doc.fontSize(10).fillColor('#333333').text(text, { width: contentWidth() })
    doc.moveDown(0.3)
  }

  const renderCode = (text: string): void => {
    const width = contentWidth()
    const content = text || ' '
    doc.fontSize(9)
    const height = doc.heightOfString(content, { width: width - 16 }) + 16
    const pageUsable = doc.page.height - MARGIN * 2
    if (height <= pageUsable - 60) {
      ensureSpace(height + 8)
      const x = MARGIN
      const y = doc.y
      doc.rect(x, y, width, height).fill('#f6f8fa')
      doc
        .fillColor('#24292f')
        .fontSize(9)
        .text(content, x + 8, y + 8, { width: width - 16 })
      doc.y = y + height
      doc.moveDown(0.5)
      return
    }
    // 超长代码块无法绘制跨页背景，直接排版文本（pdfkit 自动分页）
    doc.fillColor('#24292f').fontSize(9).text(content, { width })
    doc.moveDown(0.5)
  }

  const renderTable = (block: Extract<DocBlock, { kind: 'table' }>): void => {
    const widths = columnWidths(block.headers, contentWidth())
    const drawRow = (cells: string[], header: boolean): void => {
      doc.fontSize(9)
      // 极端长文本截断，避免单行表格无法分页
      const normalized = cells.map((cell) => (cell.length > 600 ? `${cell.slice(0, 600)}…` : cell))
      const heights = normalized.map(
        (cell, index) => doc.heightOfString(cell || ' ', { width: widths[index] - 10 }) + 8,
      )
      const rowHeight = Math.max(...heights, 16)
      ensureSpace(rowHeight)
      const startY = doc.y
      let x = MARGIN
      normalized.forEach((cell, index) => {
        const cellWidth = widths[index]
        if (header) {
          doc.rect(x, startY, cellWidth, rowHeight).fill('#f0f0f0')
        }
        doc.rect(x, startY, cellWidth, rowHeight).lineWidth(0.5).strokeColor('#e0e0e0').stroke()
        doc
          .fillColor(header ? '#1f2329' : '#333333')
          .fontSize(9)
          .text(cell, x + 5, startY + 4, {
            width: cellWidth - 10,
            height: rowHeight - 8,
            ellipsis: true,
          })
        x += cellWidth
      })
      doc.y = startY + rowHeight
    }

    drawRow(block.headers, true)
    for (const row of block.rows) drawRow(row, false)
    doc.moveDown(0.5)
  }

  for (const block of buildDocumentBlocks(input)) {
    switch (block.kind) {
      case 'heading':
        renderHeading(block)
        break
      case 'paragraph':
        renderParagraph(block.text)
        break
      case 'code':
        renderCode(block.text)
        break
      case 'table':
        renderTable(block)
        break
    }
  }

  doc.end()
  return done
}
