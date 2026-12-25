// The height of the bottom part of the panel (divider line, field, buttons), for the empty lines under the text: the
// bottom part floats on the last visible lines, and without them it would hide the end of the text.

/**
 * How many lines the buttons take: the terminal writes them as "[ label ]" with 2 spaces between them and wraps them
 * when they do not fit. The first button of a line stays there even if it is wider than the panel.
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

/** Divider line, one line of field, and the lines of the buttons. */
export const footerRows = (labels: readonly string[], width: number): number => 2 + buttonRows(labels, width)

/** How many lines a text takes at width `width`, wrapping at words; a word longer than the line is cut. */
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
