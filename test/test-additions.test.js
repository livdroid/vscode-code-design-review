const test = require('node:test')
const assert = require('node:assert/strict')
const { parseTestAdditions } = require('../src/test-additions')
const parse = (insertions, content = '', explanation = '') => parseTestAdditions(JSON.stringify({ insertions, explanation }), content)

test('accepts insertions in new files and at multiple existing locations', () => {
  const first = { beforeLine: 1, lines: ['main() {}'] }
  assert.deepEqual(parse([first]).insertions, [first])
  const append = { beforeLine: 3, lines: ['newTest() {}'] }
  assert.deepEqual(parse([first, append], 'a\r\nb').insertions, [first, append])
  assert.equal(parse([], '', 'The scenarios already have tests.').insertions.length, 0)
})

test('rejects impossible, empty or ambiguous insertions', () => {
  for (const insertion of [null, {beforeLine: 0, lines: ['test']}, {beforeLine: 2, lines: ['test']},
    {beforeLine: 1, lines: ['test\n']}, {beforeLine: 1, lines: ['  ']}]) assert.throws(() => parse([insertion]))
  const same = {beforeLine: 1, lines: ['test']}
  assert.throws(() => parse([same, same]))
  assert.throws(() => parse([]))
})
