// Το πάνελ «Λεπτομέρειες»: εξήγηση ενός σημείου και ερωτήσεις, με το AI της συνεδρίας (fork).
// Τίποτα από εδώ δεν μπαίνει στη συζήτηση· όλα γράφονται στο αρχείο του σημείου.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Outline, OutlinePoint, PointThread, Turn } from '../types'
import { lastOutline } from './history'
import { latin, pointFile } from './names'
import { plainCell, reflow, splitMarkdown, tableWidth } from './fit'
import { agreementOf } from './agreement'
import { FACTS, FACTS_EN } from './facts'
import { footerRows, textRows } from './footer'
import { TEXT, type Lang, type Texts, type Ui } from './i18n'
import { firstLine, isSourcesTitle, itemsOf, problemsOf, questionLine, sectionsOf } from './fold'
import { BADGE_BACKGROUND, BADGE_TEXT, badgeText, COUNT_COLOR, DRILLDOWN_LABEL } from './marks'
import { conclusionPrompt, verifiedPrompt, VERIFIER_PROMPT, type Prompted } from './prompts'
import { mergeThreads, projectDir, readThreads, writeThread } from './storage'

export const PANE = 'drilldown'
// ίδια δήλωση με το i18n.ts και το register.tsx
const langState = atom({ plugin: 'drilldown', key: 'lang' } as const, { name: '', ui: 'el' } as Lang)

/** Ο λόγος ενός ⚠ όταν το AI δεν έγραψε λόγο: αποθηκεύεται στη γλώσσα της στιγμής, φαίνεται στη γλώσσα της ρύθμισης. */
const isDefaultReason = (reason: string): boolean => reason === TEXT.el.defaultReason || reason === TEXT.en.defaultReason

/** Το φόντο του πάνελ σε όλο το παράθυρο: το γκρι των μηνυμάτων του χρήστη, που ακολουθεί το θέμα. */
const FULL_BACKGROUND = 'userMessageBackground'
/** Σε όλο το παράθυρο το κείμενο φτάνει ως εδώ: πιο μακριές γραμμές διαβάζονται δύσκολα. */
const FULL_COLUMNS = 110

/** Η επιλογή «Μεγάλωσε / Μίκρυνε», για πάντα (και σε νέες συζητήσεις). */
const FULL_KEY = 'paneFull'

/** Αν ο χρήστης θέλει το πάνελ σε όλο το παράθυρο. Ό,τι δεν διαβάζεται μετρά ως «στο πλάι». */
async function wantsFull($: EngineInterface): Promise<boolean> {
  try {
    return (await $.store.get(FULL_KEY)) === true
  } catch {
    return false
  }
}

/**
 * Κάθε άνοιγμα του πάνελ: σε όλο το παράθυρο αν το θέλει ο χρήστης, αλλιώς στο πλάι. Το Claude Code το μεγαλώνει μόνο
 * μετά από κλικ ή πλήκτρο του χρήστη, και το Escape το γυρίζει στο πλάι χωρίς να αλλάζει την επιλογή.
 */
async function openPane($: EngineInterface, full?: boolean): Promise<void> {
  const isFull = full ?? (await wantsFull($))
  await $.ui.open({ id: PANE, title: (await textsOf($)).paneTitle, columns: WIDE, ...(isFull ? { placement: 'full' as const } : {}) })
}

/**
 * «Μεγάλωσε» / «Μίκρυνε»: κρατά την επιλογή, ξανανοίγει το πάνελ έτσι, και το πάει στην αρχή του σημείου. Χωρίς αυτό,
 * όποιος είχε κυλήσει ως το τέλος στο πλάι έβλεπε άδειο παράθυρο: στο φαρδύ πάνελ το κείμενο πιάνει λιγότερες γραμμές,
 * και η θέση κύλισης έμενε πιο κάτω από το τέλος του (δοκιμή σε τερματικό, 7/12/2026).
 */
export async function setFull($: EngineInterface, full: boolean): Promise<void> {
  try {
    await $.store.set(FULL_KEY, full)
  } catch {
    // χωρίς store η επιλογή ισχύει μόνο τώρα
  }
  await openPane($, full)
  const id = await read($, openState)
  if (id !== null) {
    await reveal($, id, 'start')
  }
}

/** Τα σταθερά κείμενα στη γλώσσα της ρύθμισης. */
async function textsOf($: EngineInterface): Promise<Texts> {
  return TEXT[(await read($, langState)).ui]
}
/** Όσο πλάτος γίνεται: το engine το περιορίζει στο 45% του τερματικού, και ό,τι σύρει ο χρήστης κερδίζει. */
const WIDE = 200

/** Το πλάτος του πάνελ όπως το είδε η τελευταία ζωγραφική: το AI γράφει γι' αυτό. */
let paneColumns = 60

