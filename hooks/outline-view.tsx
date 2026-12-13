// Drawing the outline: one button per point, with marks, like a normal reply.
import { atom, read } from 'claude-code'
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Outline, PointThread } from '../types'
import { BADGE_BACKGROUND, BADGE_TEXT, badgeText, COUNT_COLOR, markPieces, marksFor, markText, OUTLINE_LABEL } from './marks'
import { blocks } from './parse'
import { TEXT, type Lang } from './i18n'

// The same values as in register.tsx (the engine wants a declaration in every file that reads them).
const threadsState = atom({ plugin: 'drilldown', key: 'threads' } as const, {} as Record<string, PointThread>, {
  shape: 'threads-1',
})
const sentState = atom({ plugin: 'drilldown', key: 'sent' } as const, [] as string[])
const openState = atom({ plugin: 'drilldown', key: 'open' } as const, null as string | null)
const langState = atom({ plugin: 'drilldown', key: 'lang' } as const, { name: '', ui: 'el' } as Lang)

/** The background of the point that is open in the panel: soft, different from the white under the mouse. */
const OPEN_BACKGROUND = 'subtle'

type Site = RenderInput<'AssistantMessage'> | RenderInput<'CommandOutput'>

/** A line that the AI marked as something removed: it is shown dim. The instructions ask for «removed: …» in the
 * user's language, so the Greek singular and plural both count. */
const REMOVED = /^(αφαιρέθηκ(?:ε|αν)|removed)/i
/** "removed: nothing.": it says nothing, so it is not shown. */
const NOTHING_REMOVED = /^(αφαιρέθηκ(?:ε|αν)|removed)\s*:\s*(τίποτα|nothing|none)\.?\s*$/i
/** How many text columns the outline takes in the terminal, like the panel: longer lines are hard to read. */
const TEXT_COLUMNS = 110
/** Up to how many characters a numbered first-level point is a section title (bold). */
const TITLE_LENGTH = 80

/** The markdown of one line in pieces: plain, bold, code. */
export const inlineRuns = (md: string): { text: string; bold?: true; code?: true }[] =>
  md
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
    .filter(part => part !== '')
    .map(part =>
      part.startsWith('**') && part.endsWith('**') && part.length > 4
        ? { text: part.slice(2, -2), bold: true as const }
        : part.startsWith('`') && part.endsWith('`') && part.length > 2
          ? { text: part.slice(1, -1), code: true as const }
          : { text: part },
    )

/**
 * Draws the outline. The prefix (`1. `, `- `) is outside the button, so that the second
 * line of a point starts below the text. The marks and the "new" go in dim
 * inside the button, so that they wrap together with the point.
 */
export async function renderOutline($: EngineInterface, e: Site, outline: Outline, onOpen: (id: string) => Promise<void>, lead = '') {
  const { Box, Text, Button, Markdown } = $.ui.resolve(e)
  // the marks dim, the ◆N yellow
  const marked = (text: string) =>
    markPieces(text).map(p => (p.isCount ? <Text color={COUNT_COLOR}>{p.text}</Text> : <Text dimColor>{p.text}</Text>))
  const threads = await read($, threadsState)
  const sent = await read($, sentState)
  const open = await read($, openState)
  const tx = TEXT[(await read($, langState)).ui]
  const changeWord: Record<string, string> = tx.change
  const changes = new Map(outline.points.map(p => [p.id, p.change]))

  const runs = (md: string, strong = false) =>
    inlineRuns(md).map(r => (
      <Text bold={strong ? true : r.bold} color={r.code ? 'permission' : undefined}>
        {r.text}
      </Text>
    ))

  // without "removed: nothing.", and without blank lines at the end
  const shown = blocks(outline.raw).filter(b => b.point !== undefined || !NOTHING_REMOVED.test(b.text.trim()))
  while (shown.at(-1)?.kind === 'blank') {
    shown.pop()
  }
  const rows = shown.map((b, i) => {
    if (b.kind === 'blank') {
      return <Text> </Text>
    }
    if (b.kind === 'title' || b.kind === 'heading') {
      return <Text bold>{b.text}</Text>
    }
    if (b.kind === 'markdown') {
      return <Markdown key={`md-${i}`} text={b.text} />
    }
    const point = b.point
    // section title: a numbered first-level point, short
    const isTitle = point !== undefined && b.depth === 0 && /^\d+\.\s*$/.test(b.prefix) && b.text.length <= TITLE_LENGTH
    // the prefix does not shrink when the text next to it does not fit on one line
    const prefix =
      b.prefix === ''
        ? []
        : [
            <Box flexShrink={0}>
              <Text bold={isTitle ? true : undefined}>{b.prefix}</Text>
            </Box>,
          ]
    if (point === undefined) {
      return (
        <Box flexDirection="row" paddingLeft={b.depth * 3}>
          {prefix}
          <Text dimColor={REMOVED.test(b.text)}>{runs(b.text)}</Text>
        </Box>
      )
    }
    const id = point.id
    const change = changes.get(id)
    const word = change === undefined ? undefined : changeWord[change]
    // "· new": the dot separates it from the sentence, so that it is not read as a word of the sentence
    const tail = [markText(marksFor(threads[id], sent.includes(id))), word === undefined ? '' : `· ${word}`]
      .filter(t => t !== '')
      .join('  ')

    return (
      <Box flexDirection="row" paddingLeft={b.depth * 3} {...(id === open ? { backgroundColor: OPEN_BACKGROUND } : {})}>
        {prefix}
        {/* the Button does not shrink by itself: without this Box the text wraps as if there were no prefix and goes past the width */}
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          <Button key={id} plain onPress={() => onOpen(id)}>
            {runs(b.text, isTitle)}
            {tail === '' ? [] : marked(`  ${tail}`)}
          </Button>
        </Box>
      </Box>
    )
  })

  // Discussions from a text selection, and, when there is no summary line to open them,
  // the discussions of points that are no longer in the outline (e.g. the AI renamed a point).
  const hasSummary = outline.points.some(p => p.kind === 'summary')
  const others = Object.values(threads).filter(
    t => t.id.startsWith('epilogi-') || (!hasSummary && !outline.points.some(p => p.id === t.id)),
  )
  const otherRow =
    others.length === 0
      ? []
      : [
          // wraps: with their marks (⚑ «…», ✓) two entries can pass the width
          <Box flexDirection="row" flexWrap="wrap">
            <Text dimColor>{tx.otherConversations}</Text>
            {others.map(t => (
              <Button key={t.id} plain onPress={() => onOpen(t.id)}>
                {[<Text>{`«${t.label}» `}</Text>, ...marked(markText(marksFor(t, sent.includes(t.id)))), <Text>{'  '}</Text>]}
              </Button>
            ))}
          </Box>,
        ]

  const columns = e.surface === 'terminal' ? e.viewport?.columns : undefined

  return (
    <Box flexDirection="row" {...(columns === undefined ? {} : { width: Math.min(columns, lead.length + TEXT_COLUMNS) })}>
      <Text>{lead}</Text>
      <Box flexDirection="column">
        {/* yellow OUTLINE box: it says this is the outline of the conversation; the mod draws it, it does not go into the conversation */}
        <Text>
          <Text bold backgroundColor={BADGE_BACKGROUND} color={BADGE_TEXT}>
            {badgeText(OUTLINE_LABEL)}
          </Text>
          <Text dimColor>{` ${tx.outlineHeader}`}</Text>
        </Text>
        {rows}
        {otherRow}
      </Box>
    </Box>
  )
}
