// Τι λέει το ιστορικό της συζήτησης: το τελευταίο outline, τι στάλθηκε, αν ειπώθηκε κάτι νέο.
import type { SessionMessage } from 'claude-code'

import type { Outline, PointThread, Turn } from '../types'
import { parseOutline } from './parse'

/** Γραμμές εντολών, έξοδοι εντολών και υπενθυμίσεις του engine: δεν είναι νέα κουβέντα. */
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

/** Το τελευταίο outline του ιστορικού: μετά από rewind, αυτό που έμεινε. */
export const lastOutline = (messages: readonly SessionMessage[]): Outline | null => {
  const m = messages[lastOutlineAt(messages)]

  return m === undefined ? null : parseOutline(m.text)
}

/** Τα σημεία που το αρχείο τους αναφέρεται σε μήνυμα του χρήστη (στάλθηκαν στο κύριο chat). */
export const sentIds = (messages: readonly SessionMessage[], threads: Record<string, PointThread>): string[] => {
  const said = messages.filter(m => m.role === 'user').map(m => m.text)

  return Object.values(threads)
    .filter(t => t.file !== '' && said.some(text => text.includes(`/${t.file}`)))
    .map(t => t.id)
}

/** Αν από το τελευταίο outline ειπώθηκε κάτι νέο· χωρίς outline, ναι. */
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

/** Σημειώνει `new` όσα σημεία δεν υπήρχαν στο προηγούμενο outline, ακόμη κι αν το AI δεν το έγραψε. */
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

/** Αν το ιστορικό ξεκινά από σύνοψη (/compact ή αυτόματη): ό,τι ήταν πριν δεν φαίνεται πια. */
export const isCompacted = (messages: readonly SessionMessage[]): boolean =>
  messages.some(
    m =>
      m.role === 'user' &&
      (m.text.startsWith('This session is being continued from a previous conversation') || m.text.includes('<command-name>/compact</command-name>')),
  )

/**
 * Ό,τι προστέθηκε στο πάνελ μετά από όσα δόθηκαν στο τελευταίο outline. Η εξήγηση μετρά μόνο όταν γράφτηκε
 * από τα δεδομένα (`checked`)· η παλιά, από τη συζήτηση, δεν φέρνει κάτι νέο.
 */
export const newTurns = (t: PointThread): Turn[] =>
  t.turns.slice(t.seen ?? 0).filter(turn => turn.kind !== 'explain' || turn.checked === true)

/** Αν το πάνελ έχει κάτι που δεν έχει δοθεί ακόμα σε outline (τότε το /outline γράφει νέα έκδοση). */
export const hasFreshFindings = (threads: Record<string, PointThread>): boolean => Object.values(threads).some(t => newTurns(t).length > 0)
