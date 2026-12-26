// The parts of the "Details" panel's drawing. Each one gets what it shows and what a click does; none reads or changes state.
import type { Elements, RenderInput } from 'claude-code'

import type { Turn } from '../types'
import { agreementOf } from './agreement'
import { plainCell, reflow, splitMarkdown, tableWidth } from './fit'
import { firstLine, isSourcesTitle, problemsOf, questionLine, sectionsOf } from './fold'
import { FOOTER_ROWS, textRows } from './footer'
import type { Texts } from './i18n'
import { BADGE_BACKGROUND, BADGE_TEXT, badgeText, COUNT_COLOR, DRILLDOWN_LABEL, markPieces } from './marks'
import { progressLine, WORST } from './progress'

/**
 * An icon of the column under the ✕, with the empty columns next to it, which take the click too. Every icon is one
 * character, in the column of the ✕: the two arrows of ↙↗ stuck out to the right. One under the other with no empty line.
 */
export const MARK_COLUMNS = 3

/** The elements of the surface the panel is drawn on. */
export type PaneElements = Elements[RenderInput<'Pane'>['surface']]
/** What every part needs: the elements, the fixed texts, and how many columns the text has. */
export type View = { elements: PaneElements; tx: Texts; column: number }
/** The messages also need which items are open, and what a click on an item's or a section's line does. */
export type MessagesView = View & { opened: ReadonlySet<string>; onFold: (key: string) => unknown }
/** The background of the parts that float over the text: grey in full window, none at the side. */
export type Ground = { backgroundColor?: 'userMessageBackground' }
/** What can be done with the point: `isOpen` shows the two actions, `done` says how it was closed. */
export type PointActions = { isOpen: boolean; done: string | null; onSend: () => unknown; onKeep: () => unknown }
export type SizeAction = { isFull: boolean; onSize: () => unknown }

/**
 * The panel's first line. Yellow DRILLDOWN box in every view (with one panel open, Claude Code does not paint its title);
 * next to it, when a point is open, "details on this point".
 */
export const drawHeader = ({ elements, tx }: View, withText: boolean) => {
  const { Text } = elements
  const badge = (
    <Text key="badge" bold backgroundColor={BADGE_BACKGROUND} color={BADGE_TEXT}>
      {badgeText(DRILLDOWN_LABEL)}
    </Text>
  )

  return withText ? (
    <Text key="header" wrap="truncate-end">
      {badge}
      <Text dimColor>{` ${tx.paneHeader}`}</Text>
    </Text>
  ) : (
    badge
  )
}

/** The marks of a point (⚠ ◆N ⚑ ✓), as on its row in the outline: ◆N in its own color, the rest dim. */
export const drawMarks = ({ elements: { Text } }: View, marks: string) =>
  markPieces(marks).map(p => (p.isCount ? <Text color={COUNT_COLOR}>{p.text}</Text> : <Text dimColor>{p.text}</Text>))

/**
 * The title above each message: without it, a search report looks like a continuation of the explanation. Short
 * (`short`, without "(from the data)") on the closed message's line, where it shares the line with the text.
 */
const turnLabel = (turn: Turn, tx: Texts, short = false): string => {
  if (turn.who === 'user') {
    return tx.you
  }
  if (turn.checked === true && !short) {
    return turn.kind === 'explain' ? tx.explainChecked : tx.answerChecked
  }
  switch (turn.kind) {
    case 'explain':
      return tx.explain
    case 'search':
      return tx.search
    case 'check':
      return tx.check
    default:
      return tx.answer
  }
}

/**
 * An AI answer made to fit the panel: a table wider than the panel becomes cards (one per row, "column: value"), a wider
 * diagram does not wrap but is cut on the right.
 */
const drawAnswer = ({ elements, tx, column }: View, text: string, base: string, room = column) => {
  const { Box, Text, Markdown } = elements

  return splitMarkdown(text).flatMap((part, j) => {
    if (part.kind === 'table' && tableWidth(part) > room) {
      return part.rows.flatMap(row => [
        <Text bold>{`${plainCell(part.header[0] ?? '')} ${plainCell(row[0] ?? '')}`.trim()}</Text>,
        ...part.header.slice(1).map((head, c) => <Text>{`  ${plainCell(head)}: ${plainCell(row[c + 1] ?? '')}`}</Text>),
        <Text> </Text>,
      ])
    }
    if (part.kind === 'code' && Math.max(0, ...part.lines.map(l => l.length)) > room) {
      return [
        <Box flexDirection="column" overflowX="scroll">
          {part.lines.map(l => (
            <Text>{l === '' ? ' ' : l}</Text>
          ))}
        </Box>,
        <Text dimColor>{tx.wider}</Text>,
      ]
    }

    // the lines the AI broke are joined, so that the text fills the panel's width
    return [<Markdown key={`${base}-${j}`} text={reflow(part.text)} />]
  })
}