// Οι ίδιες τιμές με το register.tsx (το engine θέλει δήλωση σε κάθε αρχείο που τις χρησιμοποιεί).
const outlineState = atom({ plugin: 'drilldown', key: 'outline' } as const, null as Outline | null, { shape: 'outline-1' })
const threadsState = atom({ plugin: 'drilldown', key: 'threads' } as const, {} as Record<string, PointThread>, {
  shape: 'threads-1',
})
const openState = atom({ plugin: 'drilldown', key: 'open' } as const, null as string | null)
const busyState = atom({ plugin: 'drilldown', key: 'busy' } as const, null as string | null)
const failureState = atom({ plugin: 'drilldown', key: 'failure' } as const, null as { id: string; text: string } | null)
/** Σημείο → ποια στοιχεία (`item-<last>`) και ενότητες (`sec-<last>-<j>`) είναι ανοιχτά στο πάνελ. */
const foldsState = atom({ plugin: 'drilldown', key: 'folds' } as const, {} as Record<string, string[]>)
/** Σημείο → στοιχεία που ήρθαν όσο το πάνελ έδειχνε άλλο σημείο: ανοίγουν όταν ξαναπάς σε αυτό. */
const freshState = atom({ plugin: 'drilldown', key: 'fresh' } as const, {} as Record<string, string[]>)
const workState = atom({ plugin: 'drilldown', key: 'work' } as const, {} as Record<string, { id: string; kind: WorkKind; fact?: number; wait?: number }>)

/** Δουλειά του πάνελ στο παρασκήνιο: εξήγηση ή απάντηση από τα δεδομένα. */
type WorkKind = 'explain' | 'answer'

/** Σημεία που ξεκινούν κάτι αυτή τη στιγμή (κλικ, ερώτηση, «Στείλε»): ελέγχεται πριν από κάθε await. */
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

/** Οι agents του πάνελ που ξεκίνησαν σε αυτή τη φόρτωση (η φύλαξη αρνείται γι' αυτούς και όταν αποτύχει). */
const ours = new Set<string>()
/** Ο τύπος agent του πάνελ· `general-purpose` αν δεν καταχωρίστηκε ο δικός μας. */
let verifierType = 'general-purpose'
/** Αν υπάρχει το κλουβί του macOS· τότε οι agents του πάνελ υπολογίζουν με το δικό μας εργαλείο, όχι με Bash. */
let sandboxed = false
/** Ο φάκελος όπου επιτρέπονται εγγραφές μέσα στο κλουβί (προσωρινά αρχεία του shell και των εντολών). */
let scratch = ''

const SANDBOX = '/usr/bin/sandbox-exec'
/** Το εργαλείο υπολογισμών του πάνελ, όπως το ονομάζει το engine (`mcp__<plugin>__<name>`). */
export const COMPUTE = 'mcp__drilldown__compute'
/**
 * Το κλουβί: καμία εγγραφή αρχείου έξω από το `scratch`, κανένα δίκτυο, κανένα σήμα σε άλλες διεργασίες,
 * κανένα Apple event, καμία αλλαγή ρυθμίσεων του συστήματος, και όχι τα εργαλεία που αλλάζουν κάτι μέσω άλλων.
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
/** Τα εργαλεία που επιτρέπονται πάντα στους agents του πάνελ (και η παράδοση της αναφοράς). */
// WebSearch/WebFetch περνούν από τους κανόνες του χρήστη και το auto mode (`pass()`), όπως στο κύριο chat
const ALLOWED = new Set(['Read', 'Grep', 'Glob', 'ToolSearch', 'SubagentHandback', 'WebSearch', 'WebFetch'])
export const GUARD_REASON =
  'Το πάνελ μόνο διαβάζει. Επιτρέπονται: Read, Grep, Glob, αναζήτηση και ανάγνωση σελίδων (WebSearch, WebFetch) με τους κανόνες σου, και υπολογισμοί (python3, jq, grep, wc) με το εργαλείο υπολογισμών, χωρίς εγγραφή αρχείων.'
const COMPUTE_ONLY = 'Το εργαλείο υπολογισμών είναι μόνο για το πάνελ «Λεπτομέρειες» του drilldown.'
const COMPUTE_TEXT =
  'Τρέχει μία εντολή shell (zsh) μόνο για ανάγνωση και υπολογισμούς: python3 (και `python3 - <<EOF`), jq, grep, wc, awk, sort, git log. Δεν γράφει αρχεία (μόνο στο $TMPDIR), δεν έχει δίκτυο. Επιστρέφει την έξοδο και τον κωδικό εξόδου.'
const OUTPUT_LIMIT = 30000

export const panelAgentType = (): string => verifierType

