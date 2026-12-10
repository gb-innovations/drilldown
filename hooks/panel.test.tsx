import { expect, mock, test } from 'claude-code/testing'
import type { AgentInfo, On } from 'claude-code'

import type { PointThread } from '../types'
import { marksFor, markText } from './marks'
import { formatThread, parseThread } from './storage'
import { agents, assistant, HOME, language, memoryFs, NOW, PROJECT, registered, user } from './testkit'

const FOLDER = '2026-11-29-kanei-syggrafeas-34'
const FILE = `${PROJECT}/${FOLDER}/3.1-pou-vrisketai.md`

const RAW = [
  `<!--dd:outline folder=${FOLDER} v=1-->`,
  '**Τι κάνει ο συγγραφέας (~34′)**',
  '',
  '1. Διαβάζει τις οδηγίες (~1′) <!--dd:odigies-->',
  '3. Μετρά κάθε στοιχείο (~21,5′) <!--dd:metra-->',
  '   - πού βρίσκεται και πόσο μεγάλο είναι <!--dd:pou-vrisketai-->',
].join('\n')

const THREAD: PointThread = {
  id: 'pou-vrisketai',
  path: '3.1',
  label: 'πού βρίσκεται και πόσο μεγάλο είναι',
  crumb: 'Μετρά κάθε στοιχείο (~21,5′) › πού βρίσκεται και πόσο μεγάλο είναι',
  file: '3.1-pou-vrisketai.md',
  turns: [{ who: 'ai', kind: 'explain', text: 'Μετρά τη θέση σε κάθε frame.' }],
  flag: 'none',
}

const USAGE = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

type Counts = { forks: string[]; opened: string[]; columns: (number | undefined)[]; disk: Map<string, string> }