/** How many ✗ and ○ the texts have, as words; '' for none. */
const countsOf = (tx: Texts, ...texts: string[]): string => {
  const found = texts.map(problemsOf)

  return tx.problems(
    found.reduce((n, p) => n + p.wrong, 0),
    found.reduce((n, p) => n + p.missing, 0),
  )
}

/**
 * Over the whole answer: the text up to the first section and the sections, without "Sources" (there the agent rewrites the
 * same findings) and without the AGREEMENT line.
 */
const answerCounts = (tx: Texts, text: string): string => {
  const { intro, sections } = sectionsOf(text)

  return countsOf(tx, intro, ...sections.filter(s => !isSourcesTitle(s.title)).map(s => s.body))
}

/** The first sentence from the flattened text: a sentence the AI broke into lines shows whole. */
const firstOf = (text: string, max: number): string => firstLine(reflow(text), max)

/** An item's line: open, its label; closed, also how many ✗ and ○ it has and the start of its text. */
const lineOf = ({ tx, column }: View, isOpen: boolean, turn: Turn): string => {
  if (isOpen) {
    return `▾ ${turnLabel(turn, tx)}`
  }
  const counts = turn.who === 'user' ? '' : answerCounts(tx, turn.text)
  const prefix = `▸ ${turnLabel(turn, tx, true)}${counts === '' ? '' : ` · ${counts}`}: `
  const take = turn.who === 'user' ? questionLine : firstOf

  return `${prefix}${take(turn.text, Math.max(10, column - prefix.length))}`
}

/** The AGREEMENT line as a plain phrase, first in the open message, in the panel's language. */
const drawVerdict = ({ elements: { Text }, tx }: View, agreement: string | null) => {
  if (agreement === null) {
    return []
  }
  const found = agreementOf(agreement)
  if (found === null) {
    return [<Text dimColor>{agreement}</Text>]
  }

  return [found.agrees ? <Text dimColor>{tx.agreement(true)}</Text> : <Text color="warning">{tx.agreement(false, found.reason)}</Text>]
}

/** An open message: the verdict, the text up to the first section, and the sections, which open and close too. */
const drawBody = (view: MessagesView, turn: Turn, index: number) => {
  const { Box, Button } = view.elements
  const { intro, sections, agreement } = sectionsOf(turn.text)

  return [
    ...drawVerdict(view, agreement),
    ...(intro === '' ? [] : drawAnswer(view, intro, `turn-${index}`)),
    ...sections.flatMap((section, j) => {
      const key = `sec-${index}-${j}`
      const isOpen = view.opened.has(key)
      const counts = isSourcesTitle(section.title) ? '' : countsOf(view.tx, section.body)

      return [
        <Button key={key} plain onPress={() => view.onFold(key)}>
          {`${isOpen ? '▾' : '▸'} ${section.title}${counts === '' ? '' : ` · ${counts}`}`}
        </Button>,
        ...(isOpen && section.body !== ''
          ? [
              <Box key={`${key}-body`} flexDirection="column" paddingLeft={2}>
                {drawAnswer(view, section.body, `turn-${index}-s${j}`, Math.max(10, view.column - 2))}
              </Box>,
            ]
          : []),
      ]
    }),
  ]
}

/**
 * One item of the discussion, a question with its answer or an answer alone. Closed: one line with the label, how many ✗ and
 * ○ it has, and the first sentence. Open: the whole message.
 */
