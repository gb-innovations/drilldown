// Reading the outline that the AI writes: points with hidden names, folder, version.
import type { Outline, OutlinePoint } from '../types'

/** The header, bare or with attributes: `<!--dd:outline-->`, `<!--dd:outline folder=… v=…-->`. */
const HEAD = /<!--dd:outline((?:\s+[a-z]+=[^\s>]+)*)\s*-->/
const HEAD_LINE = /^[ \t]*<!--dd:outline[^>]*-->[ \t]*(?:\n|$)/m
/** The name of a point at the end of the line, with `new`, `changed` or `fixed`. */
const MARK = /[ \t]*<!--dd:([a-z0-9][a-z0-9-]*)(?:\s+(new|changed|fixed))?\s*-->[ \t]*$/
const ANY_MARK = /[ \t]*<!--dd:[^>]*-->/g
const NUMBERED = /^(\s*)(\d+)[.)]\s+(.*)$/
const BULLET = /^(\s*)[-*+]\s+(.*)$/
const HEADING = /^\s*(?:#+\s+.*|\*\*[^*]+\*\*:?)\s*$/
const FENCE = /^\s*```/
const TABLE = /^\s*\|/

/** A piece of the outline, in the order it shows: what the drawing needs. */
export type Block = {
  kind: 'title' | 'heading' | 'blank' | 'item' | 'para' | 'markdown'
  depth: 0 | 1 | 2
  /** `1. ` or `- ` for a list line, otherwise `''` */
  prefix: string
  /** the markdown without comments; for `markdown` (table, code) the whole piece */
  text: string
  /** the point, when the line has a name */
  point?: OutlinePoint
}

type Open = { indent: number; path: string; id?: string; children: number }
type Meta = { path: string; parentId?: string; kind: 'item' | 'para'; entry?: Open }

const indentOf = (line: string): number => (/^[ \t]*/.exec(line)?.[0] ?? '').replace(/\t/g, '    ').length

const depthOf = (n: number): 0 | 1 | 2 => (n <= 0 ? 0 : n === 1 ? 1 : 2)

const plain = (line: string): string => line.replace(ANY_MARK, '').trim()

/** Removes the header line and all the hidden comments; keeps everything else. */
export const stripMarkers = (text: string): string => text.replace(HEAD_LINE, '').replace(ANY_MARK, '').replace(/^(?:[ \t]*\n)+/, '')

/** The header as it is written (`<!--dd:outline folder=… v=…-->`), or null. */
export const headerOf = (text: string): string | null => HEAD.exec(text)?.[0] ?? null

/** Writes folder and version into the header; text without a header stays as it is. */
export const setHeader = (text: string, folder: string, version: number): string =>
  text.replace(HEAD, `<!--dd:outline folder=${folder} v=${version}-->`)

/** The pieces of the outline after the header, with the points and their unique names. */
export const blocks = (raw: string): Block[] => {
  const head = HEAD.exec(raw)
  const lines = (head === null ? raw : raw.slice(head.index + head[0].length)).replace(/^[ \t]*\n/, '').split('\n')
  const out: Block[] = []
  const seen = new Map<string, number>()
  let stack: Open[] = []
  let open: { block: Block; meta: Meta } | null = null
  let fence: string[] | null = null
  let table: Block | null = null
  let isAfterBlank = false
  let hasTitle = false

  /** If the line ends with a name, the open piece becomes a point. */
  const attach = (line: string): void => {
    const mark = MARK.exec(line)
    if (open === null || mark === null) {
      return
    }
    const name = mark[1] ?? ''
    const count = (seen.get(name) ?? 0) + 1
    seen.set(name, count)
    const id = count === 1 ? name : `${name}-${count}`
    const { block, meta } = open
    const change = mark[2] === 'new' || mark[2] === 'changed' || mark[2] === 'fixed' ? mark[2] : undefined
    block.point = {
      id,
      path: meta.path,
      text: block.text,
      depth: block.depth,
      kind: name === 'summary' ? 'summary' : meta.kind,
      ...(meta.parentId === undefined ? {} : { parentId: meta.parentId }),
      ...(change === undefined ? {} : { change }),
    }
    if (meta.entry !== undefined) {
      meta.entry.id = id
    }
    open = null
  }

  const parentOf = (indent: number): Open | undefined => {
    stack = stack.filter(o => o.indent < indent)

    return stack[stack.length - 1]
  }

  for (const line of lines) {
    if (fence !== null) {
      fence.push(line)
      if (FENCE.test(line)) {
        out.push({ kind: 'markdown', depth: 0, prefix: '', text: fence.join('\n') })
        fence = null
      }
      continue
    }
    if (FENCE.test(line)) {
      fence = [line]
      open = null
      table = null
      continue
    }
    if (line.trim() === '') {
      out.push({ kind: 'blank', depth: 0, prefix: '', text: '' })
      open = null
      table = null
      isAfterBlank = true
      continue
    }
    if (!hasTitle) {
      hasTitle = true
      out.push({ kind: 'title', depth: 0, prefix: '', text: plain(line).replace(/^#+\s*/, '').replace(/\*\*/g, '').trim() })
      continue
    }
    if (TABLE.test(line)) {
      if (table === null) {
        table = { kind: 'markdown', depth: 0, prefix: '', text: plain(line) }
        out.push(table)
      } else {
        table.text = `${table.text}\n${plain(line)}`
      }
      open = null
      continue
    }
    table = null
    const numbered = NUMBERED.exec(line)
    const bullet = numbered === null ? BULLET.exec(line) : null
    if (numbered !== null || bullet !== null) {
      const indent = indentOf(line)
      const parent = parentOf(indent)
      const depth = depthOf(stack.length)
      const n = numbered?.[2]
      let path = ''
      if (parent === undefined) {
        path = n ?? ''
      } else if (parent.path !== '') {
        parent.children += 1
        path = `${parent.path}.${n ?? parent.children}`
      }
      const entry: Open = { indent, path, children: 0 }
      stack.push(entry)
      const block: Block = { kind: 'item', depth, prefix: n === undefined ? '- ' : `${n}. `, text: plain(numbered?.[3] ?? bullet?.[2] ?? '') }
      out.push(block)
      open = { block, meta: { path, kind: 'item', entry, ...(parent?.id === undefined ? {} : { parentId: parent.id }) } }
      attach(line)
    } else if (HEADING.test(line)) {
      out.push({ kind: 'heading', depth: 0, prefix: '', text: plain(line).replace(/^#+\s*/, '').replace(/\*\*/g, '').trim() })
      open = null
      stack = []
    } else if (open !== null && !isAfterBlank) {
      open.block.text = `${open.block.text} ${plain(line)}`
      attach(line)
    } else {
      const parent = parentOf(indentOf(line))
      const block: Block = { kind: 'para', depth: depthOf(stack.length), prefix: '', text: plain(line) }
      out.push(block)
      open = { block, meta: { path: '', kind: 'para', ...(parent?.id === undefined ? {} : { parentId: parent.id }) } }
      attach(line)
    }
    isAfterBlank = false
  }
  if (fence !== null) {
    out.push({ kind: 'markdown', depth: 0, prefix: '', text: fence.join('\n') })
  }

  return out
}

/**
 * An outline is only text whose first non-empty line is the header. A message that only
 * mentions the header further down (in code, in a quote) is not an outline.
 */
export const parseOutline = (text: string): Outline | null => {
  const raw = text.replace(/^\s+/, '')
  if (HEAD.exec(raw)?.index !== 0) {
    return null
  }
  const head = HEAD.exec(raw)
  const attrs = new Map([...(head?.[1] ?? '').matchAll(/([a-z]+)=([^\s>]+)/g)].map(m => [m[1] ?? '', m[2] ?? '']))
  const v = Number(attrs.get('v'))
  const parts = blocks(raw)

  return {
    folder: attrs.get('folder') ?? null,
    version: Number.isInteger(v) && v > 0 ? v : null,
    title: parts.find(b => b.kind === 'title')?.text ?? '',
    points: parts.flatMap(b => (b.point === undefined ? [] : [b.point])),
    body: stripMarkers(raw),
    raw,
  }
}
