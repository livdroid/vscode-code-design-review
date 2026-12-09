const test = require('node:test')
const assert = require('node:assert/strict')
const { confirmEdits, prepareEdits } = require('../src/refactor')
const { parseCorrection } = require('../src/correction')

function fixture() {
  const sources = new Map()
  for (const [path, text] of [['ui.dart', 'submit() {\r\n  charge();\r\n}'], ['controller.dart', 'class Controller {}']]) {
    const doc = { uri: path, version: 1, positionAt: offset => offset }
    sources.set(path, { doc, version: 1, text, eol: '\r\n' })
  }
  const plan = { explanation: 'Confier la coordination au contrôleur.', files: [
    { path: 'ui.dart', reason: 'Déléguer la validation.', changes: [{ before: '  charge();\n}', after: '  ctrl.submit();\n}' }] },
    { path: 'controller.dart', reason: 'Ajouter la méthode.', changes: [{ before: '{}', after: '{ void submit() => charge(); }' }] }
  ] }
  return { sources, plan }
}

test('la CLI distingue une correction étendue d’une correction impossible', () => {
  const response = { status: 'broader', explanation: 'Ajouter une méthode au contrôleur.', lines: [] }
  assert.deepEqual(parseCorrection(JSON.stringify(response)), response)
  assert.throws(() => parseCorrection(JSON.stringify({ ...response, lines: ['code'] })))
})

for (const outcome of ['annuler', 'accepter', 'modifier pendant la confirmation']) {
  test('confirmation du refactoring · ' + outcome, async () => {
    const { sources, plan } = fixture()
    const applied = []
    const vscode = {
      WorkspaceEdit: class { edits = []; replace(...args) { this.edits.push(args) } },
      Range: class { constructor(start, end) { this.start = start; this.end = end } },
      workspace: { applyEdit: edit => { applied.push(edit); return true } },
      window: { showInformationMessage() {}, showWarningMessage: (_, options, button) => {
        assert.equal(options.modal, true)
        assert.match(options.detail, /ui\.dart[\s\S]*controller\.dart/)
        assert.equal(applied.length, 0)
        if (outcome === 'annuler') return undefined
        if (outcome !== 'accepter') sources.get('controller.dart').doc.version++
        return button
      } }
    }
    const result = confirmEdits(vscode, plan, sources, new AbortController().signal)
    if (outcome === 'modifier pendant la confirmation') await assert.rejects(result, /a changé/)
    else assert.equal(await result, outcome === 'accepter')
    assert.equal(applied.length, outcome === 'accepter' ? 1 : 0)
    if (applied.length) {
      assert.deepEqual(applied[0].edits.map(edit => edit[0]), ['ui.dart', 'controller.dart'])
      assert.equal(applied[0].edits[0][2], '  ctrl.submit();\r\n}')
    }
  })
}
test('rejette un fichier inventé et les fragments ambigus ou superposés', () => {
  const { sources, plan } = fixture()
  for (const change of [{ path:'../other.dart' }, { changes:[{ before:'absent', after:'x' }] },
    { changes:[{ before:'charge();', after:'a' }, { before:'charge()', after:'b' }] }]) {
    assert.throws(() => prepareEdits({ ...plan, files: [{ ...plan.files[0], ...change }] }, sources))
  }
})
