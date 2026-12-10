// drilldown: outline της συζήτησης με σταθερά ονόματα σημείων, και φάκελος με ό,τι συζητήθηκε.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Outline, PointThread } from '../types'
import { hasFreshFindings, hasNewSince, isCompacted, lastOutline, markNew, sentIds } from './history'
import { folderName, freeName } from './names'
import { renderOutline } from './outline-view'
import { headerOf, parseOutline, setHeader, stripMarkers } from './parse'
import { changeThread, drillCommand, GUARD_REASON, guardTool, isRemembered, openPoint, renderPanel, runCompute, settleThreads, setupPanelAgent, takeReport, withOwnRowHidden } from './panel'
import { outlinePrompt, panelFindings, type Prompted } from './prompts'
import { refreshLang, TEXT, type Lang } from './i18n'
import { createLiveMemory, liveStream } from './live'
import { OUTLINE_LABEL } from './marks'
import { appendVersion, copyFolder, dateTime, latestVersion, mergeThreads, projectDir, readThreads } from './storage'

// Οι ίδιες τιμές δηλώνονται και στο outline-view.tsx: το engine θέλει κάθε αρχείο να δηλώνει όσες διαβάζει.
const outlineState = atom({ plugin: 'drilldown', key: 'outline' } as const, null as Outline | null, { shape: 'outline-1' })
const threadsState = atom({ plugin: 'drilldown', key: 'threads' } as const, {} as Record<string, PointThread>, {
  shape: 'threads-1',
})
const sentState = atom({ plugin: 'drilldown', key: 'sent' } as const, [] as string[])
const openState = atom({ plugin: 'drilldown', key: 'open' } as const, null as string | null)

const textOf = (b: { type: string; text?: unknown }): string | null =>
  b.type === 'text' && typeof b.text === 'string' ? b.text : null

/** Τα outline που ξανάβαλε το hook του /compact: περνούν από το session.append χωρίς να γίνουν νέα έκδοση. */
const reAdded = new Set<string>()

/** Τα outline που η οθόνη έδειξε χωρίς σημάδια όσο γράφονταν, με το αρχικό τους κείμενο (§7.14). */
const live = createLiveMemory()

/** Βάζει πίσω τα σημάδια σε κείμενο που η οθόνη έδειξε χωρίς αυτά. */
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

/** Τι δόθηκε στο AI στο τελευταίο /outline· χωρίς αυτό, μια νέα έκδοση δεν αλλάζει `seen` ούτε ⚠. */
let prompted: Prompted | null = null

/** Φορτώνει από το ιστορικό και τον δίσκο το τρέχον outline, τα σημεία του και τι στάλθηκε. */
async function loadState($: EngineInterface): Promise<void> {
  const messages = await $.session.messages()
  const outline = lastOutline(messages)
  const threads = outline?.folder ? await readThreads($, outline.folder) : {}
  await update($, outlineState, () => outline)
  await update($, threadsState, () => threads)
  await refreshSent($)
}

/**
 * Ξαναϋπολογίζει το ✓. Ό,τι βρίσκεται στο ιστορικό σημειώνεται `sent` στο αρχείο του σημείου.
 * Μετά από σύνοψη το ιστορικό δεν έχει πια το μήνυμα, οπότε μετρά το αρχείο· χωρίς σύνοψη,
 * ένα `sent` που λείπει από το ιστορικό σημαίνει rewind και σβήνεται.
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
 * Διαλέγει φάκελο και έκδοση για ένα νέο outline, γράφει την έκδοση στον δίσκο,
 * και επιστρέφει το κείμενο με την κεφαλή του mod. Κανόνας fork: όταν άλλο session
 * έχει γράψει νεότερη έκδοση στον ίδιο φάκελο, συνεχίζει σε αντίγραφο `-2`.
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
  // Ένα outline που έχει ήδη κεφαλή και το κείμενό του είναι ήδη γραμμένο στο outline.md
  // (π.χ. ξαναμπαίνει μετά το /compact) δεν είναι νέα έκδοση.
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
  // Τα νέα σημεία που δεν σημείωσε το AI γράφονται `new` στο ίδιο το κείμενο, για να μείνει το «νέο»
  // και μετά από επανεκκίνηση.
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

/** Για το μήνυμα που ζωγραφίζεται: το outline της κατάστασης όταν είναι η ίδια έκδοση (έχει και τα «νέο» που βρήκε το mod). */
async function shownOutline($: EngineInterface, text: string): Promise<Outline | null> {
  const parsed = parseOutline(text)
  const current = await read($, outlineState)

  return parsed !== null && current !== null && current.folder === parsed.folder && current.version === parsed.version ? current : parsed
}

