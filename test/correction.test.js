const test = require('node:test')
const assert = require('node:assert/strict')
const { parseCorrection, correctionPrompt } = require('../src/correction')

test('conserve les espaces, les lignes vides et une suppression volontaire', () => {
  for (const lines of [['  return value', '', '  '], []]) {
    const response = { status: 'replace', lines, explanation: '' }
    assert.deepEqual(parseCorrection(JSON.stringify(response)), response)
  }
})

test('traite une correction hors du passage et refuse une réponse incohérente', () => {
  const response = { status: 'unavailable', lines: [], explanation: 'Un import serait nécessaire.' }
  assert.deepEqual(parseCorrection(JSON.stringify(response)), response)
  for (const change of [{ lines: ['code'] }, { explanation: ' ' }, { status: 'unknown' },
    { status: 'replace', lines: ['a\nb'] }, { status: 'replace', lines: null }]) {
    assert.throws(() => parseCorrection(JSON.stringify({ ...response, ...change })))
  }
})

test('transmet la cible choisie avec la proposition et le contexte non enregistré', () => {
  const prompt = correctionPrompt('dart', 'avant\r\n  cible\r\naprès', 'KISS',
    { start: 2, end: 2, reason: 'Branche redondante.', suggestion: 'Retourner le booléen.' })
  assert.ok(prompt.includes('"startLine":2,"endLine":2'))
  assert.ok(prompt.includes('Retourner le booléen.'))
  assert.ok(prompt.endsWith('1 | avant\n2 |   cible\n3 | après'))
})
