const test = require('node:test')
const assert = require('node:assert/strict')
const { parseTestAdditions } = require('../src/test-additions')
const parse = (insertions, content = '', explanation = '') => parseTestAdditions(JSON.stringify({ insertions, explanation }), content)

test('accepte les ajouts pour un nouveau fichier et à plusieurs emplacements existants', () => {
  const first = { beforeLine: 1, lines: ['main() {}'] }
  assert.deepEqual(parse([first]).insertions, [first])
  const append = { beforeLine: 3, lines: ['newTest() {}'] }
  assert.deepEqual(parse([first, append], 'a\r\nb').insertions, [first, append])
  assert.equal(parse([], '', 'Les scénarios sont déjà testés.').insertions.length, 0)
})

test('rejette les insertions impossibles, vides ou ambiguës', () => {
  for (const insertion of [null, {beforeLine: 0, lines: ['test']}, {beforeLine: 2, lines: ['test']},
    {beforeLine: 1, lines: ['test\n']}, {beforeLine: 1, lines: ['  ']}]) assert.throws(() => parse([insertion]))
  const same = {beforeLine: 1, lines: ['test']}
  assert.throws(() => parse([same, same]))
  assert.throws(() => parse([]))
})