const langState = atom({ plugin: 'drilldown', key: 'lang' } as const, { name: '', ui: 'el' } as Lang)

/** Το OUTLINE πάνω από το outline όπου ζωγραφίζει το engine (χωρίς πλήρη οθόνη: τα σημεία δεν πατιούνται, το markdown δεν έχει φόντο). */
const staticHeader = async ($: EngineInterface): Promise<string> =>
  `**${OUTLINE_LABEL}** ${TEXT[(await read($, langState)).ui].outlineHeaderStatic}\n\n`

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // η γλώσσα πρώτα: η περιγραφή της /drill και ό,τι ζωγραφίζεται μετά τη χρησιμοποιούν
    await refreshLang($)
    await $.command.register({ name: 'drill', description: TEXT[(await read($, langState)).ui].drillDescription, argumentHint: '[3.2]' })
    await setupPanelAgent($)
    await loadState($)

    return next(e)
  })

  // Αλλαγή της γλώσσας από το /config: τα σταθερά κείμενα αλλάζουν στην επόμενη ζωγραφική, το AI από το επόμενο αίτημα.
  on('config.set', async ($, e, next) => {
    const r = await next(e)
    if (e.key === 'language') {
      await refreshLang($)
    }

    return r
  })

  // Το όνομα όπως το κατέγραψε η δοκιμή του Task 1 (`<plugin>:<εντολή>`), γραμμένο εδώ για να το διαβάζει το validate.
  on('skill.prompt', { skill: 'drilldown:outline' }, async $ => {
    const prev = lastOutline(await $.session.messages())
    prompted = null
    try {
      if (prev?.folder) {
        const found = panelFindings(prev, await readThreads($, prev.folder))
        prompted = found.prompted

        return { text: outlinePrompt(await read($, langState), prev, found.text) }
      }
    } catch {
      // χωρίς τα ευρήματα, το outline γράφεται όπως πριν
      prompted = null
    }

    return { text: outlinePrompt(await read($, langState), prev) }
  }).catch(($, e, next) => next(e))

  // Όσο γράφεται ένα outline στο κύριο chat, η οθόνη το δείχνει χωρίς τα σημάδια· το αρχικό μένει στο `live`.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) {
      return yield* next(e)
    }
    const stream = next(e)
    yield* liveStream(stream, (index, shown, original) => live.remember(`${e.turnId}:${e.index}:${index}`, shown, original))

    return await stream.result
  })

  on('session.append', { door: 'response' }, async ($, given, next) => {
    // Μόνο απαντήσεις της κύριας συζήτησης· ένας subagent που παραθέτει ένα outline δεν το αλλάζει.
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
    // μετά το next: ένα λάθος εδώ δεν πρέπει να ξανακαλέσει το next από το .catch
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
      // το outline γράφτηκε· τα σημάδια ξαναδιαβάζονται στο επόμενο άνοιγμα
    }

    return kept
  }).catch(($, e, next) => next(e.agentId === undefined ? { ...e, message: withMarks(e.message) } : e))

  on('session.append', { door: 'prompt' }, async ($, e, next) => {
    const kept = await next(e)
    await refreshSent($)

    return kept
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    await refreshSent($)

    return done
  })

  // Η σύνοψη του /compact σβήνει το outline όταν μετά από αυτό έγινε κι άλλη δουλειά (Task 1, 4δ):
  // το ξαναβάζουμε στο τέλος. Μετρά μόνο μήνυμα assistant· η σύνοψη αντιγράφει την κεφαλή (4ε).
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

    // Μπαίνει αμέσως μετά τη σύνοψη, όχι στο τέλος: η συζήτηση πρέπει να τελειώνει όπως την άφησε
    // η σύνοψη (μια αυτόματη σύνοψη στη μέση ενός γύρου δεν πρέπει να αφήνει τελευταίο μήνυμα assistant).
    reAdded.add(outline.raw.trimEnd())
    const [first, ...rest] = done.messages
    const back = { role: 'assistant' as const, text: outline.raw, toolUses: [] }

    return { ...done, messages: first === undefined ? [back] : [first, back, ...rest] }
  }).catch(($, e, next) => next(e))

  // /outline: χωρίς κάτι νέο από το τελευταίο outline, ξανατύπωμα χωρίς AI· αλλιώς τρέχει το skill.
  on('command.run', { command: 'drilldown:outline' }, async ($, e, next) => {
    const messages = await $.session.messages()
    const outline = lastOutline(messages)
    if (outline === null || hasNewSince(messages)) {
      return next(e)
    }
    // και ό,τι νέο βρέθηκε στο πάνελ θέλει νέα έκδοση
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

  // Το ξανατύπωμα του /outline. Το Claude Code βάζει μπροστά το όνομα του plugin («drilldown: »),
  // οπότε εδώ, στη γραμμή της δικής μας εντολής, το outline ξεκινά από την κεφαλή όπου κι αν είναι.
  on('ui.render', { component: 'CommandOutput' }, async ($, e, next) => {
    const text = e.props.text
    const at = e.props.command.endsWith('outline') ? text.indexOf('<!--dd:outline') : -1
    const outline = at < 0 ? null : await shownOutline($, text.slice(at))
    if (outline === null) {
      return next(e)
    }
    if (e.viewport?.isFullscreen === false) {
      // το OUTLINE στη θέση του «drilldown: » που βάζει μπροστά το Claude Code
      return next({ ...e, props: { ...e.props, text: `${await staticHeader($)}${stripMarkers(text.slice(at))}` } })
    }

    return renderOutline($, e, outline, id => openPoint($, id))
  })

  on('ui.render', { component: 'Pane', requestId: 'drilldown' }, async ($, e) => renderPanel($, e))

  // Χωρίς γραμμή του δικού μας agent κάτω από το πεδίο, ώστε το chat να μην αλλάζει ύψος όσο ελέγχει το πάνελ.
  on('ui.render', { component: 'AgentRow' }, async ($, e, next) => next({ ...e, props: withOwnRowHidden(e.props) }))

  // Το πάνελ έκλεισε (με το Χ, με «Κλείσε» ή στο ξεφόρτωμα): το σημείο δεν είναι πια ανοιχτό.
  on('ui.close', async ($, e, next) => {
    const closed = await next(e)
    if (e.id === 'drilldown') {
      // το πάνελ έχει ήδη κλείσει· ένα λάθος εδώ αφήνει μόνο το φόντο στη θέση του
      await update($, openState, () => null).catch(() => undefined)
    }

    return closed
  }).catch(() => undefined) // το κλείσιμο έγινε ήδη στο next(e): ένα λάθος δεν το ξανατρέχει

  on('command.run', { command: 'drill' }, async ($, e) => ({ text: await drillCommand($, e.args), isTextDisplayOnly: true }))

  // Η αναφορά του ψαξίματος πηγαίνει στο αρχείο του σημείου, όχι στο κύριο chat.
  on('agent.report', async ($, e, next) => {
    if (await takeReport($, e.agentId, e.text, e.status)) {
      return { consumed: 'drilldown' }
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // Ο agent του πάνελ δεν προσφέρεται στο κύριο μοντέλο: τον ξεκινά μόνο το πάνελ.
  on('agent.offer', { agent: 'drilldown:verifier' }, () => ({ isOffered: false })).catch(() => ({ isOffered: false }))

  // Φύλαξη των agents του πάνελ: μόνο ανάγνωση και υπολογισμοί. Σε αποτυχία αρνείται για όσους ξέρουμε.
  on('tool.check', ($, e, next) => guardTool($, e, () => next(e))).catch(($, e, next) =>
    (e.agentId !== undefined && isRemembered(e.agentId)) || e.tool === 'mcp__drilldown__compute' ? { decision: 'deny' as const, reason: GUARD_REASON } : next(e),
  )

  // Το εργαλείο υπολογισμών: μόνο ο agent του πάνελ το βλέπει, και τρέχει κάθε εντολή μέσα στο κλουβί.
  on('tool.offer', { tool: 'mcp__drilldown__compute' }, ($, e) => ({ isOffered: e.subagentType === 'drilldown:verifier' })).catch(() => ({ isOffered: false }))
  on('tool.run', { tool: 'mcp__drilldown__compute' }, ($, e) => runCompute($, e as { agentId?: string; command?: unknown })).catch(() => ({
    deny: 'Το εργαλείο υπολογισμών απέτυχε.',
  }))

}
