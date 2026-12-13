// Helpers only for the tests: a disk in memory and shared data.
import type { AgentInfo, AgentReportInput, On, SessionMessage } from 'claude-code'

/** Answers `$.fs.read/write/exists/list` from a map of path → text. */
export const memoryFs = (on: On, files: Record<string, string> = {}): Map<string, string> => {
  const disk = new Map(Object.entries(files))
  on('fs.read', (_, e) => {
    const text = disk.get(e.path)
    if (text === undefined) {
      throw new Error(`ENOENT: ${e.path}`)
    }

    return { value: text }
  })
  on('fs.write', (_, e) => {
    disk.set(e.path, e.text)

    return { value: undefined }
  })
  on('fs.exists', (_, e) => ({ value: disk.has(e.path) || [...disk.keys()].some(k => k.startsWith(`${e.path}/`)) }))
  on('fs.list', (_, e) => {
    const names = new Map<string, 'file' | 'dir'>()
    for (const k of disk.keys()) {
      if (k.startsWith(`${e.path}/`)) {
        const rest = k.slice(e.path.length + 1)
        const [name = '', ...more] = rest.split('/')
        names.set(name, more.length > 0 ? 'dir' : 'file')
      }
    }

    return {
      value: [...names].map(([name, kind]) => ({ name, kind, size: 0, mtimeMs: 0, isLink: false })),
    }
  })

  return disk
}

export const HOME = '/home/u'
export const PROJECT = `${HOME}/.claude/drilldown/my-project`
/** 29 November 2026, 12:00 Greek time. */
export const NOW = Date.UTC(2026, 10, 29, 10, 0)

export const assistant = (text: string): SessionMessage => ({ role: 'assistant', text, toolUses: [] })
export const user = (text: string): SessionMessage => ({ role: 'user', text, toolUses: [] })

/** An outline as the AI writes it (bare header). */
export const BARE = [
  '<!--dd:outline-->',
  '**Ανάλυση συγγραφέα**',
  '',
  '1. Διαβάζει τις οδηγίες <!--dd:odigies-->',
  '3. Μετρά κάθε στοιχείο <!--dd:metra-->',
  '   - πού βρίσκεται <!--dd:pou-vrisketai-->',
].join('\n')

export const stored = (folder: string, version: number): string =>
  BARE.replace('<!--dd:outline-->', `<!--dd:outline folder=${folder} v=${version}-->`)

export type Spawned = { description: string; prompt: string; subagentType: unknown; isBackground: unknown }

/**
 * The panel's agents in the tests: each spawn becomes `ag-<i>` in the list (in the kit, spawn gives no agentId),
 * and `reportOf` makes its report.
 */
export const agents = (on: On) => {
  const spawns: Spawned[] = []
  const ended = new Set<number>()
  /** Agent number → the tokens Claude Code reports for it (absent until set, as before the first reading). */
  const tokenCounts = new Map<number, number>()
  let isListDown = false
  on('agent.spawn', (_, e) => {
    const raw = e as unknown as Record<string, unknown>
    spawns.push({ description: e.description, prompt: e.prompt, subagentType: raw.subagent_type ?? e.subagentType, isBackground: raw.run_in_background })

    return { model: 'test' }
  })
  on('agent.list', () => {
    if (isListDown) {
      throw new Error('list down')
    }

    return {
      value: spawns.map(
        (s, i) =>
          ({
            id: `ag-${i}`,
            description: s.description,
            type: String(s.subagentType),
            status: ended.has(i) ? 'killed' : 'running',
            kind: 'local_agent',
            spawnedBy: 'drilldown',
            ...(tokenCounts.has(i) ? { tokenCount: tokenCounts.get(i) } : {}),
          }) as unknown as AgentInfo,
      ),
    }
  })
  on('agent.report', (_, e) => ({ text: e.text }))
  const reportOf = (i: number, text: string, status: 'completed' | 'failed' | 'stopped' = 'completed'): AgentReportInput => ({
    agentId: `ag-${i}`,
    subagentType: String(spawns[i]?.subagentType ?? 'general-purpose'),
    provider: { plugin: 'drilldown', tier: 'user' },
    status,
    text,
  }) as AgentReportInput

  /** The agent ends without a report (e.g. Claude Code was closed). */
  const end = (i: number): void => {
    ended.add(i)
  }

  /** Claude Code's token count for agent `i` from now on. */
  const tokens = (i: number, n: number): void => {
    tokenCounts.set(i, n)
  }
  /** While true, `$.agent.list()` fails. */
  const failList = (isDown: boolean): void => {
    isListDown = isDown
  }

  return { spawns, reportOf, end, tokens, failList }
}

/** Registering the panel's agent type succeeds (without it, the panel falls back to general-purpose). */
export const registered = (on: On): void => {
  on('agent.register', () => ({ value: { agent: 'drilldown:verifier' } }) as never)
}

/** The language setting of `/config` as `config.list` gives it: one `language` line. */
export const language = (on: On, value: () => string): void => {
  on('config.list', () => ({
    value: [{ key: 'language', label: 'Language', kind: 'text' as const, value: value(), provider: { plugin: 'core', tier: 'core' } as never, isLocked: false }],
  }))
}

