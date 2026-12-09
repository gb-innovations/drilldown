export type PointKind = 'item' | 'para' | 'summary'

export type OutlinePoint = {
  id: string
  /** π.χ. "3.2"· "" για παράγραφο ή σημείο χωρίς αριθμό */
  path: string
  /** το κείμενο του σημείου, χωρίς σχόλια */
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
  /** το markdown χωρίς σχόλια */
  body: string
  /** το κείμενο με τα σχόλια, από την κεφαλή και μετά */
  raw: string
}

export type Turn = {
  who: 'user' | 'ai'
  text: string
  kind?: 'explain' | 'answer' | 'search' | 'check'
  /** γράφτηκε από agent που έλεγξε κάθε ισχυρισμό στα δεδομένα */
  checked?: true
}

export type PointThread = {
  id: string
  path: string
  /** πρώτες λέξεις του σημείου με … */
  label: string
  /** το γονικό σημείο· «επιλογή» για συζήτηση από επιλεγμένο κείμενο */
  crumb: string
  file: string
  turns: Turn[]
  flag: 'none' | 'draft' | 'ok'
  /** στάλθηκε στο κύριο chat (κρατά το ✓ και μετά από /compact) */
  sent?: true
  /** πόσα μηνύματα δόθηκαν στο AI για την τελευταία έκδοση του outline */
  seen?: number
  /** το ψάξιμο ή ο έλεγχος βρήκε ότι τα δεδομένα διαφωνούν με το σημείο: ο λόγος (⚠) */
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
      /** η γλώσσα της ρύθμισης «Language» του /config· `ui`: ελληνικά ή αγγλικά για τα σταθερά κείμενα */
      lang: { name: string; ui: 'el' | 'en' }
      /** μήνυμα αποτυχίας του AI του πάνελ, για το σημείο `id` */
      failure: { id: string; text: string } | null
      /** agentId (ή `pending:<σημείο>`) → η δουλειά του πάνελ στο παρασκήνιο: εξήγηση ή απάντηση για ένα σημείο */
      /** σημείο → ποια στοιχεία και ενότητες είναι ανοιχτά στο πάνελ */
      folds: Record<string, string[]>
      /** σημείο → στοιχεία που ήρθαν όσο το πάνελ έδειχνε άλλο σημείο */
      fresh: Record<string, string[]>
      work: Record<
        string,
        {
          id: string
          kind: 'explain' | 'answer'
          /** η θέση του fact για τη Ρώμη που δείχνει η αναμονή */
          fact?: number
          /** ο αριθμός αυτής της αναμονής: η αλλαγή του fact κάθε λεπτό συνεχίζει μόνο για την ίδια αναμονή */
          wait?: number
        }
      >
    }
  }
}
