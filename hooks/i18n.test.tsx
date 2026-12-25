import { expect, test } from 'claude-code/testing'

import { langOf, TEXT } from './i18n'

test('langOf: Greek from "Greek", "ελληνικά", "el", "el-GR"; everything else English, with its name', () => {
  for (const v of ['Greek', 'greek', 'Ελληνικά', 'el', 'el-GR', 'el_GR']) {
    expect(langOf(v).ui).toBe('el')
  }
  expect(langOf('English')).toEqual({ name: 'English', ui: 'en' })
  expect(langOf('French')).toEqual({ name: 'French', ui: 'en' })
  expect(langOf('  ')).toEqual({ name: '', ui: 'en' })
  expect(langOf(undefined)).toEqual({ name: '', ui: 'en' })
  expect(langOf('elvish').ui).toBe('en')
})

test('problems: singular and plural; empty with no problems', () => {
  expect(TEXT.el.problems(0, 0)).toBe('')
  expect(TEXT.el.problems(1, 0)).toBe('1 λάθος')
  expect(TEXT.el.problems(2, 0)).toBe('2 λάθη')
  expect(TEXT.el.problems(0, 1)).toBe('1 δεν βρέθηκε')
  expect(TEXT.el.problems(1, 2)).toBe('1 λάθος, 2 δεν βρέθηκαν')
  expect(TEXT.en.problems(2, 0)).toBe('2 wrong')
  expect(TEXT.en.problems(1, 2)).toBe('1 wrong, 2 not found')
})

test('agreement: a plain phrase in both languages', () => {
  expect(TEXT.el.agreement(true)).toBe('✓ Τα δεδομένα συμφωνούν με το σημείο')
  expect(TEXT.el.agreement(false, 'δύο μέρη')).toBe('✗ Τα δεδομένα διαφωνούν: δύο μέρη')
  expect(TEXT.el.agreement(false)).toBe('✗ Τα δεδομένα διαφωνούν με το σημείο')
  expect(TEXT.en.agreement(true)).toBe('✓ The data agree with the point')
  expect(TEXT.en.agreement(false, 'two parts')).toBe('✗ The data disagree: two parts')
  expect(TEXT.en.agreement(false)).toBe('✗ The data disagree with the point')
})

test('the names of the icons say "main chat": the panel is a chat too', () => {
  expect([TEXT.el.send, TEXT.el.keep, TEXT.el.sent, TEXT.el.kept]).toEqual(['Γράψε συμπέρασμα στο κύριο chat', 'Κλείσε το σημείο όπως είναι', 'Στάλθηκε στο κύριο chat', 'Μένει όπως είναι'])
  expect([TEXT.en.send, TEXT.en.keep, TEXT.en.sent, TEXT.en.kept]).toEqual(['Write conclusion in main chat', 'Close the point as is', 'Sent to main chat', 'Kept as is'])
})
