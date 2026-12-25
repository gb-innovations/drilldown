// A conversation's folder on disk: outline.md with all the versions, and one file per point.
import { atom, read } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Outline, PointThread, Turn } from '../types'
import { agreementOf, DEFAULT_REASON } from './agreement'
import type { Lang, Ui } from './i18n'
import { pointFile } from './names'

// The same value is also declared in i18n.ts: the engine wants each file to declare the ones it reads.
const langState = atom({ plugin: 'drilldown', key: 'lang' } as const, { name: '', ui: 'el' } as Lang)

const POINT_HEAD = /^<!--dd:point id=(\S+) path=(\S*) flag=(none|draft|ok)( sent=yes)?(?: seen=(\d+))?( conflict=yes)?-->$/
const VERSION_LINE = /^## v(\d+) · .* · session (\S+)$/gm

/** The title of each kind of message, in the language of the interface. Files with titles in either language are read. */
const TURN_HEADS: readonly [Record<Ui, string>, Pick<Turn, 'who' | 'kind' | 'checked'>][] = [
  [{ el: '### Εσύ', en: '### You' }, { who: 'user' }],
  [{ el: '### AI · εξήγηση', en: '### AI · explanation' }, { who: 'ai', kind: 'explain' }],
  [{ el: '### AI · ψάξιμο', en: '### AI · search' }, { who: 'ai', kind: 'search' }],
  [{ el: '### AI · έλεγχος', en: '### AI · check' }, { who: 'ai', kind: 'check' }],
  [{ el: '### AI · εξήγηση από τα δεδομένα', en: '### AI · explanation from the data' }, { who: 'ai', kind: 'explain', checked: true }],
  [{ el: '### AI · απάντηση από τα δεδομένα', en: '### AI · answer from the data' }, { who: 'ai', kind: 'answer', checked: true }],
  [{ el: '### AI', en: '### AI' }, { who: 'ai', kind: 'answer' }],
]

const headOf = (t: Turn, ui: Ui): string =>
  TURN_HEADS.find(([, k]) => k.who === t.who && (t.who === 'user' || (k.kind === t.kind && k.checked === t.checked)))?.[0][ui] ?? '### AI'

const kindOf = (line: string): Pick<Turn, 'who' | 'kind' | 'checked'> | undefined => TURN_HEADS.find(([h]) => h.el === line || h.en === line)?.[1]

/** The message for the file: a line that is the same as a title gets a space at its end, so that it is not read as one. */
const textFor = (text: string): string => text.replace(/^###.*$/gm, line => (kindOf(line) === undefined ? line : `${line} `))

const pad = (n: number): string => String(n).padStart(2, '0')

/** Local date `YYYY-MM-DD` and time `HH:MM` from milliseconds. */
export const dateTime = (ms: number): { date: string; time: string } => {
  const d = new Date(ms)

  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  }
}

/** `$HOME/.claude/drilldown/<name of the project's folder>` */
export async function projectDir($: EngineInterface): Promise<string> {
  const home = await $.env.get('HOME')
  if (home === undefined || home === '') {
    throw new Error('HOME not found')
  }
  const root = (await $.session.root()).replace(/\/+$/, '')

  return `${home}/.claude/drilldown/${root.slice(root.lastIndexOf('/') + 1)}`
}

/** Adds one version to the folder's `outline.md`. */
export async function appendVersion($: EngineInterface, folder: string, outline: Outline, sessionId: string): Promise<void> {
  const file = `${await projectDir($)}/${folder}/outline.md`
  const before = (await $.fs.exists(file)) ? await $.fs.read(file) : `# ${outline.title}\n`
  const { date, time } = dateTime(await $.clock.now())
  const entry = `\n## v${outline.version ?? 1} · ${date} ${time} · session ${sessionId}\n\n${outline.raw.trimEnd()}\n`

  await $.fs.write(file, `${before.trimEnd()}\n${entry}`)
}

/** The last version written to the folder, and from which session. */
export async function latestVersion($: EngineInterface, folder: string): Promise<{ version: number; sessionId: string } | null> {
  const file = `${await projectDir($)}/${folder}/outline.md`
  if (!(await $.fs.exists(file))) {
    return null
  }
  const last = [...(await $.fs.read(file)).matchAll(VERSION_LINE)].pop()

  return last === undefined ? null : { version: Number(last[1]), sessionId: last[2] ?? '' }
}

