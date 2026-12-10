// Η γλώσσα του drilldown: από τη ρύθμιση «Language» του /config. Το AI γράφει σε αυτήν· τα σταθερά κείμενα που βλέπει ο
// χρήστης είναι ελληνικά όταν η ρύθμιση είναι ελληνικά, αλλιώς αγγλικά (σχέδιο 2026-12-02-drilldown-language-design.md).
import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

export type Ui = 'el' | 'en'
/** `name`: η τιμή της ρύθμισης όπως τη γράφει ο χρήστης ('' όταν λείπει)· `ui`: η γλώσσα των σταθερών κειμένων. */
export type Lang = { name: string; ui: Ui }

const GREEK = /greek|ελληνικ|^el(?:$|[-_])/i

/** Από την τιμή της ρύθμισης: ελληνικά για «Greek», «Ελληνικά», «el», «el-GR»· όλα τα άλλα αγγλικά. */
export const langOf = (value: unknown): Lang => {
  const name = typeof value === 'string' ? value.trim() : ''

  return { name, ui: GREEK.test(name) ? 'el' : 'en' }
}

export const langState = atom({ plugin: 'drilldown', key: 'lang' } as const, { name: '', ui: 'el' } as Lang)

/** Η γλώσσα της ρύθμισης τώρα. Δεν πετά ποτέ σφάλμα: ό,τι δεν διαβάζεται μετρά ως «χωρίς ρύθμιση». */
export async function readLang($: EngineInterface): Promise<Lang> {
  try {
    const row = (await $.config.list()).find(r => r.key === 'language')

    return langOf(row?.value)
  } catch {
    return langOf(undefined)
  }
}

/** Ξαναδιαβάζει τη ρύθμιση και την κρατά στο `lang`: ό,τι ζωγραφίζεται μετά τη χρησιμοποιεί. */
export async function refreshLang($: EngineInterface): Promise<void> {
  const lang = await readLang($)
  await update($, langState, () => lang)
}

/** Το όνομα του mod, όπως φαίνεται στην οθόνη (πάνω από το outline και στην κορυφή του πάνελ). */
export const NAME = 'drilldown'

export type Texts = {
  paneTitle: string
  /** μετά το «drilldown · » πάνω από το outline, όπου τα σημεία πατιούνται */
  outlineHeader: string
  /** το ίδιο όπου τα σημεία δεν πατιούνται (χωρίς πλήρη οθόνη) */
  outlineHeaderStatic: string
  /** μετά το «drilldown · » στην κορυφή του πάνελ */
  paneHeader: string
  clickPoint: string
  oldPoints: string
  noOldPoints: string
  close: string
  expand: string
  shrink: string
  send: string
  sendFix: string
  ok: string
  placeholder: string
  writing: string
  searching: string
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
  /** Η γραμμή ΣΥΜΦΩΝΙΑ ως απλή φράση, πρώτη στο ανοιχτό μήνυμα. */
  agreement: (agrees: boolean, reason?: string) => string
  /** Πόσα ✗ και ○ έχει ένα κείμενο, π.χ. «1 λάθος, 2 δεν βρέθηκαν»· κενό όταν δεν έχει κανένα. */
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
    outlineHeader: 'outline της συζήτησης · κλικ σε σημείο για λεπτομέρειες',
    outlineHeaderStatic: 'outline της συζήτησης',
    paneHeader: 'λεπτομέρειες',
    clickPoint: 'Πάτησε ένα σημείο του outline.',
    oldPoints: 'Παλιά σημεία',
    noOldPoints: 'Κανένα παλιό σημείο με συζήτηση.',
    close: 'Κλείσε',
    expand: 'Μεγάλωσε',
    shrink: 'Μίκρυνε',
    send: 'Στείλε στο κύριο chat',
    sendFix: 'Στείλε τη διόρθωση στο κύριο chat',
    ok: 'Εντάξει, δεν χρειάζεται αλλαγή',
    placeholder: 'γράψε σχόλιο ή ερώτηση…',
    writing: 'γράφει',
    searching: 'Ψάχνω και ελέγχω',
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
    outlineHeader: 'outline of this conversation · click any point for details',
    outlineHeaderStatic: 'outline of this conversation',
    paneHeader: 'details',
    clickPoint: 'Click a point in the outline.',
    oldPoints: 'Old points',
    noOldPoints: 'No old points with a discussion.',
    close: 'Close',
    expand: 'Expand',
    shrink: 'Shrink',
    send: 'Send to main chat',
    sendFix: 'Send the fix to main chat',
    ok: 'OK, no change needed',
    placeholder: 'write a comment or question…',
    writing: 'writing',
    searching: 'Searching and checking',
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
