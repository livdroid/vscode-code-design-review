const test = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { createChats } = require('../src/chat')

test('a live local → Codex → local finding chat recalls both earlier turns', {
  skip: process.env.REVIEW_LIVE_LOCAL_CHAT !== '1', timeout: 300000
}, async t => {
  const disposable = { dispose() {} }
  let provider = 'local', next, receive, changed, view
  const panel = {
    onDidDispose() {}, dispose() {},
    webview: {
      onDidReceiveMessage(fn) { receive = fn; return disposable },
      postMessage(data) { view = structuredClone(data); return Promise.resolve(true) }
    }
  }
  const vscode = {
    ViewColumn: { Beside: 2 },
    commands: { executeCommand() { provider = next; changed({ affectsConfiguration: () => true }) } },
    workspace: {
      getConfiguration: () => ({ get: (key, fallback) => key === 'provider' ? provider : fallback }),
      onDidChangeConfiguration(fn) { changed = fn; return disposable }
    },
    window: { createWebviewPanel: () => panel }
  }
  const context = { subscriptions: [] }
  t.after(() => { receive({ action: 'cancel' }); for (const entry of context.subscriptions) entry.dispose() })
  const open = createChats(vscode, context, 'solidCodex')
  open('sample', 'Fallback handling', 'Synthetic example', { reason: 'A catch returns defaults even when JSON parsing fails.' })
  const first = 'MAPLE-' + randomBytes(3).toString('hex')
  const second = 'CEDAR-' + randomBytes(3).toString('hex')
  async function ask(text, author) {
    await receive({ action: 'ask', text })
    assert.equal(view.status, '')
    assert.equal(view.messages.at(-1).providerName, author)
    return view.messages.at(-1).text
  }
  const start = await ask('The first reference for this finding is ' + first + '. Repeat it exactly.', 'Local LLM')
  assert.ok(start.includes(first))
  next = 'codex'
  await receive({ action: 'selectProvider' })
  const middle = await ask('Repeat the previous reference and this second reference exactly: ' + second, 'Codex')
  assert.ok(middle.includes(first) && middle.includes(second))
  next = 'local'
  await receive({ action: 'selectProvider' })
  const end = await ask('Repeat both reference strings in the immediately preceding reply exactly.', 'Local LLM')
  assert.ok(end.includes(first) && end.includes(second))
  assert.equal(view.messages.length, 6)
})
