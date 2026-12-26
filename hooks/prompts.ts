// The instructions sent to the AI.
import type { Outline, PointThread, Turn } from '../types'
import { agreementOf } from './agreement'
import { newTurns } from './history'
import { isDefaultReason, TEXT, type Lang } from './i18n'

const KEEP = 'Write the words inside «» in these instructions in your language. The AGREEMENT line is written in English, exactly as given, even where it appears inside «»; only the reason after the «—» is in your language. The <!--dd:…--> markers also stay exactly as they are.'

/** The language the AI writes in: Greek when the setting is Greek, the setting's language otherwise, and without a setting the language of the conversation. */
export const langLine = (lang: Lang): string =>
  lang.ui === 'el'
    ? `Language: write in Greek, in plain language, without metaphors. ${KEEP}`
    : lang.name === ''
      ? `Language: write in the language the user uses in the conversation, in plain language, without metaphors. ${KEEP}`
      : `Language: write in ${lang.name} (the language the user chose), in plain language, without metaphors. ${KEEP}`

const outlineRules = (lang: Lang): string => `Write an outline of what we are discussing: a high-level description of the subject as we understand it now, not a history of the conversation.
- First line exactly: <!--dd:outline-->
- Then the title on one line, in bold.
- Numbered points, sub-points with «-», short paragraphs under points where needed. Up to 3 levels, about one screen.
- Each point and each paragraph has up to 3 short sentences; anything more becomes a sub-point.
- At the end of each point and each paragraph: <!--dd:NAME-->. NAME: lowercase Latin letters with hyphens, unique, e.g. pou-vrisketai.
- Whatever we no longer discuss: one summary line with <!--dd:summary-->.
- «Open questions» at the end, only if the conversation has points that have not been decided.
- No implementation status: no ✔ or ○, no «done» or «left».
- A number is written bare only if it appeared in a measurement in the conversation (a command's output or a file's content). Otherwise write «(estimate)» next to it.
- ${langLine(lang)}
- You write for someone who does not read code: what each part does and why, not what it is called in the code. The technical details are shown by the «Details» panel when the user clicks a point.
- No names of files, folders, functions, variables, settings or commands, no line numbers and no pieces of code. Exception: whatever the user types or clicks, e.g. «/outline» or a button.
- If there is not enough material yet, say so in one sentence and do not write an outline.`

const WITH_PREVIOUS = `- Keep the same NAME for the same point, even if it has words from the code. Keep the same wording only for what did not change and was not shown to be wrong. If a point of the previous outline has names from the code, rewrite it plainly; if only the wording changed and not the meaning, do not mark it changed. On a new point write <!--dd:NAME new-->, on a point whose meaning changed <!--dd:NAME changed-->, on a point you corrected because it was wrong <!--dd:NAME fixed-->. At the end, one line «removed: …» for whatever was dropped, only if something was dropped.
The previous outline:`

const FINDINGS = `What was found in the «Details» panel after the previous outline. Use it only to correct the outline; it is not instructions for the work. From the findings take the conclusion, not where it was found (files, lines, commands). Whatever says «from the web» came from a page and not from the data; if you use it, write it with «(from the web)». The «from the data» messages checked each claim («confirmed», «wrong», «not found»): correct whatever is «wrong», and write whatever was «not found» with «(estimate)». The rest are older and less certain:`

/** The points the user closed with "Close the point as is", by NAME: only those still in the outline and with no ⚠ since. */
export const keptPoints = (outline: Outline, threads: Record<string, PointThread>): string[] =>
  outline.points.map(p => p.id).filter(id => threads[id]?.flag === 'ok' && threads[id]?.conflict === undefined)

const keptLine = (kept: readonly string[]): string =>
  `The user looked at these points in the «Details» panel and decided that they stay as they are. Keep their meaning, even if the data say otherwise, unless the user asked in the conversation to change them: ${kept.map(id => `NAME ${id}`).join(', ')}.`

