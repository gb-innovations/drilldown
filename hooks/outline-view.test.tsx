import { expect, mock, test } from 'claude-code/testing'
import type { On, RenderViewport, SessionMessage } from 'claude-code'

import type { PointThread } from '../types'
import { formatThread } from './storage'
import { assistant, HOME, language, memoryFs, NOW, PROJECT, user } from './testkit'

const FOLDER = '2026-11-29-kanei-syggrafeas-34'

// Το παράδειγμα του §7.1, αποθηκευμένο από το mod.
const RAW = [
  `<!--dd:outline folder=${FOLDER} v=1-->`,
  '**Τι κάνει ο συγγραφέας (~34′)**',
  '',
  '1. Διαβάζει τις οδηγίες (~1′) <!--dd:odigies-->',
  '3. Μετρά κάθε στοιχείο (~21,5′) <!--dd:metra-->',
  '   - πού βρίσκεται και πόσο μεγάλο είναι <!--dd:pou-vrisketai-->',
  '   - μέτρηση θολώματος <!--dd:tholoma new-->',
  '',
  'Χρόνος από άλλη ματιά: 8′ εργαλεία, 26′ μοντέλο <!--dd:xronos-->',
  '',
  '**Ανοιχτά ερωτήματα**',
  '- Αξίζει να μετριέται η θέση μία φορά ανά σκηνή; <!--dd:thesi-->',
].join('\n')

const message = (text: string, viewport?: RenderViewport) => ({
  plugin: 'drilldown',
  surface: 'terminal' as const,
  component: 'AssistantMessage' as const,
  props: { text, isFirstOfReply: true },
  ...(viewport === undefined ? {} : { viewport }),
})

const setup = (on: On, messages: SessionMessage[], files: Record<string, string> = {}, lang = 'Greek'): void => {
  language(on, () => lang)
  mock.env(on, { HOME })
  mock.clock(on, { now: NOW })
  on('session.root', () => ({ value: '/work/my-project' }))
  on('session.id', () => ({ value: 'sess-me' }))
  on('session.messages', () => ({ value: messages }))
  on('command.register', () => ({ value: { command: 'drill' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  memoryFs(on, files)
}

type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

const asNode = (n: unknown): Node => (typeof n === 'object' && n !== null ? (n as Node) : {})

const isButton = (n: unknown, key: string): boolean => asNode(n).type === 'Button' && asNode(n).props?.key === key

const holds = (n: unknown, key: string): boolean => isButton(n, key) || (asNode(n).children ?? []).some(c => holds(c, key))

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

const words = (n: unknown): string =>
  typeof n === 'string' ? n : (asNode(n).children ?? []).map(words).join('')

test('το outline ζωγραφίζεται με ένα κουμπί ανά σημείο', async $ => {
  const ui = await $.ui.mount(message(RAW))
  const buttons = await ui.findAll({ type: 'Button' })

  expect(buttons.map(b => b.key)).toEqual(['odigies', 'metra', 'pou-vrisketai', 'tholoma', 'xronos', 'thesi'])
  expect(buttons.some(b => b.text.includes('Ανοιχτά ερωτήματα') || b.text.includes('Τι κάνει'))).toBe(false)
  // το πρόθεμα είναι έξω από το κουμπί, αδελφό του στο ίδιο Box γραμμής
  expect(words(rowOf(await ui.drawn(), 'odigies')?.children?.[0])).toBe('1. ')
  expect((await ui.find({ type: 'Button', key: 'odigies' }))?.text).not.toContain('1.')
  expect(words(rowOf(await ui.drawn(), 'pou-vrisketai')?.children?.[0])).toBe('- ')
  await ui.unmount()
})

test('το πρόθεμα δεν στενεύει όταν το κείμενο δίπλα του είναι μεγάλο', async $ => {
  const ui = await $.ui.mount(message(RAW))

  for (const key of ['odigies', 'pou-vrisketai']) {
    const prefix = asNode(rowOf(await ui.drawn(), key)?.children?.[0])
    expect(prefix.type).toBe('Box')
    expect(prefix.props?.flexShrink).toBe(0)
  }
  await ui.unmount()
})

test('το κείμενο του σημείου στενεύει δίπλα στο πρόθεμα, για να μη βγαίνει έξω από το πλάτος', async $ => {
  const ui = await $.ui.mount(message(RAW))

  for (const key of ['odigies', 'pou-vrisketai']) {
    const body = asNode(rowOf(await ui.drawn(), key)?.children?.[1])
    expect(body.type).toBe('Box')
    expect(body.props?.flexDirection).toBe('column')
    expect(body.props?.flexGrow).toBe(1)
    expect(body.props?.flexShrink).toBe(1)
    expect(isButton(body.children?.[0], key)).toBe(true)
  }
  await ui.unmount()
})

test('το outline πιάνει το πολύ 110 στήλες κειμένου στο τερματικό', async $ => {
  const wide = await $.ui.mount(message(RAW, { columns: 200, rows: 50 }))
  expect(asNode(await wide.drawn()).props?.width).toBe(112)
  await wide.unmount()
  const narrow = await $.ui.mount(message(RAW, { columns: 80, rows: 50 }))
  expect(asNode(await narrow.drawn()).props?.width).toBe(80)
  await narrow.unmount()
})

test('τα αριθμημένα σημεία του πρώτου επιπέδου (τίτλοι ενοτήτων) είναι έντονα· τα υποσημεία και οι μεγάλες προτάσεις όχι', async $ => {
  const long = `4. ${'Μια μεγάλη πρόταση που δεν είναι τίτλος ενότητας αλλά ολόκληρη παράγραφος. '.repeat(2).trim()} <!--dd:megali-->`
  const ui = await $.ui.mount(message(RAW.replace('<!--dd:xronos-->', `<!--dd:xronos-->\n${long}`)))

  expect((await ui.find({ type: 'Text', text: 'Διαβάζει τις οδηγίες (~1′)' }))?.props.bold).toBe(true)
  expect(asNode(asNode(rowOf(await ui.drawn(), 'odigies')?.children?.[0]).children?.[0]).props?.bold).toBe(true)
  expect((await ui.find({ type: 'Text', text: 'πού βρίσκεται και πόσο μεγάλο είναι' }))?.props.bold).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^Μια μεγάλη πρόταση/ }))?.props.bold).toBeUndefined()
  await ui.unmount()
})

