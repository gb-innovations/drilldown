import { expect, mock, test } from 'claude-code/testing'
import type { On, SessionMessage } from 'claude-code'

import type { PointThread } from '../types'
import { parseOutline } from './parse'
import { panelFindings } from './prompts'
import { formatThread, parseThread } from './storage'
import { assistant, BARE, HOME, language, memoryFs, NOW, PROJECT, stored, user } from './testkit'

const FOLDER = '2026-11-29-analysi-syggrafea'

const setup = (on: On, messages: SessionMessage[] = [], files: Record<string, string> = {}): Map<string, string> => {
  language(on, () => 'Greek')
  mock.env(on, { HOME })
  mock.clock(on, { now: NOW })
  on('session.root', () => ({ value: '/work/my-project' }))
  on('session.id', () => ({ value: 'sess-me' }))
  on('session.messages', () => ({ value: messages }))

  return memoryFs(on, files)
}

const reply = (text: string) => ({
  message: { type: 'assistant' as const, role: 'assistant' as const, content: [{ type: 'text' as const, text }] },
  door: 'response' as const,
  origin: { kind: 'model' as const, model: 'test' },
  uuid: 'row-1',
})

const textOf = (r: { message?: { content: readonly { type: string; text?: unknown }[] } }): string =>
  (r.message?.content ?? []).map(b => (b.type === 'text' && typeof b.text === 'string' ? b.text : '')).join('')

const history = (version: number, session: string): string =>
  `# Ανάλυση συγγραφέα\n\n## v${version} · 2026-11-29 11:00 · session ${session}\n\n${stored(FOLDER, version)}\n`

test('το /outline δίνει στο AI τις οδηγίες και το προηγούμενο outline', async ($, on) => {
  setup(on, [user('α'), assistant(stored(FOLDER, 1))])

  const { text } = await $.skill.prompt({ skill: 'drilldown:outline', text: 'Γράψε outline αυτού που συζητάμε.', frontmatter: {} })

  expect(text).toContain('<!--dd:outline-->')
  expect(text).toContain(stored(FOLDER, 1))
})

test('η απάντηση outline αποθηκεύεται με φάκελο και έκδοση', async ($, on) => {
  const disk = setup(on)

  const kept = await $.session.append(reply(BARE))

  expect(textOf(kept)).toContain(`<!--dd:outline folder=${FOLDER} v=1-->`)
  expect(disk.get(`${PROJECT}/${FOLDER}/outline.md`)).toContain('## v1 · 2026-11-29')
  expect(disk.get(`${PROJECT}/${FOLDER}/outline.md`)).toContain('session sess-me')
})

test('δεύτερο outline στην ίδια συζήτηση κρατά τον φάκελο, v=2', async ($, on) => {
  const disk = setup(on, [assistant(stored(FOLDER, 1)), user('κι άλλο')], { [`${PROJECT}/${FOLDER}/outline.md`]: history(1, 'sess-me') })

  const kept = await $.session.append(reply(BARE))

  expect(textOf(kept)).toContain(`<!--dd:outline folder=${FOLDER} v=2-->`)
  expect(disk.get(`${PROJECT}/${FOLDER}/outline.md`)).toContain('## v1 ·')
  expect(disk.get(`${PROJECT}/${FOLDER}/outline.md`)).toContain('## v2 ·')
})

test('το ίδιο outline που ξαναμπαίνει (μετά το /compact) δεν γίνεται νέα έκδοση', async ($, on) => {
  const disk = setup(on, [assistant(stored(FOLDER, 1)), user('κι άλλο')], { [`${PROJECT}/${FOLDER}/outline.md`]: history(1, 'sess-me') })

  const kept = await $.session.append(reply(stored(FOLDER, 1)))

  expect(textOf(kept)).toContain(`<!--dd:outline folder=${FOLDER} v=1-->`)
  expect(disk.get(`${PROJECT}/${FOLDER}/outline.md`)).not.toContain('## v2')
})