/**
 * Καταχωρίζει το εργαλείο υπολογισμών (όταν υπάρχει κλουβί) και τον τύπο agent του πάνελ· τίποτα από αυτά
 * δεν σταματά την έναρξη. Χωρίς κλουβί, ο agent έχει Bash, που η φύλαξη αφήνει μόνο για ανάγνωση.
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
          inputSchema: { type: 'object', properties: { command: { type: 'string', description: 'Η εντολή' } }, required: ['command'] },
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
      description: 'drilldown: εξήγηση και έλεγχος ενός σημείου στα δεδομένα (μόνο για το πάνελ)',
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

/** Τρέχει την εντολή του εργαλείου υπολογισμών μέσα στο κλουβί, για agents του πάνελ μόνο. */
export async function runCompute($: EngineInterface, e: { agentId?: string; command?: unknown }): Promise<{ result: string } | { deny: string }> {
  if (!sandboxed) {
    return { deny: 'Δεν υπάρχει κλουβί (sandbox-exec) σε αυτόν τον υπολογιστή.' }
  }
  if (e.agentId === undefined || !(await isOurs($, e.agentId))) {
    return { deny: COMPUTE_ONLY }
  }
  if (typeof e.command !== 'string' || e.command.trim() === '') {
    return { deny: 'Λείπει η εντολή.' }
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
    return { deny: `Η εντολή δεν τελείωσε: ${err instanceof Error ? err.message : String(err)}` }
  }
  const text = [`κωδικός εξόδου: ${r.exitCode}`, r.stdout, r.stderr === '' ? '' : `[stderr]\n${r.stderr}`].filter(x => x !== '').join('\n')

  return { result: text.length > OUTPUT_LIMIT ? `${text.slice(0, OUTPUT_LIMIT)}\n[κόπηκε στους ${OUTPUT_LIMIT} χαρακτήρες]` : text }
}

export const isRemembered = (agentId: string): boolean => ours.has(agentId)

/** Αν ο agent είναι του πάνελ: ξεκίνησε εδώ, περιμένουμε την αναφορά του, ή η λίστα λέει ότι τον ξεκίνησε το drilldown. */
export async function isOurs($: EngineInterface, agentId: string): Promise<boolean> {
  if (ours.has(agentId) || (await read($, workState))[agentId] !== undefined) {
    return true
  }
  const agent = (await $.agent.list()).find(a => a.id === agentId)

  return agent !== undefined && (agent.spawnedBy === 'drilldown' || /^drilldown: .*\[[^\]]+\]$/.test(agent.description))
}

/**
 * Η φύλαξη. Για agents του πάνελ: ανάγνωση και η παράδοση της αναφοράς όπως τα κρίνει η συνεδρία· το εργαλείο
 * υπολογισμών επιτρέπεται, εκτός αν οι κανόνες του χρήστη το αρνούνται· το Bash μόνο όταν το Claude Code το
 * χαρακτηρίζει ανάγνωση· όλα τα άλλα όχι. Το εργαλείο υπολογισμών δεν το καλεί κανείς άλλος.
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

/** Νέα συζήτηση σημείου: διαδρομή από τους γονείς ως το σημείο. */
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

/** Ουρά εγγραφών ανά σημείο: κάθε εγγραφή γράφει την τελευταία μορφή της συζήτησης, με τη σειρά. */
const writes = new Map<string, Promise<void>>()

/**
 * Αλλάζει τη συζήτηση ενός σημείου πάνω στην τελευταία της μορφή, όχι σε αντίγραφο που πάρθηκε πριν
 * από μια αναμονή, και γράφει το αρχείο. Το `change` επιστρέφει undefined για «καμία αλλαγή».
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
 * Μετά από νέα έκδοση του outline: όσα δόθηκαν στο AI μετρούν ως «είδε» (`seen`), και ένα ⚠ που είδε
 * σβήνει όταν η έκδοση σημείωσε το σημείο «διορθώθηκε» ή «άλλαξε» — εκτός αν από τότε ήρθε νέα αναφορά
 * που διαφωνεί. Διαβάζει από τον δίσκο: το atom μπορεί να είναι άδειο ή άλλου φακέλου (fork).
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
 * Κυλά το πάνελ μετά από αλλαγή στο σημείο που δείχνει: στην αρχή, στο τέλος, ή στην αρχή του μηνύματος i, ώστε να
 * φαίνεται το σωστό κομμάτι (χωρίς αυτήν, όταν το κείμενο μικραίνει, μένουν κενές γραμμές πάνω από το κάτω μέρος). Για το
 * τέλος, το κενό `room` και όχι `'end'`: εκείνο ακολουθεί το τέλος όσο μεγαλώνει το κείμενο χωρίς να ξαναζωγραφίζει, και
 * το κάτω μέρος θα έμενε σε παλιά θέση. Δεν πετά ποτέ σφάλμα.
 */
