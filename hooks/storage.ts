// Ο φάκελος μιας συζήτησης στον δίσκο: outline.md με όλες τις εκδόσεις, και ένα αρχείο ανά σημείο.
import type { EngineInterface } from 'claude-code'

import type { Outline, PointThread, Turn } from '../types'
import { agreementOf, DEFAULT_REASON } from './agreement'
import { pointFile } from './names'

const POINT_HEAD = /^<!--dd:point id=(\S+) path=(\S*) flag=(none|draft|ok)( sent=yes)?(?: seen=(\d+))?( conflict=yes)?-->$/
const VERSION_LINE = /^## v(\d+) · .* · session (\S+)$/gm

const TURN_HEADS: readonly [string, Pick<Turn, 'who' | 'kind' | 'checked'>][] = [
  ['### Εσύ', { who: 'user' }],
  ['### AI · εξήγηση', { who: 'ai', kind: 'explain' }],
  ['### AI · ψάξιμο', { who: 'ai', kind: 'search' }],
  ['### AI · έλεγχος', { who: 'ai', kind: 'check' }],
  ['### AI · εξήγηση από τα δεδομένα', { who: 'ai', kind: 'explain', checked: true }],
  ['### AI · απάντηση από τα δεδομένα', { who: 'ai', kind: 'answer', checked: true }],
  ['### AI', { who: 'ai', kind: 'answer' }],
]

const headOf = (t: Turn): string =>
  t.who === 'user'
    ? '### Εσύ'
    : t.checked === true
      ? t.kind === 'explain'
        ? '### AI · εξήγηση από τα δεδομένα'
        : '### AI · απάντηση από τα δεδομένα'
      : t.kind === 'explain'
      ? '### AI · εξήγηση'
      : t.kind === 'search'
        ? '### AI · ψάξιμο'
        : t.kind === 'check'
          ? '### AI · έλεγχος'
          : '### AI'

const pad = (n: number): string => String(n).padStart(2, '0')

/** Τοπική ημερομηνία `YYYY-MM-DD` και ώρα `HH:MM` από χιλιοστά. */
export const dateTime = (ms: number): { date: string; time: string } => {
  const d = new Date(ms)

  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  }
}

/** `$HOME/.claude/drilldown/<όνομα του φακέλου του project>` */
export async function projectDir($: EngineInterface): Promise<string> {
  const home = await $.env.get('HOME')
  if (home === undefined || home === '') {
    throw new Error('δεν βρέθηκε το HOME')
  }
  const root = (await $.session.root()).replace(/\/+$/, '')

  return `${home}/.claude/drilldown/${root.slice(root.lastIndexOf('/') + 1)}`
}

/** Προσθέτει μία έκδοση στο `outline.md` του φακέλου. */
export async function appendVersion($: EngineInterface, folder: string, outline: Outline, sessionId: string): Promise<void> {
  const file = `${await projectDir($)}/${folder}/outline.md`
  const before = (await $.fs.exists(file)) ? await $.fs.read(file) : `# ${outline.title}\n`
  const { date, time } = dateTime(await $.clock.now())
  const entry = `\n## v${outline.version ?? 1} · ${date} ${time} · session ${sessionId}\n\n${outline.raw.trimEnd()}\n`

  await $.fs.write(file, `${before.trimEnd()}\n${entry}`)
}

/** Η τελευταία έκδοση που γράφτηκε στον φάκελο, και από ποιο session. */
export async function latestVersion($: EngineInterface, folder: string): Promise<{ version: number; sessionId: string } | null> {
  const file = `${await projectDir($)}/${folder}/outline.md`
  if (!(await $.fs.exists(file))) {
    return null
  }
  const last = [...(await $.fs.read(file)).matchAll(VERSION_LINE)].pop()

  return last === undefined ? null : { version: Number(last[1]), sessionId: last[2] ?? '' }
}

export const formatThread = (t: PointThread): string =>
  [
    `<!--dd:point id=${t.id} path=${t.path} flag=${t.flag}${t.sent === true ? ' sent=yes' : ''}${t.seen === undefined ? '' : ` seen=${t.seen}`}${t.conflict === undefined ? '' : ' conflict=yes'}-->`,
    `# ${t.path === '' ? '' : `${t.path} `}${t.label}`,
    t.crumb,
    '',
    t.turns.map(turn => `${headOf(turn)}\n${turn.text}`).join('\n\n'),
    '',
  ].join('\n')

export const parseThread = (text: string, file: string): PointThread => {
  const lines = text.split('\n')
  const head = POINT_HEAD.exec(lines[0] ?? '')
  if (head === null) {
    throw new Error(`${file}: δεν είναι αρχείο σημείου`)
  }
  const [, id = '', path = '', flag = 'none', sent, seen, conflict] = head
  const turns: Turn[] = []
  let current: Turn | null = null
  for (const line of lines.slice(4)) {
    const known = TURN_HEADS.find(([h]) => h === line)
    if (known !== undefined) {
      if (current !== null) {
        turns.push(current)
      }
      current = { ...known[1], text: '' }
    } else if (current !== null) {
      current.text = current.text === '' && line === '' ? '' : `${current.text}${current.text === '' ? '' : '\n'}${line}`
    }
  }
  if (current !== null) {
    turns.push(current)
  }

  const kept = turns.map(t => ({ ...t, text: t.text.replace(/\n+$/, '') }))
  // ο λόγος του ⚠ δεν γράφεται στην κεφαλή: βγαίνει από το τελευταίο μήνυμα του AI που διαφωνεί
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

/** Όλα τα σημεία του φακέλου, με κλειδί το σταθερό τους όνομα. */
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
      // ένα αρχείο που δεν διαβάζεται δεν σταματά τα υπόλοιπα
    }
  }

  return threads
}

/** Γράφει το αρχείο του σημείου και επιστρέφει την πλήρη διαδρομή του. */
export async function writeThread($: EngineInterface, folder: string, t: PointThread): Promise<string> {
  const path = `${await projectDir($)}/${folder}/${t.file === '' ? pointFile(t.path, t.id) : t.file}`
  await $.fs.write(path, formatThread(t))

  return path
}

/** Αντιγράφει όλα τα αρχεία ενός φακέλου σε άλλον (κανόνας fork). */
export async function copyFolder($: EngineInterface, from: string, to: string): Promise<void> {
  const base = await projectDir($)
  for (const entry of await $.fs.list(`${base}/${from}`)) {
    if (entry.kind === 'file') {
      await $.fs.write(`${base}/${to}/${entry.name}`, await $.fs.read(`${base}/${from}/${entry.name}`))
    }
  }
}

/**
 * Τα σημεία από τον δίσκο, εκτός από όσα η μνήμη έχει με περισσότερα μηνύματα (μια εγγραφή που δεν έχει
 * τελειώσει ακόμα). Ό,τι υπάρχει μόνο στη μνήμη μένει έξω: μπορεί να είναι άλλου φακέλου (fork).
 */
export const mergeThreads = (disk: Record<string, PointThread>, memory: Record<string, PointThread>): Record<string, PointThread> =>
  Object.fromEntries(
    Object.entries(disk).map(([id, t]) => {
      const held = memory[id]

      return [id, held !== undefined && held.turns.length > t.turns.length ? held : t]
    }),
  )
