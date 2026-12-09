const test = require('node:test')
const assert = require('node:assert/strict')
const { parseCorrection, correctionPrompt } = require('../src/correction')

test('preserves whitespace, empty lines and intentional deletion', () => {
  for (const lines of [['  return value', '', '  '], []]) {
    const response = { status: 'replace', lines, explanation: '' }
    assert.deepEqual(parseCorrection(JSON.stringify(response)), response)
  }
})

test('handles out-of-range fixes and rejects inconsistent responses', () => {
  const response = { status: 'unavailable', lines: [], explanation: 'An import would be required.' }
  assert.deepEqual(parseCorrection(JSON.stringify(response)), response)
  for (const change of [{ lines: ['code'] }, { explanation: ' ' }, { status: 'unknown' },
    { status: 'replace', lines: ['a\nb'] }, { status: 'replace', lines: null }]) {
    assert.throws(() => parseCorrection(JSON.stringify({ ...response, ...change })))
  }
})

test('includes selected lines, the requested change and unsaved context', () => {
  const prompt = correctionPrompt('dart', 'before\r\n  target\r\nafter', 'KISS',
    { start: 2, end: 2, reason: 'Redundant branch.', suggestion: 'Return the boolean.' })
  assert.ok(prompt.includes('"startLine":2,"endLine":2'))
  assert.ok(prompt.includes('Return the boolean.'))
  assert.ok(prompt.endsWith('1 | before\n2 |   target\n3 | after'))
})
