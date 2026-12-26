// The language of drilldown: from the "Language" setting in /config. The AI writes in it; the fixed texts the user
// sees are Greek when the setting is Greek, otherwise English (design 2026-12-02-drilldown-language-design.md).
import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { compactNumber } from './progress'

export type Ui = 'el' | 'en'
/** `name`: the value of the setting as the user writes it ('' when missing); `ui`: the language of the fixed texts. */
export type Lang = { name: string; ui: Ui }

const GREEK = /greek|ελληνικ|^el(?:$|[-_])/i

/** From the value of the setting: Greek for "Greek", "Ελληνικά", "el", "el-GR"; everything else English. */
export const langOf = (value: unknown): Lang => {
  const name = typeof value === 'string' ? value.trim() : ''

  return { name, ui: GREEK.test(name) ? 'el' : 'en' }
}

export const langState = atom({ plugin: 'drilldown', key: 'lang' } as const, { name: '', ui: 'el' } as Lang)

/** The language of the setting now. It never throws an error: anything that cannot be read counts as "no setting". */
export async function readLang($: EngineInterface): Promise<Lang> {
  try {
    const row = (await $.config.list()).find(r => r.key === 'language')

    return langOf(row?.value)
  } catch {
    return langOf(undefined)
  }
}

/** Reads the setting again and keeps it in `lang`: whatever is drawn after that uses it. */
export async function refreshLang($: EngineInterface): Promise<void> {
  const lang = await readLang($)
  await update($, langState, () => lang)
}

export type Texts = {
  paneTitle: string
  /** next to the OUTLINE box above the outline, where the points can be clicked */
  outlineHeader: string
  /** the same where the points cannot be clicked (without full screen) */
  outlineHeaderStatic: string
  /** next to the DRILLDOWN box at the top of the panel, when a point is open */
  paneHeader: string
  clickPoint: string
  oldPoints: string
  noOldPoints: string
  close: string
  expand: string
  shrink: string
  /** What Enter does in the field, next to Claude Code's ⏎: it asks the panel, not the main chat. */
  submit: string
  /** The AI writes what the user concluded (with a ⚠: the fix) in the main chat's field. */
  send: string
  /** Closes the point without writing in the chat: the user decided that it stays as it is, also against a ⚠. */
  keep: string
  /** A closed point, by how it closed: its message reached the main chat, or "Close the point as is". */
  sent: string
  kept: string
  placeholder: string
  writing: string
  searching: string
  /** the tokens of the wait's line, e.g. "12.3k tokens" */
  tokens: (n: number) => string
  /** the tool uses of the wait's line, e.g. "7 tool uses" */
  toolUses: (n: number) => string
  whileYouWait: string
  disagree: (reason: string) => string
  defaultReason: string
  wider: string
  you: string
  explain: string
  explainChecked: string
  answer: string
  answerChecked: string
  search: string
  check: string
  selection: string
  gone: string
  needOutline: string
  noPoint: (path: string) => string
  detailsFor: (path: string) => string
  selectFirst: string
  detailsSelection: string
  noThread: string
  waitFirst: string
  full: string
  failed: { explain: string; answer: string; report: string }
  retry: { explain: string; answer: string; report: string }
  aiStopped: (status: string) => string
  notFinished: string
  noOutlineForReport: string
  notSaved: string
  describe: { explain: string; answer: string }
  tag: (t: { label: string; path: string; isSelection: boolean }) => string
  details: string
  change: { new: string; changed: string; fixed: string }
  otherConversations: string
  drillDescription: string
  /** The AGREEMENT line as a plain phrase, first in the open message. */
  agreement: (agrees: boolean, reason?: string) => string
  /** How many ✗ and ○ a text has, e.g. "1 wrong, 2 not found"; empty when it has none. */
  problems: (wrong: number, missing: number) => string
}

const counted = (parts: [number, string, string][]): string =>
  parts
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
    .join(', ')

