const test = require('node:test')
const assert = require('node:assert/strict')
const { configuredProvider, providerSummary } = require('../src/provider')
const copilot = require('../src/copilot')
const { request } = require('../src/transport')

function fakeApi(models) {
  return {
    LanguageModelChatMessage: { User: content => ({ role: 'user', content }) },
    CancellationTokenSource: class {
      token = { isCancellationRequested: false }
      cancel() { this.token.isCancellationRequested = true }
      dispose() {}
    },
    lm: { selectChatModels: async filter => {
      assert.deepEqual(filter, { vendor: 'copilot' })
      return models
    } }
  }
}

const schema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] }
const config = { get: (key, fallback) => key === 'provider' ? 'copilot' : fallback }

test('Copilot routes through VS Code, sends the schema and reads a streamed response', async t => {
  const provider = configuredProvider(config)
  const model = {
    id: 'test-model',
    async sendRequest([message], options, token) {
      assert.equal(message.role, 'user')
      assert.ok(message.content.includes(JSON.stringify(schema)))
      assert.ok(message.content.includes('Explain this finding'))
      assert.deepEqual(options, {})
      assert.equal(token.isCancellationRequested, false)
      return { text: ['```json\n', '{"ans', 'wer":"Ready"}\n```'] }
    }
  }
  const realRequest = copilot.requestCopilot
  t.mock.method(copilot, 'requestCopilot', (...args) => realRequest(...args, fakeApi([model])))
  const reply = await request(provider, schema, 'Explain this finding', new AbortController().signal)
  assert.deepEqual(JSON.parse(reply), { answer: 'Ready' })
  assert.equal(providerSummary(provider), 'GitHub Copilot · Model: test-model')
})

test('Copilot reports missing API, unavailable models and malformed responses', async () => {
  const ask = api => copilot.requestCopilot(configuredProvider(config), schema, 'Review', new AbortController().signal, api)
  const denied = new Error('Model access denied')
  await assert.rejects(ask(fakeApi([{ sendRequest: async () => { throw denied } }])), error => error === denied)
  await assert.rejects(ask({}), /VS Code 1.90/)
  await assert.rejects(ask(fakeApi([])), /sign in to GitHub/)
  await assert.rejects(ask(fakeApi([{ sendRequest: async () => ({ text: ['incomplete'] }) }])), /invalid JSON/)
})

test('canceling a streamed Copilot request cancels its VS Code token and discards the reply', async () => {
  const ctl = new AbortController()
  const provider = configuredProvider(config)
  const api = fakeApi([{
    async sendRequest(messages, options, token) {
      async function *parts() {
        yield '{"answer":'
        ctl.abort()
        assert.equal(token.isCancellationRequested, true)
        yield '"canceled"}'
      }
      return { text: parts() }
    }
  }])
  await assert.rejects(copilot.requestCopilot(provider, schema, 'Review', ctl.signal, api), { name: 'AbortError' })
  assert.equal(provider.models.size, 0)
})

test('a pinned model is selected by ID and an unavailable ID is reported', async () => {
  const provider = { ...configuredProvider(config), model: 'pinned' }
  const api = fakeApi([{ id: 'default' }, { id: 'pinned', sendRequest: async () => ({ text: ['{"answer":"ok"}'] }) }])
  const send = () => copilot.requestCopilot(provider, schema, 'Question', new AbortController().signal, api)
  assert.equal(JSON.parse(await send()).answer, 'ok')
  assert.deepEqual([...provider.models], ['pinned'])
  provider.model = 'removed'
  await assert.rejects(send, /Selected Copilot model is unavailable/)
})