const setup = (on: On, files: Record<string, string> = {}, lang = 'Greek'): Counts => {
  language(on, () => lang)
  const counts: Counts = { forks: [], opened: [], columns: [], disk: new Map() }
  mock.env(on, { HOME })
  on('session.root', () => ({ value: '/work/my-project' }))
  on('session.id', () => ({ value: 'sess-me' }))
  on('session.messages', () => ({ value: [user('α'), assistant(RAW)] }))
  on('session.info', () => ({ value: { transcriptPath: `${HOME}/.claude/projects/x/sess-me.jsonl` } }))
  on('command.register', () => ({ value: { command: 'drill' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.open', (_, e) => {
    counts.opened.push(e.id)
    counts.columns.push(e.columns)

    return { value: { isPlaced: true } }
  })
  counts.disk = memoryFs(on, { [`${PROJECT}/${FOLDER}/outline.md`]: '# Τι κάνει ο συγγραφέας\n', ...files })

  return counts
}

const answer = (counts: Counts, text: string) => (_: unknown, e: { prompt: unknown }) => {
  counts.forks.push(String(e.prompt))

  return { value: { isAnswered: true as const, text, usage: USAGE } }
}

const outline = { plugin: 'drilldown', surface: 'terminal' as const, component: 'AssistantMessage' as const, props: { text: RAW, isFirstOfReply: true } }

const pane = {
  plugin: 'drilldown',
  surface: 'terminal' as const,
  component: 'Pane' as const,
  requestId: 'drilldown',
  props: { title: 'Λεπτομέρειες', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

const start = { cwd: '/', surface: 'terminal' as const, isInteractive: true }

test('σημείο με αρχείο ανοίγει χωρίς κλήση στο AI', async ($, on) => {
  mock.clock(on, { now: NOW })
  const counts = setup(on, { [FILE]: formatThread(THREAD) })
  on('model.fork', answer(counts, 'δεν έπρεπε'))
  await $.session.start(start)

  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(counts.opened).toEqual(['drilldown'])
  expect(counts.forks.length).toBe(0)
})

test('«Εντάξει» βγάζει το ⚑ και κρατά τη συζήτηση', async ($, on) => {
  mock.clock(on, { now: NOW })
  const draft: PointThread = { ...THREAD, flag: 'draft', turns: [...THREAD.turns, { who: 'user', text: 'γιατί;' }, { who: 'ai', kind: 'answer', text: 'γιατί έτσι' }] }
  const counts = setup(on, { [FILE]: formatThread(draft) })
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).press({ key: 'ok' })
  const t = parseThread(counts.disk.get(FILE) ?? '', THREAD.file)

  expect(t.flag).toBe('ok')
  expect(t.turns).toEqual(draft.turns)
})

test('τίποτα από το πάνελ δεν μπαίνει στη συζήτηση', async ($, on) => {
  mock.clock(on, { now: NOW })
  const session = mock.session(on)
  setup(on)
  const { spawns, reportOf } = agents(on)
  await $.session.start(start)

  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  await $.agent.report(reportOf(0, 'Εξήγηση.'))
  await (await $.ui.mount(pane)).input({ key: 'q', text: 'και;' })
  await $.agent.report(reportOf(1, 'Απάντηση.'))

  expect(spawns.length).toBe(2)
  expect(session.appended()).toEqual([])
})

test('ερώτηση μετά από αποτυχημένη εξήγηση δεν χάνεται', async ($, on) => {
  mock.clock(on, { now: NOW })
  const counts = setup(on)
  const { spawns, reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  await $.agent.report(reportOf(0, '', 'stopped'))

  await (await $.ui.mount(pane)).input({ key: 'q', text: 'τι μετρά;' })
  await $.agent.report(reportOf(1, 'Απάντηση.\nΣΥΜΦΩΝΙΑ: ναι'))
  const t = parseThread(counts.disk.get(FILE) ?? '', THREAD.file)

  expect(spawns[1]?.description.startsWith('drilldown: απάντηση για')).toBe(true)
  expect(t.turns.map(turn => turn.who)).toEqual(['user', 'ai'])
  expect(t.turns[0]?.text).toBe('τι μετρά;')
})

test('«Εντάξει» όσο περιμένει απάντηση δεν χάνεται', async ($, on) => {
  mock.clock(on, { now: NOW })
  const counts = setup(on, { [FILE]: formatThread(THREAD) })
  const { reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  await panel.input({ key: 'q', text: 'γιατί;' })
  await panel.press({ key: 'ok' })
  await $.agent.report(reportOf(0, 'Αργή απάντηση.\nΣΥΜΦΩΝΙΑ: ναι'))
  const t = parseThread(counts.disk.get(FILE) ?? '', THREAD.file)

  expect(t.flag).toBe('ok')
  expect(t.turns.map(turn => turn.text)).toEqual(['Μετρά τη θέση σε κάθε frame.', 'γιατί;', 'Αργή απάντηση.\nΣΥΜΦΩΝΙΑ: ναι'])
})

test('το πάνελ ανοίγει όσο πιο φαρδύ γίνεται και το AI γράφει χωρίς πίνακες', async ($, on) => {
  mock.clock(on, { now: NOW })
  const counts = setup(on, { [FILE]: formatThread(THREAD) })
  const { spawns } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).input({ key: 'q', text: 'γιατί;' })

  expect(counts.columns[0]).toBeGreaterThanOrEqual(120)
  expect(spawns[0]?.prompt).toContain('χωρίς πίνακες')
})

const WIDE_TABLE = [
  'Οι χρόνοι ανά run:',
  '',
  '| Run | Συγγραφέας | Φάση | Μοντέλο / εργαλεία | Γύροι μοντέλου | Tokens που έγραψε (σκέψη) |',
  '|---|---|---|---|---|---|',
  '| 985 | 37,9′ | 71,0′ | 27,4 / 10,5 | 115 | 149.865 (61.098) |',
  '| 989 | 43,5′ | 79,2′ | 36,0 / 7,5 | 142 | 198.961 (91.854) |',
].join('\n')

const DIAGRAM_LINE = '┌────────────┐   ┌────────────┐   ┌────────────┐   ┌────────────┐   ┌────────┐'
const withAnswer = (text: string): PointThread => ({ ...THREAD, turns: [...THREAD.turns, { who: 'user', text: 'δείξε' }, { who: 'ai', kind: 'answer', text }] })
const paneOf = (bodyColumns: number) => ({ ...pane, props: { ...pane.props, bodyColumns } })

test('πίνακας πιο φαρδύς από το πάνελ γίνεται κάρτες', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on, { [FILE]: formatThread(withAnswer(WIDE_TABLE)) })
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  const panel = await $.ui.mount(paneOf(40))
  await panel.press({ key: 'label-2' })

  expect(await panel.find({ type: 'Text', text: /Run 985/ })).toBeDefined()
  expect(await panel.find({ type: 'Text', text: /Tokens που έγραψε \(σκέψη\): 149\.865 \(61\.098\)/ })).toBeDefined()
  expect((await panel.findAll({ type: 'Markdown' })).some(m => m.text.includes('| Run'))).toBe(false)
})

test('πίνακας που χωρά μένει πίνακας', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on, { [FILE]: formatThread(withAnswer(WIDE_TABLE)) })
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  const panel = await $.ui.mount(paneOf(200))
  await panel.press({ key: 'label-2' })

  expect((await panel.findAll({ type: 'Markdown' })).some(m => m.text.includes('| Run'))).toBe(true)
})

