const test = require('node:test')
const assert = require('node:assert/strict')
const { principles, parseReport, promptFor } = require('../src/analysis')

const clean = { status: 'ok', summary: 'No issue found.', findings: [] }
const unknown = { status: 'unknown', summary: 'The parent contract is missing.', findings: [] }
const base = Object.fromEntries(Object.keys(principles).map(id => [id, clean]))
const suggestion = 'Extract a shared threshold constant.'
function issue(ranges) {
  return { status: 'issue', summary: 'Duplicate rule.', findings: [{ reason: 'Same discount threshold.', suggestion, ranges }] }
}
function parse(changes) {
  return parseReport(JSON.stringify({ ...base, functions: [], ...changes }), 10)
}

test('returns all fourteen assessments and explains missing context', () => {
  const result = parse({ L: unknown })
  assert.equal(Object.keys(result).length, 15)
  assert.deepEqual(result.L, { status: 'unknown', summary: unknown.summary, passages: [] })
  assert.equal(result.KISS.status, 'ok')
})

test('links duplicate rules and sorts their occurrences in navigation order', () => {
  const result = parse({ DRY: issue([{ start: 8, end: 9 }, { start: 2, end: 3 }]) })
  assert.deepEqual(result.DRY.passages.map(p => [p.start, p.end, p.reason, p.suggestion]),
    [[2, 3, 'Same discount threshold.', suggestion], [8, 9, 'Same discount threshold.', suggestion]])
})

test('rejects contradictory statuses and unusable ranges', () => {
  const one = issue([{ start: 2, end: 3 }])
  for (const change of [{ S: undefined }, { D: null }, { I: { ...unknown, summary: ' ' } },
    { S: { ...one, status: 'ok' } }, { L: { ...clean, status: 'issue' } },
    { DRY: one }, { DRY: issue([{ start: 1, end: 3 }, { start: 3, end: 5 }]) },
    ...[{ start: 0, end: 1 }, { start: 1, end: 11 }, { start: 2, end: 1 }, { start: 1.5, end: 2 }]
      .map(r => ({ KISS: issue([r]) }))]) {
    assert.throws(() => parse(change))
  }
  assert.throws(() => parseReport('{', 10))
})

test('requires a suggested fix for every finding', () => {
  for (const empty of [undefined, '   ']) {
    const report = issue([{ start: 2, end: 2 }])
    report.findings[0].suggestion = empty
    assert.throws(() => parse({ S: report }), /Missing suggested fix/)
  }
})

test('numbers the exact buffer text including blank lines', () => {
  assert.ok(promptFor('dart', 'a\r\n\r\nb\n').endsWith('1 | a\n2 | \n3 | b\n4 | '))
})

test('restores older session reviews without claiming the new axes were assessed', () => {
  const { restoreReport } = require('../src/analysis')
  const saved = { S: { status: 'ok', summary: 'Earlier result', passages: [] } }
  const restored = restoreReport(saved)
  assert.deepEqual(restored.S, saved.S)
  for (const id of ['contracts', 'lifecycle', 'testability', 'apiClarity']) {
    assert.equal(restored[id].status, 'unknown')
    assert.match(restored[id].summary, /review again/)
  }
})

test('guided reviews describe the exact output keys, status rules and citation bounds', () => {
  const source = 'one\r\n\r\nthree'
  for (const id of ['local', 'copilot']) {
    const prompt = promptFor('text', source, id)
    assert.ok(prompt.includes([...Object.keys(principles), 'functions'].join(', ')))
    assert.ok(prompt.includes('1 | one\n2 | \n3 | three'))
    assert.match(prompt, /between 1 and 3\b/)
    assert.match(prompt, /TWO SEPARATE non-overlapping ranges/)
    assert.match(prompt, /decisions occurs only inside individual functions/)
  }
  assert.equal(promptFor('text', source, 'codex'), promptFor('text', source))
  assert.equal(promptFor('text', source, 'claude'), promptFor('text', source))
})
