const { chatButton } = require('./chat')
const { randomBytes } = require('node:crypto')
const { crapSeverity, crapProposal } = require('./crap')
const { principles } = require('./analysis')

function escape(value) {
  return String(value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch])
}

const statusLabels = {
  ok: ['✓', 'No issues found'],
  issue: ['✕', 'Issue found'],
  attention: ['△', 'Needs review'],
  unknown: ['?', 'Insufficient evidence']
}

function fixStatus(p) {
  const badges = []
  if (p.fixed) badges.push('<small class="ok">✓ Fix applied</small>')
  if (p.testsAdded) badges.push('<small class="ok">✓ Tests added</small>')
  if (p.stale && !p.fixed) badges.push('<small>Passage changed. Review again to update this finding.</small>')
  return badges.join(' ')
}

function principleRow(id, result, doc, fixing) {
  const [icon, status] = statusLabels[result.status]
  const passages = result.passages.map((p, index) => {
    const lines = p.start === p.end ? 'Line ' + p.start : 'Lines ' + p.start + '–' + p.end
    const excerpt = p.stale ? p.originalExcerpt : doc.lineAt(p.start - 1).text.trim().slice(0, 100)
    return `<li class="finding"><button class="passage" data-index="${index}"${p.stale ? ' disabled' : ''}>
      <span>${p.stale ? 'Previous location · ' : ''}${lines}</span><code>${escape(excerpt)}</code>
    </button><p><strong>Problem</strong> ${escape(p.reason)}</p>
    <p><strong>Suggested fix</strong> ${escape(p.suggestion)}</p>
    ${fixStatus(p)}${p.fixed || p.stale ? '' : `<button class="apply" data-index="${index}"${fixing ? ' disabled' : ''}>Apply suggested fix</button>`}${chatButton(index)}</li>`
  }).join('')
  return `<details data-id="${id}"><summary>
    <span class="icon ${result.status}" aria-label="${status}">${icon}</span>
    ${escape(principles[id])}
    ${passages ? '<span class="count">' + result.passages.length + '</span>' : ''}
    </summary>${passages ? '<ul class="findings">' + passages + '</ul>' : '<p class="summary">' + escape(result.summary) + '</p>' + chatButton()}
    </details>`
}

const riskLabels = { ok: 'low risk', attention: 'moderate risk', issue: 'high risk' }

function crapRow(result, doc, state) {
  const [icon, status] = statusLabels[result.status]
  const cards = result.passages.map((p, index) => {
    const severity = crapSeverity(p.score)
    let risk = 'Score unavailable'
    if (severity !== 'unknown') {
      let value = p.score.toLocaleString('en-US', { maximumFractionDigits: 2 })
      // Preserve the meaning of the thresholds when rounding the displayed score.
      if (severity === 'attention' && value === '5') value = '&gt; 5'
      if (severity === 'attention' && value === '30') value = '&lt; 30'
      risk = 'Estimated CRAP ' + value + ' · ' + riskLabels[severity]
    }
    const actions = severity === 'attention' || severity === 'issue'
      ? `<p><strong>Suggested fix</strong> ${escape(crapProposal(p))}</p>
        <div class="crap-actions">
          ${p.fixed || p.stale ? '' : `<button class="apply" data-action="simplify" data-index="${index}"${state.controller ? ' disabled' : ''}>Simplify function</button>`}
          ${p.testsAdded || p.fixed || p.stale ? '' : `<button class="apply" data-action="tests" data-index="${index}"${state.controller ? ' disabled' : ''}>Add missing tests</button>`}
        </div>` : ''
    return `<li class="finding"><button class="passage" data-index="${index}"${p.stale ? ' disabled' : ''}>
      <span>${escape(p.name)}</span> · ${p.stale ? 'Previous location · ' : ''}L${p.start}–${p.end}</button>
      <p><strong class="${severity}">${risk}</strong>Cyclomatic complexity estimate · ${p.cc}</p>
      ${p.detail ? '<p>' + escape(p.detail) + '</p>' : ''}${fixStatus(p)}${actions}${chatButton(index)}</li>`
  }).join('')
  const canTest = doc?.uri?.scheme === 'file' && doc.uri.path.toLowerCase().endsWith('.dart')
  return `<details data-id="crap"${state.openCrap ? ' open' : ''}><summary><span class="icon ${result.status}" aria-label="${status}">${icon}</span>
    CRAP · Change risk</summary>
    ${canTest ? '<button id="coverage"' + (state.controller ? ' disabled' : '') + '>' +
      (doc.isDirty ? 'Save, test and review again' : 'Run tests with coverage and review again') + '</button>' : ''}
    ${result.summary ? '<p class="summary">' + escape(result.summary) + '</p>' : ''}
    ${cards ? '<ul class="findings">' + cards + '</ul>' : chatButton()}</details>`
}

