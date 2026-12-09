const test = require('node:test')
const assert = require('node:assert/strict')
const { principles } = require('../src/analysis')
const { renderPanel } = require('../src/panel')

test('each passage has its own target, explanation and suggested fix', () => {
  const clean = { status: 'ok', summary: 'No issue found.', passages: [] }
  const report = Object.fromEntries(Object.keys(principles).map(id => [id, clean]))
  report.crap = { status: 'unknown', summary: 'No functions.', passages: [] }
  report.S = {
    status: 'issue', summary: 'Separate responsibilities.',
    passages: [
      { start: 2, end: 4, reason: 'Calculation and display.', suggestion: 'Extract rendering.' },
      { start: 8, end: 8, reason: 'Access <directly> to storage.', suggestion: 'Isolate persistence.' }
    ]
  }
  const html = renderPanel({ lineAt: n => ({ text: '<line ' + (n + 1) + '>' }) }, { report, token: 'test' })
  const group = html.match(/<details data-id="S">([\s\S]*?)<\/details>/)[1]
  assert.match(group, /data-index="0"[\s\S]*Lines 2–4[\s\S]*&lt;line 2&gt;[\s\S]*Calculation and display\.[\s\S]*Extract rendering\./)
  assert.match(group, /data-index="1"[\s\S]*Line 8[\s\S]*&lt;line 8&gt;[\s\S]*Access &lt;directly&gt; to storage\.[\s\S]*Isolate persistence\./)
})

test('labels each function using the unrounded risk score', () => {
  const clean = { status: 'ok', summary: '', passages: [] }
  const report = Object.fromEntries(Object.keys(principles).map(id => [id, clean]))
  const scores = [5, 5.001, 12.5, 29.999, 30, null]
  report.crap = { status: 'issue', summary: '', passages: scores.map(score => ({
    name: 'function', start: 1, end: 1, cc: 2, score
  })) }
  const html = renderPanel({}, { report })
  for (const [status, text] of [
    ['ok', 'Estimated CRAP 5 · low risk'],
    ['attention', 'Estimated CRAP &gt; 5 · moderate risk'],
    ['attention', 'Estimated CRAP 12.5 · moderate risk'],
    ['attention', 'Estimated CRAP &lt; 30 · moderate risk'],
    ['issue', 'Estimated CRAP 30 · high risk'],
    ['unknown', 'Score unavailable']
  ]) assert.ok(html.includes('<strong class="' + status + '">' + text + '</strong>'))
})

test('offers simplification and tests only for moderate and high risk', () => {
  const clean = { status: 'ok', summary: '', passages: [] }
  const report = Object.fromEntries(Object.keys(principles).map(id => [id, clean]))
  report.crap = { status: 'issue', summary: '', passages: [5, 6, 30, null].map(score => ({
    name: 'verify', score, cc: 4, start: 1, end: 8, simplification: 'Group <edge> cases.', uncovered: [3, 5]
  })) }
  const group = renderPanel({}, { report }).split('<details data-id="crap"')[1].split('</details>')[0]
  const cards = [...group.matchAll(/<li class="finding">([\s\S]*?)<\/li>/g)].map(m => m[1])
  for (const index of [1, 2]) {
    assert.match(cards[index], /Suggested fix[\s\S]*Group &lt;edge&gt; cases[\s\S]*lines 3, 5/)
    for (const action of ['simplify', 'tests']) assert.ok(cards[index].includes('data-action="' + action + '" data-index="' + index + '"'))
  }
  for (const index of [0, 3]) assert.doesNotMatch(cards[index], /data-action|Suggested fix/)
})
