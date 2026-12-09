import test from 'node:test'
import assert from 'node:assert/strict'
import { fontSizeFor } from './preferences.mjs'
test('compact mode uses the compact font size', () => {
  assert.equal(fontSizeFor({ compact: true }), 12)
})
