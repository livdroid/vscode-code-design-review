const test = require('node:test')
const assert = require('node:assert/strict')
const transport = require('../src/transport')

test('a chat can switch providers mid-reply, keep its history and reopen in the same panel', async t => {
  let receive, changed, lastView, finishClaude
  let selected = 'claude'
  const sent = []
  const replies = new Map([['codex', 'Codex response'], ['copilot', 'Copilot response']])
  t.mock.method(transport, 'request', async (provider, schema, prompt) => {
    sent.push({ id: provider.id, prompt })
    if (provider.id === 'claude') return new Promise(resolve => {
      finishClaude = () => resolve('{"answer":"Claude response"}')
    })
    return JSON.stringify({ answer: replies.get(provider.id) })
  })
  const { createChats } = require('../src/chat')
  const disposable = { dispose() {} }
  let created = 0, revealed = 0
  const panel = {
    reveal() { revealed++ },
    onDidDispose() {},
    webview: {
      onDidReceiveMessage(handler) { receive = handler; return disposable },
      postMessage(data) { lastView = structuredClone(data); return Promise.resolve(true) }
    }
  }
  const vscode = {
    ViewColumn: { Beside: 2 },
    commands: { executeCommand(id) {
      assert.equal(id, 'review.selectProvider')
      selected = 'copilot'
      changed({ affectsConfiguration: () => true })
    } },
    workspace: {
      getConfiguration: () => ({ get: (key, fallback) => key === 'provider' ? selected : fallback }),
      onDidChangeConfiguration(fn) { changed = fn; return disposable }
    },
    window: { createWebviewPanel() { created++; return panel } }
  }
  const open = createChats(vscode, { subscriptions: [] }, 'review')
  const finding = { reason: 'Example finding' }
  open('key', 'Title', 'Description', finding)
  const pending = receive({ action: 'ask', text: 'First question' })
  await receive({ action: 'selectProvider' })
  assert.equal(lastView.providerName, 'GitHub Copilot')
  assert.match(lastView.status, /Claude Code is replying/)
  finishClaude()
  await pending
  open('key', 'Title', 'Description', finding)
  assert.deepEqual([created, revealed], [1, 1])
  await receive({ action: 'ask', text: 'Second question' })
  selected = 'codex'
  await receive({ action: 'ask', text: 'Third question' })
  assert.deepEqual(sent.map(s => s.id), ['claude', 'copilot', 'codex'])
  assert.match(sent[1].prompt, /Example finding/)
  assert.match(sent[1].prompt, /Claude response/)
  assert.match(sent[2].prompt, /Copilot response/)
  assert.deepEqual(lastView.messages.filter(m => m.role === 'assistant').map(m => m.providerName),
    ['Claude Code', 'GitHub Copilot', 'Codex'])
})