export const drawItem = (view: MessagesView, turns: readonly Turn[], { first, last }: { first: number; last: number }) => {
  const { Text, Button } = view.elements
  const head = turns[first]
  if (head === undefined) {
    return []
  }
  const reply = head.who === 'user' && last > first ? turns[last] : undefined
  const key = `item-${last}`
  const isOpen = view.opened.has(key)
  // the line has the key `label-<last>`: the panel scrolls there when a new message arrives
  const line = (
    <Button key={`label-${last}`} plain onPress={() => view.onFold(key)}>
      {lineOf(view, isOpen, head)}
    </Button>
  )
  if (!isOpen) {
    if (reply === undefined) {
      return [line]
    }
    const counts = answerCounts(view.tx, reply.text)
    const prefix = `  ${counts === '' ? '' : `${counts} · `}`

    return [line, <Text dimColor>{`${prefix}${firstOf(reply.text, Math.max(10, view.column - prefix.length))}`}</Text>]
  }
  if (head.who === 'user') {
    return [
      line,
      <Text color="permission">{`› ${head.text}`}</Text>,
      ...(reply === undefined ? [] : [<Text dimColor>{turnLabel(reply, view.tx)}</Text>, ...drawBody(view, reply, last)]),
    ]
  }

  return [line, ...drawBody(view, head, last)]
}

/**
 * A Client is drawn only in the terminal and the desktop app: VS Code and mobile have the element in their table but
 * draw nothing for it (an empty Box), so there the plain text stands in.
 */
export const drawsClient = (surface: RenderInput<'Pane'>['surface']): boolean => surface === 'terminal' || surface === 'desktop'

/** Dots that move where Client is drawn; elsewhere a fixed "…". */
export const drawDots = ({ elements }: View, isLive: boolean, text: string) =>
  isLive && 'Client' in elements ? <elements.Client key="dots" module="./dots.tsx" props={{ text }} /> : <elements.Text dimColor>{`${text}…`}</elements.Text>

/**
 * The wait's line, always as tall as its longest form, so that the fact below it does not move. Where Client exists it
 * asks for fresh numbers every second (meter.tsx); elsewhere the numbers are those of this render.
 */
export const drawMeter = ({ elements, tx, column }: View, isLive: boolean, text: string) => {
  const { Box, Text } = elements
  const rows = textRows(progressLine(tx, WORST), column)

  return isLive && 'Client' in elements ? (
    <elements.Client key="meter" module="./meter.tsx" props={{ text }} width="100%" height={rows} />
  ) : (
    <Box key="meter" minHeight={rows}>
      <Text dimColor>{text}</Text>
    </Box>
  )
}

/** The fact under the wait's line; `rows`: as many lines as the longest fact takes at this width. */
export const drawFact = ({ elements: { Box, Text }, tx }: View, fact: string, rows: number) => [
  <Text> </Text>,
  <Text dimColor>{tx.whileYouWait}</Text>,
  <Box key="fact" flexDirection="column" minHeight={rows}>
    <Text>{fact}</Text>
  </Box>,
]

/**
 * Outside the terminal: buttons with words at the end of the text.
 * Horizontal spacing only: `gap` also put 2 blank lines between rows of buttons.
 */
export const drawButtons = ({ elements: { Box, Text, Button }, tx }: View, point: PointActions, size: SizeAction | null, onClose: () => unknown) => (
  <Box key="buttons" flexDirection="row" columnGap={2} flexWrap="wrap">
    {point.isOpen
      ? [
          <Button key="send" variant="primary" onPress={point.onSend}>
            {tx.send}
          </Button>,
          <Button key="keep" onPress={point.onKeep}>
            {tx.keep}
          </Button>,
        ]
      : []}
    {point.done === null ? [] : [<Text key="done" dimColor>{`✓ ${point.done}`}</Text>]}
    {size === null
      ? []
      : [
          <Button key="size" onPress={size.onSize}>
            {size.isFull ? tx.shrink : tx.expand}
          </Button>,
        ]}
    <Button key="close" role="dismiss" onPress={onClose}>
      {tx.close}
    </Button>
  </Box>
)

type Icon = { key: string; row: number; glyph: string; name: string; onPress?: () => unknown }

/**
 * One of the terminal's icons, in a column under the ✕. With the pointer on one, its name opens to its left and both are one
 * yellow strip. A Button swaps its two colors under the pointer by itself, so its text asks for them the other way round.
 */
const drawIcon = ({ Box, Text, Button }: PaneElements, width: number, { key, row, glyph, name, onPress }: Icon) => (
  <Box key={`mark-${key}`} position="absolute" top={row} left={Math.max(0, width - MARK_COLUMNS)} width={MARK_COLUMNS} height={1}>
    {onPress === undefined ? (
      <Text key={key} dimColor hover={{ dimColor: false, backgroundColor: BADGE_BACKGROUND, color: BADGE_TEXT }}>
        {` ${glyph} `}
      </Text>
    ) : (
      <Button key={key} plain label={name} onPress={onPress}>
        <Text hover={{ backgroundColor: BADGE_TEXT, color: BADGE_BACKGROUND }}>{` ${glyph} `}</Text>
      </Button>
    )}
    {/* no key of its own: a hidden Box with a key would wait for the pointer on itself */}
    <Box
      position="absolute"
      top={0}
      right={MARK_COLUMNS}
      width={Math.max(1, Math.min(name.length + 2, width - MARK_COLUMNS))}
      height={1}
      display="none"
      hover={{ display: 'flex' }}
      backgroundColor={BADGE_BACKGROUND}
    >
      <Text wrap="truncate-end" color={BADGE_TEXT}>
        {` ${name} `}
      </Text>
    </Box>
  </Box>
)

