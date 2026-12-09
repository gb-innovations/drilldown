import { expect, test } from 'claude-code/testing'

import type { PointThread } from '../types'
import type { Lang } from './i18n'
import { parseOutline } from './parse'
import { conclusionPrompt, langLine, outlinePrompt, verifiedPrompt, VERIFIER_PROMPT } from './prompts'
import { stored } from './testkit'

const OUTLINE = parseOutline(stored('2026-11-29-analysi', 1))
const T: PointThread = {
  id: 'metra',
  path: '3',
  label: 'Μετρά κάθε στοιχείο',
  crumb: 'Μετρά κάθε στοιχείο',
  file: '3-metra.md',
  turns: [],
  flag: 'none',
}
const EL: Lang = { name: 'Greek', ui: 'el' }
const EN: Lang = { name: 'English', ui: 'en' }
const BASE = { lang: EL, outline: OUTLINE!, t: T, pointText: 'Μετρά κάθε στοιχείο', root: '/work/my-project', transcriptPath: '/h/.claude/projects/x/s.jsonl', width: 52 }

test('verifiedPrompt για εξήγηση: σημείο, outline, ιστορικό, υπολογισμοί, επιβεβαιώνεται, (εκτίμηση), πλάτος, ΣΥΜΦΩΝΙΑ', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })

  for (const part of [
    'Εξήγησε αναλυτικά',
    'Το σημείο 3 (Μετρά κάθε στοιχείο): Μετρά κάθε στοιχείο',
    OUTLINE!.body,
    '- ο φάκελος του project: /work/my-project',
    '/h/.claude/projects/x/s.jsonl',
    'python3, jq',
    'Μην εμπιστευτείς',
    '✓ αν επιβεβαιώνεται',
    '«(εκτίμηση)»',
    'περίπου 52 χαρακτήρων',
    'ΣΥΜΦΩΝΙΑ: ναι',
  ]) {
    expect(p).toContain(part)
  }
})

test('verifiedPrompt για απάντηση: η ερώτηση, και μηνύματα κομμένα στο τέλος τους', () => {
  const long = `${'α'.repeat(10000)}ΤΕΛΟΣ`
  const p = verifiedPrompt({ ...BASE, kind: 'answer', question: 'γιατί τόσο;', t: { ...T, turns: [{ who: 'ai', kind: 'explain', text: long }] } })

  expect(p).toContain('«γιατί τόσο;»')
  expect(p).toContain('ΤΕΛΟΣ')
  expect(p.length).toBeLessThan(10000)
})

test('επιβεβαίωση μόνο από αρχεία ή αποτελέσματα εργαλείων, όχι από όσα είπε το AI ή ο χρήστης', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })

  expect(p).toContain('tool_result')
  expect(p).toContain('δεν επιβεβαιώνει τίποτα')
  expect(VERIFIER_PROMPT).toContain('δεν επιβεβαιώνει τίποτα')
})

test('ο agent παραδίδει την αναφορά ολόκληρη, με το εργαλείο παράδοσης αν το έχει', () => {
  expect(VERIFIER_PROMPT).toContain('εργαλείο παράδοσης')
  expect(VERIFIER_PROMPT).toContain('ΣΥΜΦΩΝΙΑ')
})

test('διαδίκτυο: ψάχνει μόνο για ό,τι είναι έξω από το project, και γράφει «από το διαδίκτυο», ποτέ «επιβεβαιώνεται»', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'answer', question: 'αλλάζει; ψάξε online' })

  expect(p).toContain('WebSearch')
  expect(p).toContain('έξω από το project')
  expect(p).toContain('↗ (από το διαδίκτυο)')
  expect(p).toContain('ποτέ ✓ ή ✗')
  expect(VERIFIER_PROMPT).toContain('↗ (από το διαδίκτυο)')
  expect(VERIFIER_PROMPT).toContain('ποτέ ✓ ή ✗')
})

