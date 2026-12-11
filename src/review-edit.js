// Offsets are UTF-16, as in TextDocument.offsetAt. Edits use the original document
// and are sorted by start, including for a confirmed workspace refactoring.
function prepareReviewEdit(source, edits) {
  let text = '', cursor = 0
  for (const { start, end, after } of edits) {
    text += source.slice(cursor, start) + after
    cursor = end
  }
  text += source.slice(cursor)
  const lines = source.split(/\r\n|\n|\r/)
  const starts = [0]
  for (const newline of source.matchAll(/\r\n|\n|\r/g)) starts.push(newline.index + newline[0].length)

  function offsetAfter(offset, rightEdge) {
    let delta = 0
    for (const { start, end, after } of edits) {
      if (offset < start || (rightEdge && offset === start)) break
      if (offset < end) return start + delta + (rightEdge ? after.length : 0)
      delta += after.length - (end - start)
    }
    return offset + delta
  }

  function update(report, doc, target) {
    for (const group of Object.values(report)) {
      for (const card of group?.passages || []) {
        if (card.stale) continue
        const start = starts[card.start - 1], end = starts[card.end - 1] + lines[card.end - 1].length
        const from = offsetAfter(start, false), to = offsetAfter(end, true)
        const first = doc.positionAt(from).line, last = doc.positionAt(to).line
        const unchanged = to >= from && source.slice(start, end) === text.slice(from, to) &&
          doc.offsetAt(doc.lineAt(first).range.start) === from && doc.offsetAt(doc.lineAt(last).range.end) === to
        if (!unchanged && (card !== target || to <= from)) {
          card.stale = true
          card.originalExcerpt = lines[card.start - 1].trim().slice(0, 100)
          continue
        }
        const shift = first + 1 - card.start
        if (card.uncovered) card.uncovered = unchanged ? card.uncovered.map(n => n + shift) : []
        card.start = first + 1
        card.end = last + 1
      }
    }
  }

  return { text, update }
}

module.exports = { prepareReviewEdit }