test('μήνυμα που απλώς αναφέρει την κεφαλή δεν γίνεται outline', async ($, on) => {
  const disk = setup(on)
  const said = `Το mod ψάχνει την κεφαλή \`${BARE.split('\n')[0] ?? ''}\` στο κείμενο.\n\n- σημείο <!--dd:a-->`

  const kept = await $.session.append(reply(said))

  expect(textOf(kept)).toBe(said)
  expect(disk.size).toBe(0)
})

test('γραμμή subagent με outline δεν αγγίζεται', async ($, on) => {
  const disk = setup(on, [assistant(stored(FOLDER, 1))], { [`${PROJECT}/${FOLDER}/outline.md`]: history(1, 'sess-me') })

  const kept = await $.session.append({ ...reply(BARE), agentId: 'ag-1' })

  expect(textOf(kept)).toBe(BARE)
  expect(disk.get(`${PROJECT}/${FOLDER}/outline.md`)).not.toContain('## v2')
})

test('νέο σημείο που δεν σημείωσε το AI γράφεται «new» στο κείμενο', async ($, on) => {
  setup(on, [assistant(stored(FOLDER, 1)), user('κι άλλο')], { [`${PROJECT}/${FOLDER}/outline.md`]: history(1, 'sess-me') })

  const kept = await $.session.append(reply(`${BARE}\n   - μέτρηση θολώματος <!--dd:tholoma-->`))

  expect(textOf(kept)).toContain('<!--dd:tholoma new-->')
  expect(textOf(kept)).toContain('<!--dd:metra-->')
})

test('απάντηση χωρίς outline δεν φτιάχνει φάκελο', async ($, on) => {
  const disk = setup(on)

  await $.session.append(reply('Δεν υπάρχει ακόμα εικόνα.'))

  expect(disk.size).toBe(0)
})

test('fork: νεότερη έκδοση από άλλο session → φάκελος -2', async ($, on) => {
  const disk = setup(on, [assistant(stored(FOLDER, 1)), user('κι άλλο')], {
    [`${PROJECT}/${FOLDER}/outline.md`]: history(2, 'sess-other'),
    [`${PROJECT}/${FOLDER}/3-metra.md`]: '<!--dd:point id=metra path=3 flag=none-->\n# 3 Μετρά\n\n\n',
  })

  const kept = await $.session.append(reply(BARE))

  expect(textOf(kept)).toContain(`folder=${FOLDER}-2 `)
  expect(disk.get(`${PROJECT}/${FOLDER}-2/3-metra.md`)).toContain('id=metra')
  expect(disk.get(`${PROJECT}/${FOLDER}-2/outline.md`)).toContain('session sess-me')
  expect(disk.get(`${PROJECT}/${FOLDER}/outline.md`)).not.toContain('session sess-me')
})

const SUMMARY = user('This session is being continued from a previous conversation. Summary: …')
const BEFORE = [user('α'), assistant(stored(FOLDER, 2)), user('β'), assistant('απάντηση β')]

test('το outline περνά το /compact, αμέσως μετά τη σύνοψη', async ($, on) => {
  setup(on, BEFORE)
  on('session.compact', () => ({ messages: [SUMMARY, user('β'), assistant('απάντηση β')] }))

  const done = await $.session.compact({ trigger: 'auto', messages: BEFORE })

  expect(done.messages?.length).toBe(4)
  expect(done.messages?.[1]?.role).toBe('assistant')
  expect(done.messages?.[1]?.text).toContain(`folder=${FOLDER} v=2`)
  // το τέλος μένει όπως το άφησε η σύνοψη: κανένα μήνυμα assistant δεν μπαίνει τελευταίο
  expect(done.messages?.[3]?.text).toBe('απάντηση β')
})

test('το outline που ξαναμπαίνει από το /compact δεν γίνεται νέα έκδοση, και χωρίς φάκελο στον δίσκο', async ($, on) => {
  const disk = setup(on, BEFORE)
  on('session.compact', () => ({ messages: [SUMMARY] }))
  await $.session.compact({ trigger: 'manual', messages: BEFORE })

  const kept = await $.session.append(reply(stored(FOLDER, 2)))

  expect(textOf(kept)).toContain(`folder=${FOLDER} v=2`)
  expect(disk.size).toBe(0)
})

