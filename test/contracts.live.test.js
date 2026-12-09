const test = require('node:test')
const assert = require('node:assert/strict')
const { analyze } = require('../src/codex')

test('reports a fallback that masks malformed preferences', { skip: !process.env.CODEX_LIVE_TEST }, async () => {
  const source = [
    '// Return defaults only when the file is absent.',
    'export async function readPreferences(file, fs) {',
    '  try { return JSON.parse(await fs.readFile(file, "utf8")); }',
    '  catch { return {}; }',
    '}'
  ]
  const provider = { id: 'codex', name: 'Codex', executable: process.env.CODEX_EXECUTABLE || 'codex', models: new Set() }
  const report = await analyze(provider, 'javascript',
    source.join('\n'), source.length, AbortSignal.timeout(180000), {})
  assert.match(report.engine, /^Codex · Model: /)
  assert.equal(report.contracts.status, 'issue')
  assert.ok(report.contracts.passages.some(p => p.start <= 4 && p.end >= 3))
})