test('διαδίκτυο στους ισχυρισμούς: τέταρτη ετικέτα «από το διαδίκτυο»· «(εκτίμηση)» μόνο αν δεν βρέθηκε πουθενά· όριο αναζητήσεων', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })

  expect(p).toContain('↗ από το διαδίκτυο· ○ δεν βρέθηκε')
  expect(p).toContain('ούτε στα δεδομένα ούτε στο διαδίκτυο')
  expect(p).toContain('Το πολύ 3 αναζητήσεις ή σελίδες')
})

test('ΣΥΜΦΩΝΙΑ από σελίδα: ο λόγος το λέει, και μια σελίδα δεν σβήνει διαφωνία των δεδομένων', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'answer', question: 'αλλάζει;' })

  expect(p).toContain('ο λόγος ξεκινά με «(από το διαδίκτυο)»')
  expect(p).toContain('μια σελίδα δεν αρκεί για «ΣΥΜΦΩΝΙΑ: ναι»')
  expect(conclusionPrompt(OUTLINE!, { ...T, conflict: '(από το διαδίκτυο) 10 μέρες', turns: [{ who: 'ai', kind: 'answer', text: 'x' }] }, EL)).toContain(
    'ή μια σελίδα, όπου ο λόγος το λέει',
  )
})

test('ο agent γράφει τους τίτλους των ενοτήτων ως ## Τίτλος', () => {
  expect(verifiedPrompt({ ...BASE, kind: 'explain' })).toContain('## Τίτλος')
})

test('langLine: ελληνικά όπως σήμερα· άλλη γλώσσα με όνομα· χωρίς ρύθμιση η γλώσσα της συζήτησης', () => {
  expect(langLine(EL)).toBe('Ελληνικά, απλή γλώσσα, χωρίς μεταφορές.')
  expect(langLine({ name: 'French', ui: 'en' })).toContain('στα French')
  expect(langLine({ name: 'French', ui: 'en' })).toContain('Η γραμμή ΣΥΜΦΩΝΙΑ γράφεται στα ελληνικά, ακριβώς όπως δίνεται, ακόμη κι εκεί που είναι μέσα σε «»· μόνο ο λόγος μετά το «—» στη γλώσσα σου')
  expect(langLine({ name: 'French', ui: 'en' })).toContain('τα σημάδια <!--dd:…--> μένουν ακριβώς όπως είναι')
  expect(langLine({ name: '', ui: 'en' })).toContain('στη γλώσσα που χρησιμοποιεί ο χρήστης στη συζήτηση')
})

test('οδηγίες με αγγλικά: η γραμμή γλώσσας αντί για «Ελληνικά»· η ΣΥΜΦΩΝΙΑ μένει', () => {
  const v = verifiedPrompt({ ...BASE, lang: EN, kind: 'explain' })
  expect(v).toContain(langLine(EN))
  expect(v).not.toContain('Ελληνικά, απλή γλώσσα')
  expect(v).toContain('ΣΥΜΦΩΝΙΑ: ναι')

  const o = outlinePrompt(EN, null)
  expect(o).toContain(`- ${langLine(EN)}`)
  expect(o).not.toContain('Ελληνικά, απλή γλώσσα')
  expect(outlinePrompt(EL, null)).toContain('- Ελληνικά, απλή γλώσσα, χωρίς μεταφορές.')

  const asked: PointThread = { ...T, turns: [{ who: 'ai', kind: 'answer', text: 'x' }] }
  expect(conclusionPrompt(OUTLINE!, asked, EN).endsWith(langLine(EN))).toBe(true)
  expect(conclusionPrompt(OUTLINE!, asked, EL).endsWith('Μόνο αυτό.')).toBe(true)
})


