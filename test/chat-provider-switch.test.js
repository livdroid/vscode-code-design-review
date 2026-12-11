const test = require('node:test')
const assert = require('node:assert/strict')
const transport = require('../src/transport')

test('all twelve provider switches preserve the full conversation in the same finding chat', async t => {
  const names = { claude: 'Claude Code', copilot: 'GitHub Copilot', local: 'Local LLM', codex: 'Codex' }
  // Each ordered pair occurs once, including switches back to a previously used provider.
  const route = ['claude', 'copilot', 'codex', 'claude', 'local', 'codex', 'copilot', 'local', 'claude', 'codex', 'local', 'copilot', 'claude']
  let selected = route[0], nextChoice
  let receive, changed, lastView, finishReply
  const requests = []
  t.mock.method(transport, 'request', (provider, schema, prompt) => {
    const payload = JSON.parse(prompt.slice(prompt.lastIndexOf('\n') + 1))
    requests.push({ provider: provider.id, payload })
    return new Promise(resolve => {
      finishReply = answer => resolve(JSON.stringify({ answer }))
    })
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
      selected = nextChoice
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
  const history = []
  for (const [i, provider] of route.entries()) {
    open('key', 'Title', 'Description', finding)
    assert.deepEqual([created, revealed], [1, i])
    const question = 'Question ' + (i + 1)
    history.push({ role: 'user', text: question })
    const pending = receive({ action: 'ask', text: question })
    assert.deepEqual(requests[i], { provider, payload: { finding, conversation: history } })
    if (i + 1 < route.length) {
      nextChoice = route[i + 1]
      await receive({ action: 'selectProvider' })
      assert.equal(lastView.providerName, names[nextChoice])
      assert.equal(lastView.status, names[provider] + ' is replying…')
    }
    const answer = names[provider] + ' response ' + (i + 1)
    finishReply(answer)
    await pending
    history.push({ role: 'assistant', text: answer, providerName: names[provider] })
    assert.deepEqual(lastView.messages, history)
  }
  assert.equal(requests.length, route.length)
})