test('διάγραμμα πιο φαρδύ από το πάνελ δεν αναδιπλώνεται', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on, { [FILE]: formatThread(withAnswer(`Η ροή:\n\n\`\`\`\n${DIAGRAM_LINE}\n\`\`\``)) })
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  const panel = await $.ui.mount(paneOf(40))
  await panel.press({ key: 'label-2' })

  expect((await panel.find({ type: 'Text', text: DIAGRAM_LINE }))?.text).toBe(DIAGRAM_LINE)
  expect(await panel.find({ type: 'Text', text: /ολόκληρο στο αρχείο/ })).toBeDefined()
})

test('το AI μαθαίνει το πλάτος του πάνελ', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on, { [FILE]: formatThread(THREAD) })
  const { spawns } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(paneOf(52))).input({ key: 'q', text: 'γιατί;' })

  expect(spawns[0]?.prompt).toContain('52 χαρακτήρες')
})

type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
const asNode = (n: unknown): Node => (typeof n === 'object' && n !== null ? (n as Node) : {})
const holds = (n: unknown, key: string): boolean =>
  (asNode(n).type === 'Button' && asNode(n).props?.key === key) || (asNode(n).children ?? []).some(c => holds(c, key))
/** Το Box γραμμής του κουμπιού `key` (οι γραμμές, και μόνο αυτές, έχουν `paddingLeft`). */
const rowOf = (n: unknown, key: string): Node | undefined => {
  const node = asNode(n)
  const kids = node.children ?? []
  if (node.type === 'Box' && node.props?.paddingLeft !== undefined && holds(node, key)) {
    return node
  }
  for (const c of kids) {
    const found = rowOf(c, key)
    if (found !== undefined) {
      return found
    }
  }

  return undefined
}

test('το ανοιχτό σημείο μένει φωτισμένο όσο είναι ανοιχτό το πάνελ', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on, { [FILE]: formatThread(THREAD) })
  await $.session.start(start)
  const ui = await $.ui.mount(outline)

  await ui.press({ key: 'pou-vrisketai' })

  expect(rowOf(await ui.drawn(), 'pou-vrisketai')?.props?.backgroundColor).toBe('subtle')
  expect(rowOf(await ui.drawn(), 'metra')?.props?.backgroundColor).toBeUndefined()
})

test('όταν κλείνει το πάνελ, το φόντο φεύγει', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on, { [FILE]: formatThread(THREAD) })
  await $.session.start(start)
  const ui = await $.ui.mount(outline)

  // το kit δεν μπορεί να πατήσει το Χ του Claude Code· το «Κλείσε» περνά από το ίδιο hook ui.close
  await ui.press({ key: 'pou-vrisketai' })
  expect(rowOf(await ui.drawn(), 'pou-vrisketai')?.props?.backgroundColor).toBe('subtle')
  await (await $.ui.mount(pane)).press({ key: 'close' })
  expect(rowOf(await ui.drawn(), 'pou-vrisketai')?.props?.backgroundColor).toBeUndefined()
})

