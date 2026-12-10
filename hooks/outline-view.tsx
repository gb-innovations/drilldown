// Η ζωγραφική του outline: ένα κουμπί ανά σημείο, με σημάδια, όπως μια κανονική απάντηση.
import { atom, read } from 'claude-code'
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Outline, PointThread } from '../types'
import { BADGE_BACKGROUND, BADGE_TEXT, badgeText, COUNT_COLOR, markPieces, marksFor, markText, OUTLINE_LABEL } from './marks'
import { blocks } from './parse'
import { TEXT, type Lang } from './i18n'

// Οι ίδιες τιμές με το register.tsx (το engine θέλει δήλωση σε κάθε αρχείο που τις διαβάζει).
const threadsState = atom({ plugin: 'drilldown', key: 'threads' } as const, {} as Record<string, PointThread>, {
  shape: 'threads-1',
})
const sentState = atom({ plugin: 'drilldown', key: 'sent' } as const, [] as string[])
const openState = atom({ plugin: 'drilldown', key: 'open' } as const, null as string | null)
const langState = atom({ plugin: 'drilldown', key: 'lang' } as const, { name: '', ui: 'el' } as Lang)

/** Το φόντο του σημείου που είναι ανοιχτό στο πάνελ: απαλό, διαφορετικό από το λευκό του ποντικιού. */
const OPEN_BACKGROUND = 'subtle'

type Site = RenderInput<'AssistantMessage'> | RenderInput<'CommandOutput'>

/** Γραμμή που το AI σημείωσε ως κάτι που αφαιρέθηκε: φαίνεται αχνή. */
const REMOVED = /^(αφαιρέθηκε|removed)/i
/** «αφαιρέθηκε: τίποτα.»: δεν λέει τίποτα, δεν φαίνεται. */
const NOTHING_REMOVED = /^(αφαιρέθηκε|removed)\s*:\s*(τίποτα|nothing|none)\.?\s*$/i
/** Πόσες στήλες κειμένου πιάνει το outline στο τερματικό, όπως το πάνελ: πιο μακριές γραμμές διαβάζονται δύσκολα. */
const TEXT_COLUMNS = 110
/** Ως πόσους χαρακτήρες ένα αριθμημένο σημείο του πρώτου επιπέδου είναι τίτλος ενότητας (έντονος). */
const TITLE_LENGTH = 80

/** Το markdown μιας γραμμής σε κομμάτια: απλό, έντονο, κώδικας. */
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
 * Ζωγραφίζει το outline. Το πρόθεμα (`1. `, `- `) είναι έξω από το κουμπί, ώστε η δεύτερη
 * γραμμή ενός σημείου να ξεκινά κάτω από το κείμενο. Τα σημάδια και το «νέο» μπαίνουν αχνά
 * μέσα στο κουμπί, για να αναδιπλώνονται μαζί με το σημείο.
 */
export async function renderOutline($: EngineInterface, e: Site, outline: Outline, onOpen: (id: string) => Promise<void>, lead = '') {
  const { Box, Text, Button, Markdown } = $.ui.resolve(e)
  // τα σημάδια αχνά, το ◆N κίτρινο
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

  // χωρίς «αφαιρέθηκε: τίποτα.», και χωρίς κενές γραμμές στο τέλος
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
    // τίτλος ενότητας: αριθμημένο σημείο του πρώτου επιπέδου, σύντομο
    const isTitle = point !== undefined && b.depth === 0 && /^\d+\.\s*$/.test(b.prefix) && b.text.length <= TITLE_LENGTH
    // το πρόθεμα δεν στενεύει όταν το κείμενο δίπλα του δεν χωρά σε μία γραμμή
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
    // «· νέο»: η τελεία το χωρίζει από την πρόταση, για να μη διαβάζεται ως λέξη της
    const tail = [markText(marksFor(threads[id], sent.includes(id))), word === undefined ? '' : `· ${word}`]
      .filter(t => t !== '')
      .join('  ')

    return (
      <Box flexDirection="row" paddingLeft={b.depth * 3} {...(id === open ? { backgroundColor: OPEN_BACKGROUND } : {})}>
        {prefix}
        {/* το Button δεν στενεύει μόνο του: χωρίς αυτό το Box το κείμενο αναδιπλώνεται σαν να μην υπάρχει πρόθεμα και βγαίνει έξω από το πλάτος */}
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          <Button key={id} plain onPress={() => onOpen(id)}>
            {runs(b.text, isTitle)}
            {tail === '' ? [] : marked(`  ${tail}`)}
          </Button>
        </Box>
      </Box>
    )
  })

  // Συζητήσεις από επιλογή κειμένου, και, όταν δεν υπάρχει γραμμή σύνοψης για να τις ανοίξει,
  // οι συζητήσεις σημείων που δεν είναι πια στο outline (π.χ. το AI άλλαξε όνομα σε ένα σημείο).
  const hasSummary = outline.points.some(p => p.kind === 'summary')
  const others = Object.values(threads).filter(
    t => t.id.startsWith('epilogi-') || (!hasSummary && !outline.points.some(p => p.id === t.id)),
  )
  const otherRow =
    others.length === 0
      ? []
      : [
          <Box flexDirection="row">
            <Text dimColor>{tx.otherConversations}</Text>
            {others.map(t => (
              <Button key={t.id} plain onPress={() => onOpen(t.id)}>
                {[<Text>{`«${t.label}» `}</Text>, <Text color={COUNT_COLOR}>{`◆${t.turns.length}`}</Text>, <Text>{'  '}</Text>]}
              </Button>
            ))}
          </Box>,
        ]

  const columns = e.surface === 'terminal' ? e.viewport?.columns : undefined

  return (
    <Box flexDirection="row" {...(columns === undefined ? {} : { width: Math.min(columns, lead.length + TEXT_COLUMNS) })}>
      <Text>{lead}</Text>
      <Box flexDirection="column">
        {/* κίτρινο κουτί OUTLINE: ότι αυτό είναι το outline της συζήτησης· το ζωγραφίζει το mod, δεν μπαίνει στη συζήτηση */}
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