/**
 * The panel's first line in the terminal: it floats on the first visible line (`at`), so that the size mark stays exactly
 * under the ✕ (Claude Code's own line above cannot be drawn on). The spaces behind it hide the text that scrolls beneath.
 */
export const drawTop = (view: View, place: { at: number; width: number; ground: Ground }, point: PointActions, size: SizeAction) => {
  const { elements, tx } = view
  const { Box, Text } = elements
  const { at, width, ground } = place
  const icon = (i: Icon) => drawIcon(elements, width, i)

  return (
    <Box key="top" position="absolute" top={at} left={0} width={width} height={1} {...ground}>
      <Text>{' '.repeat(width)}</Text>
      <Box key="heading" position="absolute" top={0} left={0} width={Math.max(1, width - MARK_COLUMNS - 1)} height={1}>
        {drawHeader(view, true)}
      </Box>
      {icon({ key: 'size', row: 0, glyph: size.isFull ? '⇲' : '⇱', name: size.isFull ? tx.shrink : tx.expand, onPress: size.onSize })}
      {point.isOpen
        ? [
            icon({ key: 'send', row: 1, glyph: '✎', name: tx.send, onPress: point.onSend }),
            icon({ key: 'keep', row: 2, glyph: '✓', name: tx.keep, onPress: point.onKeep }),
          ]
        : []}
      {/* the same ✓, now grey and alone: what was pressed is what the point got, here and on the outline */}
      {point.done === null ? [] : [icon({ key: 'done', row: 1, glyph: '✓', name: point.done })]}
    </Box>
  )
}

/**
 * The bottom part of the docked panel, floating on the last visible lines: on every scroll the panel repaints with the new
 * position. It hangs from the bottom edge, so it grows upwards with the field. What it hangs from has no height: a box over
 * the whole window would take the clicks on the text (tested in a terminal, 25/12/2026).
 * The spaces behind it, cut at its height, hide the text that scrolls beneath it.
 */
export const drawDock = (
  { elements: { Box, Text } }: View,
  { at, bodyRows, width, ground }: { at: number; bodyRows: number; width: number; ground: Ground },
  input: JSX.Element,
) => [
  <Box key="room" height={FOOTER_ROWS} />,
  <Box key="dock" position="absolute" top={at + bodyRows} left={0} width={width} height={0}>
    <Box key="footer" position="absolute" bottom={0} left={0} width={width} flexDirection="column" overflow="hidden" {...ground}>
      <Box key="blank" position="absolute" top={0} left={0} flexDirection="column">
        {Array.from({ length: bodyRows }, () => (
          <Text>{' '.repeat(width)}</Text>
        ))}
      </Box>
      <Text dimColor>{'─'.repeat(width)}</Text>
      {input}
    </Box>
  </Box>,
]

/** The view of the points that left the outline: one button for each, with its marks. */
export const drawOldPoints = (
  view: View,
  title: string,
  old: readonly { id: string; name: string; marks: string }[],
  onOpen: (id: string) => unknown,
  onClose: (() => unknown) | null,
) => {
  const { Box, Text, Button } = view.elements
  const { tx } = view

  return (
    <Box flexDirection="column">
      {drawHeader(view, false)}
      <Text bold>{tx.oldPoints}</Text>
      <Text>{title}</Text>
      <Text> </Text>
      {old.length === 0
        ? [<Text dimColor>{tx.noOldPoints}</Text>]
        : old.map(x => (
            <Button key={x.id} plain onPress={() => onOpen(x.id)}>
              {[<Text>{`${x.name}  `}</Text>, ...drawMarks(view, x.marks)]}
            </Button>
          ))}
      {onClose === null
        ? []
        : [
            <Text> </Text>,
            <Button key="close" role="dismiss" onPress={onClose}>
              {tx.close}
            </Button>,
          ]}
    </Box>
  )
}
