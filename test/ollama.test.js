const test = require('node:test')
const assert = require('node:assert/strict')
const { configuredProvider } = require('../src/provider')
const { request } = require('../src/transport')

test('Local LLM sends structured requests to loopback and rejects cloud models before sending code', async t => {
  const provider = configuredProvider({ get: (key, fallback) => key === 'provider' ? 'local' : fallback })
  const schema = { type: 'object' }
  const signal = new AbortController().signal
  let remote = false, chats = 0
  t.mock.method(global, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body)
    assert.equal(options.signal, signal)
    assert.equal(options.redirect, 'error')
    assert.equal(body.model, 'qwen2.5-coder:7b')
    if (url === 'http://127.0.0.1:11434/api/show') {
      assert.deepEqual(Object.keys(body), ['model'])
      return Response.json(remote ? { remote_host: 'cloud' } : {})
    }
    assert.equal(url, 'http://127.0.0.1:11434/api/chat')
    chats++
    assert.equal(body.truncate, false)
    assert.equal(body.shift, false)
    assert.deepEqual(body.format, schema)
    assert.equal(body.messages.at(-1).content, 'synthetic code')
    return Response.json({ model: body.model, done: true, message: { content: '{}' } })
  })
  const ask = () => request(provider, schema, 'synthetic code', signal)
  assert.equal(await ask(), '{}')
  assert.deepEqual([...provider.models], ['qwen2.5-coder:7b'])
  remote = true
  await assert.rejects(ask, /cloud/)
  assert.equal(chats, 1)
})

test('cancellation and incomplete output do not produce a successful local reply', async t => {
  const provider = configuredProvider({ get: (key, fallback) => key === 'provider' ? 'local' : fallback })
  const controller = new AbortController()
  let abort = false
  t.mock.method(global, 'fetch', async url => {
    if (url.endsWith('/show')) return Response.json({})
    if (abort) {
      controller.abort()
      throw controller.signal.reason
    }
    return Response.json({ done: true, done_reason: 'length', message: { content: '{}' } })
  })
  const ask = () => request(provider, {}, 'Explain', controller.signal)
  await assert.rejects(ask, /incomplete response/)
  abort = true
  await assert.rejects(ask, { name: 'AbortError' })
  assert.equal(provider.models.size, 0)
})
