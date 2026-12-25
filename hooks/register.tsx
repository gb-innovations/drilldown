// drilldown: an outline of the conversation with stable point names, and a folder with everything discussed.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Outline, PointThread } from '../types'
import { hasFreshFindings, hasNewSince, isCompacted, lastOutline, markNew, namesFile, sentIds } from './history'
import { folderName, freeName } from './names'
import { renderOutline } from './outline-view'
import { headerOf, parseOutline, setHeader, stripMarkers } from './parse'
import { changeThread, drillCommand, forgetTyped, GUARD_REASON, guardTool, isRemembered, openPoint, PANE, renderPanel, runCompute, settleThreads, setupPanelAgent, takeReport, waitLine, withOwnRowHidden } from './panel'
import { countUse } from './progress'
import { keptPoints, outlinePrompt, panelFindings, type Prompted } from './prompts'
import { refreshLang, TEXT, type Lang } from './i18n'
import { createLiveMemory, liveStream } from './live'
import { OUTLINE_LABEL } from './marks'
import { appendVersion, copyFolder, dateTime, latestVersion, mergeThreads, projectDir, readThreads } from './storage'

// The same values are also declared in outline-view.tsx: the engine wants each file to declare the ones it reads.
const outlineState = atom({ plugin: 'drilldown', key: 'outline' } as const, null as Outline | null, { shape: 'outline-1' })
const threadsState = atom({ plugin: 'drilldown', key: 'threads' } as const, {} as Record<string, PointThread>, {
  shape: 'threads-1',
})
const sentState = atom({ plugin: 'drilldown', key: 'sent' } as const, [] as string[])
const openState = atom({ plugin: 'drilldown', key: 'open' } as const, null as string | null)

const textOf = (b: { type: string; text?: unknown }): string | null =>
  b.type === 'text' && typeof b.text === 'string' ? b.text : null

/** The outlines that the /compact hook put back: they pass through session.append without becoming a new version. */
const reAdded = new Set<string>()

/** The outlines the screen showed without markers while they were being written, with their original text (§7.14). */
const live = createLiveMemory()

/** Puts the markers back into text that the screen showed without them. */
const withMarks = <M extends { content: readonly { type: string; text?: unknown }[] }>(message: M): M => {
  let changed = false
  const content = message.content.map(b => {
    const text = textOf(b)
    const original = text === null ? null : live.original(text)
    if (original === null || original === text) {
      return b
    }
    changed = true
    return { ...b, text: original }
  })

  return changed ? { ...message, content } : message
}

/** What was given to the AI in the last /outline; without it, a new version changes neither `seen` nor ⚠. */
let prompted: Prompted | null = null

/** Loads the current outline, its points, and what was sent, from the history and the disk. */
async function loadState($: EngineInterface): Promise<void> {
  const messages = await $.session.messages()
  const outline = lastOutline(messages)
  const threads = outline?.folder ? await readThreads($, outline.folder) : {}
  await update($, outlineState, () => outline)
  await update($, threadsState, () => threads)
  await refreshSent($)
}

/**
 * A message the user sent reached the main chat: the points it names (by their file, as ✎ writes it) and that
 * still have a `⚑` are closed. This happens here and not when ✎ fills the field, because the user may still
 * discard that text. A point the user kept as it is keeps its flag, so its ✓ survives a rewind of the message.
 */
async function closeSent($: EngineInterface, said: string): Promise<void> {
  // in memory first: most messages name no point, and then the transcript is not read
  const named = Object.values(await read($, threadsState)).filter(t => t.flag === 'draft' && namesFile(said, t))
  if (named.length === 0) {
    return
  }
  const folder = lastOutline(await $.session.messages())?.folder ?? null
  if (folder === null) {
    return
  }
  for (const t of named) {
    await changeThread($, folder, t.id, current => (current && current.flag === 'draft' ? { ...current, flag: 'none' } : current))
  }
}

/** The text of a row's text blocks. */
const saidIn = (content: readonly { type: string; text?: unknown }[]): string =>
  content
    .map(textOf)
    .filter(text => text !== null)
    .join('\n')

/**
 * Recomputes which points were sent (one of the two sources of the ✓). Whatever is in the history is marked `sent` in the point's file.
 * After a summary the history no longer has the message, so the file counts; without a summary,
 * a `sent` that is missing from the history means a rewind, and it is removed.
 */
