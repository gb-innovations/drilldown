import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { agents, HOME, language, memoryFs, NOW } from './testkit'

const start = { cwd: '/', surface: 'terminal' as const, isInteractive: true }

type World = { specs: Record<string, unknown>[]; tools: Record<string, unknown>[]; base: 'allow' | 'ask' | 'deny' }

const setup = (on: On, opts: { register?: 'ok' | 'fail' } = {}): World & ReturnType<typeof agents> => {
  language(on, () => 'Greek')
  const world: World = { specs: [], tools: [], base: 'ask' }
  mock.env(on, { HOME })
  mock.clock(on, { now: NOW })
  on('session.root', () => ({ value: '/work/my-project' }))
  on('session.id', () => ({ value: 'sess-me' }))
  on('session.messages', () => ({ value: [] }))
  on('command.register', () => ({ value: { command: 'drill' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  memoryFs(on, { '/usr/bin/sandbox-exec': '' }) // a Mac: up to 0.9.15 the panel had a tool of its own there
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
  on('agent.offer', () => ({ isOffered: true }))
  on('tool.offer', () => ({ isOffered: true }))
  on('tool.check', () => ({ decision: world.base }))
  on('tool.call', () => ({ result: 'ok' }) as never)
  on('tool.run', () => ({ result: 'base' }) as never)

  return Object.assign(world, a)
}

/** A panel agent in the list (spawnedBy drilldown), as ag-0. */
const spawnOurs = ($: { agent: { spawn: (a: never) => Promise<unknown> } }) =>
  $.agent.spawn({ prompt: 'x', description: 'drilldown: εξήγηση για «α» [metra]', subagentType: 'drilldown:verifier' } as never)

const check = (tool: string, more: Record<string, unknown> = {}) => ({ tool, input: {}, agentId: 'ag-0', ...more }) as never

test('the guard: reading, hand-off and the web pass; writing, Agent, SendMessage, mcp do not; only for panel agents', async ($, on) => {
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
  expect((await $.tool.check(check('Write'))).reason).toContain('The panel only reads')
  expect((await $.tool.check({ tool: 'Write', input: {} } as never)).decision).not.toBe('deny')
  expect(await verdict('Write', { agentId: 'other' })).not.toBe('deny')
})

test('the drilldown:verifier type: reading tools and Bash, no tool of its own, the permission mode of the main chat, no step limit, hidden from the main model', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)

  expect(world.tools).toEqual([])
  expect(world.specs[0]?.name).toBe('verifier')
  expect(world.specs[0]?.tools).toEqual(['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch', 'Bash'])
  expect(world.specs[0]?.permissionMode).toBeUndefined()
  expect(world.specs[0]?.maxTurns).toBeUndefined()
  const offer = await $.agent.offer({ agent: 'drilldown:verifier', description: 'd', source: 'plugin', provider: { plugin: 'drilldown', tier: 'user' } } as never)
  expect(offer.isOffered).toBe(false)
})

test("the panel's Bash: the session's decision stays as it is, for reading commands and for the rest", async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  await spawnOurs($)

  for (const base of ['allow', 'ask', 'deny'] as const) {
    world.base = base
    expect((await $.tool.check(check('Bash', { input: { command: 'grep -c x f' }, isReadOnly: true }))).decision).toBe(base)
    expect((await $.tool.check(check('Bash', { input: { command: "python3 -c 'print(1)'" } }))).decision).toBe(base)
  }
})

test("the panel's WebSearch and WebFetch: the user's decision stays as it is", async ($, on) => {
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
