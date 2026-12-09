const fs = require('node:fs/promises')
const path = require('node:path')

function parseLcov(text, filename, project) {
  const lines = new Map()
  let match = false
  for (const raw of text.split(/\r?\n/)) {
    if (raw.startsWith('SF:')) match = path.resolve(project, raw.slice(3).trim()) === filename
    else if (raw === 'end_of_record') match = false
    else if (match) {
      const line = /^DA:(\d+),(\d+)(?:,.*)?$/.exec(raw)
      if (line) lines.set(+line[1], Boolean(lines.get(+line[1])) || +line[2] > 0)
    }
  }
  return { lines }
}

async function readCoverage(filename, root, dirty) {
  if (dirty) return { message: 'Save the file, regenerate coverage and run the review again.' }
  if (!root || !filename) return { message: 'Open the project folder to read its LCOV coverage report.' }
  try {
    const source = await fs.stat(filename)
    let project = path.dirname(filename)
    while (project === root || project.startsWith(root.endsWith(path.sep) ? root : root + path.sep)) {
      const report = path.join(project, 'coverage', 'lcov.info')
      try {
        const stat = await fs.stat(report)
        if (stat.mtimeMs < source.mtimeMs) return { message: 'The LCOV report predates the file. Regenerate coverage and run the review again.' }
        const data = parseLcov(await fs.readFile(report, 'utf8'), filename, project)
        if (data.lines.size) return data
        return { message: 'The LCOV report has no coverage data for this file.' }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
      if (project === root) break
      project = path.dirname(project)
    }
    return { message: 'Could not find coverage/lcov.info. For Flutter, run flutter test --coverage and review again.' }
  } catch {
    return { message: 'Could not read the LCOV coverage report.' }
  }
}

function crapSeverity(score) {
  if (!Number.isFinite(score)) return 'unknown'
  if (score >= 30) return 'issue'
  if (score > 5) return 'attention'
  return 'ok'
}

function assessCrap(units, lineCount, coverage = {}) {
  const passages = []
  let invalid = 0
  for (const unit of units) {
    if (!unit || typeof unit.name !== 'string' || !unit.name.trim() ||
        !Number.isInteger(unit.start) || !Number.isInteger(unit.end) || unit.start < 1 ||
        unit.end < unit.start || unit.end > lineCount || !Array.isArray(unit.decisions) ||
        unit.decisions.some(n => !Number.isInteger(n) || n < unit.start || n > unit.end)) {
      invalid++
      continue
    }
    passages.push({ name: unit.name.trim(), start: unit.start, end: unit.end, cc: unit.decisions.length + 1,
      simplification: typeof unit.simplification === 'string' ? unit.simplification.trim() : '' })
  }
  for (const p of passages) {
    p.score = null
    if (coverage.message || !coverage.lines) continue
    if (passages.some(q => q !== p && q.start <= p.end && q.end >= p.start)) {
      p.detail = 'Function ranges overlap. Coverage cannot be attributed separately.'
      continue
    }
    p.uncovered = []
    let measured = 0
    let covered = 0
    for (let line = p.start; line <= p.end; line++) {
      if (!coverage.lines.has(line)) continue
      measured++
      if (coverage.lines.get(line)) covered++
      else p.uncovered.push(line)
    }
    if (!measured) {
      p.detail = 'No instrumented lines for this function.'
      continue
    }
    const fraction = covered / measured
    p.score = p.cc ** 2 * (1 - fraction) ** 3 + p.cc
    p.detail = 'Coverage ' + (fraction * 100).toLocaleString('en-US', { maximumFractionDigits: 1 }) +
      ' % (' + covered + '/' + measured + ' instrumented lines)'
  }
  passages.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.start - b.start)
  let status = crapSeverity(passages[0]?.score)
  if (status === 'ok' && (invalid || passages.some(p => p.score === null))) status = 'unknown'
  const summary = [coverage.test ? 'Test run · ' + coverage.test : '', passages.length ? coverage.message : 'No functions or methods to assess.',
    invalid ? 'Some functions were omitted because their line ranges were uncertain.' : ''].filter(Boolean).join(' ')
  return { status, summary, passages, test: coverage.test }
}

function simplifyProposal(passage) {
  return passage.simplification || 'Review the decisions in ' + passage.name +
    ' and simplify redundant conditions while preserving the results.'
}

function crapProposal(passage) {
  const suggestion = simplifyProposal(passage)
  if (passage.uncovered?.length) {
    const lines = passage.uncovered.slice(0, 5).join(', ') + (passage.uncovered.length > 5 ? '…' : '')
    return suggestion + ' Add assertions for paths that reach lines ' + lines + '.'
  }
  return suggestion + ' Check whether the edge cases of this function already have assertions.'
}

module.exports = { readCoverage, parseLcov, assessCrap, crapSeverity, crapProposal, simplifyProposal }