async function refreshSent($: EngineInterface): Promise<void> {
  const messages = await $.session.messages()
  const threads = await read($, threadsState)
  const seen = new Set(sentIds(messages, threads))
  const compacted = isCompacted(messages)
  const isSent = (t: PointThread): boolean => seen.has(t.id) || (compacted && t.sent === true)
  const folder = lastOutline(messages)?.folder ?? null
  if (folder !== null) {
    for (const t of Object.values(threads).filter(x => isSent(x) !== (x.sent === true))) {
      await changeThread($, folder, t.id, current => {
        if (current === undefined) {
          return undefined
        }
        const { sent: _, ...rest } = current

        return isSent(current) ? { ...rest, sent: true } : rest
      })
    }
  }
  await update($, sentState, () => Object.values(threads).filter(isSent).map(t => t.id))
}

/**
 * Picks a folder and a version for a new outline, writes the version to disk,
 * and returns the text with the mod's header. Fork rule: when another session
 * has written a newer version in the same folder, it continues in a `-2` copy.
 */
async function storeOutline($: EngineInterface, text: string): Promise<{ text: string; outline: Outline } | null> {
  const parsed = parseOutline(text)
  if (parsed === null) {
    return null
  }
  if (reAdded.delete(parsed.raw.trimEnd())) {
    return null
  }
  const dir = await projectDir($)
  // An outline that already has a header and whose text is already written in outline.md
  // (e.g. it comes back after /compact) is not a new version.
  const record = parsed.folder === null ? null : `${dir}/${parsed.folder}/outline.md`
  if (record !== null && (await $.fs.exists(record)) && (await $.fs.read(record)).includes(parsed.raw.trimEnd())) {
    return null
  }
  const prev = lastOutline(await $.session.messages())
  const sessionId = await $.session.id()
  const isTaken = (name: string) => $.fs.exists(`${dir}/${name}`)
  let folder = prev?.folder ?? (await folderName(dateTime(await $.clock.now()).date, parsed.title, isTaken))
  let version = (prev?.folder ? (prev.version ?? 0) : 0) + 1
  const latest = prev?.folder ? await latestVersion($, folder) : null
  if (latest !== null && latest.sessionId !== sessionId && latest.version > (prev?.version ?? 0)) {
    const fork = await freeName(folder, isTaken)
    await copyFolder($, folder, fork)
    folder = fork
    version = latest.version + 1
  }
  // New points that the AI did not mark are written `new` in the text itself, so that the "new" stays
  // after a restart too.
  const unmarked = markNew(parsed, prev).points.filter(p => p.change === 'new' && parsed.points.find(q => q.id === p.id)?.change === undefined)
  const withHeader = unmarked.reduce((t, p) => t.replace(`<!--dd:${p.id}-->`, `<!--dd:${p.id} new-->`), setHeader(text, folder, version))
  const outline = parseOutline(withHeader)
  if (outline === null) {
    return null
  }
  const marked = markNew(outline, prev)
  await appendVersion($, folder, marked, sessionId)

  return { text: withHeader, outline: marked }
}

/** For the message being drawn: the outline from the state when it is the same version (it also has the "new" marks the mod found). */
async function shownOutline($: EngineInterface, text: string): Promise<Outline | null> {
  const parsed = parseOutline(text)
  const current = await read($, outlineState)

  return parsed !== null && current !== null && current.folder === parsed.folder && current.version === parsed.version ? current : parsed
}

const langState = atom({ plugin: 'drilldown', key: 'lang' } as const, { name: '', ui: 'el' } as Lang)

