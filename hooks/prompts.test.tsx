import { expect, test } from 'claude-code/testing'

import type { PointThread } from '../types'
import type { Lang } from './i18n'
import { parseOutline } from './parse'
import { conclusionPrompt, keptPoints, langLine, outlinePrompt, panelFindings, verifiedPrompt, VERIFIER_PROMPT } from './prompts'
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

test('verifiedPrompt for an explanation: point, outline, history, calculations, confirmed, (estimate), width, agreement line', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })

  for (const part of [
    'Explain this point of a conversation in detail',
    'The point 3 (Μετρά κάθε στοιχείο): Μετρά κάθε στοιχείο',
    OUTLINE!.body,
    '- the project folder: /work/my-project',
    '/h/.claude/projects/x/s.jsonl',
    'Read files with Read, not with Bash',
    // Claude Code gives an agent that has Bash no Grep and no Glob (seen on 2.1.358)
    'Search with Grep and Glob if you have them, otherwise with Bash (grep, find)',
    // Claude Code refuses a command that names a denied path, also one that only leaves it out (seen on 2.1.358)
    'neither search nor name the files those rules deny',
    'run a command with Bash (python3, jq, grep -c, wc)',
    'Never write, change or delete a file, also not from a command',
    'If a command is not allowed, do not look for a way around it',
    'Do not trust',
    '✓ if confirmed',
    '«(estimate)»',
    'about 52 characters wide',
    'AGREEMENT: yes',
  ]) {
    expect(p).toContain(part)
  }
})

test('verifiedPrompt for an answer: the question, and long messages cut, keeping their end', () => {
  const long = `${'α'.repeat(10000)}ΤΕΛΟΣ`
  const p = verifiedPrompt({ ...BASE, kind: 'answer', question: 'γιατί τόσο;', t: { ...T, turns: [{ who: 'ai', kind: 'explain', text: long }] } })

  expect(p).toContain('«γιατί τόσο;»')
  expect(p).toContain('ΤΕΛΟΣ')
  expect(p).not.toContain('α'.repeat(6000))
})

test('confirmed only by files or tool results, not by what the AI or the user said', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })

  expect(p).toContain('tool_result')
  expect(p).toContain('confirms nothing')
  expect(VERIFIER_PROMPT).toContain('confirms nothing')
})

test('the agent delivers its whole report, with the delivery tool if it has one', () => {
  expect(VERIFIER_PROMPT).toContain('delivery tool')
  expect(VERIFIER_PROMPT).toContain('AGREEMENT')
})

test('web: searches only for what is outside the project, and marks it «from the web», never «confirmed»', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'answer', question: 'αλλάζει; ψάξε online' })

  expect(p).toContain('WebSearch')
  expect(p).toContain('outside the project')
  expect(p).toContain('↗ (from the web)')
  expect(p).toContain('never ✓ or ✗')
  expect(VERIFIER_PROMPT).toContain('↗ (from the web)')
  expect(VERIFIER_PROMPT).toContain('never ✓ or ✗')
})

test('web in the claims: a fourth mark «from the web»; «(estimate)» only if found nowhere; a limit on searches', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })

  expect(p).toContain('↗ from the web; ○ not found')
  expect(p).toContain('neither in the data nor on the web')
  expect(p).toContain('At most 3 searches or pages')
})

test('agreement from a page: the reason says so, and a page does not clear a disagreement of the data', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'answer', question: 'αλλάζει;' })

  expect(p).toContain('the reason starts with «(from the web)»')
  expect(p).toContain('a page is not enough for «AGREEMENT: yes»')
  expect(conclusionPrompt(OUTLINE!, { ...T, conflict: '(από το διαδίκτυο) 10 μέρες', turns: [{ who: 'ai', kind: 'answer', text: 'x' }] }, EL)).toContain(
    'or a page, where the reason says so',
  )
})

test('the agent writes section titles as ## Title', () => {
  expect(verifiedPrompt({ ...BASE, kind: 'explain' })).toContain('## Title')
})

test('langLine: Greek when the setting is Greek; another language by name; without a setting, the language of the conversation', () => {
  expect(langLine(EL)).toContain('write in Greek, in plain language, without metaphors')
  expect(langLine({ name: 'French', ui: 'en' })).toContain('write in French')
  for (const lang of [EL, { name: 'French', ui: 'en' } as Lang]) {
    expect(langLine(lang)).toContain('The AGREEMENT line is written in English, exactly as given, even where it appears inside «»; only the reason after the «—» is in your language')
    expect(langLine(lang)).toContain('The <!--dd:…--> markers also stay exactly as they are')
  }
  expect(langLine({ name: '', ui: 'en' })).toContain('in the language the user uses in the conversation')
})

test('every prompt carries the language line, Greek included; the agreement line stays in English', () => {
  for (const lang of [EL, EN]) {
    const v = verifiedPrompt({ ...BASE, lang, kind: 'explain' })
    expect(v).toContain(langLine(lang))
    expect(v).toContain('AGREEMENT: yes')

    expect(outlinePrompt(lang, null)).toContain(`- ${langLine(lang)}`)

    const asked: PointThread = { ...T, turns: [{ who: 'ai', kind: 'answer', text: 'x' }] }
    expect(conclusionPrompt(OUTLINE!, asked, lang).endsWith(langLine(lang))).toBe(true)
  }
  expect(verifiedPrompt({ ...BASE, lang: EN, kind: 'explain' })).not.toContain('write in Greek')
})

test('marks: ✓ ✗ ↗ ○ after each claim, the same in every language', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })
  expect(p).toContain('✓ if confirmed; ✗ wrong: <the correct value>; ↗ from the web; ○ not found')
  expect(p).toContain('The symbols ✓ ✗ ↗ ○ are written exactly like this in every language')
})