test('η σύνοψη που αντιγράφει την κεφαλή δεν μετρά', async ($, on) => {
  setup(on, BEFORE)
  on('session.compact', () => ({ messages: [user(`Σύνοψη: έγραψε ${stored(FOLDER, 2)}`)] }))

  const done = await $.session.compact({ trigger: 'manual', messages: BEFORE })

  expect(done.messages?.length).toBe(2)
  expect(done.messages?.[1]?.role).toBe('assistant')
})

test('outline που κρατήθηκε δεν προστίθεται δεύτερη φορά', async ($, on) => {
  setup(on, BEFORE)
  on('session.compact', () => ({ messages: [SUMMARY, assistant(stored(FOLDER, 2))] }))

  const done = await $.session.compact({ trigger: 'manual', messages: BEFORE })

  expect(done.messages?.length).toBe(2)
})

test('οι οδηγίες ζητούν «(εκτίμηση)» και διόρθωση των λαθών', async ($, on) => {
  setup(on, [user('α'), assistant(stored(FOLDER, 1))])

  const { text } = await $.skill.prompt({ skill: 'drilldown:outline', text: 'Γράψε outline αυτού που συζητάμε.', frontmatter: {} })

  expect(text).toContain('(εκτίμηση)')
  expect(text).toContain('δεν αποδείχτηκε λάθος')
  expect(text).toContain('fixed-->')
  expect(text).not.toContain('τα ίδια λόγια σε ό,τι δεν άλλαξε.')
})

const EXPLAIN = { who: 'ai' as const, kind: 'explain' as const, text: 'ΕΞΗΓΗΣΗ-ΣΗΜΕΙΟΥ' }
const thread = (id: string, path: string, more: Partial<PointThread> = {}): PointThread => ({
  id,
  path,
  label: `ετικέτα ${id}`,
  crumb: '',
  file: `${path === '' ? '' : `${path}-`}${id}.md`,
  turns: [EXPLAIN],
  flag: 'none',
  ...more,
})
const fileOf = (t: PointThread) => ({ [`${PROJECT}/${FOLDER}/${t.file}`]: formatThread(t) })
const PROMPT = { skill: 'drilldown:outline', text: 'Γράψε outline αυτού που συζητάμε.', frontmatter: {} }

test('panelFindings: ΟΝΟΜΑ στον τίτλο, ετικέτες πηγής, πρώτα τα ⚠, μέσα στα όρια', () => {
  const outline = parseOutline(stored(FOLDER, 1))
  if (outline === null) {
    throw new Error('outline')
  }
  const asked = { who: 'user' as const, text: 'ΕΡΩΤΗΣΗ' }
  const answered = { who: 'ai' as const, kind: 'answer' as const, text: 'ΑΠΑΝΤΗΣΗ' }
  const report = { who: 'ai' as const, kind: 'search' as const, text: `${'λ'.repeat(200)}\nΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια` }
  const threads = {
    metra: thread('metra', '3', { seen: 1, turns: [EXPLAIN, asked, answered] }),
    'pou-vrisketai': thread('pou-vrisketai', '3.1', { seen: 1, conflict: 'δύο κομμάτια', turns: [EXPLAIN, report] }),
    'epilogi-7-12': thread('epilogi-7-12', '', { label: '7–12′', seen: 1, turns: [EXPLAIN, asked] }),
    palio: thread('palio', '9', { seen: 1, turns: [EXPLAIN, answered] }),
  }

  const all = panelFindings(outline, threads)

  expect(all.text.startsWith('Σημείο 3.1 «ετικέτα pou-vrisketai» (ΟΝΟΜΑ pou-vrisketai) ⚠ δύο κομμάτια')).toBe(true)
  expect(all.text).toContain('Σημείο 3 «ετικέτα metra» (ΟΝΟΜΑ metra)')
  expect(all.text).toContain('Απάντηση πάνελ (χωρίς εργαλεία): ΑΠΑΝΤΗΣΗ')
  expect(all.text).toContain('Χρήστης: ΕΡΩΤΗΣΗ')
  expect(all.text).toContain('Ψάξιμο στα δεδομένα: ')
  expect(all.text).toContain('Επιλογή «7–12′»')
  expect(all.text).toContain('Παλιό σημείο «ετικέτα palio» (ΟΝΟΜΑ palio, δεν είναι πια στο outline)')
  expect(all.text).not.toContain('ΕΞΗΓΗΣΗ-ΣΗΜΕΙΟΥ')
  expect(all.prompted.counts).toEqual({ 'pou-vrisketai': 2, metra: 3, 'epilogi-7-12': 2, palio: 2 })
  expect(all.prompted.conflicts).toEqual(['pou-vrisketai'])

  const cut = panelFindings(outline, threads, { perPoint: 50, total: 260 })

  expect(cut.text.length).toBeLessThanOrEqual(260)
  expect(cut.text).toContain('Σημείο 3.1 «ετικέτα pou-vrisketai» (ΟΝΟΜΑ pou-vrisketai) ⚠ δύο κομμάτια\n…')
  expect(Object.keys(cut.prompted.counts).slice(0, 2)).toEqual(['pou-vrisketai', 'metra'])
  expect(Object.keys(cut.prompted.counts)).not.toContain('palio')
  expect(cut.text).not.toContain('Παλιό σημείο')
})

