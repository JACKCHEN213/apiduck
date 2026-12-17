/** 轻量 Markdown 渲染：仅覆盖文档说明常用语法，输出前统一转义，避免 XSS。 */

const ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPE_MAP[char])
}

function renderInline(text: string): string {
  const codes: string[] = []
  // 先摘出行内代码，避免其中的 * 被当成强调语法
  let html = text.replace(/`([^`]+)`/g, (_match, code: string) => {
    codes.push(code)
    return `\uE000${codes.length - 1}\uE001`
  })

  html = escapeHtml(html)
  html = html.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_match, label: string, url: string) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`,
  )
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  html = html.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
  html = html.replace(/\uE000(\d+)\uE001/g, (_match, index: string) => {
    return `<code>${escapeHtml(codes[Number(index)] ?? '')}</code>`
  })
  return html
}

/** 将 Markdown 源码渲染为 HTML 字符串 */
export function renderMarkdown(source: string): string {
  if (!source.trim()) return ''

  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  let listType: 'ul' | 'ol' | null = null
  let index = 0

  const closeList = (): void => {
    if (listType) {
      out.push(`</${listType}>`)
      listType = null
    }
  }

  while (index < lines.length) {
    const line = lines[index]

    const fence = /^```([\w-]*)\s*$/.exec(line)
    if (fence) {
      closeList()
      const lang = fence[1]
      const codeLines: string[] = []
      index += 1
      while (index < lines.length && !/^```\s*$/.test(lines[index])) {
        codeLines.push(lines[index])
        index += 1
      }
      index += 1
      const langAttr = lang ? ` data-lang="${escapeHtml(lang)}"` : ''
      out.push(`<pre class="md-pre"><code${langAttr}>${escapeHtml(codeLines.join('\n'))}</code></pre>`)
      continue
    }

    if (!line.trim()) {
      closeList()
      index += 1
      continue
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      closeList()
      const level = heading[1].length
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`)
      index += 1
      continue
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      if (listType !== 'ul') {
        closeList()
        out.push('<ul>')
        listType = 'ul'
      }
      out.push(`<li>${renderInline(line.replace(/^\s*[-*+]\s+/, ''))}</li>`)
      index += 1
      continue
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      if (listType !== 'ol') {
        closeList()
        out.push('<ol>')
        listType = 'ol'
      }
      out.push(`<li>${renderInline(line.replace(/^\s*\d+\.\s+/, ''))}</li>`)
      index += 1
      continue
    }

    if (/^\s*>\s?/.test(line)) {
      closeList()
      const quoteLines: string[] = []
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^\s*>\s?/, ''))
        index += 1
      }
      out.push(`<blockquote>${renderInline(quoteLines.join(' '))}</blockquote>`)
      continue
    }

    if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
      closeList()
      out.push('<hr />')
      index += 1
      continue
    }

    const paragraph: string[] = [line]
    index += 1
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^```/.test(lines[index]) &&
      !/^#{1,6}\s/.test(lines[index]) &&
      !/^\s*([-*+]|\d+\.)\s+/.test(lines[index]) &&
      !/^\s*>/.test(lines[index])
    ) {
      paragraph.push(lines[index])
      index += 1
    }
    closeList()
    out.push(`<p>${renderInline(paragraph.join('\n')).replace(/\n/g, '<br />')}</p>`)
  }

  closeList()
  return out.join('\n')
}
