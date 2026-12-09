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
  if (dirty) return { message: 'Enregistrez le fichier, régénérez la couverture, puis relancez l’analyse.' }
  if (!root || !filename) return { message: 'Ouvrez le dossier du projet pour lire son rapport de couverture LCOV.' }
  try {
    const source = await fs.stat(filename)
    let project = path.dirname(filename)
    while (project === root || project.startsWith(root.endsWith(path.sep) ? root : root + path.sep)) {
      const report = path.join(project, 'coverage', 'lcov.info')
      try {
        const stat = await fs.stat(report)
        if (stat.mtimeMs < source.mtimeMs) return { message: 'Le rapport LCOV précède le fichier. Régénérez la couverture puis relancez l’analyse.' }
        const data = parseLcov(await fs.readFile(report, 'utf8'), filename, project)
        if (data.lines.size) return data
        return { message: 'Le rapport LCOV ne contient aucune mesure pour ce fichier.' }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
      if (project === root) break
      project = path.dirname(project)
    }
    return { message: 'Rapport coverage/lcov.info introuvable. Pour Flutter, lancez flutter test --coverage puis relancez l’analyse.' }
  } catch {
    return { message: 'Impossible de lire la couverture LCOV du projet.' }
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
      p.detail = 'Plages de fonctions superposées. La couverture ne peut pas être attribuée séparément.'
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
      p.detail = 'Aucune ligne instrumentée pour cette fonction.'
      continue
    }
    const fraction = covered / measured
    p.score = p.cc ** 2 * (1 - fraction) ** 3 + p.cc
    p.detail = 'Couverture ' + (fraction * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) +
      ' % (' + covered + '/' + measured + ' lignes instrumentées)'
  }
  passages.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.start - b.start)
  let status = crapSeverity(passages[0]?.score)
  if (status === 'ok' && (invalid || passages.some(p => p.score === null))) status = 'unknown'
  const summary = [coverage.test ? 'Test exécuté · ' + coverage.test : '', passages.length ? coverage.message : 'Aucune fonction ou méthode évaluable.',
    invalid ? 'Certaines fonctions ont été omises car leur localisation est incertaine.' : ''].filter(Boolean).join(' ')
  return { status, summary, passages, test: coverage.test }
}

function simplifyProposal(passage) {
  return passage.simplification || 'Examiner les décisions de ' + passage.name +
    ' et simplifier les conditions redondantes en préservant les résultats.'
}

function crapProposal(passage) {
  const suggestion = simplifyProposal(passage)
  if (passage.uncovered?.length) {
    const lines = passage.uncovered.slice(0, 5).join(', ') + (passage.uncovered.length > 5 ? '…' : '')
    return suggestion + ' Ajouter des assertions sur les chemins qui atteignent les lignes ' + lines + '.'
  }
  return suggestion + ' Vérifier si les cas limites de cette fonction ont déjà une assertion.'
}

module.exports = { readCoverage, parseLcov, assessCrap, crapSeverity, crapProposal, simplifyProposal }
