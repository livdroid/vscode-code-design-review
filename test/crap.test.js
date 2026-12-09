const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { parseLcov, assessCrap, readCoverage } = require('../src/crap')

test('applique la formule par fonction et distingue couverture nulle, partielle, totale et absente', () => {
  const units = [1, 5, 9, 13].map(start => ({
    name: 'fonction' + start, start, end: start + 2, decisions: Array(4).fill(start)
  }))
  const coverage = { lines: new Map([[1, true], [2, false], [5, false], [9, true]]) }
  const result = assessCrap(units, 16, coverage)
  assert.equal(result.status, 'issue')
  assert.deepEqual(result.passages.map(p => [p.start, p.score]), [[5, 30], [1, 8.125], [9, 5], [13, null]])
  assert.equal(assessCrap([units[0]], 16, coverage).status, 'attention')
  assert.equal(assessCrap([units[2]], 16, coverage).status, 'ok')
})

test('évite de compter deux fois les fonctions imbriquées et écarte les décisions hors fonction', () => {
  const unit = { name: 'outer', start: 2, end: 5, decisions: [3] }
  const result = assessCrap([unit, { ...unit, start: 3 }, { ...unit, decisions: [6] }], 8, { lines: new Map([[3, true]]) })
  assert.equal(result.status, 'unknown')
  assert.deepEqual(result.passages.map(p => p.score), [null, null])
  assert.match(result.summary, /omises/)
})

test('LCOV distingue les fichiers homonymes et fusionne les lignes répétées entre suites', () => {
  const root = path.resolve('project')
  const data = ['SF:lib/a.dart','DA:4,1','end_of_record','SF:other/a.dart','DA:5,1','end_of_record',
    'SF:' + path.join(root, 'lib/a.dart'),'DA:4,0','DA:6,0,checksum','end_of_record'].join('\r\n')
  assert.deepEqual([...parseLcov(data, path.join(root, 'lib/a.dart'), root).lines], [[4, true], [6, false]])
})

test('cherche le rapport du paquet et explique les mesures absentes, périmées ou sur un tampon modifié', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'solid-crap-test-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const pkg = path.join(root, 'packages', 'a')
  const file = path.join(pkg, 'lib', 'widget.dart')
  const report = path.join(pkg, 'coverage', 'lcov.info')
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.mkdir(path.dirname(report))
  await fs.writeFile(file, 'int f() => 5;')
  assert.match((await readCoverage(file, root, false)).message, /introuvable/)
  await fs.writeFile(report, 'SF:lib/widget.dart\nDA:1,0\nend_of_record')
  assert.equal((await readCoverage(file, root, false)).lines.get(1), false)
  assert.match((await readCoverage(file, root, true)).message, /Enregistrez/)
  await fs.utimes(report, new Date(0), new Date(0))
  assert.match((await readCoverage(file, root, false)).message, /précède/)
})