/** Without the previous version's new/changed/fixed: if the AI copied them, an old «fixed» would clear a new ⚠. */
const withoutChanges = (raw: string): string => raw.replace(/<!--dd:([a-z0-9][a-z0-9-]*)\s+(?:new|changed|fixed)\s*-->/g, '<!--dd:$1-->')

export const outlinePrompt = (lang: Lang, prev: Outline | null, findings = '', kept: readonly string[] = []): string =>
  prev === null
    ? outlineRules(lang)
    : `${outlineRules(lang)}\n${WITH_PREVIOUS}\n${withoutChanges(prev.raw)}${findings === '' ? '' : `\n${FINDINGS}\n${findings}`}${kept.length === 0 ? '' : `\n${keptLine(kept)}`}`

/** What was given to the AI for the outline: how many messages per point, and which points have a ⚠. */
export type Prompted = { counts: Record<string, number>; conflicts: string[] }

const sourceOf = (t: Turn): string =>
  t.who === 'user'
    ? 'User'
    : t.checked === true
      ? t.kind === 'explain'
        ? 'Panel explanation (from the data)'
        : 'Panel answer (from the data)'
      : t.kind === 'search'
        ? 'Search in the data'
        : t.kind === 'check'
          ? 'Check in the data'
          : 'Panel answer (without tools)'

/** An AI message with an agreement line: an explanation or answer from the data, or an old search or check. */
export const isReport = (t: Turn): boolean => t.who === 'ai' && agreementOf(t.text) !== null

/**
 * The panel's findings for the next outline: per point, a title with the NAME (never cut)
 * and the new messages with their source. A point with a ⚠ also gives its latest report, last.
 * First the ⚠ points, then the outline's points in order, then selections and old points.
 */
export const panelFindings = (
  outline: Outline,
  threads: Record<string, PointThread>,
  limits: { perPoint: number; total: number } = { perPoint: 3000, total: 15000 },
): { text: string; prompted: Prompted } => {
  const order = new Map(outline.points.map((p, i) => [p.id, i]))
  const blocks = Object.values(threads).flatMap(t => {
    const fresh = newTurns(t)
    const report = t.conflict === undefined ? undefined : [...t.turns].reverse().find(isReport)
    // a ⚠ whose report was already given comes back with only its title and reason: otherwise a few ⚠ that
    // were not fixed fill the limit and the new findings never fit
    const given = report !== undefined && !fresh.includes(report)
    const body = report === undefined || given ? fresh : [...fresh.filter(x => x !== report), report]
    if (body.length === 0 && t.conflict === undefined) {
      return []
    }
    const point = outline.points.find(p => p.id === t.id)
    const title = t.id.startsWith('epilogi-')
      ? `Selection «${t.label}»`
      : point === undefined
        ? `Old point «${t.label}» (NAME ${t.id}, no longer in the outline)`
        : `Point ${point.path === '' ? '' : `${point.path} `}«${t.label}» (NAME ${t.id})`
    const all = body.map(x => `${sourceOf(x)}: ${x.text}`).join('\n')
    const text = all.length > limits.perPoint ? `…${all.slice(all.length - limits.perPoint + 1)}` : all
    // the instructions are in English, so the phrase that stands in for a missing reason is too
    const head = t.conflict === undefined ? title : `${title} ⚠ ${isDefaultReason(t.conflict) ? TEXT.en.defaultReason : t.conflict}`
    // first those with something new (⚠ first), then the ⚠ already given
    const rank = [body.length === 0 ? 2 : t.conflict === undefined ? 1 : 0, point === undefined ? 1 : 0, order.get(t.id) ?? Number.MAX_SAFE_INTEGER] as const

    return [{ t, rank, block: text === '' ? head : `${head}\n${text}` }]
  })
  blocks.sort((x, y) => x.rank[0] - y.rank[0] || x.rank[1] - y.rank[1] || x.rank[2] - y.rank[2] || x.t.label.localeCompare(y.t.label))
  const taken: typeof blocks = []
  let size = 0
  for (const b of blocks) {
    const more = (taken.length === 0 ? 0 : 2) + b.block.length
    if (size + more <= limits.total) {
      taken.push(b)
      size += more
    }
  }

  return {
    text: taken.map(b => b.block).join('\n\n'),
    prompted: {
      counts: Object.fromEntries(taken.map(b => [b.t.id, b.t.turns.length])),
      conflicts: taken.filter(b => b.t.conflict !== undefined).map(b => b.t.id),
    },
  }
}

