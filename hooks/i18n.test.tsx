import { expect, test } from 'claude-code/testing'

import { langOf, TEXT } from './i18n'

test('langOf: ελληνικά από «Greek», «ελληνικά», «el», «el-GR»· όλα τα άλλα αγγλικά, με το όνομά τους', () => {
  for (const v of ['Greek', 'greek', 'Ελληνικά', 'el', 'el-GR', 'el_GR']) {
    expect(langOf(v).ui).toBe('el')
  }
  expect(langOf('English')).toEqual({ name: 'English', ui: 'en' })
  expect(langOf('French')).toEqual({ name: 'French', ui: 'en' })
  expect(langOf('  ')).toEqual({ name: '', ui: 'en' })
  expect(langOf(undefined)).toEqual({ name: '', ui: 'en' })
  expect(langOf('elvish').ui).toBe('en')
})

test('problems: ενικός και πληθυντικός· κενό χωρίς προβλήματα', () => {
  expect(TEXT.el.problems(0, 0)).toBe('')
  expect(TEXT.el.problems(1, 0)).toBe('1 λάθος')
  expect(TEXT.el.problems(2, 0)).toBe('2 λάθη')
  expect(TEXT.el.problems(0, 1)).toBe('1 δεν βρέθηκε')
  expect(TEXT.el.problems(1, 2)).toBe('1 λάθος, 2 δεν βρέθηκαν')
  expect(TEXT.en.problems(2, 0)).toBe('2 wrong')
  expect(TEXT.en.problems(1, 2)).toBe('1 wrong, 2 not found')
})

test('agreement: απλή φράση και στις δύο γλώσσες', () => {
  expect(TEXT.el.agreement(true)).toBe('✓ Τα δεδομένα συμφωνούν με το σημείο')
  expect(TEXT.el.agreement(false, 'δύο μέρη')).toBe('✗ Τα δεδομένα διαφωνούν: δύο μέρη')
  expect(TEXT.el.agreement(false)).toBe('✗ Τα δεδομένα διαφωνούν με το σημείο')
  expect(TEXT.en.agreement(true)).toBe('✓ The data agree with the point')
  expect(TEXT.en.agreement(false, 'two parts')).toBe('✗ The data disagree: two parts')
  expect(TEXT.en.agreement(false)).toBe('✗ The data disagree with the point')
})
