// The "Details" panel: explanation of a point and questions, with the session's AI (fork).
// Nothing from here goes into the conversation; everything is written to the point's file.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderInput, Timer } from 'claude-code'

import type { Outline, OutlinePoint, PointThread, Turn } from '../types'
import { lastOutline } from './history'
import { latin, pointFile } from './names'
import { plainCell, reflow, splitMarkdown, tableWidth } from './fit'
import { agreementOf } from './agreement'
import { FACTS, FACTS_EN } from './facts'
import { FOOTER_ROWS, textRows } from './footer'
import { TEXT, type Lang, type Texts, type Ui } from './i18n'
import { firstLine, isSourcesTitle, itemsOf, problemsOf, questionLine, sectionsOf } from './fold'
import { BADGE_BACKGROUND, BADGE_TEXT, badgeText, COUNT_COLOR, DRILLDOWN_LABEL, markPieces, marksFor, markText } from './marks'
import { forgetUses, progressLine, usesOf, WORST } from './progress'
import { conclusionPrompt, verifiedPrompt, VERIFIER_PROMPT, type Prompted } from './prompts'
import { mergeThreads, projectDir, readThreads, writeThread } from './storage'

export const PANE = 'drilldown'
// same declaration as in i18n.ts and register.tsx
const langState = atom({ plugin: 'drilldown', key: 'lang' } as const, { name: '', ui: 'el' } as Lang)

/** The reason for a ⚠ when the AI wrote no reason: stored in the language of the moment, shown in the language of the setting. */
const isDefaultReason = (reason: string): boolean => reason === TEXT.el.defaultReason || reason === TEXT.en.defaultReason

/** The panel's background in full window: the grey of the user's messages, which follows the theme. */
const FULL_BACKGROUND = 'userMessageBackground'
/** In full window the text reaches up to here: longer lines are hard to read. */
const FULL_COLUMNS = 110
/**
 * An icon of the column under the ✕, with the empty columns next to it, which take the click too. Every icon is one
 * character, in the column of the ✕: the two arrows of ↙↗ stuck out to the right. One under the other with no empty line.
 */
const MARK_COLUMNS = 3

/** The "Expand / Shrink" choice, kept for good (also in new conversations). */
const FULL_KEY = 'paneFull'

/** Whether the user wants the panel in full window. Anything that can't be read counts as "at the side". */
async function wantsFull($: EngineInterface): Promise<boolean> {
  try {
    return (await $.store.get(FULL_KEY)) === true
  } catch {
    return false
  }
}

/**
 * Every opening of the panel: in full window if the user wants it, otherwise at the side. Claude Code enlarges it only
 * after a click or key press by the user, and Escape returns it to the side without changing the choice.
 */
async function openPane($: EngineInterface, full?: boolean): Promise<void> {
  const isFull = full ?? (await wantsFull($))
  await $.ui.open({ id: PANE, title: (await textsOf($)).paneTitle, columns: WIDE, ...(isFull ? { placement: 'full' as const } : {}) })
}

/**
 * "Expand" / "Shrink": keeps the choice, reopens the panel that way, and takes it to the start of the point. Without this,
 * anyone who had scrolled to the end at the side saw an empty window: in the wide panel the text takes fewer lines,
 * and the scroll position stayed below its end (tested in a terminal, 7/12/2026).
 */
export async function setFull($: EngineInterface, full: boolean): Promise<void> {
  try {
    await $.store.set(FULL_KEY, full)
  } catch {
    // without a store the choice holds only for now
  }
  await openPane($, full)
  const id = await read($, openState)
  if (id !== null) {
    await reveal($, id, 'start')
  }
}

/** The fixed texts in the language of the setting. */
async function textsOf($: EngineInterface): Promise<Texts> {
  return TEXT[(await read($, langState)).ui]
}
/** As wide as possible: the engine limits it to 45% of the terminal, and whatever the user drags wins. */
const WIDE = 200

/** The panel's width as the last paint saw it: the AI writes for it. */
let paneColumns = 60

// The same values as in register.tsx (the engine wants a declaration in every file that uses them).
const outlineState = atom({ plugin: 'drilldown', key: 'outline' } as const, null as Outline | null, { shape: 'outline-1' })
const threadsState = atom({ plugin: 'drilldown', key: 'threads' } as const, {} as Record<string, PointThread>, {
  shape: 'threads-1',
})
const openState = atom({ plugin: 'drilldown', key: 'open' } as const, null as string | null)
const busyState = atom({ plugin: 'drilldown', key: 'busy' } as const, null as string | null)
const failureState = atom({ plugin: 'drilldown', key: 'failure' } as const, null as { id: string; text: string } | null)
/** Point → which items (`item-<last>`) and sections (`sec-<last>-<j>`) are open in the panel. */
const foldsState = atom({ plugin: 'drilldown', key: 'folds' } as const, {} as Record<string, string[]>)
/** Point → items that arrived while the panel showed another point: they open when you go back to it. */
const freshState = atom({ plugin: 'drilldown', key: 'fresh' } as const, {} as Record<string, string[]>)
/** One job of the panel's work; `started`: when the panel started it, in milliseconds since the epoch. */
type Job = { id: string; kind: WorkKind; fact?: number; wait?: number; started?: number }
const workState = atom({ plugin: 'drilldown', key: 'work' } as const, {} as Record<string, Job>)
/** Point → the question the panel did not take: drawn again in its field, so the user does not type it again. */
const unsentState = atom({ plugin: 'drilldown', key: 'unsent' } as const, {} as Record<string, string>)
/** The points sent to the main chat (kept by register.tsx): with "Close the point as is", one of the two ways a point is closed. */
const sentState = atom({ plugin: 'drilldown', key: 'sent' } as const, [] as string[])

/** Panel work in the background: an explanation or an answer from the data. */
type WorkKind = 'explain' | 'answer'

/** Points that are starting something right now (click, question, ✎): checked before every await. */
const claimed = new Set<string>()
const claim = (id: string): boolean => {
  if (claimed.has(id)) {
    return false
  }
  claimed.add(id)

  return true
}
const release = (id: string): void => {
  claimed.delete(id)
}

const SEARCH = 'drilldown: ψάξιμο για'
const CHECK = 'drilldown: έλεγχος για'
const PENDING = 'pending:'

/** The panel's agents that started in this load (the guard denies for them even when it fails). */
const ours = new Set<string>()
/** The panel's agent type; `general-purpose` if ours was not registered. */
let verifierType = 'general-purpose'
/** Whether the macOS sandbox exists; then the panel's agents compute with our own tool, not with Bash. */
let sandboxed = false
/** The folder where writes are allowed inside the sandbox (temporary files of the shell and of the commands). */
let scratch = ''

const SANDBOX = '/usr/bin/sandbox-exec'
/** The panel's compute tool, as the engine names it (`mcp__<plugin>__<name>`). */
export const COMPUTE = 'mcp__drilldown__compute'
/**
 * The sandbox: no file writes outside `scratch`, no network, no signals to other processes,
 * no Apple events, no changes to system settings, and not the tools that change things through others.
 */
const profileFor = (dir: string): string =>
  [
    '(version 1)(allow default)',
    `(deny file-write*)(allow file-write* (literal "/dev/null") (literal "/dev/stdout") (literal "/dev/stderr") (literal "/dev/tty") (literal "/dev/dtracehelper") (subpath "${dir}"))`,
    '(deny network*)',
    '(deny signal)(allow signal (target same-sandbox))',
    '(deny appleevent-send)',
    '(deny mach-lookup (global-name "com.apple.cfprefsd.daemon") (global-name "com.apple.cfprefsd.agent"))',
    '(deny process-exec (literal "/usr/bin/osascript") (literal "/usr/bin/defaults") (literal "/bin/launchctl") (literal "/usr/bin/open") (literal "/usr/bin/security") (literal "/usr/bin/shortcuts") (literal "/usr/bin/sudo"))',
  ].join('')