test('sources: not inside the text; the last section is ## Sources', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'answer', question: 'γιατί;' })
  expect(p).toContain('Inside the text do not write files, lines, commands or pages')
  expect(p).toContain('The last section is ## Sources')
})

test('only the numbers that concern the point', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })
  expect(p).not.toContain('with numbers and examples')
  expect(p).toContain('Write only the numbers that concern the point')
})

test('the comparison section is still named in explanations and answers, not as a closing step', () => {
  for (const kind of ['explain', 'answer'] as const) {
    const p = verifiedPrompt({ ...BASE, kind, question: 'γιατί;' })
    expect(p).toContain('## Comparison with the point')
    expect(p).not.toContain('At the end compare')
  }
})

test('no line breaks inside a paragraph; the width given', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })
  expect(p).toContain('do not break lines inside a paragraph or a list item')
  expect(p).toContain('about 52 characters wide')
  expect(p).not.toContain('short lines')
})

test('symbols only as marks; each finding marked once; no symbols in Sources', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })
  expect(p).toContain('when you talk about the marks themselves, write the words')
  expect(p).toContain('Each finding gets a mark once')
  expect(p).toContain('what was checked and where it shows, without symbols')
})

test('sources: an example of right and wrong; also in the system prompt; old messages are not copied', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'answer', question: 'γιατί;' })
  expect(p).toContain('Like this: «The click opens the panel. ✓» — not: «The click opens the panel. ✓ (panel.tsx, line 740)»')
  expect(p).toContain('do not copy that format')
  expect(VERIFIER_PROMPT).toContain('Files and lines are written only in the «Sources» section')
})

test('the instructions do not use the symbols themselves as words', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })
  expect(p).not.toContain('counts the ✗ and the ○')
  expect(p).toContain('The panel counts how many «wrong» and «not found» the answer has.')
})

test('outline instructions: short points, and «removed» only if something was dropped', () => {
  const lang = { name: '', ui: 'el' } as Lang
  expect(outlinePrompt(lang, null)).toContain('Each point and each paragraph has up to 3 short sentences; anything more becomes a sub-point.')
  const prev = parseOutline('<!--dd:outline folder=f v=1-->\n**τ**\n\n1. α <!--dd:a-->')
  expect(prev).not.toBeNull()
  expect(outlinePrompt(lang, prev)).toContain('only if something was dropped')
})

test('explanation: a plain "## What it means" with an example comes first, the comparison after it', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'explain' })
  expect(p).toContain('The first section is ## What it means')
  expect(p).toContain("one concrete example from the project's files")
  expect(p.indexOf('## What it means')).toBeLessThan(p.indexOf('## Comparison with the point'))
})

test('answer: the answer comes first; the comparison only when asked or new; the agreement line always', () => {
  const p = verifiedPrompt({ ...BASE, kind: 'answer', question: 'τι σημαίνει αυτό;' })
  expect(p).toContain('First the sections that answer the question')
  expect(p).toContain('only when the question asks whether the point is right')
  expect(p).not.toContain('The first section is ## Comparison with the point')
  expect(p).toContain('even without a comparison')
  expect(p).toContain('AGREEMENT: yes')
})

test('the prompts are in English', () => {
  const prev = parseOutline('<!--dd:outline folder=f v=1-->\n**t**\n\n1. a <!--dd:a-->')
  const plain = { ...BASE, outline: prev!, t: { ...T, label: 'p', crumb: 'p' }, pointText: 'p' }
  for (const p of [
    verifiedPrompt({ ...plain, kind: 'explain' }),
    verifiedPrompt({ ...plain, kind: 'answer', question: 'q' }),
    outlinePrompt(EL, prev, 'f'),
    conclusionPrompt(prev!, { ...plain.t, turns: [{ who: 'user', text: 'q' }] }, EL),
    VERIFIER_PROMPT,
  ]) {
    expect(/[Α-Ωα-ωάέήίόύώ]/.test(p)).toBe(false)
  }
})

test('outline instructions: the points the user decided to keep are named; without any, nothing is said', () => {
  const prev = parseOutline('<!--dd:outline folder=f v=1-->\n**t**\n\n1. a <!--dd:a-->\n2. b <!--dd:b-->\n3. c <!--dd:c-->')!
  const point = (id: string, more: Partial<PointThread>): PointThread => ({ ...T, id, ...more })
  const kept = keptPoints(prev, {
    a: point('a', { flag: 'ok' }),
    // a ⚠ that came after "Close the point as is"
    b: point('b', { flag: 'ok', conflict: 'x' }),
    c: point('c', { flag: 'draft' }),
    gone: point('gone', { flag: 'ok' }),
  })
  expect(kept).toEqual(['a'])

  const p = outlinePrompt(EL, prev, '', kept)
  expect(p).toContain('decided that they stay as they are')
  expect(p).toContain('NAME a.')
  expect(outlinePrompt(EL, prev, '', [])).not.toContain('decided that they stay as they are')
})

test('a ⚠ without a reason reaches the next outline request in English, whatever language it was stored in', () => {
  const outline = parseOutline(stored('f', 1))
  const point: PointThread = { id: 'metra', path: '3', label: 'x', crumb: 'x', file: '3-metra.md', turns: [], flag: 'none' }
  const textFor = (conflict: string): string => (outline === null ? '' : panelFindings(outline, { metra: { ...point, conflict } }).text)

  expect(textFor('τα δεδομένα διαφωνούν με το σημείο')).toContain('⚠ the data disagree with the point')
  expect(textFor('the data disagree with the point')).toContain('⚠ the data disagree with the point')
  expect(textFor('δύο μέρη')).toContain('⚠ δύο μέρη')
})