/**
 * Ανοίγει ή κλείνει ένα στοιχείο (`item-<last>`) ή μια ενότητα (`sec-<last>-<j>`) του σημείου. Όταν κλείνει, το πάνελ
 * κυλά όσο χρειάζεται ώστε η γραμμή του να φαίνεται (αλλιώς μπορεί να μείνουν κενές γραμμές στη θέση του).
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

/** Λίγο παραπάνω από μία ζωγραφική του πάνελ στο τερματικό (έως 30 τον δευτερόλεπτο). */
const REDRAW_MS = 80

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
            ? ({ in: PANE, to: { key: `label-${to}` }, block: 'start' } as const)
            : ({ in: PANE, to: { key: to.key }, block: 'nearest' } as const)
    // μετά από μία ζωγραφική: η κύλιση υπολογίζεται πάνω σε ό,τι φαίνεται, και αμέσως μετά από μια αλλαγή φαίνεται
    // ακόμα το παλιό κείμενο (δοκιμάστηκε στο spikes/pane-footer, commit 69b42ae, σβησμένο πια)
    $.clock.after(REDRAW_MS, () => void $.ui.scroll(target).catch(() => undefined))
  } catch {
    // κλειστό πάνελ, ή κανείς δεν κυλά (τεστ): τίποτα δεν σταματά γι' αυτό
  }
}

type Fresh = { t: PointThread; point: OutlinePoint }

const ENDED = new Set(['completed', 'failed', 'killed'])

/**
 * Ξεχνά δουλειές που ο agent τους τελείωσε χωρίς αναφορά (π.χ. έκλεισε το Claude Code), ώστε να μην κρατούν
 * το σημείο σε «Ψάχνω και ελέγχω» ούτε μία από τις δύο θέσεις. Αν η αναφορά έρθει αργότερα, γράφεται κανονικά.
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
  }
}

/** Αν τρέχει δουλειά του πάνελ για το σημείο (αφού ξεχαστούν όσες τελείωσαν χωρίς αναφορά). */
async function running($: EngineInterface, id: string): Promise<boolean> {
  await pruneWork($)

  return Object.values(await read($, workState)).some(w => w.id === id)
}

/**
 * Ανοίγει το πάνελ σε μια συζήτηση. Αν δεν έχει ακόμα εξήγηση (και δεν τρέχει τίποτα), τη φτιάχνει (`make`)
 * και ζητά εξήγηση από τον agent του πάνελ, που ελέγχει στα δεδομένα.
 */