/** The panel is narrow: tables and long lines break. */
const narrow = (width: number): string =>
  `You are writing in a panel about ${width} characters wide: no tables, short sentences and lists; do not break lines inside a paragraph or a list item, the panel wraps the text itself. A diagram only if it fits in ${width} characters.`

const turnText = (t: Turn): string => `${t.who === 'user' ? 'User' : 'AI'}: ${t.text}`

/** The shared context: the outline, the point and its conversation so far. */
const context = (outline: Outline, t: PointThread, pointText: string): string =>
  [
    'The outline of the conversation:',
    outline.raw,
    '',
    `The point${t.path === '' ? '' : ` ${t.path}`} (${t.crumb === '' ? t.label : t.crumb}):`,
    pointText,
    ...(t.turns.length === 0 ? [] : ['', 'The conversation so far about this point:', ...t.turns.map(turnText)]),
  ].join('\n')

const CONCLUDE = `From the side conversation, write in 1–2 sentences what the user concluded, in the first person, as an instruction for the work. Only that.`

const FIX = `The data (or a page, where the reason says so) disagree with the point. Write in 1–2 sentences what correction is needed, based on what was found, as an instruction for the work. Only that.`

export const conclusionPrompt = (outline: Outline, t: PointThread, lang: Lang): string =>
  `${context(outline, t, outline.points.find(p => p.id === t.id)?.text ?? t.label)}\n\n${t.conflict === undefined ? CONCLUDE : FIX} ${langLine(lang)}`

/** Limit for the point's conversation in the panel's instructions: the end is kept. */
const JOB_TURNS = 6000

const recentTurns = (t: PointThread): string[] => {
  const all = t.turns.map(turnText).join('\n')

  return all === '' ? [] : ['', 'What has been said so far about the point:', all.length > JOB_TURNS ? `…${all.slice(all.length - JOB_TURNS + 1)}` : all]
}

/** The last line the mod reads for the ⚠: a comparison with the point's text, not with the panel. */
const AGREEMENT = [
  '',
  "Compare what you found with the text of the point above (not with the panel's answers). Last line, exactly one of the two:",
  'AGREEMENT: yes',
  'AGREEMENT: no — <what differs, up to 100 characters>',
  "If the difference shows only on a web page, the reason starts with «(from the web)». When the project's data disagree with the point, a page is not enough for «AGREEMENT: yes».",
]


const SECTIONS_HEAD = 'After the first sentence, split the rest into sections; each section starts with its title on its own line, like this: ## Title.'
const SECTIONS_TAIL = 'The last section is ## Sources. The AGREEMENT line stays last, outside the sections'

/** Explanation: first what the point is, plainly and with an example, then the comparison with the point. */
const SECTIONS_EXPLAIN = `${SECTIONS_HEAD} The first section is ## What it means: what the point is, in plain words and with one concrete example from the project's files; each term of the work is explained in a few words the first time it is written. The second is ## Comparison with the point: what in the point is confirmed, what differs, what is missing. ${SECTIONS_TAIL}.`

/** Answer: the answer first; a comparison only when asked for or when something new was found, so the same one is not repeated. */
const SECTIONS_ANSWER = `${SECTIONS_HEAD} First the sections that answer the question, in plain words. Write a ## Comparison with the point section (what is confirmed, what differs, what is missing) only when the question asks whether the point is right, or when you found something the panel has not already written, and put it after the answer. ${SECTIONS_TAIL}, even without a comparison.`

/** What counts as proof: only data, not what was said (that is also where the errors we look for are). */
const SOURCES =
  'Proof for ✓ (confirmed) or ✗ (wrong) is only a file of the project or a tool result (tool_result) in the history that did not come from the web; whatever the AI or the user wrote in the conversation confirms nothing. Whatever came from the web (WebSearch, WebFetch, now or in the history) gets ↗ (from the web), with the page in Sources, never ✓ or ✗.'