test('σημάδια: ✓ ✗ ↗ ○ μετά από κάθε ισχυρισμό, ίδια σε κάθε γλώσσα', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })
  expect(p).toContain('✓ αν επιβεβαιώνεται· ✗ λάθος: <η σωστή τιμή>· ↗ από το διαδίκτυο· ○ δεν βρέθηκε')
  expect(p).toContain('Τα σύμβολα ✓ ✗ ↗ ○ γράφονται ακριβώς έτσι σε κάθε γλώσσα')
})

test('πηγές: όχι μέσα στο κείμενο· τελευταία ενότητα ## Πηγές', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'answer', question: 'γιατί;' })
  expect(p).toContain('Μέσα στο κείμενο μη γράφεις αρχεία, γραμμές, εντολές ή σελίδες')
  expect(p).toContain('Τελευταία ενότητα η ## Πηγές')
})

test('αριθμοί μόνο όσοι αφορούν το σημείο', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })
  expect(p).not.toContain('με αριθμούς και παραδείγματα')
  expect(p).toContain('Αριθμούς γράψε μόνο όσους αφορούν το σημείο')
})

test('πρώτη ενότητα η Σύγκριση με το σημείο, σε εξήγηση και απάντηση', () => {
  for (const kind of ['explain', 'answer'] as const) {
    const p = verifiedPrompt({ ...BASE, kind, question: 'γιατί;' })
    expect(p).toContain('Πρώτη ενότητα η ## Σύγκριση με το σημείο')
    expect(p).not.toContain('Στο τέλος σύγκρινε')
  }
})

test('χωρίς αλλαγή γραμμής μέσα σε παράγραφο· το πλάτος που δόθηκε', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })
  expect(p).toContain('μην αλλάζεις γραμμή μέσα σε παράγραφο ή σε στοιχείο λίστας')
  expect(p).toContain('περίπου 52 χαρακτήρων')
  expect(p).not.toContain('σύντομες γραμμές')
})

test('τα σύμβολα μόνο ως σημάδι· κάθε εύρημα μία φορά· στις Πηγές χωρίς σύμβολα', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })
  expect(p).toContain('όταν μιλάς για τα ίδια τα σημάδια, γράψε τις λέξεις')
  expect(p).toContain('Κάθε εύρημα παίρνει σημάδι μία φορά')
  expect(p).toContain('τι ελέγχθηκε και πού φαίνεται, χωρίς σύμβολα')
})

test('πηγές: παράδειγμα σωστού και λάθους· και στο system prompt· τα παλιά μηνύματα δεν αντιγράφονται', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'answer', question: 'γιατί;' })
  expect(p).toContain('Έτσι: «Το κλικ ανοίγει το πάνελ. ✓» — όχι: «Το κλικ ανοίγει το πάνελ. ✓ (panel.tsx, γρ. 740)»')
  expect(p).toContain('μην αντιγράψεις αυτή τη μορφή')
  expect(VERIFIER_PROMPT).toContain('Αρχεία και γραμμές γράφονται μόνο στην ενότητα «Πηγές»')
})

test('η οδηγία δεν χρησιμοποιεί η ίδια τα σύμβολα ως λέξεις', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })
  expect(p).not.toContain('μετρά τα ✗ και τα ○')
  expect(p).toContain('Το πάνελ μετρά πόσα «λάθος» και «δεν βρέθηκε» έχει η απάντηση.')
})

test('οδηγίες outline: σύντομα σημεία, και «αφαιρέθηκε» μόνο αν έφυγε κάτι', () => {
  const lang = { name: '', ui: 'el' } as Lang
  expect(outlinePrompt(lang, null)).toContain('Κάθε σημείο και κάθε παράγραφος έως 3 σύντομες προτάσεις· ό,τι περισσεύει γίνεται υποσημείο.')
  const prev = parseOutline('<!--dd:outline folder=f v=1-->\n**τ**\n\n1. α <!--dd:a-->')
  expect(prev).not.toBeNull()
  expect(outlinePrompt(lang, prev)).toContain('μόνο αν έφυγε κάτι')
})
