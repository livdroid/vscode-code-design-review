const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { PassThrough } = require('node:stream')
const { configuredProvider, providerSummary } = require('../src/provider')

test('Claude receives the schema and prompt and reports the models used', async t => {
  const config = { get: (key, fallback) => ({ provider: 'claude', claudeModel: 'exact-claude-id' })[key] ?? fallback }
  const provider = configuredProvider(config)
  const schema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] }
  const output = { subtype: 'success', structured_output: { answer: 'Ready' }, modelUsage: { 'example-model-id': {} } }
  t.mock.method(require('node:child_process'), 'spawn', (file, args) => {
    assert.equal(file, 'claude')
    assert.equal(args[args.indexOf('--model') + 1], 'exact-claude-id')
    assert.deepEqual(JSON.parse(args[args.indexOf('--json-schema') + 1]), schema)
    assert.equal(args[args.indexOf('--tools') + 1], '')
    assert.ok(args.includes('--no-session-persistence'))
    const child = new EventEmitter()
    for (const stream of ['stdin', 'stdout', 'stderr']) child[stream] = new PassThrough()
    child.stdin.on('data', data => assert.equal(data.toString(), 'Review this code'))
    child.stdin.on('finish', () => {
      child.stdout.end(JSON.stringify(output))
      child.emit('close', output.is_error ? 1 : 0)
    })
    return child
  })
  const { request } = require('../src/transport')
  const ask = () => request(provider, schema, 'Review this code', new AbortController().signal)
  assert.deepEqual(JSON.parse(await ask()), { answer: 'Ready' })
  assert.equal(providerSummary(provider), 'Claude Code · Model: example-model-id')
  delete output.structured_output
  await assert.rejects(ask, /no structured output/)
  Object.assign(output, { is_error: true, result: 'Not logged in' })
  await assert.rejects(ask, /Not logged in/)
})

test('Codex is the default and keeps the configured executable path', () => {
  const config = { get: (key, fallback) => key === 'executable' ? '/custom/codex' : fallback }
  const provider = configuredProvider(config)
  assert.equal(provider.id, 'codex')
  assert.equal(provider.executable, '/custom/codex')
  assert.match(providerSummary(provider), /not reported/)
})
