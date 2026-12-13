// The numbers of the panel's wait: time, tokens and tool uses, on one line (design 2026-12-13-drilldown-wait-meter-design.md).
import type { Texts } from './i18n'

/** Whole seconds as `m:ss`, from one hour on `h:mm:ss`. Negatives count as 0. */
export const clockText = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds))
  const two = (n: number): string => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)

  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}

/** 850, 12.3k, 12k, 1.2M: one decimal from a thousand on, a ".0" dropped, with the language's decimal mark. */
export const compactNumber = (n: number, mark: ',' | '.'): string => {
  const whole = Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0
  if (whole < 1000) {
    return String(whole)
  }
  const tenths = (x: number): number => Math.round(x * 10) / 10
  const k = tenths(whole / 1000)
  const [value, unit] = k < 1000 ? [k, 'k'] : [tenths(whole / 1_000_000), 'M']

  return `${String(value).replace('.', mark)}${unit}`
}

/** The numbers of one wait. */
export type Progress = { seconds: number; tokens: number; uses: number }

/** The longest line the wait can show: the line always takes its height, so what is below it does not move. */
export const WORST: Progress = { seconds: 35_999, tokens: 999_949, uses: 999 }

/** "Ψάχνω και ελέγχω · 1:42 · 12,3k tokens · 7 χρήσεις εργαλείων" */
export const progressLine = (tx: Texts, p: Progress): string =>
  [tx.searching, clockText(p.seconds), tx.tokens(p.tokens), tx.toolUses(p.uses)].join(' · ')

/** Agent id → its tool calls so far. In the module's memory: a reload of the mod starts it again from 0. */
const uses = new Map<string, number>()
/** Every subagent's calls are counted (only the panel's are shown): past this many ids the oldest goes. */
const MAX_AGENTS = 200

export const countUse = (agentId: string): void => {
  const n = uses.get(agentId) ?? 0
  uses.delete(agentId)
  uses.set(agentId, n + 1)
  for (const oldest of uses.keys()) {
    if (uses.size <= MAX_AGENTS) {
      break
    }
    uses.delete(oldest)
  }
}

export const usesOf = (agentId: string): number => uses.get(agentId) ?? 0

export const forgetUses = (agentId: string): void => {
  uses.delete(agentId)
}
