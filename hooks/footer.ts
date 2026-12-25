// The height of the bottom part of the panel (divider line and field), for the empty lines under the text: the bottom
// part floats on the last visible lines, and without them it would hide the end of the text.

/** Divider line and one line of field. */
export const FOOTER_ROWS = 2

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