/** The OUTLINE above the outline where the engine draws it (without full screen: the points cannot be clicked, the markdown has no background). */
const staticHeader = async ($: EngineInterface): Promise<string> =>
  `**${OUTLINE_LABEL}** ${TEXT[(await read($, langState)).ui].outlineHeaderStatic}\n\n`

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // the language first: the /drill description and whatever is drawn afterwards use it
    await refreshLang($)
    await $.command.register({ name: 'drill', description: TEXT[(await read($, langState)).ui].drillDescription, argumentHint: '[3.2]' })
    await setupPanelAgent($)
    await loadState($)

    return next(e)
  })

  // Language change from /config: the fixed texts change at the next draw, the AI from the next request.
  on('config.set', async ($, e, next) => {
    const r = await next(e)
    if (e.key === 'language') {
      await refreshLang($)
    }

    return r
  })

  // The name as the Task 1 test recorded it (`<plugin>:<command>`), written here so that validate can read it.
  on('skill.prompt', { skill: 'drilldown:outline' }, async $ => {
    const prev = lastOutline(await $.session.messages())
    prompted = null
    try {
      if (prev?.folder) {
        const threads = await readThreads($, prev.folder)
        const found = panelFindings(prev, threads)
        prompted = found.prompted

        return { text: outlinePrompt(await read($, langState), prev, found.text, keptPoints(prev, threads)) }
      }
    } catch {
      // without the findings, the outline is written as before
      prompted = null
    }

    return { text: outlinePrompt(await read($, langState), prev) }
  }).catch(($, e, next) => next(e))

  // While an outline is being written in the main chat, the screen shows it without the markers; the original stays in `live`.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) {
      return yield* next(e)
    }
    const stream = next(e)
    yield* liveStream(stream, (index, shown, original) => live.remember(`${e.turnId}:${e.index}:${index}`, shown, original))

    return await stream.result
  })

  on('session.append', { door: 'response' }, async ($, given, next) => {
    // Only replies of the main conversation; a subagent that quotes an outline does not change it.
    if (given.agentId !== undefined) {
      return next(given)
    }
    const e = { ...given, message: withMarks(given.message) }
    const at = e.message.content.findIndex(b => (textOf(b) ?? '').trimStart().startsWith('<!--dd:outline'))
    const block = e.message.content[at]
    const text = block === undefined ? null : textOf(block)
    if (e.message.type !== 'assistant' || text === null) {
      return next(e)
    }
    const done = await storeOutline($, text)
    if (done === null) {
      return next(e)
    }
    const content = e.message.content.map((b, i) => (i === at ? { ...b, text: done.text } : b))
    const kept = await next({ ...e, message: { ...e.message, content } })
    // after next: an error here must not call next again from .catch
    try {
      const given = prompted
      prompted = null
      if (given !== null) {
        await settleThreads($, done.outline, given)
      }
      const threads = done.outline.folder ? await readThreads($, done.outline.folder) : {}
      await update($, outlineState, () => done.outline)
      await update($, threadsState, all => mergeThreads(threads, all))
    } catch {
      // the outline was written; the marks are read again at the next opening
    }

    return kept
  }).catch(($, e, next) => next(e.agentId === undefined ? { ...e, message: withMarks(e.message) } : e))

  on('session.append', { door: 'prompt' }, async ($, e, next) => {
    const kept = await next(e)
    // only what the person typed in the main chat (`isMeta`: a notification or another session's message)
    if (e.agentId === undefined && e.message.isMeta !== true) {
      await closeSent($, saidIn(e.message.content))
    }
    await refreshSent($)

    return kept
  }).catch(($, e, next) => next(e))

  // A prompt typed while the main chat works reaches it as an attachment, delivered into the running turn. The door
  // `queue` is not used: a queued prompt can still be pulled back and discarded.
  on('session.append', { door: 'attachment' }, async ($, e, next) => {
    const kept = await next(e)
    if (e.agentId === undefined && e.message.name === 'queued_command') {
      await closeSent($, saidIn(e.message.content))
    }

    return kept
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    await refreshSent($)

    return done
  })

  // The /compact summary removes the outline when more work was done after it (Task 1, 4d):
  // we put it back, right after the summary (see below). Only an assistant message counts; the summary copies the header (4e).
  on('session.compact', async ($, e, next) => {
    const done = await next(e)
    const outline = e.agentId === undefined ? lastOutline(e.messages) : null
    const head = outline === null ? null : headerOf(outline.raw)
    if (done.messages === undefined || outline === null || outline.folder === null || head === null) {
      return done
    }
    if (done.messages.some(m => m.role === 'assistant' && m.text.includes(head))) {
      return done
    }

    // It goes right after the summary, not at the end: the conversation must end as the summary
    // left it (an automatic summary in the middle of a turn must not leave an assistant message last).
    reAdded.add(outline.raw.trimEnd())
    const [first, ...rest] = done.messages
    const back = { role: 'assistant' as const, text: outline.raw, toolUses: [] }

    return { ...done, messages: first === undefined ? [back] : [first, back, ...rest] }
  }).catch(($, e, next) => next(e))

  // /outline: with nothing new since the last outline, reprint without AI; otherwise the skill runs.
  on('command.run', { command: 'drilldown:outline' }, async ($, e, next) => {
    const messages = await $.session.messages()
    const outline = lastOutline(messages)
    if (outline === null || hasNewSince(messages)) {
      return next(e)
    }
    // anything new found in the panel also needs a new version
    if (outline.folder !== null && hasFreshFindings(await readThreads($, outline.folder))) {
      return next(e)
    }
    await refreshSent($)

    return { text: outline.raw, isTextDisplayOnly: true }
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const text = e.props.text
    if (e.props.isSummary === true || !text.includes('<!--dd:outline')) {
      return next(e)
    }
    const outline = await shownOutline($, text)
    if (outline === null) {
      return next(e)
    }
    if (e.viewport?.isFullscreen === false) {
      return next({ ...e, props: { ...e.props, text: `${await staticHeader($)}${stripMarkers(text)}` } })
    }

    return renderOutline($, e, outline, id => openPoint($, id), e.props.isFirstOfReply ? '⏺ ' : '  ')
  })

  // The /outline reprint. Claude Code puts the plugin name in front ("drilldown: "),
  // so here, in the row of our own command, the outline starts from the header wherever it is.
  on('ui.render', { component: 'CommandOutput' }, async ($, e, next) => {
    const text = e.props.text
    const at = e.props.command.endsWith('outline') ? text.indexOf('<!--dd:outline') : -1
    const outline = at < 0 ? null : await shownOutline($, text.slice(at))
    if (outline === null) {
      return next(e)
    }
    if (e.viewport?.isFullscreen === false) {
      // the OUTLINE in place of the "drilldown: " that Claude Code puts in front
      return next({ ...e, props: { ...e.props, text: `${await staticHeader($)}${stripMarkers(text.slice(at))}` } })
    }

    return renderOutline($, e, outline, id => openPoint($, id))
  })

  on('ui.render', { component: 'Pane', requestId: 'drilldown' }, async ($, e) => renderPanel($, e))

  // The wait's line asks for its numbers once a second: only that line is redrawn, not the panel. Nothing to show: no change.
  on('ui.message', async ($, e, next) => {
    if (e.component !== 'Pane' || e.requestId !== PANE || e.element !== 'meter') {
      return next(e)
    }
    const text = await waitLine($)

    return text === null ? {} : { props: { text } }
  }).catch(() => ({}))

  // Counts every subagent's tool calls for the wait's line (only the panel's agent's count is shown). Synchronous and
  // never throws, so the call goes on once, as it came.
  on('tool.call', ($, e, next) => {
    if (e.agentId !== undefined) {
      countUse(e.agentId)
    }

    return next(e)
  })

  // No row for our own agent below the input field, so that the chat does not change height while the panel checks.
  on('ui.render', { component: 'AgentRow' }, async ($, e, next) => next({ ...e, props: withOwnRowHidden(e.props) }))

  // The panel closed (with the X, with "Close", or on unload): the point is no longer open.
  on('ui.close', async ($, e, next) => {
    const closed = await next(e)
    if (e.id === 'drilldown') {
      // the panel has already closed; an error here only leaves the background in place
      forgetTyped()
      await update($, openState, () => null).catch(() => undefined)
    }

    return closed
  }).catch(() => undefined) // the close already happened in next(e): an error does not run it again

  on('command.run', { command: 'drill' }, async ($, e) => ({ text: await drillCommand($, e.args), isTextDisplayOnly: true }))

  // The search report goes to the point's file, not to the main chat.
  on('agent.report', async ($, e, next) => {
    if (await takeReport($, e.agentId, e.text, e.status)) {
      return { consumed: 'drilldown' }
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // The panel's agent is not offered to the main model: only the panel starts it.
  on('agent.offer', { agent: 'drilldown:verifier' }, () => ({ isOffered: false })).catch(() => ({ isOffered: false }))

  // Guard for the panel's agents: only reading and computing. On failure it denies for the agents we know.
  on('tool.check', ($, e, next) => guardTool($, e, () => next(e))).catch(($, e, next) =>
    (e.agentId !== undefined && isRemembered(e.agentId)) || e.tool === 'mcp__drilldown__compute' ? { decision: 'deny' as const, reason: GUARD_REASON } : next(e),
  )

  // The compute tool: only the panel's agent sees it, and it runs every command inside the sandbox.
  on('tool.offer', { tool: 'mcp__drilldown__compute' }, ($, e) => ({ isOffered: e.subagentType === 'drilldown:verifier' })).catch(() => ({ isOffered: false }))
  on('tool.run', { tool: 'mcp__drilldown__compute' }, ($, e) => runCompute($, e as { agentId?: string; command?: unknown })).catch(() => ({
    deny: 'The compute tool failed.',
  }))

}
