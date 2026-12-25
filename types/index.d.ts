export type PointKind = 'item' | 'para' | 'summary'

export type OutlinePoint = {
  id: string
  /** e.g. "3.2"; "" for a paragraph or a point without a number */
  path: string
  /** the text of the point, without comments */
  text: string
  depth: 0 | 1 | 2
  kind: PointKind
  parentId?: string
  change?: 'new' | 'changed' | 'fixed'
}

export type Outline = {
  folder: string | null
  version: number | null
  title: string
  points: OutlinePoint[]
  /** the markdown without comments */
  body: string
  /** the text with the comments, from the header onward */
  raw: string
}

export type Turn = {
  who: 'user' | 'ai'
  text: string
  kind?: 'explain' | 'answer' | 'search' | 'check'
  /** written by an agent that checked every claim against the data */
  checked?: true
}

export type PointThread = {
  id: string
  path: string
  /** first words of the point with … */
  label: string
  /** the parent point; "selection" for a discussion from selected text */
  crumb: string
  file: string
  turns: Turn[]
  flag: 'none' | 'draft' | 'ok'
  /** sent to the main chat (keeps the ✓ even after /compact) */
  sent?: true
  /** how many messages need not go to the next outline: they were given to an earlier one, or the user kept the point as it is */
  seen?: number
  /** the search or the check found that the data disagree with the point: the reason (⚠) */
  conflict?: string
}

declare module 'claude-code' {
  interface PluginState {
    drilldown: {
      outline: Shaped<Outline | null>
      threads: Shaped<Record<string, PointThread>>
      open: string | null
      busy: string | null
      sent: string[]
      /** the language of the "Language" setting in /config; `ui`: Greek or English for the fixed texts */
      lang: { name: string; ui: 'el' | 'en' }
      /** failure message of the panel's AI, for the point `id` */
      failure: { id: string; text: string } | null
      /** point → which items and sections are open in the panel */
      folds: Record<string, string[]>
      /** point → items that arrived while the panel showed another point */
      fresh: Record<string, string[]>
      /** point → the question the panel did not take: drawn again in its field */
      unsent: Record<string, string>
      /** agentId (or `pending:<point>`) → the panel's work in the background: an explanation or an answer for a point */
      work: Record<
        string,
        {
          id: string
          kind: 'explain' | 'answer'
          /** the position of the Rome fact that the wait shows */
          fact?: number
          /** the number of this wait: changing the fact every minute goes on only for the same wait */
          wait?: number
          /** when the panel started it, in milliseconds since the epoch: the time on the wait's line */
          started?: number
        }
      >
    }
  }
}
