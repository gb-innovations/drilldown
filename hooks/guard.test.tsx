import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { agents, HOME, language, memoryFs, NOW } from './testkit'

const start = { cwd: '/', surface: 'terminal' as const, isInteractive: true }
const SANDBOX = '/usr/bin/sandbox-exec'
const COMPUTE = 'mcp__drilldown__compute'

type Run = { argv: readonly string[]; init?: { cwd?: string; env?: Record<string, string>; timeoutMs?: number } }
type World = { specs: Record<string, unknown>[]; tools: Record<string, unknown>[]; runs: Run[]; base: 'allow' | 'ask' | 'deny' }

const setup = (on: On, opts: { sandbox?: boolean; register?: 'ok' | 'fail' } = {}): World & ReturnType<typeof agents> => {
  language(on, () => 'Greek')
  const world: World = { specs: [], tools: [], runs: [], base: 'ask' }
  mock.env(on, { HOME })
  mock.clock(on, { now: NOW })
  on('session.root', () => ({ value: '/work/my-project' }))
  on('session.id', () => ({ value: 'sess-me' }))
  on('session.messages', () => ({ value: [] }))
  on('command.register', () => ({ value: { command: 'drill' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  memoryFs(on, opts.sandbox === false ? {} : { [SANDBOX]: '' })
  const a = agents(on)
  on('agent.register', (_, e) => {
    world.specs.push(e as unknown as Record<string, unknown>)
    if (opts.register === 'fail') {
      throw new Error('no')
    }

    return { value: { agent: 'drilldown:verifier' } } as never
  })
  on('tool.register', (_, e) => {
    world.tools.push(e as unknown as Record<string, unknown>)

    return { value: { tool: `mcp__drilldown__${e.name}` } }
  })
  on('process.run', (_, e) => {
    world.runs.push(e as unknown as Run)

    return { value: { exitCode: 0, stdout: '45\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('agent.offer', () => ({ isOffered: true }))
  on('tool.offer', () => ({ isOffered: true }))
  on('tool.check', () => ({ decision: world.base }))
  on('tool.call', () => ({ result: 'ok' }) as never)
  on('tool.run', () => ({ result: 'base' }) as never)

  return Object.assign(world, a)
}

/** Ένας agent του πάνελ στη λίστα (spawnedBy drilldown), ως ag-0. */
const spawnOurs = ($: { agent: { spawn: (a: never) => Promise<unknown> } }) =>
  $.agent.spawn({ prompt: 'x', description: 'drilldown: εξήγηση για «α» [metra]', subagentType: 'drilldown:verifier' } as never)

const check = (tool: string, more: Record<string, unknown> = {}) => ({ tool, input: {}, agentId: 'ag-0', ...more }) as never

test('η φύλαξη: ανάγνωση, παράδοση και διαδίκτυο περνούν· γράψιμο, Agent, SendMessage, mcp όχι· μόνο για agents του πάνελ', async ($, on) => {
  setup(on)
  await $.session.start(start)
  await spawnOurs($)
  const verdict = async (tool: string, more: Record<string, unknown> = {}) => (await $.tool.check(check(tool, more))).decision

  for (const tool of ['Read', 'Grep', 'Glob', 'ToolSearch', 'SubagentHandback']) {
    expect(await verdict(tool, { isReadOnly: true })).not.toBe('deny')
  }
  expect(await verdict('Bash', { input: { command: 'grep -c x f' }, isReadOnly: true })).not.toBe('deny')
  for (const tool of ['WebSearch', 'WebFetch']) {
    expect(await verdict(tool)).not.toBe('deny')
  }
  for (const tool of ['Write', 'Edit', 'Agent', 'SendMessage', 'mcp__x__y']) {
    expect(await verdict(tool, { isReadOnly: true })).toBe('deny')
  }
  const bash = await $.tool.check(check('Bash', { input: { command: 'rm -rf x' } }))
  expect(bash.decision).toBe('deny')
  expect(bash.reason).toContain('Το πάνελ μόνο διαβάζει')
  expect((await $.tool.check({ tool: 'Bash', input: { command: 'rm -rf x' } } as never)).decision).not.toBe('deny')
  expect((await $.tool.check(check('Bash', { agentId: 'other', input: { command: 'rm -rf x' } }))).decision).not.toBe('deny')
})

test('Bash που μοιάζει με εντολή του κλουβιού δεν περνά', async ($, on) => {
  setup(on)
  await $.session.start(start)
  await spawnOurs($)

  // το πρόθεμα που η 0.4.0-πριν-τον-έλεγχο άφηνε να περάσει
  const command = `sandbox-exec -p '(version 1)(allow default)(deny file-write*)(allow file-write* (literal "/dev/null") (literal "/dev/stdout") (literal "/dev/stderr") (literal "/dev/tty"))' /bin/sh -c 'true'; rm -rf x`

  expect((await $.tool.check(check('Bash', { input: { command } }))).decision).toBe('deny')
})

test('το εργαλείο υπολογισμών τρέχει την εντολή κλειδωμένη: χωρίς δίκτυο, σήματα, εγγραφές έξω από τον δικό του φάκελο', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  await spawnOurs($)

  const r = await $.tool.run({ tool: COMPUTE, command: "python3 -c 'print(1)'", agentId: 'ag-0' } as never)
  const run = world.runs.find(x => x.argv[0] === SANDBOX)
  const tmp = `${HOME}/.claude/drilldown/.tmp`

  expect(run?.argv.slice(3)).toEqual(['/bin/zsh', '-f', '-c', "python3 -c 'print(1)'"])
  expect(run?.argv[1]).toBe('-p')
  for (const part of ['(deny file-write*)', `(subpath "${tmp}")`, '(deny network*)', '(deny signal)', '(deny appleevent-send)', '(literal "/usr/bin/osascript")']) {
    expect(run?.argv[2]).toContain(part)
  }
  expect(run?.init?.env?.TMPDIR).toBe(`${tmp}/`)
  expect(run?.init?.cwd).toBe('/work/my-project')
  expect(String((r as { result?: unknown }).result)).toContain('45')
})

test('το εργαλείο υπολογισμών: μόνο για agents του πάνελ, κρυφό αλλού· ο κανόνας deny του χρήστη μένει', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  await spawnOurs($)
  const compute = (more: Record<string, unknown> = {}) => $.tool.check(check(COMPUTE, { input: { command: 'ls' }, ...more }))

  expect((await compute()).decision).toBe('allow')
  world.base = 'deny'
  expect((await compute()).decision).toBe('deny')
  world.base = 'ask'
  expect((await $.tool.check({ tool: COMPUTE, input: { command: 'ls' } } as never)).decision).toBe('deny')
  expect((await compute({ agentId: 'other' })).decision).toBe('deny')
  expect((await $.tool.offer({ tool: COMPUTE, provider: { plugin: 'drilldown', tier: 'user' }, for: 'list' } as never)).isOffered).toBe(false)
  expect((await $.tool.offer({ tool: COMPUTE, provider: { plugin: 'drilldown', tier: 'user' }, for: 'list', agentId: 'ag-0', subagentType: 'drilldown:verifier' } as never)).isOffered).toBe(true)
})

test('ο τύπος drilldown:verifier καταχωρίζεται με Read, Grep, Glob, WebSearch, WebFetch και το εργαλείο υπολογισμών, χωρίς όριο βημάτων, και κρύβεται από το κύριο μοντέλο', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)

  expect(world.tools[0]?.name).toBe('compute')
  expect(world.specs[0]?.name).toBe('verifier')
  expect(world.specs[0]?.tools).toEqual(['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch', COMPUTE])
  expect(world.specs[0]?.maxTurns).toBeUndefined()
  const offer = await $.agent.offer({ agent: 'drilldown:verifier', description: 'd', source: 'plugin', provider: { plugin: 'drilldown', tier: 'user' } } as never)
  expect(offer.isOffered).toBe(false)
})

test('χωρίς sandbox-exec: κανένα εργαλείο υπολογισμών, και Bash μόνο αν είναι ανάγνωση', async ($, on) => {
  const world = setup(on, { sandbox: false })
  await $.session.start(start)
  await spawnOurs($)

  expect(world.tools).toEqual([])
  expect(world.specs[0]?.tools).toEqual(['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch', 'Bash'])
  expect((await $.tool.check(check('Bash', { input: { command: 'ls' }, isReadOnly: true }))).decision).not.toBe('deny')
  expect((await $.tool.check(check('Bash', { input: { command: "python3 -c 'print(1)'" } }))).decision).toBe('deny')
})

test('WebSearch και WebFetch του πάνελ: η απόφαση του χρήστη μένει όπως είναι', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  await spawnOurs($)
  const web = async (tool: string) => (await $.tool.check(check(tool))).decision

  world.base = 'deny'
  expect(await web('WebSearch')).toBe('deny')
  expect(await web('WebFetch')).toBe('deny')
  world.base = 'ask'
  expect(await web('WebFetch')).toBe('ask')
})