function renderPanel(doc, state) {
  const nonce = randomBytes(18).toString('base64')
  const body = state?.report
    ? (state.report.engine ? '<p>' + escape(state.report.engine) + '</p>' : '') + Object.keys(principles).map(id => principleRow(id, state.report[id], doc, Boolean(state.controller))).join('') + crapRow(state.report.crap, doc, state)
    : (state?.message ? '<p role="status">' + escape(state.message) + '</p>' : '') +
      (state?.controller ? '' : '<button id="analyze">Review active file</button> <button id="selectModel">Select review model…</button>')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style nonce="${nonce}">
  body { padding: 2px 6px; font: var(--vscode-font-size) var(--vscode-font-family); color: var(--vscode-foreground); }
  summary { cursor: pointer; padding: 5px 2px; overflow-wrap: anywhere; }
  summary:hover, .passage:hover { background: var(--vscode-list-hoverBackground); }
  summary:focus-visible, button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  .icon { font-weight: bold; margin-right: 3px; }
  .issue { color: var(--vscode-testing-iconFailed); } .ok { color: var(--vscode-testing-iconPassed); }
  .attention { color: var(--vscode-editorWarning-foreground); }
  .count, .unknown { color: var(--vscode-descriptionForeground); }
  .count { margin-left: 4px; font-variant-numeric: tabular-nums; }
  .findings {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
    gap: 10px;
    list-style: none;
    margin: 4px 0 12px;
    padding: 0;
  }
  .finding {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 12px;
    border: 1px solid var(--vscode-contrastBorder, var(--vscode-widget-border, color-mix(in srgb, currentColor 22%, transparent)));
    border-radius: 6px;
    background: var(--vscode-editorWidget-background, var(--vscode-editor-background));
    color: var(--vscode-editorWidget-foreground, var(--vscode-foreground));
  }
  button { cursor: pointer; font: inherit; }
  .passage {
    width: 100%; text-align: left; color: var(--vscode-textLink-foreground);
    border: 0; background: transparent; padding: 2px 0; overflow-wrap: anywhere;
  }
  .passage span { font-weight: 600; font-variant-numeric: tabular-nums; }
  .passage:hover span { text-decoration: underline; }
  .passage[aria-current="location"] { background: var(--vscode-list-inactiveSelectionBackground); color: var(--vscode-list-inactiveSelectionForeground); }
  code {
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
    overflow: hidden; overflow-wrap: anywhere; margin-top: 3px; line-height: 1.4;
    font-family: var(--vscode-editor-font-family); color: var(--vscode-foreground);
  }
  p { line-height: 1.45; overflow-wrap: anywhere; margin: 4px 2px; }
  .finding p { margin: 0; }
  strong { display: block; font-weight: 600; } .summary { margin-left: 20px; }
  #coverage, #analyze, .apply { padding: 5px 10px; border: 1px solid var(--vscode-button-border, transparent); border-radius: 3px; }
  #coverage, #analyze { color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
  .apply {
    align-self: flex-start; margin-top: auto; max-width: 100%; overflow-wrap: anywhere;
    color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground);
  }
  .crap-actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .ask { align-self: flex-start; font: inherit; background: transparent; color: var(--vscode-textLink-foreground); border: 0; padding: 4px 2px; }
  .ask:hover { text-decoration: underline; }
  .apply:hover:enabled { background: var(--vscode-button-secondaryHoverBackground); }
  .apply:disabled { opacity: .6; cursor: wait; }
  </style></head><body data-report="${escape(state?.token || '')}">${body}
  <script nonce="${nonce}">
  const api = acquireVsCodeApi();
  const saved = api.getState();
  if (saved && saved.token === document.body.dataset.report) {
    for (const group of document.querySelectorAll('details')) group.open = saved.open.includes(group.dataset.id);
    requestAnimationFrame(() => window.scrollTo(0, saved.scroll));
  }
  window.addEventListener('message', ({data}) => {
    if (data?.action === 'fixFinished' && data.token === document.body.dataset.report) {
      document.querySelectorAll('.apply, #coverage').forEach(button => { button.disabled = false; });
    }
  });
  document.addEventListener('click', event => {
    const control = event.target.closest('button, summary');
    if (!control) return;
    if (control.id === 'coverage') {
      api.postMessage({ action: 'coverage', token: document.body.dataset.report });
      return;
    }
    if (control.id === 'selectModel') { api.postMessage({ action: 'selectModel' }); return; }
    if (control.id === 'analyze') { api.postMessage({ action: 'analyze' }); return; }
    const group = control.closest('details');
    if (control.tagName === 'SUMMARY' && group.open) return;
    const index = control.hasAttribute('data-index') ? Number(control.dataset.index) : null;
    if (control.classList.contains('ask')) {
      api.postMessage({action:'chat', token:document.body.dataset.report, id:group.dataset.id, index});
      return;
    }
    if (control.classList.contains('apply')) {
      api.setState({token:document.body.dataset.report, scroll:window.scrollY,
        open:Array.from(document.querySelectorAll('details[open]'), item => item.dataset.id)});
      document.querySelectorAll('.apply, #coverage').forEach(button => { button.disabled = true; });
      api.postMessage({action: control.dataset.action || 'apply', token: document.body.dataset.report, id: group.dataset.id, index});
      return;
    }
    document.querySelector('[aria-current]')?.removeAttribute('aria-current');
    if (index !== null) control.setAttribute('aria-current', 'location');
    api.postMessage({action: 'reveal', token: document.body.dataset.report, id: group.dataset.id, index});
  });
  </script></body></html>`
}
module.exports = { renderPanel }
