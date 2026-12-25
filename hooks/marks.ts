// The marks next to each point: ⚠ the data disagree, ◆N discussion, ⚑ «…» not sent, ✓ closed (sent or kept as is, no question since).
import type { PointThread } from '../types'

export type Marks = { count: number; draft?: string; isDone: boolean; conflict?: true }

const DRAFT_LENGTH = 40

/**
 * `⚑` only when the user wrote something and did not close it; it shows their last phrase.
 * `✓` when the point is closed: sent to the main chat or "Close the point as is", and no question since (a question makes the
 * flag `draft`). A `⚠` with flag `ok` comes from an answer that arrived after "Close the point as is" (which clears the `⚠`): not closed.
 */
export const marksFor = (t: PointThread | undefined, isSent: boolean): Marks => {
  if (t === undefined) {
    return { count: 0, isDone: isSent }
  }
  const said = [...t.turns].reverse().find(turn => turn.who === 'user')
  const isOk = t.flag === 'ok' && t.conflict === undefined

  return {
    count: t.turns.length,
    ...(t.flag === 'draft' && said !== undefined ? { draft: said.text } : {}),
    isDone: t.flag !== 'draft' && (isSent || isOk),
    ...(t.conflict === undefined ? {} : { conflict: true as const }),
  }
}

const cut = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim()

  return line.length > DRAFT_LENGTH ? `${line.slice(0, DRAFT_LENGTH).trimEnd()}…` : line
}

/** The color of ◆N (how many messages a point's discussion has): yellow in the dark theme, mustard in the light one. */
export const COUNT_COLOR = 'warning' as const

/** A text with marks, in pieces: the ◆N apart from the rest, so it gets its own color. */
export const markPieces = (text: string): { text: string; isCount: boolean }[] =>
  text
    .split(/(◆\d+)/)
    .filter(p => p !== '')
    .map(p => ({ text: p, isCount: /^◆\d+$/.test(p) }))

export const markText = (m: Marks): string => {
  const parts = [m.conflict === true ? '⚠' : '', m.count > 0 ? `◆${m.count}` : '', m.draft === undefined ? '' : `⚑ «${cut(m.draft)}»`].filter(p => p !== '')
  const text = parts.join('  ')

  return m.isDone ? (text === '' ? '✓' : `${text} ✓`) : text
}

/** The words of the yellow boxes: above the outline and at the top of the panel. */
export const OUTLINE_LABEL = 'OUTLINE'
export const DRILLDOWN_LABEL = 'DRILLDOWN'
/** Yellow background that follows the theme (yellow in the dark one, mustard in the light one), with letters that can be read on it. */
export const BADGE_BACKGROUND = 'warning' as const
export const BADGE_TEXT = 'inverseText' as const
/** The box's word, with one space on the right and on the left so that the background looks like a box. */
export const badgeText = (label: string): string => ` ${label} `