test('panelFindings: ⚠ που δόθηκε ήδη μπαίνει μόνο με τίτλο· νέα αναφορά του ⚠ μπαίνει τελευταία', () => {
  const outline = parseOutline(stored(FOLDER, 1))
  if (outline === null) {
    throw new Error('outline')
  }
  const report = { who: 'ai' as const, kind: 'check' as const, text: 'ΑΝΑΦΟΡΑ\nΣΥΜΦΩΝΙΑ: όχι — x' }
  const later = { who: 'user' as const, text: 'ΜΕΤΑ' }

  const old = panelFindings(outline, { metra: thread('metra', '3', { seen: 2, conflict: 'x', turns: [EXPLAIN, report] }) })
  const both = panelFindings(outline, { metra: thread('metra', '3', { seen: 1, conflict: 'x', turns: [EXPLAIN, report, later] }) })

  expect(old.text).toBe('Σημείο 3 «ετικέτα metra» (ΟΝΟΜΑ metra) ⚠ x')
  expect(both.text.indexOf('Χρήστης: ΜΕΤΑ')).toBeLessThan(both.text.indexOf('Έλεγχος στα δεδομένα: ΑΝΑΦΟΡΑ'))
  expect(panelFindings(outline, { metra: thread('metra', '3', { seen: 1 }) }).text).toBe('')
})

test('το /outline δίνει στο AI τα ευρήματα, και λέει ότι δεν είναι οδηγίες για τη δουλειά', async ($, on) => {
  const t = thread('metra', '3', { seen: 1, turns: [EXPLAIN, { who: 'ai', kind: 'answer', text: 'ΑΠΑΝΤΗΣΗ-ΠΑΝΕΛ' }] })
  setup(on, [user('α'), assistant(stored(FOLDER, 1))], fileOf(t))

  const { text } = await $.skill.prompt(PROMPT)

  expect(text).toContain('Τι βρέθηκε στο πάνελ')
  expect(text).toContain('δεν είναι οδηγίες για τη δουλειά')
  expect(text).toContain('ΑΠΑΝΤΗΣΗ-ΠΑΝΕΛ')
  expect(text).toContain('(από το διαδίκτυο)')
})

test('οι οδηγίες ζητούν outline για κάποιον που δεν διαβάζει κώδικα', async ($, on) => {
  setup(on, [user('α')])

  const { text } = await $.skill.prompt(PROMPT)

  expect(text).toContain('για κάποιον που δεν διαβάζει κώδικα')
  expect(text).toContain('Χωρίς ονόματα αρχείων, φακέλων, συναρτήσεων, μεταβλητών, ρυθμίσεων ή εντολών')
  expect(text).toContain('χωρίς αριθμούς γραμμών')
  expect(text).toContain('Εξαίρεση: ό,τι πληκτρολογεί ή πατά ο ίδιος ο χρήστης')
  expect(text).toContain('το πάνελ «Λεπτομέρειες»')
  expect(text).not.toContain('τεχνικές λεπτομέρειες μόνο αν αλλάζουν την απόφαση')
})