test('κάθε μήνυμα του πάνελ έχει από πάνω τι είναι', async ($, on) => {
  mock.clock(on, { now: NOW })
  const turns: PointThread['turns'] = [
    { who: 'ai', kind: 'explain', text: 'Μετρά τη θέση σε κάθε frame.' },
    { who: 'ai', kind: 'search', text: '### 1. Αρχεία\n\nanalyze.py' },
    { who: 'user', text: 'γιατί;' },
    { who: 'ai', kind: 'answer', text: 'Επειδή αλλάζει.' },
  ]
  setup(on, { [FILE]: formatThread({ ...THREAD, turns }) })
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  const labels = (await (await $.ui.mount(pane)).findAll({ type: 'Button', text: /^▸ / })).map(t => t.text)

  expect(labels).toEqual(['▸ Εξήγηση: Μετρά τη θέση σε κάθε frame.', '▸ Ψάξιμο στα δεδομένα: analyze.py', '▸ Εσύ: γιατί;'])
})

test('όσο ελέγχει, οι τελείες του «Ψάχνω και ελέγχω» κινούνται', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  const panel = await $.ui.mount(pane)
  const first = (await panel.find({ type: 'Text', text: /^Ψάχνω και ελέγχω/, in: 'dots-work' }))?.text
  await panel.advance(400)
  const next = (await panel.find({ type: 'Text', text: /^Ψάχνω και ελέγχω/, in: 'dots-work' }))?.text

  expect(first?.trimEnd()).toBe('Ψάχνω και ελέγχω')
  expect(next?.trimEnd()).toBe('Ψάχνω και ελέγχω.')
})

const textOf = (n: unknown): string => (typeof n === 'string' ? n : (asNode(n).children ?? []).map(textOf).join(''))

test('το πάνελ ξεκινά με κίτρινο κουτί « DRILLDOWN » και «λεπτομέρειες για αυτό το σημείο», πάνω από τη διαδρομή· και σε όλο το παράθυρο', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on, { [FILE]: formatThread(THREAD) })
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  for (const placement of ['dock', 'full'] as const) {
    const ui = await $.ui.mount({ ...pane, props: { ...pane.props, placement } })
    const column = asNode(asNode(await ui.drawn()).children?.[0])

    expect(textOf(column.children?.[0])).toBe(' DRILLDOWN  λεπτομέρειες για αυτό το σημείο')
    expect(textOf(column.children?.[1])).toBe('Μετρά κάθε στοιχείο (~21,5′) ›')
    const badge = await ui.find({ type: 'Text', text: /^ DRILLDOWN $/ })
    expect(badge?.props.bold).toBe(true)
    expect(badge?.props.backgroundColor).toBe('warning')
    expect(badge?.props.color).toBe('inverseText')
    expect((await ui.find({ type: 'Text', text: /^ λεπτομέρειες για αυτό το σημείο$/ }))?.props.dimColor).toBe(true)
    await ui.unmount()
  }
})

test('χωρίς ανοιχτό σημείο το πάνελ ξεκινά μόνο με το κουτί « DRILLDOWN »', async ($, on) => {
  setup(on)
  await $.session.start(start)
  const ui = await $.ui.mount(pane)

  expect(textOf(asNode(await ui.drawn()).children?.[0])).toBe(' DRILLDOWN ')
  expect(await ui.find({ type: 'Text', text: 'Πάτησε ένα σημείο του outline.' })).toBeDefined()
})

test('το κουτί του πάνελ στα αγγλικά: « DRILLDOWN » και «details on this point»', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on, { [FILE]: formatThread(THREAD) }, 'English')
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const ui = await $.ui.mount(pane)

  expect(textOf(asNode(asNode(await ui.drawn()).children?.[0]).children?.[0])).toBe(' DRILLDOWN  details on this point')
})