async function openThread($: EngineInterface, id: string, make: (outline: Outline) => Fresh | null): Promise<void> {
  const mine = claim(id)
  try {
    // κάθε άνοιγμα σημείου ξεκινά με κλειστά στοιχεία, εκτός από όσα ήρθαν όσο έβλεπες άλλο σημείο· πριν φανεί το σημείο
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

/** Κλικ σε σημείο: ανοίγει το πάνελ· την πρώτη φορά ζητά εξήγηση από το AI. Η γραμμή σύνοψης ανοίγει τα παλιά σημεία. */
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

/** Πάνελ για κείμενο που επέλεξε ο χρήστης με το ποντίκι (`/drill`). */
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

/** Κλικ στη γραμμή σύνοψης: το πάνελ δείχνει τη σύνοψη και τα παλιά σημεία που έχουν συζήτηση. */
export async function openSummary($: EngineInterface): Promise<void> {
  const outline = lastOutline(await $.session.messages())
  const summary = outline?.points.find(p => p.kind === 'summary')
  await update($, openState, () => summary?.id ?? 'summary')
  await openPane($)
}

/** `/drill` χωρίς όρισμα: η επιλογή του ποντικιού· `/drill 3.2`: το σημείο. Επιστρέφει τη γραμμή της εντολής. */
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

/** Σχόλιο ή ερώτηση στο πάνελ: μπαίνει `⚑` και απαντά το AI. Χωρίς συζήτηση ακόμα, η ερώτηση την ξεκινά. */
export async function ask($: EngineInterface, id: string, text: string): Promise<void> {
  const question = text.trim()
  if (question === '') {
    return
  }
  if (!claim(id)) {
    $.ui.toast((await textsOf($)).waitFirst)
    return
  }
  try {
    if (await running($, id)) {
      $.ui.toast((await textsOf($)).waitFirst)
      return
    }
    const outline = lastOutline(await $.session.messages())
    const point = outline?.points.find(p => p.id === id)
    const base = (await read($, threadsState))[id] ?? (outline !== null && point !== undefined ? newThread(outline, point) : undefined)
    if (outline === null || outline.folder === null || base === undefined) {
      await fail($, id, (await textsOf($)).gone)
      return
    }
    await update($, failureState, () => null)
    // πριν γραφτεί η ερώτηση: μια ερώτηση δεν μένει χωρίς απάντηση επειδή τρέχουν ήδη άλλοι έλεγχοι
    if (Object.keys(await read($, workState)).length >= MAX_WORK) {
      const full = (await textsOf($)).full
      $.ui.toast(full)
      await fail($, id, full)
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
 * Το κείμενο με το οποίο συγκρίνουν το ψάξιμο και ο έλεγχος: του σημείου στο outline· για επιλογή
 * κειμένου ή σημείο που έφυγε, η εξήγησή του (η ετικέτα είναι κομμένη στους 20 χαρακτήρες).
 */
export const pointTextOf = (outline: Outline | null, t: PointThread): string =>
  outline?.points.find(p => p.id === t.id)?.text ?? t.turns.find(x => x.kind === 'explain')?.text ?? t.label

/** «Εντάξει, δεν χρειάζεται αλλαγή»: φεύγουν το `⚑` και το `⚠`, η συζήτηση μένει. */
export async function markOk($: EngineInterface, id: string): Promise<void> {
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

    return { ...rest, flag: 'ok' }
  })
  await reveal($, id, 'end')
}

/** Η ετικέτα που μπαίνει μπροστά στο μήνυμα του κύριου chat. */
const tagOf = (t: PointThread, tx: Texts): string => tx.tag({ label: t.label, path: t.path, isSelection: t.id.startsWith('epilogi-') })

/**
 * «Στείλε στο κύριο chat»: το AI γράφει σε 1–2 προτάσεις τι κατέληξε ο χρήστης, και το mod
 * το βάζει στο πεδίο του κύριου chat, χωρίς να το στείλει. Ο χρήστης πατά Enter.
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
    // Πριν την πρώτη κλήση της διεργασίας (μετά από resume ή /clear) δεν υπάρχει τι να συνεχίσει το fork·
    // το prompt έχει ήδη outline, σημείο και συζήτηση, άρα αρκεί μια απλή κλήση στο μοντέλο της συνεδρίας.
    const r = !forked.isAnswered && forked.reason === 'nothing-to-fork' ? await $.model.complete({ model: await $.session.model(), prompt }) : forked
    const said = r.isAnswered ? ` ${r.text.trim()}` : ''
    const tx = await textsOf($)
    await $.prompt.fill({ mode: 'append', text: `${tagOf(t, tx)}${said}\n${tx.details}: ${shown}` })
    await changeThread($, outline.folder, id, current => current && { ...current, flag: 'none' })
  } finally {
    release(id)
    await update($, busyState, b => (b === id ? null : b))
    if (busy) {
      await reveal($, id, 'end')
    }
  }
}

/** Όριο για agents του πάνελ που τρέχουν μαζί (κόστος, κλικ κατά λάθος). */
const MAX_WORK = 2

const KINDS: readonly WorkKind[] = ['explain', 'answer']

/**
 * Ξεκινά τον agent του πάνελ (εξήγηση ή απάντηση που ελέγχει στα δεδομένα), στο παρασκήνιο· η αναφορά
 * του πιάνεται στο `agent.report`. Ένα σημείο μία δουλειά, το πολύ δύο συνολικά.
 */
/**
 * Η θέση του επόμενου fact για τη Ρώμη στην αναμονή. Κρατιέται ανάμεσα στις συνεδρίες· αν δεν διαβάζεται ή δεν είναι
 * ακέραιος ≥ 0, ξεκινά από το πρώτο. Δεν πετά ποτέ σφάλμα: η αναμονή δεν σταματά για ένα fact.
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

/** Κάθε πόσο αλλάζει το fact της αναμονής: 30 δευτερόλεπτα από την αρχή της. */
const FACT_MS = 30_000
/** Αριθμός κάθε αναμονής: μια νέα δουλειά με το ίδιο κλειδί (`pending:<id>`) δεν συνεχίζει την αλυσίδα της παλιάς. */
let waits = 0
/** Τα facts στη γλώσσα των σταθερών κειμένων: τα ίδια 50, με την ίδια σειρά. */
const factsIn = (ui: Ui): readonly string[] => (ui === 'en' ? FACTS_EN : FACTS)
const factRowsAt = new Map<string, number>()
/** Οι γραμμές του μακρύτερου fact σε αυτό το πλάτος και τη γλώσσα: τόσες πιάνει πάντα, για να μη μετακινείται ό,τι είναι από κάτω. */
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
 * Κάθε λεπτό όσο τρέχει η δουλειά `key`: αν το σημείο της φαίνεται στο πάνελ, το επόμενο fact της ίδιας σειράς (έτσι η
 * επόμενη αναμονή συνεχίζει μετά το τελευταίο που φάνηκε). Σταματά μόλις φύγει η δουλειά. Δεν πετά ποτέ σφάλμα.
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
        // η αναμονή συνεχίζει με το fact που έχει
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
  // Χωρίς agentId στην απάντηση, η αναφορά βρίσκεται από την περιγραφή του agent (workFor).
  const key = r.agentId ?? `${PENDING}${req.id}`
  // διαλέγεται εδώ και κάθε 30 δευτερόλεπτα (rotateFact), όχι στη ζωγραφική: το πάνελ ξαναζωγραφίζεται συχνά
  const fact = await nextFact($)
  waits += 1
  const wait = waits
  await update($, workState, s => ({ ...s, [key]: { id: req.id, kind: req.kind, fact, wait } }))
  rotateFact($, key, wait)

  return true
}

type Found = { key: string; id: string; kind: WorkKind | 'search' | 'check'; legacy: boolean }

/** Ποια δουλειά περιμένει την αναφορά αυτού του agent· και ψάξιμο/έλεγχος της 0.3.0· undefined όταν δεν είναι δική μας. */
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
  // δική μας δουλειά που ξεχάστηκε (pruneWork ή νέα φόρτωση): η αναφορά πάει πάλι στο σημείο της
  // στην περιγραφή, στη γλώσσα που ίσχυε όταν ξεκίνησε
  const kind = KINDS.find(k => [TEXT.el, TEXT.en].some(x => agent.description.startsWith(x.describe[k])))

  return agent.spawnedBy === 'drilldown' && kind !== undefined ? { key: '', id: named, kind, legacy: false } : undefined
}

/**
 * Η αναφορά ενός agent του πάνελ γίνεται μήνυμα του σημείου, μαζί με το ⚠ της γραμμής ΣΥΜΦΩΝΙΑ. Αναφορά
 * που σταμάτησε ή ήρθε κενή δεν γράφεται: φαίνεται κόκκινη γραμμή. Επιστρέφει αν ήταν δική μας· μια δική
 * μας αναφορά δεν φτάνει ποτέ στο κύριο chat, ακόμη κι αν η εγγραφή αποτύχει.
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
    if (!legacy) {
      await update($, workState, s => Object.fromEntries(Object.entries(s).filter(([k]) => k !== agentId && k !== key)))
    }
    if (status !== 'completed' || text.trim() === '') {
      await fail($, id, `${words.failed}: ${tx.aiStopped(status)}. ${words.retry}`)
      return true
    }
    const agreement = agreementOf(text)
    // χωρίς τη γραμμή ΣΥΜΦΩΝΙΑ η αναφορά δεν τελείωσε (ο agent σταμάτησε πριν τη γράψει, ή είναι σημείωμα του engine)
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
    // το νέο μήνυμα ανοίγει μόνο του και το πάνελ κυλά στην αρχή του· αν φαίνεται άλλο σημείο, ανοίγει όταν ξαναπάς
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
 * Κλείνει το πάνελ και καθαρίζει το ανοιχτό σημείο. Η δική μας κλήση δεν περνά από το δικό μας hook
 * του `ui.close`· εκείνο πιάνει το Χ του Claude Code (κλείσιμο από τον χρήστη).
 */
async function closePanel($: EngineInterface): Promise<void> {
  await update($, openState, () => null)
  await $.ui.close({ id: PANE })
}

/**
 * Ο τίτλος πάνω από κάθε μήνυμα: χωρίς αυτόν, μια αναφορά ψαξίματος μοιάζει με συνέχεια της εξήγησης. Σύντομος
 * (`short`, χωρίς «(από τα δεδομένα)») στη γραμμή του κλειστού μηνύματος, όπου μοιράζεται τη γραμμή με το κείμενο.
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
 * Η γραμμή του agent του drilldown στη λίστα κάτω από το πεδίο: κρυφή. Όσο τρέχει, η λίστα θα μεγάλωνε και το chat
 * θα μίκραινε (και θα «πηδούσε» πάνω-κάτω)· την πρόοδο τη δείχνει ήδη το πάνελ. Ο agent μένει στο /tasks.
 * Τις πρώτες στιγμές το Claude Code δεν έχει πει ακόμα ποιο mod τον ξεκίνησε (λείπει το spawnedBy)· τότε τον
 * αναγνωρίζει το είδος του, που έχει το όνομα του mod μπροστά (drilldown:verifier).
 */
export const withOwnRowHidden = <T extends { spawnedBy?: string | undefined; type: string; isHidden: boolean }>(props: T): T =>
  props.spawnedBy === 'drilldown' || props.type.startsWith('drilldown:') ? { ...props, isHidden: true } : props

export async function renderPanel($: EngineInterface, e: RenderInput<'Pane'>) {
  const elements = $.ui.resolve(e)
  const { Box, Text, Button, Input, Markdown } = elements
  const width = e.props.bodyColumns
  const { ui } = await read($, langState)
  const tx = TEXT[ui]
  // κίτρινο κουτί DRILLDOWN, πρώτη γραμμή σε κάθε όψη (με ένα πάνελ ανοιχτό το Claude Code δεν ζωγραφίζει τον τίτλο του)·
  // δίπλα του, όταν είναι ανοιχτό σημείο, «λεπτομέρειες για αυτό το σημείο»
  const badge = (
    <Text key="badge" bold backgroundColor={BADGE_BACKGROUND} color={BADGE_TEXT}>
      {badgeText(DRILLDOWN_LABEL)}
    </Text>
  )
  const header = (withText: boolean) =>
    withText ? (
      <Text key="header">
        {badge}
        <Text dimColor>{` ${tx.paneHeader}`}</Text>
      </Text>
    ) : (
      badge
    )
  // τελείες που κινούνται όπου υπάρχει Client (τερματικό, desktop)· αλλού σταθερό «…»
  const waiting = (key: string, text: string) =>
    'Client' in elements ? <elements.Client key={key} module="./dots.tsx" props={{ text }} /> : <Text dimColor>{`${text}…`}</Text>
  // Το κείμενο γεμίζει το πλάτος του πάνελ· σε όλο το παράθυρο ως FULL_COLUMNS. Το ίδιο πλάτος παίρνει και ο agent.
  const column = e.props.placement === 'full' ? Math.min(width, FULL_COLUMNS) : width
  paneColumns = column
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
  const outline = await read($, outlineState)
  const point = outline?.points.find(p => p.id === id)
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
                {[<Text>{`${x.path === '' ? '' : `${x.path} `}${x.label}  `}</Text>, <Text color={COUNT_COLOR}>{`◆${x.turns.length}`}</Text>]}
              </Button>
            ))}
        <Text> </Text>
        <Button key="close" role="dismiss" onPress={() => closePanel($)}>
          {tx.close}
        </Button>
      </Box>
    )
  }
  const isBusy = (await read($, busyState)) === id
  const failure = await read($, failureState)
  const job = Object.values(await read($, workState)).find(w => w.id === id)
  const isWorking = job !== undefined
  const title = point === undefined ? (t?.label ?? id) : `${point.path === '' ? '' : `${point.path} `}${plain(point.text)}`
  const crumb = t?.crumb.split(' › ').slice(0, -1).join(' › ') ?? ''

  // «Μεγάλωσε / Μίκρυνε» όπου υπάρχει θέση «όλο το παράθυρο»: στο τερματικό και στο desktop app
  const canResize = e.surface === 'terminal' || e.surface === 'desktop'
  const isFull = e.props.placement === 'full'
  // Σε όλο το παράθυρο το πάνελ κρατά γκρι φόντο, για να μη μοιάζει με το κύριο chat. Το γκρι του πλαϊνού πάνελ δεν
  // δίνεται στα mods· αυτό ακολουθεί σκούρο και ανοιχτό θέμα (#373737 / #f0f0f0, μετρημένο στο τερματικό, 7/12/2026).
  const ground = isFull && e.surface === 'terminal' ? { backgroundColor: FULL_BACKGROUND } : {}
  // Το κάτω μέρος: στο πλάι μένει πάντα στις τελευταίες γραμμές που φαίνονται· αλλού στο τέλος, όπως πριν.
  const labels = [
    t?.conflict === undefined ? tx.send : tx.sendFix,
    tx.ok,
    ...(canResize ? [isFull ? tx.shrink : tx.expand] : []),
    tx.close,
  ]
  // μόνο στο τερματικό: ο τρόπος δοκιμάστηκε εκεί· το desktop app μετρά και ζωγραφίζει αλλιώς. Σε όλο το παράθυρο το
  // ίδιο με το πλάι.
  const docked = e.surface === 'terminal' && (e.props.placement === 'dock' || e.props.placement === 'full')
  // Το πάνελ φτάνει πάντα ως το κάτω άκρο του παραθύρου: όταν το κείμενο μικραίνει, το Claude Code δεν χρειάζεται να
  // μετακινήσει το παράθυρο (το κάνει χωρίς να ξαναζωγραφίσει, και το κάτω μέρος θα χανόταν).
  const at = Math.max(0, e.props.scroll.offset)
  const { bodyRows } = e.props.scroll
  const rows = footerRows(labels, width)
  const input = <Input key="q" placeholder={tx.placeholder} onSubmit={value => ask($, id, value)} />
  // απόσταση μόνο οριζόντια: το `gap` έβαζε και 2 κενές γραμμές ανάμεσα σε γραμμές κουμπιών
  const buttons = (
    <Box key="buttons" flexDirection="row" columnGap={2} flexWrap="wrap">
      <Button key="send" onPress={() => sendToMain($, id)}>
        {labels[0]}
      </Button>
      <Button key="ok" onPress={() => markOk($, id)}>
        {labels[1]}
      </Button>
      {canResize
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

  // Μια απάντηση του AI ώστε να χωρά στο πάνελ: πίνακας πιο φαρδύς από το πάνελ γίνεται κάρτες
  // (μία ανά γραμμή, «στήλη: τιμή»), διάγραμμα πιο φαρδύ δεν αναδιπλώνεται αλλά κόβεται δεξιά.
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

      // οι γραμμές που έσπασε το AI ενώνονται, ώστε το κείμενο να γεμίζει το πλάτος του πάνελ
      return [<Markdown key={key} text={reflow(part.text)} />]
    })

  // Τα μηνύματα σε στοιχεία που ανοιγοκλείνουν: κλειστό, μία γραμμή με την ετικέτα, πόσα ✗ και ○ έχει, και την πρώτη
  // πρόταση· ανοιχτό, η ετυμηγορία, το κείμενο ως την πρώτη ενότητα, και οι ενότητες (κι αυτές ανοιγοκλείνουν).
  const turns = t?.turns ?? []
  const opened = new Set((await read($, foldsState))[id] ?? [])
  const countsOf = (...texts: string[]): string => {
    const found = texts.map(problemsOf)

    return tx.problems(
      found.reduce((n, p) => n + p.wrong, 0),
      found.reduce((n, p) => n + p.missing, 0),
    )
  }
  // σε όλη την απάντηση: το κείμενο ως την πρώτη ενότητα και οι ενότητες, χωρίς τις «Πηγές» (εκεί ο agent ξαναγράφει τα
  // ίδια ευρήματα) και χωρίς τη γραμμή ΣΥΜΦΩΝΙΑ
  const answerCounts = (text: string): string => {
    const { intro, sections } = sectionsOf(text)

    return countsOf(intro, ...sections.filter(s => !isSourcesTitle(s.title)).map(s => s.body))
  }
  // η πρώτη πρόταση από το ισιωμένο κείμενο: μια πρόταση που το AI έσπασε σε γραμμές φαίνεται ολόκληρη
  const firstOf = (text: string, max: number): string => firstLine(reflow(text), max)
  const lineOf = (isOpen: boolean, turn: Turn, counts: string, take: (text: string, max: number) => string): string => {
    if (isOpen) {
      return `▾ ${turnLabel(turn, tx)}`
    }
    const prefix = `▸ ${turnLabel(turn, tx, true)}${counts === '' ? '' : ` · ${counts}`}: `

    return `${prefix}${take(turn.text, Math.max(10, column - prefix.length))}`
  }
  // η γραμμή ΣΥΜΦΩΝΙΑ ως απλή φράση, πρώτη στο ανοιχτό μήνυμα, στη γλώσσα του πάνελ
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
    // η γραμμή έχει το κλειδί `label-<last>`: εκεί κυλά το πάνελ όταν έρχεται νέο μήνυμα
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

  return (
    <Box key="body" flexDirection="column" minHeight={docked ? at + bodyRows : 0} {...ground}>
      <Box key="column" flexDirection="column" width={column}>
        {header(true)}
        {crumb === '' ? [] : [<Text dimColor>{`${crumb} ›`}</Text>]}
        <Text bold>{title}</Text>
        <Text> </Text>
        {t?.conflict === undefined ? [] : [<Text color="warning">{tx.disagree(isDefaultReason(t.conflict) ? tx.defaultReason : t.conflict)}</Text>]}
        {itemsOf(turns).flatMap((item, n) => [...(n === 0 ? [] : [<Text> </Text>]), ...drawItem(item)])}
        {isBusy ? [waiting('dots', tx.writing)] : []}
        {isWorking ? [waiting('dots-work', tx.searching)] : []}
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
            <Box key="room" height={rows} />,
            // Αιωρούμενο στις τελευταίες γραμμές που φαίνονται: σε κάθε κύλιση το πάνελ ξαναζωγραφίζεται με τη νέα θέση.
            // Τα κενά από πίσω κρύβουν το κείμενο που κυλά από κάτω του.
            <Box key="footer" position="absolute" top={at + bodyRows - rows} left={0} width={width} height={rows} flexDirection="column" {...ground}>
              <Box key="blank" position="absolute" top={0} left={0} flexDirection="column">
                {Array.from({ length: rows }, () => (
                  <Text>{' '.repeat(width)}</Text>
                ))}
              </Box>
              <Text dimColor>{'─'.repeat(width)}</Text>
              {input}
              {buttons}
            </Box>,
          ]
        : [<Text> </Text>, input, buttons, <Box key="room" height={0} />]}
    </Box>
  )
}
