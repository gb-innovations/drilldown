// Τα σημάδια δίπλα σε κάθε σημείο: ⚠ τα δεδομένα διαφωνούν, ◆N συζήτηση, ⚑ «…» δεν στάλθηκε, ✓ στάλθηκε.
import type { PointThread } from '../types'

export type Marks = { count: number; draft?: string; isSent: boolean; conflict?: true }

const DRAFT_LENGTH = 40

/** `⚑` μόνο όταν ο χρήστης έγραψε κάτι και δεν το έκλεισε· δείχνει την τελευταία του φράση. */
export const marksFor = (t: PointThread | undefined, isSent: boolean): Marks => {
  if (t === undefined) {
    return { count: 0, isSent }
  }
  const said = [...t.turns].reverse().find(turn => turn.who === 'user')

  return {
    count: t.turns.length,
    ...(t.flag === 'draft' && said !== undefined ? { draft: said.text } : {}),
    isSent,
    ...(t.conflict === undefined ? {} : { conflict: true as const }),
  }
}

const cut = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim()

  return line.length > DRAFT_LENGTH ? `${line.slice(0, DRAFT_LENGTH).trimEnd()}…` : line
}

/** Το χρώμα του ◆N (πόσα μηνύματα έχει η συζήτηση ενός σημείου): κίτρινο στο σκούρο θέμα, μουσταρδί στο ανοιχτό. */
export const COUNT_COLOR = 'warning' as const

/** Ένα κείμενο με σημάδια σε κομμάτια: το ◆N χωριστά από τα άλλα, για να πάρει το δικό του χρώμα. */
export const markPieces = (text: string): { text: string; isCount: boolean }[] =>
  text
    .split(/(◆\d+)/)
    .filter(p => p !== '')
    .map(p => ({ text: p, isCount: /^◆\d+$/.test(p) }))

export const markText = (m: Marks): string => {
  const parts = [m.conflict === true ? '⚠' : '', m.count > 0 ? `◆${m.count}` : '', m.draft === undefined ? '' : `⚑ «${cut(m.draft)}»`].filter(p => p !== '')
  const text = parts.join('  ')

  return m.isSent ? (text === '' ? '✓' : `${text} ✓`) : text
}