export const TEXT: Record<Ui, Texts> = {
  el: {
    paneTitle: 'Λεπτομέρειες',
    outlineHeader: 'της συζήτησης · κλικ σε σημείο για drilldown',
    outlineHeaderStatic: 'της συζήτησης',
    paneHeader: 'λεπτομέρειες για αυτό το σημείο',
    clickPoint: 'Πάτησε ένα σημείο του outline.',
    oldPoints: 'Παλιά σημεία',
    noOldPoints: 'Κανένα παλιό σημείο με συζήτηση.',
    close: 'Κλείσε',
    expand: 'Μεγάλωσε',
    shrink: 'Μίκρυνε',
    submit: 'ρώτα',
    send: 'Γράψε συμπέρασμα στο κύριο chat',
    keep: 'Κλείσε το σημείο όπως είναι',
    sent: 'Στάλθηκε στο κύριο chat',
    kept: 'Μένει όπως είναι',
    placeholder: 'γράψε σχόλιο ή ερώτηση…',
    writing: 'γράφει',
    searching: 'Ψάχνω και ελέγχω',
    tokens: n => `${compactNumber(n, ',')} tokens`,
    toolUses: n => (n === 1 ? '1 χρήση εργαλείου' : `${n} χρήσεις εργαλείων`),
    whileYouWait: 'Όσο περιμένεις, ένα fact για την αρχαία Ρώμη:',
    disagree: reason => `⚠ Τα δεδομένα διαφωνούν: ${reason}`,
    defaultReason: 'τα δεδομένα διαφωνούν με το σημείο',
    wider: '(πιο φαρδύ από το πάνελ: κόβεται δεξιά· είναι ολόκληρο στο αρχείο του σημείου)',
    you: 'Εσύ',
    explain: 'Εξήγηση',
    explainChecked: 'Εξήγηση (από τα δεδομένα)',
    answer: 'Απάντηση',
    answerChecked: 'Απάντηση (από τα δεδομένα)',
    search: 'Ψάξιμο στα δεδομένα',
    check: 'Έλεγχος',
    selection: 'επιλογή',
    gone: 'Το σημείο δεν υπάρχει πια στο outline. Γράψε /outline.',
    needOutline: 'Χρειάζεται πρώτα /outline σε αυτή τη συζήτηση.',
    noPoint: path => `Δεν υπάρχει σημείο ${path} στο τελευταίο outline.`,
    detailsFor: path => `Λεπτομέρειες για το ${path}.`,
    selectFirst: 'Επίλεξε πρώτα κείμενο με το ποντίκι.',
    detailsSelection: 'Λεπτομέρειες για το επιλεγμένο κείμενο.',
    noThread: 'Δεν υπάρχει ακόμα συζήτηση για αυτό το σημείο. Πάτα πρώτα το σημείο.',
    waitFirst: 'Περίμενε πρώτα την απάντηση.',
    full: 'Τρέχουν ήδη δύο έλεγχοι· περίμενε να τελειώσει ένας.',
    failed: { explain: 'Δεν βγήκε εξήγηση', answer: 'Δεν βγήκε απάντηση', report: 'Δεν βγήκε η αναφορά' },
    retry: { explain: 'Ξαναπάτα το σημείο.', answer: 'Γράψε ξανά.', report: 'Δοκίμασε ξανά.' },
    aiStopped: status => `το AI σταμάτησε πριν τελειώσει (${status === 'completed' ? 'κενή απάντηση' : status})`,
    notFinished: 'η αναφορά δεν τελείωσε (λείπει η γραμμή ΣΥΜΦΩΝΙΑ)',
    noOutlineForReport: 'Η αναφορά ήρθε, αλλά δεν βρέθηκε το outline για να γραφτεί.',
    notSaved: 'Η αναφορά δεν γράφτηκε στο αρχείο.',
    describe: { explain: 'drilldown: εξήγηση για', answer: 'drilldown: απάντηση για' },
    tag: t => (t.isSelection ? `[επιλογή «${t.label}»]` : t.path === '' ? `[«${t.label}»]` : `[${t.path} «${t.label}»]`),
    details: 'Λεπτομέρειες',
    change: { new: 'νέο', changed: 'άλλαξε', fixed: 'διορθώθηκε' },
    otherConversations: 'Άλλες συζητήσεις: ',
    drillDescription: 'drilldown: πάνελ για το επιλεγμένο κείμενο, ή για ένα σημείο',
    agreement: (agrees, reason) =>
      agrees ? '✓ Τα δεδομένα συμφωνούν με το σημείο' : reason === undefined ? '✗ Τα δεδομένα διαφωνούν με το σημείο' : `✗ Τα δεδομένα διαφωνούν: ${reason}`,
    problems: (wrong, missing) => counted([[wrong, 'λάθος', 'λάθη'], [missing, 'δεν βρέθηκε', 'δεν βρέθηκαν']]),
  },
  en: {
    paneTitle: 'Details',
    outlineHeader: 'of this conversation · click any point to drill down',
    outlineHeaderStatic: 'of this conversation',
    paneHeader: 'details on this point',
    clickPoint: 'Click a point in the outline.',
    oldPoints: 'Old points',
    noOldPoints: 'No old points with a discussion.',
    close: 'Close',
    expand: 'Expand',
    shrink: 'Shrink',
    submit: 'ask',
    send: 'Write conclusion in main chat',
    keep: 'Close the point as is',
    sent: 'Sent to main chat',
    kept: 'Kept as is',
    placeholder: 'write a comment or question…',
    writing: 'writing',
    searching: 'Searching and checking',
    tokens: n => `${compactNumber(n, '.')} tokens`,
    toolUses: n => (n === 1 ? '1 tool use' : `${n} tool uses`),
    whileYouWait: 'While you wait, a fact about ancient Rome:',
    disagree: reason => `⚠ The data disagree: ${reason}`,
    defaultReason: 'the data disagree with the point',
    wider: "(wider than the panel: cut on the right; the full text is in the point's file)",
    you: 'You',
    explain: 'Explanation',
    explainChecked: 'Explanation (from the data)',
    answer: 'Answer',
    answerChecked: 'Answer (from the data)',
    search: 'Search in the data',
    check: 'Check',
    selection: 'selection',
    gone: 'This point is no longer in the outline. Type /outline.',
    needOutline: 'Run /outline in this conversation first.',
    noPoint: path => `There is no point ${path} in the latest outline.`,
    detailsFor: path => `Details for ${path}.`,
    selectFirst: 'Select some text with the mouse first.',
    detailsSelection: 'Details for the selected text.',
    noThread: 'There is no discussion for this point yet. Click the point first.',
    waitFirst: 'Wait for the answer first.',
    full: 'Two checks are already running; wait for one to finish.',
    failed: { explain: 'No explanation came back', answer: 'No answer came back', report: 'No report came back' },
    retry: { explain: 'Click the point again.', answer: 'Write it again.', report: 'Try again.' },
    aiStopped: status => `the AI stopped before finishing (${status === 'completed' ? 'empty answer' : status})`,
    notFinished: 'the report did not finish (the agreement line is missing)',
    noOutlineForReport: 'The report arrived, but the outline to save it in was not found.',
    notSaved: 'The report was not saved to its file.',
    describe: { explain: 'drilldown: explanation of', answer: 'drilldown: answer about' },
    tag: t => (t.isSelection ? `[selection "${t.label}"]` : t.path === '' ? `["${t.label}"]` : `[${t.path} "${t.label}"]`),
    details: 'Details',
    change: { new: 'new', changed: 'changed', fixed: 'fixed' },
    otherConversations: 'Other conversations: ',
    drillDescription: 'drilldown: panel for the selected text, or for a point',
    agreement: (agrees, reason) =>
      agrees ? '✓ The data agree with the point' : reason === undefined ? '✗ The data disagree with the point' : `✗ The data disagree: ${reason}`,
    problems: (wrong, missing) => counted([[wrong, 'wrong', 'wrong'], [missing, 'not found', 'not found']]),
  },
}

/** The reason for a ⚠ when the AI wrote no reason: stored in the language of the moment, shown in the language of the setting. */
export const isDefaultReason = (reason: string): boolean => reason === TEXT.el.defaultReason || reason === TEXT.en.defaultReason
