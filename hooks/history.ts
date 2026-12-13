// What the conversation history says: the latest outline, what was sent, whether anything new was said.
import type { SessionMessage } from 'claude-code'

import type { Outline, PointThread, Turn } from '../types'
import { parseOutline } from './parse'

/** Command lines, command outputs and engine reminders: they are not new talk. */
const NOT_TALK = /^\s*<(command-name|command-message|command-args|local-command-stdout|local-command-stderr|local-command-caveat|system-reminder)>/

const lastOutlineAt = (messages: readonly SessionMessage[]): number => {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m !== undefined && m.role === 'assistant' && parseOutline(m.text) !== null) {
      return i
    }
  }

  return -1
}

/** The last outline in the history: after a rewind, the one that remained. */
export const lastOutline = (messages: readonly SessionMessage[]): Outline | null => {
  const m = messages[lastOutlineAt(messages)]

  return m === undefined ? null : parseOutline(m.text)
}

/** Whether a text names the point's file (as "Send" writes it: the path, so after a slash). */
export const namesFile = (text: string, t: PointThread): boolean => t.file !== '' && text.includes(`/${t.file}`)

/** The points whose file is mentioned in a user message (they were sent to the main chat). */
export const sentIds = (messages: readonly SessionMessage[], threads: Record<string, PointThread>): string[] => {
  const said = messages.filter(m => m.role === 'user').map(m => m.text)

  return Object.values(threads)
    .filter(t => said.some(text => namesFile(text, t)))
    .map(t => t.id)
}

/** Whether anything new was said since the last outline; with no outline, yes. */
export const hasNewSince = (messages: readonly SessionMessage[]): boolean => {
  const at = lastOutlineAt(messages)
  if (at < 0) {
    return true
  }

  return messages
    .slice(at + 1)
    .some(m =>
      m.role === 'assistant' ? m.text.trim() !== '' || m.toolUses.length > 0 : m.text.trim() !== '' && !NOT_TALK.test(m.text),
    )
}

/** Marks as `new` the points that were not in the previous outline, even if the AI did not write it. */
export const markNew = (outline: Outline, prev: Outline | null): Outline => {
  if (prev === null) {
    return outline
  }
  const before = new Set(prev.points.map(p => p.id))

  return {
    ...outline,
    points: outline.points.map(p => (before.has(p.id) || p.change !== undefined ? p : { ...p, change: 'new' })),
  }
}

/** Whether the history starts from a summary (/compact or automatic): whatever came before is no longer visible. */
export const isCompacted = (messages: readonly SessionMessage[]): boolean =>
  messages.some(
    m =>
      m.role === 'user' &&
      (m.text.startsWith('This session is being continued from a previous conversation') || m.text.includes('<command-name>/compact</command-name>')),
  )

/**
 * What was added to the panel after what was given in the last outline. An explanation counts only when it was
 * written from the data (`checked`); the old one, from the conversation, brings nothing new.
 */
export const newTurns = (t: PointThread): Turn[] =>
  t.turns.slice(t.seen ?? 0).filter(turn => turn.kind !== 'explain' || turn.checked === true)

/** Whether the panel has something not yet given to an outline (then /outline writes a new version). */
export const hasFreshFindings = (threads: Record<string, PointThread>): boolean => Object.values(threads).some(t => newTurns(t).length > 0)