test('η γραμμή «αφαιρέθηκε: τίποτα.» δεν φαίνεται, ούτε το κενό πριν από αυτήν', async $ => {
  for (const line of ['αφαιρέθηκε: τίποτα.', 'removed: nothing', '- Αφαιρέθηκε: τίποτα']) {
    const ui = await $.ui.mount(message(`${RAW}\n\n${line}`))
    expect(await ui.find({ type: 'Text', text: /αφαιρέθηκε|removed/i })).toBeUndefined()
    const column = asNode(asNode(await ui.drawn()).children?.[1])
    expect(words(column.children?.at(-1)).trim()).not.toBe('')
    await ui.unmount()
  }
})

test('τα σημάδια φαίνονται δίπλα στο σημείο', async ($, on) => {
  const thread: PointThread = {
    id: 'pou-vrisketai',
    path: '3.1',
    label: 'πού βρίσκεται και πόσο μεγάλο είναι',
    crumb: 'Μετρά κάθε στοιχείο (~21,5′)',
    file: '3.1-pou-vrisketai.md',
    turns: [
      { who: 'ai', kind: 'explain', text: 'Μετρά σε κάθε frame.' },
      { who: 'user', text: 'θέλω να μετριέται μία φορά ανά σκηνή και όχι σε κάθε frame' },
      { who: 'ai', kind: 'answer', text: 'Γίνεται.' },
    ],
    flag: 'draft',
  }
  setup(on, [user('α'), assistant(RAW)], {
    [`${PROJECT}/${FOLDER}/outline.md`]: '# Τι κάνει ο συγγραφέας\n',
    [`${PROJECT}/${FOLDER}/3.1-pou-vrisketai.md`]: formatThread(thread),
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(message(RAW))

  expect((await ui.find({ type: 'Button', key: 'pou-vrisketai' }))?.text).toContain('◆3  ⚑ «θέλω να μετριέται μία φορά ανά σκηνή και…»')
  expect((await ui.find({ type: 'Text', text: '◆3' }))?.props.color).toBe('warning')
  expect((await ui.find({ type: 'Text', text: /⚑ «θέλω/ }))?.props.dimColor).toBe(true)
  expect((await ui.find({ type: 'Button', key: 'metra' }))?.text).not.toContain('◆')
  await ui.unmount()
})

test('νέο σημείο δείχνει «νέο»', async $ => {
  const ui = await $.ui.mount(message(RAW))

  expect((await ui.find({ type: 'Button', key: 'tholoma' }))?.text).toContain('μέτρηση θολώματος  · νέο')
  expect((await ui.find({ type: 'Button', key: 'metra' }))?.text).not.toContain('νέο')
  await ui.unmount()
})

test('απάντηση που δεν είναι outline μένει όπως είναι', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  const ui = await $.ui.mount(message('Μια απλή απάντηση.'))

  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

const HEADER_EL = ' OUTLINE  της συζήτησης · κλικ σε σημείο για drilldown'

test('πάνω από το outline: κίτρινο κουτί « OUTLINE » και «της συζήτησης · κλικ σε σημείο για drilldown»', async ($, on) => {
  setup(on, [])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(message(RAW))
  const root = asNode(await ui.drawn())

  // πρώτη γραμμή της στήλης, δίπλα στο «⏺ »· ο τίτλος του μοντέλου από κάτω
  expect(words(root.children?.[0])).toBe('⏺ ')
  expect(words(asNode(root.children?.[1]).children?.[0])).toBe(HEADER_EL)
  expect(words(asNode(root.children?.[1]).children?.[1])).toBe('Τι κάνει ο συγγραφέας (~34′)')
  const badge = await ui.find({ type: 'Text', text: /^ OUTLINE $/ })
  expect(badge?.props.bold).toBe(true)
  expect(badge?.props.backgroundColor).toBe('warning')
  expect(badge?.props.color).toBe('inverseText')
  expect((await ui.find({ type: 'Text', text: /^ της συζήτησης · κλικ σε σημείο για drilldown$/ }))?.props.dimColor).toBe(true)
  await ui.unmount()
})

test('πάνω από το outline στα αγγλικά: « OUTLINE » και «of this conversation · click any point to drill down»', async ($, on) => {
  setup(on, [], {}, 'English')
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(message(RAW))

  expect(words(asNode(asNode(await ui.drawn()).children?.[1]).children?.[0])).toBe(' OUTLINE  of this conversation · click any point to drill down')
  await ui.unmount()
})

test('το ξανατύπωμα του /outline έχει κι αυτό το κουτί OUTLINE, χωρίς «⏺ »', async $ => {
  const ui = await $.ui.mount({
    plugin: 'drilldown',
    surface: 'terminal',
    component: 'CommandOutput',
    props: { command: 'drilldown:outline', args: '', text: `drilldown: ${RAW}`, isErrored: false },
  })

  expect(words(asNode(asNode(await ui.drawn()).children?.[1]).children?.[0])).toBe(HEADER_EL)
  expect(words(asNode(await ui.drawn()).children?.[0])).toBe('')
  await ui.unmount()
})

test('σε μη-fullscreen ζωγραφίζει το engine χωρίς σχόλια', async ($, on) => {
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>{e.props.text}</Text>
  })

  const ui = await $.ui.mount(message(RAW, { columns: 80, rows: 24, isFullscreen: false }))
  const shown = (await ui.find({ type: 'Text' }))?.text ?? ''

  expect(shown).not.toContain('<!--')
  expect(shown).toContain('μέτρηση θολώματος')
  // το OUTLINE χωρίς «κλικ…»: εδώ τα σημεία δεν πατιούνται (και το markdown δεν έχει φόντο)
  expect(shown.startsWith('**OUTLINE** της συζήτησης\n\n')).toBe(true)
  expect(shown).not.toContain('κλικ')
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

const runOutline = { command: 'drilldown:outline', args: '', origin: { kind: 'composer' as const }, presentation: { isFullscreen: true, columns: 120 } }

test('/outline χωρίς κάτι νέο ξανατυπώνει χωρίς AI', async ($, on) => {
  setup(on, [user('α'), assistant(RAW)])
  on('command.run', () => ({ text: 'engine' }))

  const r = await $.command.run(runOutline)

  expect(r.text).toContain(`folder=${FOLDER}`)
  expect(r.isTextDisplayOnly).toBe(true)
})

test('/outline μετά από νέα ερώτηση αφήνει το AI να γράψει', async ($, on) => {
  setup(on, [assistant(RAW), user('Πόσο κρατούν οι κριτές;')])
  on('command.run', () => ({ text: 'engine' }))

  const r = await $.command.run(runOutline)

  expect(r.text).toBe('engine')
})

test('το ξανατύπωμα ζωγραφίζεται με ένα κουμπί ανά σημείο', async $ => {
  const ui = await $.ui.mount({
    plugin: 'drilldown',
    surface: 'terminal',
    component: 'CommandOutput',
    props: { command: 'drilldown:outline', args: '', text: RAW, isErrored: false },
  })

  expect(await ui.find({ type: 'Button', key: 'pou-vrisketai' })).toBeDefined()
  await ui.unmount()
})

test('χωρίς γραμμή σύνοψης, οι συζητήσεις παλιών σημείων φαίνονται στις «Άλλες συζητήσεις»', async ($, on) => {
  const old: PointThread = { id: 'palio-simeio', path: '2', label: 'Χρώματα', crumb: 'Χρώματα', file: '2-palio-simeio.md', turns: [{ who: 'ai', kind: 'explain', text: 'α' }], flag: 'none' }
  setup(on, [user('α'), assistant(RAW)], {
    [`${PROJECT}/${FOLDER}/outline.md`]: '# x\n',
    [`${PROJECT}/${FOLDER}/2-palio-simeio.md`]: formatThread(old),
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(message(RAW))

  expect((await ui.find({ type: 'Button', key: 'palio-simeio' }))?.text).toContain('«Χρώματα» ◆1')
  expect((await ui.find({ type: 'Text', text: '◆1' }))?.props.color).toBe('warning')
})

test('το ξανατύπωμα με το όνομα του plugin μπροστά ζωγραφίζεται με κουμπιά, χωρίς σχόλια', async $ => {
  for (const command of ['drilldown:outline', 'outline']) {
    const ui = await $.ui.mount({
      plugin: 'drilldown',
      surface: 'terminal',
      component: 'CommandOutput',
      props: { command, args: '', text: `drilldown: ${RAW}`, isErrored: false },
    })

    expect(await ui.find({ type: 'Button', key: 'pou-vrisketai' })).toBeDefined()
    expect((await ui.findAll({ type: 'Text' })).some(t => t.text.includes('<!--'))).toBe(false)
    await ui.unmount()
  }
})

test('διορθωμένο σημείο δείχνει «διορθώθηκε»', async $ => {
  const ui = await $.ui.mount(message(RAW.replace('<!--dd:metra-->', '<!--dd:metra fixed-->')))

  expect((await ui.find({ type: 'Button', key: 'metra' }))?.text).toContain('· διορθώθηκε')
  await ui.unmount()
})

const pointFile = (seen: number, turns: PointThread['turns'], sent = false) => ({
  [`${PROJECT}/${FOLDER}/3.1-pou-vrisketai.md`]: formatThread({
    id: 'pou-vrisketai',
    path: '3.1',
    label: 'πού βρίσκεται',
    crumb: '',
    file: '3.1-pou-vrisketai.md',
    turns,
    flag: 'none',
    seen,
    ...(sent ? { sent: true as const } : {}),
  }),
})

test('/outline με νέα απάντηση στο πάνελ γράφει νέα έκδοση', async ($, on) => {
  const explain = { who: 'ai' as const, kind: 'explain' as const, text: 'ε' }
  setup(on, [user('α'), assistant(RAW)], pointFile(1, [explain, { who: 'user', text: 'γιατί;' }, { who: 'ai', kind: 'answer', text: 'γιατί' }]))
  on('command.run', () => ({ text: 'engine' }))

  expect((await $.command.run(runOutline)).text).toBe('engine')
})

test('/outline με μόνο ✓ στο πάνελ ξανατυπώνει', async ($, on) => {
  setup(on, [user('α'), assistant(RAW)], pointFile(1, [{ who: 'ai', kind: 'explain', text: 'ε' }], true))
  on('command.run', () => ({ text: 'engine' }))

  expect((await $.command.run(runOutline)).isTextDisplayOnly).toBe(true)
})

test('outline στα αγγλικά: σημάδι «fixed», γραμμή «removed…» αχνή', async ($, on) => {
  setup(on, [], {}, 'English')
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(message(`${RAW.replace('<!--dd:metra-->', '<!--dd:metra fixed-->')}\n- removed: the old step`))

  expect((await ui.find({ type: 'Button', key: 'metra' }))?.text).toContain('fixed')
  expect((await ui.find({ type: 'Button', key: 'metra' }))?.text).not.toContain('διορθώθηκε')
  expect((await ui.find({ type: 'Text', text: /^removed: the old step$/ }))?.props.dimColor).toBe(true)
  await ui.unmount()
})