export const formatThread = (t: PointThread, ui: Ui = 'el'): string =>
  [
    `<!--dd:point id=${t.id} path=${t.path} flag=${t.flag}${t.sent === true ? ' sent=yes' : ''}${t.seen === undefined ? '' : ` seen=${t.seen}`}${t.conflict === undefined ? '' : ' conflict=yes'}-->`,
    `# ${t.path === '' ? '' : `${t.path} `}${t.label}`,
    t.crumb,
    '',
    t.turns.map(turn => `${headOf(turn, ui)}\n${textFor(turn.text)}`).join('\n\n'),
    '',
  ].join('\n')

export const parseThread = (text: string, file: string): PointThread => {
  const lines = text.split('\n')
  const head = POINT_HEAD.exec(lines[0] ?? '')
  if (head === null) {
    throw new Error(`${file}: not a point file`)
  }
  const [, id = '', path = '', flag = 'none', sent, seen, conflict] = head
  const turns: Turn[] = []
  let current: Turn | null = null
  for (const line of lines.slice(4)) {
    const known = kindOf(line)
    if (known !== undefined) {
      if (current !== null) {
        turns.push(current)
      }
      current = { ...known, text: '' }
    } else if (current !== null) {
      current.text = current.text === '' && line === '' ? '' : `${current.text}${current.text === '' ? '' : '\n'}${line}`
    }
  }
  if (current !== null) {
    turns.push(current)
  }

  const kept = turns.map(t => ({ ...t, text: t.text.replace(/\n+$/, '') }))
  // the reason for the ⚠ is not written in the header: it comes from the last AI message that disagrees
  const reason = [...kept]
    .reverse()
    .filter(t => t.who === 'ai')
    .map(t => agreementOf(t.text))
    .find(a => a !== null && !a.agrees)?.reason

  return {
    id,
    path,
    label: (lines[1] ?? '').replace(/^# /, '').slice(path === '' ? 0 : path.length + 1),
    crumb: lines[2] ?? '',
    file,
    turns: kept,
    flag: flag === 'draft' || flag === 'ok' ? flag : 'none',
    ...(sent === undefined ? {} : { sent: true as const }),
    ...(seen === undefined ? {} : { seen: Number(seen) }),
    ...(conflict === undefined ? {} : { conflict: reason ?? DEFAULT_REASON }),
  }
}

/** All the points of the folder, keyed by their stable name. */
export async function readThreads($: EngineInterface, folder: string): Promise<Record<string, PointThread>> {
  const dir = `${await projectDir($)}/${folder}`
  if (!(await $.fs.exists(dir))) {
    return {}
  }
  const threads: Record<string, PointThread> = {}
  for (const entry of await $.fs.list(dir)) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.md') || entry.name === 'outline.md') {
      continue
    }
    try {
      const t = parseThread(await $.fs.read(`${dir}/${entry.name}`), entry.name)
      threads[t.id] = t
    } catch {
      // a file that cannot be read does not stop the rest
    }
  }

  return threads
}

/** Writes the point's file and returns its full path. */
export async function writeThread($: EngineInterface, folder: string, t: PointThread): Promise<string> {
  const path = `${await projectDir($)}/${folder}/${t.file === '' ? pointFile(t.path, t.id) : t.file}`
  await $.fs.write(path, formatThread(t, (await read($, langState)).ui))

  return path
}

/** Copies all the files of one folder into another (fork rule). */
export async function copyFolder($: EngineInterface, from: string, to: string): Promise<void> {
  const base = await projectDir($)
  for (const entry of await $.fs.list(`${base}/${from}`)) {
    if (entry.kind === 'file') {
      await $.fs.write(`${base}/${to}/${entry.name}`, await $.fs.read(`${base}/${from}/${entry.name}`))
    }
  }
}

/**
 * The points from disk, except those that memory has with more messages (a write that has not
 * finished yet). Whatever exists only in memory stays out: it may belong to another folder (fork).
 */
export const mergeThreads = (disk: Record<string, PointThread>, memory: Record<string, PointThread>): Record<string, PointThread> =>
  Object.fromEntries(
    Object.entries(disk).map(([id, t]) => {
      const held = memory[id]

      return [id, held !== undefined && held.turns.length > t.turns.length ? held : t]
    }),
  )
