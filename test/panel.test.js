const test = require('node:test')
const assert = require('node:assert/strict')
const { principles } = require('../src/analysis')
const { renderPanel } = require('../src/panel')

test('chaque passage a une cible et ses deux phrases sous le bon principe', () => {
  const clean = { status: 'ok', summary: 'Aucun écart visible.', passages: [] }
  const report = Object.fromEntries(Object.keys(principles).map(id => [id, clean]))
  report.crap = { status: 'unknown', summary: 'Aucune fonction.', passages: [] }
  report.S = {
    status: 'issue', summary: 'Responsabilités distinctes.',
    passages: [
      { start: 2, end: 4, reason: 'Calcul et affichage.', suggestion: 'Extraire le rendu.' },
      { start: 8, end: 8, reason: 'Accès <direct> au stockage.', suggestion: 'Isoler la persistance.' }
    ]
  }
  const html = renderPanel({ lineAt: n => ({ text: '<ligne ' + (n + 1) + '>' }) }, { report, token: 'test' })
  const group = html.match(/<details data-id="S">([\s\S]*?)<\/details>/)[1]
  assert.match(group, /data-index="0"[\s\S]*Lignes 2–4[\s\S]*&lt;ligne 2&gt;[\s\S]*Calcul et affichage\.[\s\S]*Extraire le rendu\./)
  assert.match(group, /data-index="1"[\s\S]*Ligne 8[\s\S]*&lt;ligne 8&gt;[\s\S]*Accès &lt;direct&gt; au stockage\.[\s\S]*Isoler la persistance\./)
})

test('colore et nomme le risque de chaque fonction selon son score brut', () => {
  const clean = { status: 'ok', summary: '', passages: [] }
  const report = Object.fromEntries(Object.keys(principles).map(id => [id, clean]))
  const scores = [5, 5.001, 12.5, 29.999, 30, null]
  report.crap = { status: 'issue', summary: '', passages: scores.map(score => ({
    name: 'fonction', start: 1, end: 1, cc: 2, score
  })) }
  const html = renderPanel({}, { report })
  for (const [status, text] of [
    ['ok', 'CRAP estimé 5 · risque faible'],
    ['attention', 'CRAP estimé &gt; 5 · risque modéré'],
    ['attention', 'CRAP estimé 12,5 · risque modéré'],
    ['attention', 'CRAP estimé &lt; 30 · risque modéré'],
    ['issue', 'CRAP estimé 30 · risque élevé'],
    ['unknown', 'Score indisponible']
  ]) assert.ok(html.includes('<strong class="' + status + '">' + text + '</strong>'))
})

test('réserve la proposition et les deux actions aux cartes CRAP modérées ou élevées', () => {
  const clean = { status: 'ok', summary: '', passages: [] }
  const report = Object.fromEntries(Object.keys(principles).map(id => [id, clean]))
  report.crap = { status: 'issue', summary: '', passages: [5, 6, 30, null].map(score => ({
    name: 'verify', score, cc: 4, start: 1, end: 8, simplification: 'Regrouper les cas <limites>.', uncovered: [3, 5]
  })) }
  const group = renderPanel({}, { report }).split('<details data-id="crap"')[1].split('</details>')[0]
  const cards = [...group.matchAll(/<li class="finding">([\s\S]*?)<\/li>/g)].map(m => m[1])
  for (const index of [1, 2]) {
    assert.match(cards[index], /Correction proposée[\s\S]*Regrouper les cas &lt;limites&gt;[\s\S]*lignes 3, 5/)
    for (const action of ['simplify', 'tests']) assert.ok(cards[index].includes('data-action="' + action + '" data-index="' + index + '"'))
  }
  for (const index of [0, 3]) assert.doesNotMatch(cards[index], /data-action|Correction proposée/)
})
