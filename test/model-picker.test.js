const test = require('node:test')
const assert = require('node:assert/strict')
const { registerProviderPicker, configuredProvider } = require('../src/provider')

test('each provider keeps its own model selection, including after cancellation and reset', async () => {
  const commands = {}, settings = { provider: 'claude' }
  let choose
  const config = {
    get: (key, fallback) => settings[key] ?? fallback,
    update: async (key, value) => { settings[key] = value }
  }
  const vscode = {
    Disposable: { from() {} }, ConfigurationTarget: { Global: 1 },
    workspace: { getConfiguration: () => config },
    commands: { registerCommand: (key, fn) => { commands[key] = fn } },
    lm: { selectChatModels: async () => [{ id: 'test-copilot', name: 'Test' }] },
    window: { showQuickPick: items => choose(items), showInputBox: () => ' exact/model ' }
  }
  registerProviderPicker(vscode, 'review')
  const pick = commands['review.selectModel']
  choose = items => items.find(i => i.label === 'Enter model ID…')
  await pick()
  assert.equal(configuredProvider(config).model, 'exact/model')
  settings.provider = 'copilot'
  choose = items => items.find(i => i.value === 'test-copilot')
  await pick()
  assert.equal(configuredProvider(config).model, 'test-copilot')
  settings.provider = 'claude'
  choose = () => undefined
  await pick()
  assert.equal(configuredProvider(config).model, 'exact/model')
  choose = items => items.find(i => i.value === '')
  await pick()
  assert.equal(configuredProvider(config).model, '')
  assert.equal(settings.copilotModel, 'test-copilot')
})

test('Codex receives the chosen model ID as one argument and omits the override for its default', async t => {
  const { EventEmitter } = require('node:events')
  const { PassThrough } = require('node:stream')
  const fs = require('node:fs/promises')
  const provider = configuredProvider({ get: (key, fallback) => key === 'codexModel' ? 'test/model' : fallback })
  const invocations = []
  t.mock.method(require('node:child_process'), 'spawn', (file, args) => {
    invocations.push(args)
    const child = new EventEmitter()
    child.stdin = new PassThrough()
    child.stderr = new PassThrough()
    child.stdin.on('finish', async () => {
      await fs.writeFile(args[args.indexOf('--output-last-message') + 1], '{}')
      child.emit('close', 0)
    })
    return child
  })
  const { request } = require('../src/transport')
  const ask = () => request(provider, {}, 'Example', new AbortController().signal)
  await ask()
  assert.equal(invocations[0][invocations[0].indexOf('--model') + 1], 'test/model')
  provider.model = ''
  await ask()
  assert.equal(invocations[1].includes('--model'), false)
})