/** The tools always allowed for the panel's agents (and the report hand-off). */
// WebSearch/WebFetch go through the user's rules and auto mode (`pass()`), as in the main chat
const ALLOWED = new Set(['Read', 'Grep', 'Glob', 'ToolSearch', 'SubagentHandback', 'WebSearch', 'WebFetch'])
export const GUARD_REASON =
  'The panel only reads. Allowed: Read, Grep, Glob, searching and reading pages (WebSearch, WebFetch) under your rules, and computations (python3, jq, grep, wc) with the compute tool, without writing files.'
const COMPUTE_ONLY = 'The compute tool is only for the "Details" panel of drilldown.'
const COMPUTE_TEXT =
  'Runs one shell command (zsh) for reading and computations only: python3 (and `python3 - <<EOF`), jq, grep, wc, awk, sort, git log. It does not write files (only in $TMPDIR) and has no network. Returns the output and the exit code.'
const OUTPUT_LIMIT = 30000

export const panelAgentType = (): string => verifierType

/**
 * Registers the compute tool (when the sandbox exists) and the panel's agent type; none of this
 * stops startup. Without the sandbox, the agent has Bash, which the guard allows only for reading.
 */
export async function setupPanelAgent($: EngineInterface): Promise<void> {
  let compute: string | null = null
  try {
    const home = await $.env.get('HOME')
    const dir = home === undefined ? '' : `${home}/.claude/drilldown/.tmp`
    sandboxed = dir.startsWith('/') && !/["\\]/.test(dir) && (await $.fs.exists(SANDBOX))
    scratch = sandboxed ? dir : ''
    if (sandboxed) {
      compute = (
        await $.tool.register({
          name: 'compute',
          description: COMPUTE_TEXT,
          inputSchema: { type: 'object', properties: { command: { type: 'string', description: 'The command' } }, required: ['command'] },
          isDeferred: false,
        })
      ).tool
    }
  } catch {
    sandboxed = false
    compute = null
  }
  try {
    const r = await $.agent.register({
      name: 'verifier',
      description: 'drilldown: explanation and check of one point against the data (panel only)',
      prompt: VERIFIER_PROMPT,
      tools: ['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch', compute ?? 'Bash'],
      background: true,
      model: 'inherit',
    })
    verifierType = r.agent
  } catch {
    verifierType = 'general-purpose'
  }
}

/** Runs the compute tool's command inside the sandbox, for the panel's agents only. */
export async function runCompute($: EngineInterface, e: { agentId?: string; command?: unknown }): Promise<{ result: string } | { deny: string }> {
  if (!sandboxed) {
    return { deny: 'There is no sandbox (sandbox-exec) on this computer.' }
  }
  if (e.agentId === undefined || !(await isOurs($, e.agentId))) {
    return { deny: COMPUTE_ONLY }
  }
  if (typeof e.command !== 'string' || e.command.trim() === '') {
    return { deny: 'The command is missing.' }
  }
  await $.process.run(['/bin/mkdir', '-p', scratch])
  let r: Awaited<ReturnType<EngineInterface['process']['run']>>
  try {
    r = await $.process.run([SANDBOX, '-p', profileFor(scratch), '/bin/zsh', '-f', '-c', e.command], {
      cwd: await $.session.root(),
      env: { TMPDIR: `${scratch}/`, TMPPREFIX: `${scratch}/zsh` },
      timeoutMs: 120_000,
    })
  } catch (err) {
    return { deny: `The command did not finish: ${err instanceof Error ? err.message : String(err)}` }
  }
  const text = [`exit code: ${r.exitCode}`, r.stdout, r.stderr === '' ? '' : `[stderr]\n${r.stderr}`].filter(x => x !== '').join('\n')

  return { result: text.length > OUTPUT_LIMIT ? `${text.slice(0, OUTPUT_LIMIT)}\n[cut at ${OUTPUT_LIMIT} characters]` : text }
}

export const isRemembered = (agentId: string): boolean => ours.has(agentId)

/** Whether the agent belongs to the panel: it started here, we are waiting for its report, or the list says drilldown started it. */
export async function isOurs($: EngineInterface, agentId: string): Promise<boolean> {
  if (ours.has(agentId) || (await read($, workState))[agentId] !== undefined) {
    return true
  }
  const agent = (await $.agent.list()).find(a => a.id === agentId)

  return agent !== undefined && (agent.spawnedBy === 'drilldown' || /^drilldown: .*\[[^\]]+\]$/.test(agent.description))
}

/**
 * The guard. For the panel's agents: reading and the report hand-off as the session judges them; the compute
 * tool is allowed, unless the user's rules deny it; Bash only when Claude Code marks it as
 * reading; nothing else. No one else calls the compute tool.
 */
export async function guardTool<R extends { decision: string; reason?: string }>(
  $: EngineInterface,
  e: { tool: string; agentId?: string; isReadOnly?: true },
  pass: () => Promise<R>,
): Promise<R | { decision: 'allow' | 'deny'; reason?: string }> {
  const mine = e.agentId !== undefined && (await isOurs($, e.agentId))
  if (e.tool === COMPUTE) {
    if (!mine) {
      return { decision: 'deny', reason: COMPUTE_ONLY }
    }
    const verdict = await pass()

    return verdict.decision === 'deny' ? verdict : { decision: 'allow' }
  }
  if (!mine || ALLOWED.has(e.tool) || (e.tool === 'Bash' && e.isReadOnly === true)) {
    return pass()
  }

  return { decision: 'deny', reason: GUARD_REASON }
}

