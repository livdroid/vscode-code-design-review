const test = require('node:test')
const assert = require('node:assert/strict')
const { prepareReviewEdit } = require('../src/review-edit')

function document(text) {
  const starts = [0, ...Array.from(text.matchAll(/\r\n|\n|\r/g), m => m.index + m[0].length)]
  const lines = text.split(/\r\n|\n|\r/)
  return {
    lineAt(i) { return { range: { start: starts[i], end: starts[i] + lines[i].length } } },
    positionAt(offset) { return { line: starts.findLastIndex(i => i <= offset) } },
    offsetAt(position) { return position }
  }
}

test('reanchors surviving findings and disables overlapping original passages', () => {
  const source = 'old\r\nunchanged\r\nend'
  const edit = prepareReviewEdit(source, [{ start: 0, end: 3, after: 'new\r\nline' }])
  const fixed = { start: 1, end: 1 }, overlap = { start: 1, end: 2 }
  const next = { start: 2, end: 3, uncovered: [2] }
  edit.update({ engine: 'test', S: { passages: [fixed, overlap, next] } }, document(edit.text), fixed)
  assert.deepEqual(fixed, { start: 1, end: 2 })
  assert.equal(overlap.stale, true)
  assert.equal(overlap.originalExcerpt, 'old')
  assert.deepEqual(next, { start: 3, end: 4, uncovered: [3] })
})

test('deleting a finding leaves both adjacent cards usable, including at EOF', () => {
  for (const [source, start, end] of [['one\ntwo\nthree', 4, 8], ['one\ntwo', 3, 7]]) {
    const edit = prepareReviewEdit(source, [{ start, end, after: '' }])
    const fixed = { start: 2, end: 2 }, before = { start: 1, end: 1 }
    const after = { start: 3, end: 3 }
    const passages = source.endsWith('three') ? [before, fixed, after] : [before, fixed]
    edit.update({ report: { passages } }, document(edit.text), fixed)
    assert.equal(fixed.stale, true)
    assert.deepEqual(before, { start: 1, end: 1 })
    if (passages.includes(after)) assert.deepEqual(after, { start: 2, end: 2 })
  }
})

test('the applied badge belongs to the corrected card and an overlapping card cannot reapply', () => {
  const { renderPanel } = require('../src/panel')
  const { principles } = require('../src/analysis')
  const clean = { status: 'ok', summary: 'OK', passages: [] }
  const report = Object.fromEntries(Object.keys(principles).map(id => [id, clean]))
  report.crap = clean
  const finding = { start: 1, end: 1, reason: 'Reason', suggestion: 'Change', kind: 'problem' }
  report[Object.keys(principles)[0]] = { status: 'issue', passages: [
    { ...finding, fixed: true }, { ...finding }, { ...finding, stale: true, start: 70, end: 70, originalExcerpt: 'removed' }
  ] }
  const doc = { lineAt(i) { assert.equal(i, 0); return { text: 'code' } } }
  const html = renderPanel(doc, { token: 'same-report', report })
  const cards = Array.from(html.matchAll(/<li class="finding">([\s\S]*?)<\/li>/g), m => m[1])
  assert.equal(cards.length, 3)
  assert.match(cards[0], /✓ Fix applied/)
  assert.doesNotMatch(cards[0], /class="apply"/)
  assert.match(cards[1], /class="apply"/)
  assert.doesNotMatch(cards[1], /Fix applied/)
  assert.match(cards[2], /Previous location/)
  assert.doesNotMatch(cards[2], /class="apply"|Fix applied/)
})
