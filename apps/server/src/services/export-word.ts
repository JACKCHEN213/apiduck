/** Word（.docx）导出：把文档块渲染为 OOXML。 */

import { buildDocumentBlocks, type DocumentBuildInput, type DocBlock } from '@apiduck/shared'
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'

const HEADINGS = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
  4: HeadingLevel.HEADING_4,
} as const

function renderBlock(block: DocBlock): Array<Paragraph | Table> {
  switch (block.kind) {
    case 'heading':
      return [
        new Paragraph({
          heading: HEADINGS[block.level],
          children: [new TextRun({ text: block.text })],
        }),
      ]
    case 'paragraph':
      return [new Paragraph({ children: [new TextRun({ text: block.text })] })]
    case 'code':
      return block.text.split('\n').map(
        (line) =>
          new Paragraph({
            shading: { type: ShadingType.CLEAR, fill: 'F6F8FA' },
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: line, font: 'Consolas', size: 18 })],
          }),
      )
    case 'table': {
      const headerRow = new TableRow({
        tableHeader: true,
        children: block.headers.map(
          (header) =>
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: 'F0F0F0' },
              children: [
                new Paragraph({ children: [new TextRun({ text: header, bold: true, size: 18 })] }),
              ],
            }),
        ),
      })
      const rows = block.rows.map(
        (row) =>
          new TableRow({
            children: row.map(
              (cell) =>
                new TableCell({
                  children: [
                    new Paragraph({ children: [new TextRun({ text: cell, size: 18 })] }),
                  ],
                }),
            ),
          }),
      )
      return [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [headerRow, ...rows],
        }),
      ]
    }
    default:
      return []
  }
}

/** 生成 Word 文档 Buffer */
export async function buildWordBuffer(input: DocumentBuildInput): Promise<Buffer> {
  const children = buildDocumentBlocks(input).flatMap(renderBlock)
  const document = new Document({
    title: input.title,
    styles: {
      default: {
        document: { run: { font: 'Microsoft YaHei', size: 21 } },
      },
    },
    sections: [{ children }],
  })
  return Packer.toBuffer(document)
}