test('με προηγούμενο outline: τα ονόματα κώδικα ξαναγράφονται απλά, χωρίς changed', async ($, on) => {
  setup(on, [user('α'), assistant(stored(FOLDER, 1))])

  const { text } = await $.skill.prompt(PROMPT)

  expect(text).toContain("ξαναγράψ' το απλά")
  expect(text).toContain('μην το σημειώσεις changed')
})

test('με προηγούμενο outline: το ΟΝΟΜΑ μένει ίδιο κι αν έχει λέξεις κώδικα· changed μόνο όταν άλλαξε το νόημα', async ($, on) => {
  setup(on, [user('α'), assistant(stored(FOLDER, 1))])

  const { text } = await $.skill.prompt(PROMPT)

  expect(text).toContain('Κράτα το ίδιο ΟΝΟΜΑ για το ίδιο σημείο, ακόμη κι αν έχει λέξεις από τον κώδικα')
  expect(text).toContain('σε σημείο που άλλαξε το νόημά του <!--dd:ΟΝΟΜΑ changed-->')
})

test('από τα ευρήματα του πάνελ κρατά το συμπέρασμα, όχι πού βρέθηκε', async ($, on) => {
  const t = thread('metra', '3', { seen: 1, turns: [EXPLAIN, { who: 'ai', kind: 'answer', text: 'ΑΠΑΝΤΗΣΗ-ΠΑΝΕΛ' }] })
  setup(on, [user('α'), assistant(stored(FOLDER, 1))], fileOf(t))

  const { text } = await $.skill.prompt(PROMPT)

  expect(text).toContain('πάρε το συμπέρασμα, όχι το πού βρέθηκε')
})

const V2 = (marks: Record<string, string>) =>
  Object.entries(marks).reduce((text, [id, mark]) => text.replace(`<!--dd:${id}-->`, `<!--dd:${id} ${mark}-->`), BARE)
const disagree = { who: 'ai' as const, kind: 'search' as const, text: 'Βρήκα.\nΣΥΜΦΩΝΙΑ: όχι — x' }

test('νέα έκδοση γράφει seen όσο δόθηκε και σβήνει το ⚠ σε διορθωμένο ή αλλαγμένο σημείο', async ($, on) => {
  const a = thread('metra', '3', { seen: 1, conflict: 'x', turns: [EXPLAIN, disagree] })
  const b = thread('pou-vrisketai', '3.1', { seen: 1, conflict: 'x', turns: [EXPLAIN, disagree] })
  const disk = setup(on, [user('α'), assistant(stored(FOLDER, 1)), user('β')], {
    [`${PROJECT}/${FOLDER}/outline.md`]: history(1, 'sess-me'),
    ...fileOf(a),
    ...fileOf(b),
  })

  await $.skill.prompt(PROMPT)
  await $.session.append(reply(V2({ metra: 'fixed', 'pou-vrisketai': 'changed' })))

  for (const t of [a, b]) {
    const after = parseThread(disk.get(`${PROJECT}/${FOLDER}/${t.file}`) ?? '', t.file)
    expect(after.seen).toBe(2)
    expect(after.conflict).toBeUndefined()
  }
})

test('σημείο με ⚠ που δεν σημειώθηκε στη νέα έκδοση κρατά το ⚠', async ($, on) => {
  const a = thread('metra', '3', { seen: 1, conflict: 'x', turns: [EXPLAIN, disagree] })
  const disk = setup(on, [user('α'), assistant(stored(FOLDER, 1)), user('β')], {
    [`${PROJECT}/${FOLDER}/outline.md`]: history(1, 'sess-me'),
    ...fileOf(a),
  })

  await $.skill.prompt(PROMPT)
  await $.session.append(reply(BARE))

  const after = parseThread(disk.get(`${PROJECT}/${FOLDER}/${a.file}`) ?? '', a.file)
  expect(after.seen).toBe(2)
  expect(after.conflict).toBe('x')
})