const plain = (md: string): string => md.replace(/\*\*|`/g, '').trim()

const labelOf = (text: string): string => {
  const words = plain(text).split(/\s+/)

  return words.length > 6 ? `${words.slice(0, 6).join(' ')}…` : words.join(' ')
}

/** New point conversation: path from the parents to the point. */
const newThread = (outline: Outline, point: OutlinePoint): PointThread => {
  const chain: OutlinePoint[] = [point]
  for (let p = point; p.parentId !== undefined; ) {
    const parent = outline.points.find(q => q.id === p.parentId)
    if (parent === undefined) {
      break
    }
    chain.unshift(parent)
    p = parent
  }

  return {
    id: point.id,
    path: point.path,
    label: labelOf(point.text),
    crumb: chain.map(p => labelOf(p.text)).join(' › '),
    file: pointFile(point.path, point.id),
    turns: [],
    flag: 'none',
  }
}

/** Write queue per point: each write writes the latest form of the conversation, in order. */
const writes = new Map<string, Promise<void>>()

/**
 * Changes a point's conversation on its latest form, not on a copy taken before
 * a wait, and writes the file. `change` returns undefined for "no change".
 */
export async function changeThread(
  $: EngineInterface,
  folder: string,
  id: string,
  change: (t: PointThread | undefined) => PointThread | undefined,
): Promise<void> {
  await update($, threadsState, all => {
    const next = change(all[id])

    return next === undefined ? all : { ...all, [id]: next }
  })
  const job = (writes.get(id) ?? Promise.resolve()).then(async () => {
    const t = (await read($, threadsState))[id]
    if (t !== undefined) {
      await writeThread($, folder, t)
    }
  })
  writes.set(id, job.catch(() => undefined))
  await job
}

/**
 * After a new version of the outline: what was given to the AI counts as "seen" (`seen`), and a ⚠ it saw
 * clears when the version marked the point "fixed" or "changed" — unless a new report that disagrees
 * has come since. Reads from disk: the atom may be empty or belong to another folder (fork).
 */
export async function settleThreads($: EngineInterface, outline: Outline, prompted: Prompted): Promise<void> {
  const folder = outline.folder
  if (folder === null) {
    return
  }
  const disk = await readThreads($, folder)
  await update($, threadsState, all => mergeThreads(disk, all))
  const threads = await read($, threadsState)
  for (const [id, count] of Object.entries(prompted.counts)) {
    const t = threads[id]
    if (t === undefined) {
      continue
    }
    const change = outline.points.find(p => p.id === id)?.change
    const laterDisagrees = t.turns.slice(count).some(x => x.who === 'ai' && agreementOf(x.text)?.agrees === false)
    const clear = t.conflict !== undefined && prompted.conflicts.includes(id) && (change === 'fixed' || change === 'changed') && !laterDisagrees
    const seen = Math.max(t.seen ?? 0, count)
    if (seen === t.seen && !clear) {
      continue
    }
    await changeThread($, folder, id, current => {
      if (current === undefined) {
        return undefined
      }
      const { conflict: _, ...rest } = current

      return clear ? { ...rest, seen } : { ...current, seen }
    })
  }
}

async function fail($: EngineInterface, id: string, text: string): Promise<void> {
  await update($, failureState, () => ({ id, text }))
  await reveal($, id, 'end')
}

/**
 * Scrolls the panel after a change in the point it shows: to the start, to the end, or to the start of message i, so that
 * the right part shows (without this, when the text shrinks, blank lines stay above the bottom part). For the
 * end, the empty `room` and not `'end'`: that one follows the end as the text grows without repainting, and
 * the bottom part would stay in an old position. Never throws.
 */
/**
 * Opens or closes an item (`item-<last>`) or a section (`sec-<last>-<j>`) of the point. When it closes, the panel
 * scrolls as much as needed so that its line shows (otherwise blank lines may stay in its place).
 */
export async function toggleFold($: EngineInterface, id: string, key: string): Promise<void> {
  const open = (await read($, foldsState))[id] ?? []
  const closing = open.includes(key)
  await update($, foldsState, s => {
    const now = s[id] ?? []

    return { ...s, [id]: closing ? now.filter(k => k !== key) : [...now.filter(k => k !== key), key] }
  })
  if (closing) {
    await reveal($, id, { key: key.startsWith('item-') ? `label-${key.slice('item-'.length)}` : key })
  }
}

/** A little more than one paint of the panel in the terminal (up to 30 per second). */
const REDRAW_MS = 80

/**
 * Keeping a refused question in the field. On Enter the terminal empties the field, and it puts a text back only when
 * the `value` the panel draws changes. So when the field already showed the same text, the unsent text is emptied
 * first and written back only after a render has drawn the empty field (`renderPanel` starts the timer): two writes
 * in a row fold into one paint, and a fixed timer is too early when the panel draws slowly (measured in a terminal,
 * 13/12/2026: from 60 ms of drawing on, the text was lost on the second Enter).
 */
/** What is typed in the panel's field and not sent. Closing the panel loses it, so ✎ does not close it then. */
let typed = ''

/** The panel closed, and its field with it. */
export function forgetTyped(): void {
  typed = ''
}

/** Point → the field's value as the last render drew it. */
const drawnUnsent = new Map<string, string>()
/** Point → a text to write back once a render has drawn the empty field. */
const backAfterPaint = new Map<string, string>()
/** Point → the timer that writes the text back; a newer Enter cancels it. */
const backTimers = new Map<string, Timer>()

/** A newer Enter: a text still waiting to go back into the field is dropped. */
function dropWriteBack(id: string): void {
  backAfterPaint.delete(id)
  backTimers.get(id)?.cancel()
  backTimers.delete(id)
}

/** The field is drawn empty. Never throws. */
async function clearUnsent($: EngineInterface, id: string): Promise<void> {
  try {
    await update($, unsentState, s => Object.fromEntries(Object.entries(s).filter(([k]) => k !== id)))
  } catch {
    // the text would only stay in the field: nothing stops because of it
  }
}

async function writeUnsent($: EngineInterface, id: string, text: string): Promise<void> {
  await update($, unsentState, s => ({ ...s, [id]: text }))
}

/** A refused question goes back into the field: at once, or after a render of the empty field (see above). Never throws. */
async function keepUnsent($: EngineInterface, id: string, text: string): Promise<void> {
  try {
    if ((drawnUnsent.get(id) ?? '') !== text) {
      await writeUnsent($, id, text)
      return
    }
    backAfterPaint.set(id, text)
    await clearUnsent($, id)
  } catch {
    // the text is lost, as before this was kept
  }
}

/**
 * `\` + Enter in the terminal types a new line, as in the chat's input field. Claude Code does this only in a field of
 * fixed height, where it also writes a long hint next to it; our field grows from one line, and its Enter always sends.
 */
async function newLine($: EngineInterface, id: string, text: string): Promise<void> {
  dropWriteBack(id)
  await keepUnsent($, id, `${text.slice(0, -1)}\n`)
}

/** Called by `renderPanel` with the value it draws: records it and, over an empty field, starts a waiting write-back. */
function drewUnsent($: EngineInterface, id: string, value: string): void {
  drawnUnsent.set(id, value)
  const text = backAfterPaint.get(id)
  if (value !== '' || text === undefined) {
    return
  }
  backAfterPaint.delete(id)
  try {
    backTimers.set(
      id,
      $.clock.after(REDRAW_MS, () => {
        backTimers.delete(id)
        void writeUnsent($, id, text).catch(() => undefined)
      }),
    )
  } catch {
    // no clock (tests without one): the text is lost, as before this was kept
  }
}

async function reveal($: EngineInterface, id: string, to: 'start' | 'end' | number | { key: string }): Promise<void> {
  try {
    if ((await read($, openState)) !== id) {
      return
    }
    const target =
      to === 'start'
        ? ({ in: PANE, to: 'start' } as const)
        : to === 'end'
          ? ({ in: PANE, to: { key: 'room' }, block: 'end' } as const)
          : typeof to === 'number'
            ? // the empty line above the message: in the terminal the panel's fixed first line covers the first visible one
              ({ in: PANE, to: { key: `above-${to}` }, block: 'start' } as const)
            : ({ in: PANE, to: { key: to.key }, block: 'nearest' } as const)
    // after one paint: the scroll is computed on what is shown, and right after a change the old text is still
    // shown (tested in spikes/pane-footer, commit 69b42ae, now deleted)
    $.clock.after(REDRAW_MS, () => void $.ui.scroll(target).catch(() => undefined))
  } catch {
    // closed panel, or nobody scrolls (tests): nothing stops because of it
  }
}

type Fresh = { t: PointThread; point: OutlinePoint }

const ENDED = new Set(['completed', 'failed', 'killed'])

/**
 * Forgets jobs whose agent ended without a report (e.g. Claude Code was closed), so that they hold neither
 * the point in "Searching and checking" nor one of the two slots. If the report comes later, it is written as usual.
 */
async function pruneWork($: EngineInterface): Promise<void> {
  const work = await read($, workState)
  if (Object.keys(work).length === 0) {
    return
  }
  const list = await $.agent.list()
  const alive = (key: string, id: string): boolean =>
    key.startsWith(PENDING)
      ? list.some(a => a.description.startsWith('drilldown: ') && a.description.endsWith(`[${id}]`) && !ENDED.has(a.status))
      : list.some(a => a.id === key && !ENDED.has(a.status))
  const gone = Object.entries(work)
    .filter(([key, w]) => !alive(key, w.id))
    .map(([key]) => key)
  if (gone.length > 0) {
    await update($, workState, s => Object.fromEntries(Object.entries(s).filter(([key]) => !gone.includes(key))))
    gone.filter(key => !key.startsWith(PENDING)).forEach(forgetUses)
  }
}

/**
 * The wait's line for one job: time since the panel started it, Claude Code's tokens for its agent, its tool uses
 * (design 2026-12-13-drilldown-wait-meter-design.md). Null when the numbers cannot be read; never throws: the check
 * does not depend on it.
 */
async function lineFor($: EngineInterface, key: string, job: Job, tx: Texts): Promise<string | null> {
  try {
    const list = await $.agent.list()
    const agent = key.startsWith(PENDING)
      ? list.findLast(a => a.description.startsWith('drilldown: ') && a.description.endsWith(`[${job.id}]`) && !ENDED.has(a.status))
      : list.find(a => a.id === key)
    const agentId = key.startsWith(PENDING) ? agent?.id : key
    const now = await $.clock.now()
    const since = job.started ?? agent?.startTime ?? now
    const tokens = typeof agent?.tokenCount === 'number' ? agent.tokenCount : 0

    return progressLine(tx, { seconds: (now - since) / 1000, tokens, uses: agentId === undefined ? 0 : usesOf(agentId) })
  } catch {
    return null
  }
}

/** The wait's line for the point the panel shows, which the line asks for once a second; null when nothing waits there. */
export async function waitLine($: EngineInterface): Promise<string | null> {
  try {
    const id = await read($, openState)
    const entry = Object.entries(await read($, workState)).find(([, w]) => w.id === id)
    if (id === null || entry === undefined) {
      return null
    }

    return await lineFor($, entry[0], entry[1], await textsOf($))
  } catch {
    return null
  }
}

/** Whether panel work is running for the point (after forgetting those that ended without a report). */
async function running($: EngineInterface, id: string): Promise<boolean> {
  await pruneWork($)

  return Object.values(await read($, workState)).some(w => w.id === id)
}

/**
 * Opens the panel on a conversation. If it has no explanation yet (and nothing is running), creates it (`make`)
 * and asks the panel's agent, which checks in the data, for an explanation.
 */
async function openThread($: EngineInterface, id: string, make: (outline: Outline) => Fresh | null): Promise<void> {
  const mine = claim(id)
  try {
    // every opening of a point starts with closed items, except those that arrived while you viewed another point; before the point shows
    const arrived = (await read($, freshState))[id] ?? []
    await update($, foldsState, s => ({ ...s, [id]: arrived }))
    await update($, freshState, s => ({ ...s, [id]: [] }))
    await update($, openState, () => id)
    await update($, failureState, f => (f?.id === id ? null : f))
    await openPane($)
    const latest = arrived.at(-1)
    await reveal($, id, latest === undefined ? 'start' : Number(latest.slice('item-'.length)))
    if (!mine || (await read($, threadsState))[id]?.turns.some(t => t.kind === 'explain') === true || (await running($, id))) {
      return
    }
    const outline = lastOutline(await $.session.messages())
    const fresh = outline === null ? null : make(outline)
    if (outline === null || outline.folder === null || fresh === null) {
      await fail($, id, (await textsOf($)).gone)
      return
    }
    await changeThread($, outline.folder, id, t => t ?? fresh.t)
    const t = (await read($, threadsState))[id] ?? fresh.t
    await startWork($, { id, kind: 'explain', outline, t, pointText: fresh.point.text })
  } finally {
    if (mine) {
      release(id)
    }
  }
}

/** Click on a point: opens the panel; the first time it asks the AI for an explanation. The summary line opens the old points. */
export async function openPoint($: EngineInterface, id: string): Promise<void> {
  const outline = lastOutline(await $.session.messages())
  if (outline?.points.find(p => p.id === id)?.kind === 'summary') {
    await openSummary($)
    return
  }
  await openThread($, id, o => {
    const point = o.points.find(p => p.id === id)

    return point === undefined ? null : { t: newThread(o, point), point }
  })
}

/** Panel for text the user selected with the mouse (`/drill`). */
export async function openSelection($: EngineInterface, text: string): Promise<void> {
  const words = latin(text, 3)
  const id = `epilogi-${words === '' ? 'keimeno' : words}`
  const clean = text.replace(/\s+/g, ' ').trim()
  const label = clean.length > 20 ? `${clean.slice(0, 20).trimEnd()}…` : clean
  const crumb = (await textsOf($)).selection
  await openThread($, id, () => ({
    t: { id, path: '', label, crumb, file: `${id}.md`, turns: [], flag: 'none' },
    point: { id, path: '', text: clean, depth: 0, kind: 'para' },
  }))
}

/** Click on the summary line: the panel shows the summary and the old points that have a conversation. */
export async function openSummary($: EngineInterface): Promise<void> {
  const outline = lastOutline(await $.session.messages())
  const summary = outline?.points.find(p => p.kind === 'summary')
  await update($, openState, () => summary?.id ?? 'summary')
  await openPane($)
}

/** `/drill` without an argument: the mouse selection; `/drill 3.2`: the point. Returns the line the command shows. */
export async function drillCommand($: EngineInterface, args: string): Promise<string> {
  const tx = await textsOf($)
  const outline = lastOutline(await $.session.messages())
  if (outline === null || outline.folder === null) {
    return tx.needOutline
  }
  const path = args.trim()
  if (path !== '') {
    const point = outline.points.find(p => p.path === path)
    if (point === undefined) {
      return tx.noPoint(path)
    }
    await openPoint($, point.id)

    return tx.detailsFor(path)
  }
  const selected = (await $.ui.selection())?.text.trim() ?? ''
  if (selected === '') {
    return tx.selectFirst
  }
  await openSelection($, selected)

  return tx.detailsSelection
}

/** Comment or question in the panel: a `⚑` is added and the AI answers. With no conversation yet, the question starts it. */
export async function ask($: EngineInterface, id: string, text: string): Promise<void> {
  dropWriteBack(id)
  const question = text.trim()
  if (question === '') {
    await clearUnsent($, id)
    return
  }
  // Every refusal below, before the question is written, keeps the text in the field (`keepUnsent`). Refusals
  // after it is written (in `startWork`) do not: the question is already in the conversation with its ⚑.
  if (!claim(id)) {
    $.ui.toast((await textsOf($)).waitFirst)
    await keepUnsent($, id, text)
    return
  }
  try {
    // first, so that a refused Enter at the same moment writes its text after this
    await clearUnsent($, id)
    if (await running($, id)) {
      $.ui.toast((await textsOf($)).waitFirst)
      await keepUnsent($, id, text)
      return
    }
    const outline = lastOutline(await $.session.messages())
    const point = outline?.points.find(p => p.id === id)
    const base = (await read($, threadsState))[id] ?? (outline !== null && point !== undefined ? newThread(outline, point) : undefined)
    if (outline === null || outline.folder === null || base === undefined) {
      await fail($, id, (await textsOf($)).gone)
      await keepUnsent($, id, text)
      return
    }
    await update($, failureState, () => null)
    // before the question is written: a question does not stay unanswered because other checks are already running
    if (Object.keys(await read($, workState)).length >= MAX_WORK) {
      const full = (await textsOf($)).full
      $.ui.toast(full)
      await fail($, id, full)
      await keepUnsent($, id, text)
      return
    }
    await changeThread($, outline.folder, id, t => {
      const current = t ?? base

      return { ...current, flag: 'draft', turns: [...current.turns, { who: 'user', text: question }] }
    })
    const t = (await read($, threadsState))[id] ?? base
    await startWork($, { id, kind: 'answer', outline, t, pointText: pointTextOf(outline, t), question })
    await reveal($, id, 'end')
  } finally {
    release(id)
  }
}

/**
 * The text that the search and the check compare against: the point's text in the outline; for a text
 * selection or a point that is gone, its explanation (the label is cut at 20 characters).
 */
export const pointTextOf = (outline: Outline | null, t: PointThread): string =>
  outline?.points.find(p => p.id === t.id)?.text ?? t.turns.find(x => x.kind === 'explain')?.text ?? t.label

/**
 * "Close the point as is": the `⚑` and the `⚠` go away, the conversation stays. What was said until now counts as seen, so the
 * next outline does not get the finding the user decided against.
 */
export async function keepPoint($: EngineInterface, id: string): Promise<void> {
  const outline = lastOutline(await $.session.messages())
  if (outline === null || outline.folder === null || (await read($, threadsState))[id] === undefined) {
    $.ui.toast((await textsOf($)).noThread)
    return
  }
  await changeThread($, outline.folder, id, t => {
    if (t === undefined) {
      return undefined
    }
    const { conflict: _, ...rest } = t

    return { ...rest, flag: 'ok', seen: t.turns.length }
  })
}

/** The tag put in front of the message in the main chat. */
const tagOf = (t: PointThread, tx: Texts): string => tx.tag({ label: t.label, path: t.path, isSelection: t.id.startsWith('epilogi-') })

/**
 * "Write conclusion in main chat": the AI writes in 1–2 sentences what the user concluded, and the mod
 * puts it in the main chat's input field, without sending it. The panel closes: what is left, to read it and press
 * Enter, is in the main chat.
 */
export async function sendToMain($: EngineInterface, id: string): Promise<void> {
  if (!claim(id)) {
    $.ui.toast((await textsOf($)).waitFirst)
    return
  }
  let busy = false
  try {
    if (await running($, id)) {
      $.ui.toast((await textsOf($)).waitFirst)
      return
    }
    const outline = lastOutline(await $.session.messages())
    const t = (await read($, threadsState))[id]
    if (outline === null || outline.folder === null || t === undefined || t.turns.length === 0) {
      $.ui.toast((await textsOf($)).noThread)
      return
    }
    const home = (await $.env.get('HOME')) ?? ''
    const full = `${await projectDir($)}/${outline.folder}/${t.file}`
    const shown = home !== '' && full.startsWith(`${home}/`) ? `~${full.slice(home.length)}` : full
    await update($, busyState, () => id)
    busy = true
    await reveal($, id, 'end')
    const prompt = conclusionPrompt(outline, t, await read($, langState))
    const forked = await $.model.fork({ prompt })
    // Before the process's first call (after resume or /clear) there is nothing for the fork to continue;
    // the prompt already has the outline, the point and the conversation, so a plain call to the session's model is enough.
    const r = !forked.isAnswered && forked.reason === 'nothing-to-fork' ? await $.model.complete({ model: await $.session.model(), prompt }) : forked
    const said = r.isAnswered ? ` ${r.text.trim()}` : ''
    const tx = await textsOf($)
    // only fills the field: the point closes when the message reaches the chat (`closeSent` in register.tsx)
    const { isFilled } = await $.prompt.fill({ mode: 'append', text: `${tagOf(t, tx)}${said}\n${tx.details}: ${shown}` })
    // not when the user went on in the panel while the AI wrote: to another point, or to a new question
    const isLeft = typed === '' && ((await read($, unsentState))[id] ?? '') === ''
    if (isFilled && isLeft && (await read($, openState)) === id) {
      await closePanel($)
    }
  } finally {
    release(id)
    await update($, busyState, b => (b === id ? null : b))
    if (busy) {
      await reveal($, id, 'end')
    }
  }
}

/** Limit for panel agents running at the same time (cost, accidental clicks). */
const MAX_WORK = 2

const KINDS: readonly WorkKind[] = ['explain', 'answer']

/**
 * Starts the panel's agent (an explanation or an answer that checks in the data), in the background; its report
 * is caught in `agent.report`. One job per point, at most two in total.
 */
/**
 * The position of the next fact about Rome in the wait. Kept between sessions; if it can't be read or is not an
 * integer ≥ 0, it starts from the first. Never throws: the wait does not stop for a fact.
 */
async function nextFact($: EngineInterface): Promise<number> {
  try {
    const stored = await $.store.get('factNext')
    const n = typeof stored === 'number' && Number.isInteger(stored) && stored >= 0 ? stored : 0
    await $.store.set('factNext', n + 1)

    return n % FACTS.length
  } catch {
    return 0
  }
}

/** How often the wait's fact changes: 30 seconds from its start. */
const FACT_MS = 30_000
/** Number of each wait: a new job with the same key (`pending:<id>`) does not continue the old one's chain. */
let waits = 0
/** The facts in the language of the fixed texts: the same 50, in the same order. */
const factsIn = (ui: Ui): readonly string[] => (ui === 'en' ? FACTS_EN : FACTS)
const factRowsAt = new Map<string, number>()
/** The lines of the longest fact at this width and language: it always takes that many, so that what is below does not move. */
const factRows = (width: number, ui: Ui): number => {
  const known = factRowsAt.get(`${ui}:${width}`)
  if (known !== undefined) {
    return known
  }
  const rows = Math.max(1, ...factsIn(ui).map(f => textRows(f, width)))
  factRowsAt.set(`${ui}:${width}`, rows)

  return rows
}

/**
 * Every 30 seconds (FACT_MS) while job `key` runs: if its point shows in the panel, the next fact of the same sequence (so the
 * next wait continues after the last one shown). Stops as soon as the job is gone. Never throws.
 */
function rotateFact($: EngineInterface, key: string, wait: number): void {
  $.clock.after(FACT_MS, () =>
    void (async () => {
      try {
        const job = (await read($, workState))[key]
        if (job === undefined || job.wait !== wait) {
          return
        }
        if ((await read($, openState)) === job.id) {
          const fact = await nextFact($)
          await update($, workState, s => {
            const now = s[key]

            return now === undefined ? s : { ...s, [key]: { ...now, fact } }
          })
        }
        rotateFact($, key, wait)
      } catch {
        // the wait continues with the fact it has
      }
    })(),
  )
}

async function startWork(
  $: EngineInterface,
  req: { id: string; kind: WorkKind; outline: Outline; t: PointThread; pointText: string; question?: string },
): Promise<boolean> {
  await pruneWork($)
  const work = await read($, workState)
  if (Object.values(work).some(w => w.id === req.id)) {
    return false
  }
  const tx = await textsOf($)
  const words = { description: tx.describe[req.kind], failed: tx.failed[req.kind], retry: tx.retry[req.kind] }
  if (Object.keys(work).length >= MAX_WORK) {
    $.ui.toast(tx.full)
    await fail($, req.id, tx.full)
    return false
  }
  let r: Awaited<ReturnType<EngineInterface['agent']['spawn']>>
  try {
    const { transcriptPath } = await $.session.info()
    r = await $.agent.spawn({
      subagentType: verifierType,
      description: `${words.description} «${req.t.label}» [${req.id}]`,
      prompt: verifiedPrompt({
        lang: await read($, langState),
        kind: req.kind,
        outline: req.outline,
        t: req.t,
        pointText: req.pointText,
        ...(req.question === undefined ? {} : { question: req.question }),
        root: await $.session.root(),
        transcriptPath,
        width: paneColumns,
      }),
    })
  } catch (err) {
    await fail($, req.id, `${words.failed}: ${err instanceof Error ? err.message : String(err)}. ${words.retry}`)
    return false
  }
  if (r.deny !== undefined) {
    await fail($, req.id, `${words.failed}: ${r.deny.replace(/\.+$/, '')}. ${words.retry}`)
    return false
  }
  if (r.agentId !== undefined) {
    ours.add(r.agentId)
  }
  // Without an agentId in the reply, the report is found from the agent's description (workFor).
  const key = r.agentId ?? `${PENDING}${req.id}`
  // the wait's time counts from here; without a clock, from the agent's own start (lineFor)
  const started = await $.clock.now().catch(() => undefined)
  // picked here and every 30 seconds (rotateFact), not at paint time: the panel repaints often
  const fact = await nextFact($)
  waits += 1
  const wait = waits
  await update($, workState, s => ({ ...s, [key]: { id: req.id, kind: req.kind, fact, wait, ...(started === undefined ? {} : { started }) } }))
  rotateFact($, key, wait)

  return true
}

type Found = { key: string; id: string; kind: WorkKind | 'search' | 'check'; legacy: boolean }

/** Which job awaits this agent's report; also search/check from 0.3.0; undefined when it is not ours. */
async function workFor($: EngineInterface, agentId: string): Promise<Found | undefined> {
  const work = await read($, workState)
  const direct = work[agentId]
  if (direct !== undefined) {
    return { key: agentId, ...direct, legacy: false }
  }
  const agent = (await $.agent.list()).find(a => a.id === agentId)
  const named = agent === undefined ? undefined : /\[([^\]]+)\]$/.exec(agent.description)?.[1]
  if (agent === undefined || named === undefined) {
    return undefined
  }
  if (agent.description.startsWith(SEARCH) || agent.description.startsWith(CHECK)) {
    return { key: '', id: named, kind: agent.description.startsWith(SEARCH) ? 'search' : 'check', legacy: true }
  }
  const pending = work[`${PENDING}${named}`]
  const isOursToo = agent.spawnedBy === 'drilldown' || agent.description.startsWith('drilldown: ')
  if (pending !== undefined && isOursToo) {
    return { key: `${PENDING}${named}`, ...pending, legacy: false }
  }
  // our own job that was forgotten (pruneWork or a new load): the report goes again to its point
  // in the description, in the language in effect when it started
  const kind = KINDS.find(k => [TEXT.el, TEXT.en].some(x => agent.description.startsWith(x.describe[k])))

  return agent.spawnedBy === 'drilldown' && kind !== undefined ? { key: '', id: named, kind, legacy: false } : undefined
}

/**
 * A panel agent's report becomes a message of the point, along with the ⚠ of the AGREEMENT line. A report
 * that stopped or came back empty is not written: a red line shows. Returns whether it was ours; a report
 * of ours never reaches the main chat, even if the write fails.
 */
export async function takeReport($: EngineInterface, agentId: string, text: string, status: string): Promise<boolean> {
  let found: Found | undefined
  try {
    found = await workFor($, agentId)
  } catch {
    return false
  }
  if (found === undefined) {
    return false
  }
  const { key, id, kind, legacy } = found
  const tx = await textsOf($)
  const words = kind === 'explain' || kind === 'answer' ? { failed: tx.failed[kind], retry: tx.retry[kind] } : { failed: tx.failed.report, retry: tx.retry.report }
  try {
    ours.delete(agentId)
    forgetUses(agentId)
    if (!legacy) {
      await update($, workState, s => Object.fromEntries(Object.entries(s).filter(([k]) => k !== agentId && k !== key)))
    }
    if (status !== 'completed' || text.trim() === '') {
      await fail($, id, `${words.failed}: ${tx.aiStopped(status)}. ${words.retry}`)
      return true
    }
    const agreement = agreementOf(text)
    // without the AGREEMENT line the report did not finish (the agent stopped before writing it, or it is a note from the engine)
    if (!legacy && agreement === null) {
      await fail($, id, `${words.failed}: ${tx.notFinished}. ${words.retry}`)
      return true
    }
    const outline = lastOutline(await $.session.messages())
    if (outline === null || outline.folder === null) {
      await fail($, id, tx.noOutlineForReport)
      return true
    }
    await changeThread($, outline.folder, id, t => {
      if (t === undefined) {
        return undefined
      }
      const turn: Turn = legacy ? { who: 'ai', kind, text } : { who: 'ai', kind, text, checked: true }
      const next: PointThread = { ...t, turns: [...t.turns, turn] }
      if (agreement === null) {
        return next
      }
      const { conflict: _, ...rest } = next

      return agreement.agrees ? rest : { ...rest, conflict: agreement.reason ?? tx.defaultReason }
    })
    // the new message opens by itself and the panel scrolls to its start; if another point is shown, it opens when you go back
    const last = ((await read($, threadsState))[id]?.turns.length ?? 0) - 1
    const add = (s: Record<string, string[]>) => ({ ...s, [id]: [...(s[id] ?? []).filter(k => k !== `item-${last}`), `item-${last}`] })
    if ((await read($, openState)) === id) {
      await update($, foldsState, add)
    } else {
      await update($, freshState, add)
    }
    await reveal($, id, last)
  } catch {
    await fail($, id, tx.notSaved).catch(() => undefined)
  }

  return true
}

/**
 * Closes the panel and clears the open point. Our own call does not go through our own hook
 * on `ui.close`; that hook catches Claude Code's X (closing by the user).
 */
async function closePanel($: EngineInterface): Promise<void> {
  forgetTyped()
  await update($, openState, () => null)
  await $.ui.close({ id: PANE })
}

/**
 * The title above each message: without it, a search report looks like a continuation of the explanation. Short
 * (`short`, without "(from the data)") on the closed message's line, where it shares the line with the text.
 */
const turnLabel = (turn: Turn, tx: Texts, short = false): string =>
  turn.who === 'user'
    ? tx.you
    : turn.checked === true && !short
      ? turn.kind === 'explain'
        ? tx.explainChecked
        : tx.answerChecked
      : turn.kind === 'explain'
        ? tx.explain
      : turn.kind === 'search'
        ? tx.search
        : turn.kind === 'check'
          ? tx.check
          : tx.answer

/**
 * The drilldown agent's row in the list below the input field: hidden. While it runs, the list would grow and the chat
 * would shrink (and "jump" up and down); the panel already shows the progress. The agent stays in /tasks.
 * In the first moments Claude Code has not yet said which mod started it (spawnedBy is missing); then it is
 * recognized by its type, which has the mod's name in front (drilldown:verifier).
 */
export const withOwnRowHidden = <T extends { spawnedBy?: string | undefined; type: string; isHidden: boolean }>(props: T): T =>
  props.spawnedBy === 'drilldown' || props.type.startsWith('drilldown:') ? { ...props, isHidden: true } : props

export async function renderPanel($: EngineInterface, e: RenderInput<'Pane'>) {
  const elements = $.ui.resolve(e)
  const { Box, Text, Button, Input, Markdown } = elements
  const width = e.props.bodyColumns
  const { ui } = await read($, langState)
  const tx = TEXT[ui]
  // in the terminal the panel has its own ✕, so it draws no "Close"; elsewhere this was not tested
  const isTerminal = e.surface === 'terminal'
  // yellow DRILLDOWN box, first line in every view (with one panel open, Claude Code does not paint its title);
  // next to it, when a point is open, "details on this point"
  const badge = (
    <Text key="badge" bold backgroundColor={BADGE_BACKGROUND} color={BADGE_TEXT}>
      {badgeText(DRILLDOWN_LABEL)}
    </Text>
  )
  const header = (withText: boolean) =>
    withText ? (
      <Text key="header" wrap="truncate-end">
        {badge}
        <Text dimColor>{` ${tx.paneHeader}`}</Text>
      </Text>
    ) : (
      badge
    )
  // A Client is drawn only in the terminal and the desktop app: VS Code and mobile have the element in their table but
  // draw nothing for it (an empty Box), so there the plain text stands in.
  const drawsClient = e.surface === 'terminal' || e.surface === 'desktop'
  // dots that move where Client is drawn; elsewhere a fixed "…"
  const waiting = (key: string, text: string) =>
    drawsClient && 'Client' in elements ? <elements.Client key={key} module="./dots.tsx" props={{ text }} /> : <Text dimColor>{`${text}…`}</Text>
  // The text fills the panel's width; in full window up to FULL_COLUMNS. The agent gets the same width.
  // In the terminal the icons on the right have their own columns, also while there are none: the text does not wrap again
  // when one appears.
  const textWidth = isTerminal ? Math.max(1, width - MARK_COLUMNS - 1) : width
  const column = e.props.placement === 'full' ? Math.min(textWidth, FULL_COLUMNS) : textWidth
  paneColumns = column
  // The wait's line, always as tall as its longest form, so that the fact below it does not move. Where Client exists it
  // asks for fresh numbers every second (meter.tsx); elsewhere the numbers are those of this render.
  const meter = async (key: string, job: Job) => {
    const text = (await lineFor($, key, job, tx)) ?? tx.searching
    const rows = textRows(progressLine(tx, WORST), column)

    return drawsClient && 'Client' in elements ? (
      <elements.Client key="meter" module="./meter.tsx" props={{ text }} width="100%" height={rows} />
    ) : (
      <Box key="meter" minHeight={rows}>
        <Text dimColor>{text}</Text>
      </Box>
    )
  }
  const id = await read($, openState)
  if (id === null) {
    return (
      <Box flexDirection="column">
        {header(false)}
        <Text dimColor>{tx.clickPoint}</Text>
      </Box>
    )
  }
  const threads = await read($, threadsState)
  const t = threads[id]
  const sent = await read($, sentState)
  const outline = await read($, outlineState)
  const point = outline?.points.find(p => p.id === id)
  // the marks of a point (⚠ ◆N ⚑ ✓), as on its row in the outline: ◆N in its own color, the rest dim
  const marksOf = (x: PointThread) =>
    markPieces(markText(marksFor(x, sent.includes(x.id)))).map(p =>
      p.isCount ? <Text color={COUNT_COLOR}>{p.text}</Text> : <Text dimColor>{p.text}</Text>,
    )
  if (point?.kind === 'summary') {
    const old = Object.values(threads).filter(x => !x.id.startsWith('epilogi-') && !(outline?.points.some(p => p.id === x.id) ?? false))

    return (
      <Box flexDirection="column">
        {header(false)}
        <Text bold>{tx.oldPoints}</Text>
        <Text>{plain(point.text)}</Text>
        <Text> </Text>
        {old.length === 0
          ? [<Text dimColor>{tx.noOldPoints}</Text>]
          : old.map(x => (
              <Button key={x.id} plain onPress={() => openPoint($, x.id)}>
                {[<Text>{`${x.path === '' ? '' : `${x.path} `}${x.label}  `}</Text>, ...marksOf(x)]}
              </Button>
            ))}
        {isTerminal
          ? []
          : [
              <Text> </Text>,
              <Button key="close" role="dismiss" onPress={() => closePanel($)}>
                {tx.close}
              </Button>,
            ]}
      </Box>
    )
  }
  const isBusy = (await read($, busyState)) === id
  const failure = await read($, failureState)
  const work = Object.entries(await read($, workState)).find(([, w]) => w.id === id)
  const job = work?.[1]
  const unsent = (await read($, unsentState))[id] ?? ''
  const isWorking = job !== undefined
  const title = point === undefined ? (t?.label ?? id) : `${point.path === '' ? '' : `${point.path} `}${plain(point.text)}`
  const crumb = t?.crumb.split(' › ').slice(0, -1).join(' › ') ?? ''

  // "Expand / Shrink" where a "full window" placement exists: a small mark under the ✕ in the terminal, a button at the
  // bottom in the desktop app
  const isFull = e.props.placement === 'full'
  // In full window the panel keeps a grey background, so it does not look like the main chat. The side panel's grey is not
  // given to mods; this one follows dark and light themes (#373737 / #f0f0f0, measured in the terminal, 7/12/2026).
  const ground = isFull && isTerminal ? { backgroundColor: FULL_BACKGROUND } : {}
  // The bottom part: at the side it always stays on the last visible lines; elsewhere at the end, as before.
  // terminal only: the approach was tested there; the desktop app measures and paints differently. In full window the
  // same as at the side.
  const docked = isTerminal && (e.props.placement === 'dock' || e.props.placement === 'full')
  // The panel always reaches the bottom edge of the window: when the text shrinks, Claude Code does not need to
  // move the window (it does so without repainting, and the bottom part would be lost).
  const at = Math.max(0, e.props.scroll.offset)
  const { bodyRows } = e.props.scroll
  // no `rows`: the field grows with the text, and Claude Code writes only "⏎ ask" next to it, not "\⏎ new line" too
  const input = (
    <Input
      key="q"
      placeholder={tx.placeholder}
      value={unsent}
      submitLabel={tx.submit}
      onInput={value => {
        typed = value
      }}
      onSubmit={value => {
        typed = ''
        return isTerminal && value.endsWith('\\') ? newLine($, id, value) : ask($, id, value)
      }}
    />
  )
  // What can be done with the point, only when there is something to do: the user asked or commented, or there is a ⚠. With
  // neither, the AI would make up a conclusion in the user's name, and there is nothing to close.
  const isDone = t !== undefined && marksFor(t, sent.includes(id)).isDone
  const isOpen = !isDone && t !== undefined && (t.conflict !== undefined || t.turns.some(turn => turn.who === 'user'))
  const done = isDone ? (t?.flag === 'ok' ? tx.kept : tx.sent) : null
  // outside the terminal: buttons with words at the end of the text
  // horizontal spacing only: `gap` also put 2 blank lines between rows of buttons
  const buttons = (
    <Box key="buttons" flexDirection="row" columnGap={2} flexWrap="wrap">
      {isOpen
        ? [
            <Button key="send" variant="primary" onPress={() => sendToMain($, id)}>
              {tx.send}
            </Button>,
            <Button key="keep" onPress={() => keepPoint($, id)}>
              {tx.keep}
            </Button>,
          ]
        : []}
      {done === null ? [] : [<Text key="done" dimColor>{`✓ ${done}`}</Text>]}
      {e.surface === 'desktop'
        ? [
            <Button key="size" onPress={() => setFull($, !isFull)}>
              {isFull ? tx.shrink : tx.expand}
            </Button>,
          ]
        : []}
      <Button key="close" role="dismiss" onPress={() => closePanel($)}>
        {tx.close}
      </Button>
    </Box>
  )
  // The terminal's icons, in a column under the ✕. With the pointer on one, its name opens to its left and both are one
  // yellow strip. A Button swaps its two colors under the pointer by itself, so its text asks for them the other way round.
  const icon = (key: string, row: number, glyph: string, name: string, onPress?: () => unknown) => (
    <Box key={`mark-${key}`} position="absolute" top={row} left={Math.max(0, width - MARK_COLUMNS)} width={MARK_COLUMNS} height={1}>
      {onPress === undefined ? (
        <Text key={key} dimColor hover={{ dimColor: false, backgroundColor: BADGE_BACKGROUND, color: BADGE_TEXT }}>
          {` ${glyph} `}
        </Text>
      ) : (
        <Button key={key} plain label={name} onPress={onPress}>
          <Text hover={{ backgroundColor: BADGE_TEXT, color: BADGE_BACKGROUND }}>{` ${glyph} `}</Text>
        </Button>
      )}
      {/* no key of its own: a hidden Box with a key would wait for the pointer on itself */}
      <Box
        position="absolute"
        top={0}
        right={MARK_COLUMNS}
        width={Math.max(1, Math.min(name.length + 2, width - MARK_COLUMNS))}
        height={1}
        display="none"
        hover={{ display: 'flex' }}
        backgroundColor={BADGE_BACKGROUND}
      >
        <Text wrap="truncate-end" color={BADGE_TEXT}>
          {` ${name} `}
        </Text>
      </Box>
    </Box>
  )
  // The panel's first line in the terminal: it floats on the first visible line, so that the size mark stays exactly
  // under the ✕ (Claude Code's own line above cannot be drawn on). The spaces behind it hide the text that scrolls beneath.
  const top = (
    <Box key="top" position="absolute" top={at} left={0} width={width} height={1} {...ground}>
      <Text>{' '.repeat(width)}</Text>
      <Box key="heading" position="absolute" top={0} left={0} width={Math.max(1, width - MARK_COLUMNS - 1)} height={1}>
        {header(true)}
      </Box>
      {icon('size', 0, isFull ? '⇲' : '⇱', isFull ? tx.shrink : tx.expand, () => setFull($, !isFull))}
      {isOpen ? [icon('send', 1, '✎', tx.send, () => sendToMain($, id)), icon('keep', 2, '✓', tx.keep, () => keepPoint($, id))] : []}
      {/* the same ✓, now grey and alone: what was pressed is what the point got, here and on the outline */}
      {done === null ? [] : [icon('done', 1, '✓', done)]}
    </Box>
  )

  // An AI answer made to fit the panel: a table wider than the panel becomes cards
  // (one per row, "column: value"), a wider diagram does not wrap but is cut on the right.
  const answer = (text: string, base: string, room = column) =>
    splitMarkdown(text).flatMap((part, j) => {
      const key = `${base}-${j}`
      if (part.kind === 'table' && tableWidth(part) > room) {
        return part.rows.flatMap(row => [
          <Text bold>{`${plainCell(part.header[0] ?? '')} ${plainCell(row[0] ?? '')}`.trim()}</Text>,
          ...part.header.slice(1).map((head, c) => <Text>{`  ${plainCell(head)}: ${plainCell(row[c + 1] ?? '')}`}</Text>),
          <Text> </Text>,
        ])
      }
      if (part.kind === 'code' && Math.max(0, ...part.lines.map(l => l.length)) > room) {
        return [
          <Box flexDirection="column" overflowX="scroll">
            {part.lines.map(l => (
              <Text>{l === '' ? ' ' : l}</Text>
            ))}
          </Box>,
          <Text dimColor>{tx.wider}</Text>,
        ]
      }

      // the lines the AI broke are joined, so that the text fills the panel's width
      return [<Markdown key={key} text={reflow(part.text)} />]
    })

  // The messages as items that open and close: closed, one line with the label, how many ✗ and ○ it has, and the first
  // sentence; open, the verdict, the text up to the first section, and the sections (these open and close too).
  const turns = t?.turns ?? []
  const opened = new Set((await read($, foldsState))[id] ?? [])
  const countsOf = (...texts: string[]): string => {
    const found = texts.map(problemsOf)

    return tx.problems(
      found.reduce((n, p) => n + p.wrong, 0),
      found.reduce((n, p) => n + p.missing, 0),
    )
  }
  // over the whole answer: the text up to the first section and the sections, without "Sources" (there the agent rewrites the
  // same findings) and without the AGREEMENT line
  const answerCounts = (text: string): string => {
    const { intro, sections } = sectionsOf(text)

    return countsOf(intro, ...sections.filter(s => !isSourcesTitle(s.title)).map(s => s.body))
  }
  // the first sentence from the flattened text: a sentence the AI broke into lines shows whole
  const firstOf = (text: string, max: number): string => firstLine(reflow(text), max)
  const lineOf = (isOpen: boolean, turn: Turn, counts: string, take: (text: string, max: number) => string): string => {
    if (isOpen) {
      return `▾ ${turnLabel(turn, tx)}`
    }
    const prefix = `▸ ${turnLabel(turn, tx, true)}${counts === '' ? '' : ` · ${counts}`}: `

    return `${prefix}${take(turn.text, Math.max(10, column - prefix.length))}`
  }
  // the AGREEMENT line as a plain phrase, first in the open message, in the panel's language
  const verdictOf = (agreement: string | null) => {
    if (agreement === null) {
      return []
    }
    const found = agreementOf(agreement)
    if (found === null) {
      return [
        <Text dimColor>
          {agreement}
        </Text>,
      ]
    }

    return [
      found.agrees ? (
        <Text dimColor>
          {tx.agreement(true)}
        </Text>
      ) : (
        <Text color="warning">
          {tx.agreement(false, found.reason)}
        </Text>
      ),
    ]
  }
  const body = (turn: Turn, i: number, last: number) => {
    const { intro, sections, agreement } = sectionsOf(turn.text)

    return [
      ...verdictOf(agreement),
      ...(intro === '' ? [] : answer(intro, `turn-${i}`)),
      ...sections.flatMap((section, j) => {
        const key = `sec-${last}-${j}`
        const isOpen = opened.has(key)
        const counts = isSourcesTitle(section.title) ? '' : countsOf(section.body)

        return [
          <Button key={key} plain onPress={() => toggleFold($, id, key)}>
            {`${isOpen ? '▾' : '▸'} ${section.title}${counts === '' ? '' : ` · ${counts}`}`}
          </Button>,
          ...(isOpen && section.body !== ''
            ? [
                <Box key={`${key}-body`} flexDirection="column" paddingLeft={2}>
                  {answer(section.body, `turn-${i}-s${j}`, Math.max(10, column - 2))}
                </Box>,
              ]
            : []),
        ]
      }),
    ]
  }
  const drawItem = ({ first, last }: { first: number; last: number }) => {
    const head = turns[first]
    if (head === undefined) {
      return []
    }
    const reply = head.who === 'user' && last > first ? turns[last] : undefined
    const key = `item-${last}`
    const isOpen = opened.has(key)
    // the line has the key `label-<last>`: the panel scrolls there when a new message arrives
    const line = (
      <Button key={`label-${last}`} plain onPress={() => toggleFold($, id, key)}>
        {head.who === 'user' ? lineOf(isOpen, head, '', questionLine) : lineOf(isOpen, head, answerCounts(head.text), firstOf)}
      </Button>
    )
    if (!isOpen) {
      if (reply === undefined) {
        return [line]
      }
      const counts = answerCounts(reply.text)
      const prefix = `  ${counts === '' ? '' : `${counts} · `}`

      return [line, <Text dimColor>{`${prefix}${firstOf(reply.text, Math.max(10, column - prefix.length))}`}</Text>]
    }
    if (head.who === 'user') {
      return [
        line,
        <Text color="permission">{`› ${head.text}`}</Text>,
        ...(reply === undefined ? [] : [<Text dimColor>{turnLabel(reply, tx)}</Text>, ...body(reply, last, last)]),
      ]
    }

    return [line, ...body(head, first, last)]
  }

  // last, once nothing more is read: a waiting write-back starts after this drawing of the empty field
  drewUnsent($, id, unsent)

  return (
    <Box key="body" flexDirection="column" minHeight={docked ? at + bodyRows : 0} {...ground}>
      <Box key="column" flexDirection="column" width={column}>
        {isTerminal ? <Box key="top-room" height={1} /> : header(true)}
        {crumb === '' ? [] : [<Text dimColor>{`${crumb} ›`}</Text>]}
        <Text bold>{title}</Text>
        {t?.conflict === undefined && turns.length > 0 ? [] : [<Text> </Text>]}
        {t?.conflict === undefined ? [] : [<Text color="warning">{tx.disagree(isDefaultReason(t.conflict) ? tx.defaultReason : t.conflict)}</Text>]}
        {itemsOf(turns).flatMap(item => [<Box key={`above-${item.last}`} height={1} />, ...drawItem(item)])}
        {isBusy ? [waiting('dots', tx.writing)] : []}
        {work === undefined ? [] : [await meter(work[0], work[1])]}
        {job?.fact === undefined
          ? []
          : [
              <Text> </Text>,
              <Text dimColor>{tx.whileYouWait}</Text>,
              <Box key="fact" flexDirection="column" minHeight={factRows(column, ui)}>
                <Text>{factsIn(ui)[job.fact % FACTS.length] ?? ''}</Text>
              </Box>,
            ]}
        {failure !== null && failure.id === id ? [<Text color="error">{failure.text}</Text>] : []}
      </Box>
      {docked
        ? [
            <Box key="room" height={FOOTER_ROWS} />,
            // Floating on the last visible lines: on every scroll the panel repaints with the new position. It hangs from
            // the bottom edge, so it grows upwards with the field. What it hangs from has no height: a box over the whole
            // window would take the clicks on the text (tested in a terminal, 25/12/2026).
            // The spaces behind it, cut at its height, hide the text that scrolls beneath it.
            <Box key="dock" position="absolute" top={at + bodyRows} left={0} width={width} height={0}>
              <Box key="footer" position="absolute" bottom={0} left={0} width={width} flexDirection="column" overflow="hidden" {...ground}>
                <Box key="blank" position="absolute" top={0} left={0} flexDirection="column">
                  {Array.from({ length: bodyRows }, () => (
                    <Text>{' '.repeat(width)}</Text>
                  ))}
                </Box>
                <Text dimColor>{'─'.repeat(width)}</Text>
                {input}
              </Box>
            </Box>,
          ]
        : [<Text> </Text>, input, ...(isTerminal ? [] : [buttons]), <Box key="room" height={0} />]}
      {isTerminal ? [top] : []}
    </Box>
  )
}
