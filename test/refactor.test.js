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
  const plan = { explanation: 'Move coordination into the controller.', files: [
    { path: 'ui.dart', reason: 'Delegate validation.', changes: [{ before: '  charge();\n}', after: '  ctrl.submit();\n}' }] },
    { path: 'controller.dart', reason: 'Add the method.', changes: [{ before: '{}', after: '{ void submit() => charge(); }' }] }
  ] }
  return { sources, plan }
}

test('distinguishes a broader change from an unavailable fix', () => {
  const response = { status: 'broader', explanation: 'Add a method to the controller.', lines: [] }
  assert.deepEqual(parseCorrection(JSON.stringify(response)), response)
  assert.throws(() => parseCorrection(JSON.stringify({ ...response, lines: ['code'] })))
})

for (const outcome of ['cancel', 'accept', 'edit during confirmation']) {
  test('refactoring confirmation · ' + outcome, async () => {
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
        if (outcome === 'cancel') return undefined
        if (outcome !== 'accept') sources.get('controller.dart').doc.version++
        return button
      } }
    }
    const result = confirmEdits(vscode, plan, sources, new AbortController().signal)
    if (outcome === 'edit during confirmation') await assert.rejects(result, /changed/)
    else assert.equal(await result, outcome === 'accept')
    assert.equal(applied.length, outcome === 'accept' ? 1 : 0)
    if (applied.length) {
      assert.deepEqual(applied[0].edits.map(edit => edit[0]), ['ui.dart', 'controller.dart'])
      assert.equal(applied[0].edits[0][2], '  ctrl.submit();\r\n}')
    }
  })
}
test('rejects invented paths and ambiguous or overlapping edits', () => {
  const { sources, plan } = fixture()
  for (const change of [{ path:'../other.dart' }, { changes:[{ before:'absent', after:'x' }] },
    { changes:[{ before:'charge();', after:'a' }, { before:'charge()', after:'b' }] }]) {
    assert.throws(() => prepareEdits({ ...plan, files: [{ ...plan.files[0], ...change }] }, sources))
  }
})