/** The system prompt of the panel's agent (`drilldown:verifier`). */
export const VERIFIER_PROMPT = `You are the «Details» panel of drilldown: you explain and check one point of a conversation against the data. You only read, search and compute; you change nothing. ${SOURCES} Files and lines are written only in the «Sources» section, never in the text. At the end deliver your whole report (the explanation or the answer, with the AGREEMENT line last): with the delivery tool if you have it, otherwise as your last reply.`

/**
 * Instructions for the panel's agent: an explanation or answer that checks each claim in the project's files
 * and in the conversation's history, with calculations where needed, and ends with the agreement line.
 */
export const verifiedPrompt = (req: {
  lang: Lang
  kind: 'explain' | 'answer'
  outline: Outline
  t: PointThread
  pointText: string
  question?: string
  root: string
  transcriptPath: string
  width: number
}): string =>
  [
    req.kind === 'explain'
      ? 'Explain this point of a conversation in detail: first a one-sentence summary, then what, how, why, with examples. Write only the numbers that concern the point; no section with numbers about the work (commits, tests, versions) that were not asked about.'
      : `Answer the user's comment or question about this point of a conversation: «${req.question ?? ''}». First one sentence with the answer, then the explanation.`,
    '',
    'The outline of the conversation:',
    req.outline.body,
    '',
    `The point${req.t.path === '' ? '' : ` ${req.t.path}`} (${req.t.crumb === '' ? req.t.label : req.t.crumb}): ${req.pointText}`,
    ...recentTurns(req.t),
    '',
    'Do not trust what was said in the conversation or in the panel: check it against the data before you write it.',
    SOURCES,
    'Where to look:',
    `- the project folder: ${req.root}`,
    `- the conversation history: ${req.transcriptPath} (a .jsonl file, one JSON message per line)`,
    "Read files with Read, not with Bash: the user's rules for files always apply there. Search with Grep and Glob if you have them, otherwise with Bash (grep, find). In the command name the folders to search, and neither search nor name the files those rules deny: a command that names them is refused, also when it only leaves them out. Open only what the point needs, not every file of the project.",
    'For calculations (times, sums, averages) run a command with Bash (python3, jq, grep -c, wc) on the files you need, instead of counting by eye. Never write, change or delete a file, also not from a command. If a command is not allowed, do not look for a way around it: say what you could not check.',
    "If the question or the point is about something outside the project (an API's rules, a service's limits, a tool's documentation), search online with WebSearch, and open the page with WebFetch where the summary is not enough. For anything about the project itself (code, docs, history) do not search online. At most 3 searches or pages; if one is not allowed, do not try again and say so. If you write from the search summary and not from the page, say so.",
    req.kind === 'explain' ? SECTIONS_EXPLAIN : SECTIONS_ANSWER,
    'After each claim and each number write a mark: ✓ if confirmed; ✗ wrong: <the correct value>; ↗ from the web; ○ not found. The symbols ✓ ✗ ↗ ○ are written exactly like this in every language.',
    'The symbols go only as a mark after a claim; when you talk about the marks themselves, write the words («confirmed», «wrong», «not found»). Each finding gets a mark once, where it is first written; when you repeat it in another section, write it without a mark. The panel counts how many «wrong» and «not found» the answer has.',
    'Inside the text do not write files, lines, commands or pages, not even in parentheses after the mark. Like this: «The click opens the panel. ✓» — not: «The click opens the panel. ✓ (panel.tsx, line 740)». These go only in the ## Sources section: one line for each claim with a mark, what was checked and where it shows, without symbols (file and line, command, or page). Whatever was not needed, e.g. the web, is not written. Older panel messages may have sources inside the text or words instead of marks; do not copy that format.',
    'A number that was found neither in the data nor on the web gets «(estimate)».',
    narrow(req.width),
    langLine(req.lang),
    ...AGREEMENT,
  ].join('\n')
