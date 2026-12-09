// Βοηθητικά μόνο για τα τεστ: δίσκος στη μνήμη και κοινά δεδομένα.
import type { AgentInfo, AgentReportInput, On, SessionMessage } from 'claude-code'

/** Απαντά `$.fs.read/write/exists/list` από έναν χάρτη διαδρομή → κείμενο. */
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
/** 29 Νοεμβρίου 2026, 12:00 ώρα Ελλάδας. */
export const NOW = Date.UTC(2026, 10, 29, 10, 0)

export const assistant = (text: string): SessionMessage => ({ role: 'assistant', text, toolUses: [] })
export const user = (text: string): SessionMessage => ({ role: 'user', text, toolUses: [] })

/** Ένα outline όπως το γράφει το AI (γυμνή κεφαλή). */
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
 * Agents του πάνελ στα τεστ: κάθε spawn γίνεται `ag-<i>` στη λίστα (στο kit το spawn δεν δίνει agentId),
 * και το `reportOf` φτιάχνει την αναφορά του.
 */
export const agents = (on: On) => {
  const spawns: Spawned[] = []
  const ended = new Set<number>()
  on('agent.spawn', (_, e) => {
    const raw = e as unknown as Record<string, unknown>
    spawns.push({ description: e.description, prompt: e.prompt, subagentType: raw.subagent_type ?? e.subagentType, isBackground: raw.run_in_background })

    return { model: 'test' }
  })
  on('agent.list', () => ({
    value: spawns.map(
      (s, i) =>
        ({ id: `ag-${i}`, description: s.description, type: String(s.subagentType), status: ended.has(i) ? 'killed' : 'running', kind: 'local_agent', spawnedBy: 'drilldown' }) as unknown as AgentInfo,
    ),
  }))
  on('agent.report', (_, e) => ({ text: e.text }))
  const reportOf = (i: number, text: string, status: 'completed' | 'failed' | 'stopped' = 'completed'): AgentReportInput => ({
    agentId: `ag-${i}`,
    subagentType: String(spawns[i]?.subagentType ?? 'general-purpose'),
    provider: { plugin: 'drilldown', tier: 'user' },
    status,
    text,
  }) as AgentReportInput

  /** Ο agent τελειώνει χωρίς αναφορά (π.χ. έκλεισε το Claude Code). */
  const end = (i: number): void => {
    ended.add(i)
  }

  return { spawns, reportOf, end }
}

/** Η καταχώριση του τύπου agent του πάνελ πετυχαίνει (χωρίς αυτήν, το πάνελ πέφτει σε general-purpose). */
export const registered = (on: On): void => {
  on('agent.register', () => ({ value: { agent: 'drilldown:verifier' } }) as never)
}

/** Η ρύθμιση γλώσσας του `/config` όπως τη δίνει το `config.list`: μία γραμμή `language`. */
export const language = (on: On, value: () => string): void => {
  on('config.list', () => ({
    value: [{ key: 'language', label: 'Language', kind: 'text' as const, value: value(), provider: { plugin: 'core', tier: 'core' } as never, isLocked: false }],
  }))
}