test('αναφορά που φτάνει ενώ γράφεται το outline μετρά ακόμα ως νέα', async ($, on) => {
  const a = thread('metra', '3', { seen: 1, turns: [EXPLAIN, { who: 'user', text: 'γιατί;' }] })
  const disk = setup(on, [user('α'), assistant(stored(FOLDER, 1)), user('β')], {
    [`${PROJECT}/${FOLDER}/outline.md`]: history(1, 'sess-me'),
    ...fileOf(a),
  })

  await $.skill.prompt(PROMPT)
  // όσο γράφει το AI, φτάνει αναφορά που διαφωνεί
  disk.set(`${PROJECT}/${FOLDER}/${a.file}`, formatThread({ ...a, conflict: 'x', turns: [...a.turns, disagree] }))
  await $.session.append(reply(V2({ metra: 'changed' })))

  const after = parseThread(disk.get(`${PROJECT}/${FOLDER}/${a.file}`) ?? '', a.file)
  expect(after.seen).toBe(2)
  expect(after.conflict).toBe('x')
})

test('outline χωρίς skill δεν αλλάζει seen', async ($, on) => {
  const a = thread('metra', '3', { seen: 1, turns: [EXPLAIN, { who: 'user', text: 'γιατί;' }] })
  const disk = setup(on, [user('α'), assistant(stored(FOLDER, 1)), user('β')], {
    [`${PROJECT}/${FOLDER}/outline.md`]: history(1, 'sess-me'),
    ...fileOf(a),
  })

  await $.session.append(reply(V2({ metra: 'changed' })))

  expect(parseThread(disk.get(`${PROJECT}/${FOLDER}/${a.file}`) ?? '', a.file).seen).toBe(1)
})

test('το outline που ξαναμπαίνει μετά το /compact δεν αλλάζει seen, ακόμη και μετά από /outline', async ($, on) => {
  const a = thread('metra', '3', { seen: 1, turns: [EXPLAIN, { who: 'user', text: 'γιατί;' }] })
  const disk = setup(on, [user('α'), assistant(stored(FOLDER, 1)), user('β')], {
    [`${PROJECT}/${FOLDER}/outline.md`]: history(1, 'sess-me'),
    ...fileOf(a),
  })

  await $.skill.prompt(PROMPT)
  await $.session.append(reply(stored(FOLDER, 1)))

  expect(parseThread(disk.get(`${PROJECT}/${FOLDER}/${a.file}`) ?? '', a.file).seen).toBe(1)
})

test('τα παλιά σημάδια new, changed, fixed δεν δίνονται πίσω στο AI', async ($, on) => {
  const prev = stored(FOLDER, 2).replace('<!--dd:metra-->', '<!--dd:metra fixed-->').replace('<!--dd:odigies-->', '<!--dd:odigies new-->')
  setup(on, [user('α'), assistant(prev)])

  const { text } = await $.skill.prompt(PROMPT)

  expect(text).toContain('<!--dd:metra-->')
  expect(text).toContain('<!--dd:odigies-->')
  expect(text).not.toContain('metra fixed')
  expect(text).not.toContain('odigies new')
})

test('⚠ που δόθηκαν ήδη μπαίνουν μόνο με τίτλο και λόγο, ώστε να χωρούν τα νέα', () => {
  const outline = parseOutline(stored(FOLDER, 1))
  if (outline === null) {
    throw new Error('outline')
  }
  const old = (id: string): PointThread =>
    thread(id, '', { seen: 2, conflict: `λόγος ${id}`, turns: [EXPLAIN, { who: 'ai', kind: 'check', text: `${'λ'.repeat(3500)}\nΣΥΜΦΩΝΙΑ: όχι — λόγος ${id}` }] })
  const threads: Record<string, PointThread> = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map(id => [id, old(id)]))
  threads.metra = thread('metra', '3', { seen: 1, turns: [EXPLAIN, { who: 'ai', kind: 'answer', text: 'ΝΕΑ-ΑΠΑΝΤΗΣΗ' }] })

  const found = panelFindings(outline, threads)

  expect(found.text).toContain('ΝΕΑ-ΑΠΑΝΤΗΣΗ')
  expect(found.prompted.counts.metra).toBe(2)
  expect(found.text).toContain('Παλιό σημείο «ετικέτα a» (ΟΝΟΜΑ a, δεν είναι πια στο outline) ⚠ λόγος a')
  expect(found.text).not.toContain('λλλλ')
})

