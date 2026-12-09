// Το ύψος του κάτω μέρους του πάνελ (γραμμή χωρισμού, πεδίο, κουμπιά). Πρέπει να είναι ακριβές: το κάτω μέρος
// ζωγραφίζεται αιωρούμενο στις τελευταίες γραμμές που φαίνονται, και αν είναι κοντύτερο οι γραμμές του συμπιέζονται.

/**
 * Πόσες γραμμές πιάνουν τα κουμπιά: το τερματικό τα γράφει «[ ετικέτα ]» με 2 κενά ανάμεσα και τα αναδιπλώνει όταν
 * δεν χωρούν. Το πρώτο κουμπί μιας γραμμής μένει εκεί ακόμη κι αν είναι πιο φαρδύ από το πάνελ.
 */
export const buttonRows = (labels: readonly string[], width: number): number => {
  let rows = 1
  let used = 0
  for (const label of labels) {
    const size = label.length + 4
    const need = used === 0 ? size : used + 2 + size
    if (need > width && used > 0) {
      rows += 1
      used = size
    } else {
      used = need
    }
  }

  return rows
}

/** Γραμμή χωρισμού, πεδίο, και οι γραμμές των κουμπιών. */
export const footerRows = (labels: readonly string[], width: number): number => 2 + buttonRows(labels, width)

/** Πόσες γραμμές πιάνει ένα κείμενο σε πλάτος `width`, με αναδίπλωση στις λέξεις· λέξη πιο μακριά από τη γραμμή κόβεται. */
export const textRows = (text: string, width: number): number => {
  const w = Math.max(1, width)
  let rows = 1
  let used = 0
  for (const word of text.split(/\s+/).filter(x => x !== '')) {
    let size = Array.from(word).length
    if (used > 0 && used + 1 + size <= w) {
      used += 1 + size
      continue
    }
    if (used > 0) {
      rows += 1
    }
    while (size > w) {
      rows += 1
      size -= w
    }
    used = size
  }

  return rows
}
