const test = require('node:test')
const assert = require('node:assert/strict')
const { principles, parseReport, promptFor } = require('../src/analysis')

const clean = { status: 'ok', summary: 'Aucun écart visible.', findings: [] }
const unknown = { status: 'unknown', summary: 'Le contrat du parent est absent.', findings: [] }
const base = Object.fromEntries(Object.keys(principles).map(id => [id, clean]))
const suggestion = 'Extraire le seuil dans une constante commune.'
function issue(ranges) {
  return { status: 'issue', summary: 'Règle répétée.', findings: [{ reason: 'Même seuil de remise.', suggestion, ranges }] }
}
function parse(changes) {
  return parseReport(JSON.stringify({ ...base, functions: [], ...changes }), 10)
}

test('restitue les dix évaluations et explique un résultat indéterminé', () => {
  const result = parse({ L: unknown })
  assert.equal(Object.keys(result).length, 11)
  assert.deepEqual(result.L, { status: 'unknown', summary: unknown.summary, passages: [] })
  assert.equal(result.KISS.status, 'ok')
})

test('relie les deux occurrences DRY par le même motif et les trie dans l’ordre de navigation', () => {
  const result = parse({ DRY: issue([{ start: 8, end: 9 }, { start: 2, end: 3 }]) })
  assert.deepEqual(result.DRY.passages.map(p => [p.start, p.end, p.reason, p.suggestion]),
    [[2, 3, 'Même seuil de remise.', suggestion], [8, 9, 'Même seuil de remise.', suggestion]])
})

test('refuse les statuts contradictoires et les passages inutilisables', () => {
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

test('exige une proposition de correction pour chaque écart', () => {
  for (const empty of [undefined, '   ']) {
    const report = issue([{ start: 2, end: 2 }])
    report.findings[0].suggestion = empty
    assert.throws(() => parse({ S: report }), /Correction proposée manquante/)
  }
})

test('numérote le texte exact du tampon, y compris les lignes vides', () => {
  assert.ok(promptFor('dart', 'a\r\n\r\nb\n').endsWith('1 | a\n2 | \n3 | b\n4 | '))
})