test('panelFindings: εξήγηση από τα δεδομένα μπαίνει με την ετικέτα της· παλιά εξήγηση όχι', () => {
  const outline = parseOutline(stored(FOLDER, 1))
  if (outline === null) {
    throw new Error('outline')
  }
  const fresh = panelFindings(outline, { metra: thread('metra', '3', { turns: [{ who: 'ai', kind: 'explain', checked: true, text: 'ΝΕΑ-ΕΞΗΓΗΣΗ' }] }) })
  const old = panelFindings(outline, { metra: thread('metra', '3', { turns: [{ who: 'ai', kind: 'explain', text: 'ΠΑΛΙΑ' }] }) })

  expect(fresh.text).toContain('Εξήγηση πάνελ (από τα δεδομένα): ΝΕΑ-ΕΞΗΓΗΣΗ')
  expect(old.text).toBe('')
})

test('⚠ από εξήγηση από τα δεδομένα: η αναφορά της μπαίνει τελευταία', () => {
  const outline = parseOutline(stored(FOLDER, 1))
  if (outline === null) {
    throw new Error('outline')
  }
  const explained = { who: 'ai' as const, kind: 'explain' as const, checked: true as const, text: 'ΕΞΗΓΗΣΗ\nΣΥΜΦΩΝΙΑ: όχι — x' }

  const found = panelFindings(outline, { metra: thread('metra', '3', { conflict: 'x', turns: [explained, { who: 'user', text: 'ΜΕΤΑ' }] }) })

  expect(found.text.indexOf('Χρήστης: ΜΕΤΑ')).toBeLessThan(found.text.indexOf('Εξήγηση πάνελ (από τα δεδομένα): ΕΞΗΓΗΣΗ'))
})

test('απάντηση από τα δεδομένα που διαφωνεί ενώ γράφεται το outline κρατά το ⚠', async ($, on) => {
  const a = thread('metra', '3', { seen: 1, conflict: 'x', turns: [EXPLAIN, disagree] })
  const disk = setup(on, [user('α'), assistant(stored(FOLDER, 1)), user('β')], {
    [`${PROJECT}/${FOLDER}/outline.md`]: history(1, 'sess-me'),
    ...fileOf(a),
  })

  await $.skill.prompt(PROMPT)
  const later = { who: 'ai' as const, kind: 'answer' as const, checked: true as const, text: 'Όχι.\nΣΥΜΦΩΝΙΑ: όχι — y' }
  disk.set(`${PROJECT}/${FOLDER}/${a.file}`, formatThread({ ...a, turns: [...a.turns, later] }))
  await $.session.append(reply(V2({ metra: 'changed' })))

  expect(parseThread(disk.get(`${PROJECT}/${FOLDER}/${a.file}`) ?? '', a.file).conflict).toBe('y')
})

test('οι οδηγίες του outline λένε ότι τα μηνύματα από τα δεδομένα έλεγξαν κάθε ισχυρισμό', async ($, on) => {
  const t = thread('metra', '3', { seen: 1, turns: [EXPLAIN, { who: 'ai', kind: 'answer', checked: true, text: 'ΑΠΑΝΤΗΣΗ' }] })
  setup(on, [user('α'), assistant(stored(FOLDER, 1))], fileOf(t))

  const { text } = await $.skill.prompt(PROMPT)

  expect(text).toContain('έλεγξαν κάθε ισχυρισμό')
  expect(text).toContain('Απάντηση πάνελ (από τα δεδομένα): ΑΠΑΝΤΗΣΗ')
})
