const vscode = require('vscode')
const { createChats } = require('./chat')
const { sessionCache } = require('./session')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { renderPanel } = require('./panel')
const { principles } = require('./analysis')
const { flutterCoverage } = require('./flutter-test')
const { refactorWorkspace } = require('./refactor')
const { addTests } = require('./test-file')
const { readCoverage, crapSeverity, simplifyProposal } = require('./crap')
const { analyze, correct } = require('./codex')

function fingerprint(text) {
  return createHash('sha256').update(text, 'utf16le').digest('hex')
}

function activate(context) {
  const { window, workspace, commands } = vscode
  const openChat = createChats(vscode, context, 'solidCodex')
  const cache = sessionCache(context)
  function cacheWarning(error) {
    window.showWarningMessage('Mémoire de session indisponible. ' + error.message)
  }
  const states = new Map()
  const sessionReports = new Map()
  const restoring = new WeakSet()
  let view
  let lastRender
  const highlight = window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: new vscode.ThemeColor('editor.findMatchHighlightBackground'),
    overviewRulerColor: new vscode.ThemeColor('editorError.foreground'),
    overviewRulerLane: vscode.OverviewRulerLane.Right
  })

  function activeDocument() {
    return window.activeTextEditor?.document
  }

  const provider = {
    resolveWebviewView(resolved) {
      view = resolved
      lastRender = undefined
      view.webview.options = { enableScripts: true, localResourceRoots: [] }
      const listener = view.webview.onDidReceiveMessage(message => {
        if (message?.action === 'coverage') return testAndAnalyze(message.token)
        if (message?.action === 'chat') return actOnPassage(message)
        if (message?.action === 'analyze') return run()
        if (['reveal', 'apply', 'simplify', 'tests'].includes(message?.action)) return actOnPassage(message)
      })
      view.onDidDispose(() => {
        listener.dispose()
        if (view === resolved) view = undefined
      })
      refresh()
    }
  }

  function stateFor(doc) {
    if (!doc || doc.isClosed) return
    const current = states.get(doc)
    if (current) return current
    const saved = sessionReports.get(doc.uri.toString())
    if (!saved) {
      if (!restoring.has(doc)) {
        restoring.add(doc)
        cache('get', doc.uri.toString()).then(entry => {
          if (!entry || doc.isClosed || states.has(doc)) return
          sessionReports.set(doc.uri.toString(), entry)
          if (doc === activeDocument()) refresh()
        }).catch(cacheWarning)
      }
      return
    }
    const matches = saved.language === doc.languageId && saved.digest === fingerprint(doc.getText())
    const restored = matches
      ? { report: saved.report, token: randomUUID(), version: doc.version }
      : { message: 'Le fichier a changé depuis sa dernière analyse. Relancez l’analyse.' }
    states.set(doc, restored)
    return restored
  }

  function refresh() {
    if (!view) return
    const doc = activeDocument()
    const state = stateFor(doc)
    if (lastRender && lastRender.doc === doc && lastRender.state === state &&
        lastRender.report === state?.report && lastRender.message === state?.message) return
    lastRender = { doc, state, report: state?.report, message: state?.message }
    view.description = doc ? path.posix.basename(doc.uri.path) : undefined
    view.webview.html = renderPanel(doc, state)
  }

  function clearHighlights(doc) {
    for (const editor of window.visibleTextEditors) {
      if (editor.document === doc) editor.setDecorations(highlight, [])
    }
  }

  function invalidate(doc, closed) {
    const state = states.get(doc)
    if (!state) return
    state.controller?.abort()
    clearHighlights(doc)
    if (closed) states.delete(doc)
    else states.set(doc, { message: 'Fichier modifié. Relancez l’analyse.' })
    if (doc === activeDocument()) refresh()
  }

  function withCodex(title, controller, task) {
    const binary = workspace.getConfiguration('solidCodex').get('executable', 'codex')
    return window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true },
      async (_, token) => {
        const cancellation = token.onCancellationRequested(() => controller.abort())
        try {
          return await task(binary)
        } finally {
          cancellation.dispose()
        }
      })
  }

  async function testAndAnalyze(token) {
    const doc = activeDocument()
    const state = states.get(doc)
    if (!doc || doc.uri.scheme !== 'file' || !doc.uri.path.toLowerCase().endsWith('.dart') ||
        !state?.report || state.token !== token || state.controller || state.version !== doc.version) return
    const folder = workspace.getWorkspaceFolder(doc.uri)
    if (!folder) return window.showInformationMessage('Ouvrez le dossier du paquet Flutter dans VS Code.')
    if (doc.isDirty && !(await doc.save())) return
    if (doc.isClosed || doc.isDirty) return
    const current = states.get(doc)
    if (current?.controller) return
    const version = doc.version
    const controller = new AbortController()
    current.controller = controller
    current.openCrap = true
    lastRender = undefined
    refresh()
    try {
      const coverage = await flutterCoverage(vscode, doc, folder, controller.signal)
      if (!coverage || controller.signal.aborted || doc.version !== version || doc.isClosed || states.get(doc) !== current) return
      await run(doc, coverage)
    } catch (error) {
      if (!controller.signal.aborted) window.showErrorMessage('Couverture Flutter. ' + error.message)
    } finally {
      if (states.get(doc) === current) {
        current.controller = undefined
        lastRender = undefined
        refresh()
      }
    }
  }

  async function run(doc = activeDocument(), targetedCoverage) {
    if (!doc) return window.showInformationMessage('Ouvrez un fichier de code à analyser.')
    if (!doc.getText().trim()) return window.showInformationMessage('Le fichier est vide.')
    const version = doc.version
    const source = doc.getText()
    const lineCount = doc.lineCount
    const language = doc.languageId
    states.get(doc)?.controller?.abort()
    clearHighlights(doc)
    const controller = new AbortController()
    const state = { controller, version, openCrap: Boolean(targetedCoverage), token: randomUUID(), message: 'Analyse en cours…' }
    states.set(doc, state)
    refresh()
    try {
      if (!view?.visible && doc === activeDocument()) await commands.executeCommand('solidCodex.results.focus')
      const folder = workspace.getWorkspaceFolder(doc.uri)
      const coverage = targetedCoverage || await readCoverage(doc.uri.scheme === 'file' && doc.uri.fsPath, folder?.uri.fsPath, doc.isDirty)
      const report = await withCodex('Analyse des principes · ' + path.posix.basename(doc.uri.path), controller,
        binary => analyze(binary, language, source, lineCount, controller.signal, coverage))
      if (states.get(doc) === state && version === doc.version && !controller.signal.aborted) {
        const entry = { language, digest: fingerprint(source), report }
        sessionReports.set(doc.uri.toString(), entry)
        state.report = report
        state.message = undefined
        await cache('set', doc.uri.toString(), entry).catch(cacheWarning)
      }
    } catch (error) {
      if (states.get(doc) === state) {
        state.message = controller.signal.aborted ? 'Analyse annulée.' : 'Échec de l’analyse. ' + error.message
      }
    } finally {
      if (states.get(doc) === state) {
        state.controller = undefined
        refresh()
      }
    }
  }

  function actOnPassage({ action, token, id, index }) {
    const editor = window.activeTextEditor
    if (!editor) return
    const state = states.get(editor.document)
    if (!state?.report || state.token !== token || editor.document.version !== state.version) return
    if (!Object.hasOwn(state.report, id)) return
    const passages = state.report[id].passages
    if (index !== null && (!Number.isInteger(index) || !passages[index])) return
    if (action === 'chat') {
      const doc = editor.document
      const passage = index === null ? undefined : passages[index]
      const entry = state.report[id]
      const topic = principles[id] || 'CRAP'
      const file = workspace.asRelativePath(doc.uri)
      const title = topic + ' · ' + path.posix.basename(doc.uri.path) + (passage ? ' · L' + passage.start : '')
      const description = [passage?.name, passage?.reason || passage?.detail || entry.summary, passage?.suggestion].filter(Boolean).join('\n')
      openChat([state.token, id, index].join('/'), title, description,
        { file, language: doc.languageId, topic, status: entry.status, summary: entry.summary, passage, source: doc.getText() }, doc.uri)
      return
    }
    if (!passages.length) return
    if (action !== 'reveal') {
      if (index === null || state.controller) return
      const passage = passages[index]
      if (id === 'crap') {
        if (!['simplify', 'tests'].includes(action) || !['attention', 'issue'].includes(crapSeverity(passage.score))) return
      } else if (action !== 'apply') return
      return applyCorrection(editor, state, id, passage, action)
    }
    const selected = index === null ? passages : [passages[index]]
    const ranges = selected.map(({ start, end }) =>
      new vscode.Range(editor.document.lineAt(start - 1).range.start, editor.document.lineAt(end - 1).range.end))
    editor.setDecorations(highlight, ranges)
    editor.selection = new vscode.Selection(ranges[0].start, ranges[0].start)
    editor.revealRange(ranges[0], vscode.TextEditorRevealType.InCenterIfOutsideViewport)
  }

  async function applyCorrection(editor, state, id, passage, action) {
    const doc = editor.document
    const source = doc.getText()
    const controller = new AbortController()
    state.controller = controller
    const principle = id === 'crap' ? 'CRAP · ' + passage.name : principles[id]
    const title = (action === 'tests' ? 'Tests ' : 'Correction ') + principle + ' · ' + path.posix.basename(doc.uri.path) + ' · L' + passage.start
    try {
      if (action === 'tests') {
        await withCodex(title, controller, binary => addTests(vscode, doc, passage, state.report.crap.test, binary, controller.signal))
        return
      }
      const change = action === 'simplify' ? {
        ...passage, reason: 'Estimated cyclomatic complexity: ' + passage.cc + '. ' + (passage.detail || ''),
        suggestion: simplifyProposal(passage) +
          ' Simplify only this function, preserving its signature, side effects and edge cases. ' +
          'If the change requires another range, return broader.'
      } : passage
      const result = await withCodex(title, controller, binary =>
        correct(binary, doc.languageId, source, principle, change, controller.signal))
      if (controller.signal.aborted || states.get(doc) !== state || doc.version !== state.version || doc.isClosed) return
      if (result.status === 'broader') {
        await withCodex('Préparer le refactoring · ' + principle, controller, binary =>
          refactorWorkspace(vscode, binary, doc, { principle, passage: change, explanation: result.explanation }, controller.signal))
        return
      }
      if (result.status === 'unavailable') {
        window.showInformationMessage('Correction non appliquée. ' + result.explanation)
        return
      }
      if (action === 'simplify' && !result.lines.some(line => line.trim())) {
        throw new Error('La proposition supprimerait la fonction.')
      }
      let start = doc.lineAt(passage.start - 1).range.start
      let end = doc.lineAt(passage.end - 1).range.end
      if (!result.lines.length) {
        if (passage.end < doc.lineCount) end = doc.lineAt(passage.end).range.start
        else if (passage.start > 1) start = doc.lineAt(passage.start - 2).range.end
      }
      const range = new vscode.Range(start, end)
      const replacement = result.lines.join(doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n')
      if (doc.getText(range) === replacement) {
        window.showInformationMessage('Codex a renvoyé le même code pour ce passage.')
        return
      }
      const applied = await editor.edit(builder => builder.replace(range, replacement))
      if (applied) window.showInformationMessage('Correction appliquée. Relancez l’analyse pour actualiser les résultats.')
      else window.showWarningMessage('VS Code n’a pas appliqué la correction. Relancez l’analyse.')
    } catch (error) {
      if (!controller.signal.aborted) window.showErrorMessage('Échec de la correction. ' + error.message)
    } finally {
      if (states.get(doc) === state) {
        state.controller = undefined
        if (doc === activeDocument()) view?.webview.postMessage({ action: 'fixFinished', token: state.token })
      }
    }
  }

  context.subscriptions.push(highlight,
    window.registerWebviewViewProvider('solidCodex.results', provider, {
      webviewOptions: { retainContextWhenHidden: true }
    }),
    commands.registerCommand('solidCodex.analyze', () => run()),
    window.onDidChangeActiveTextEditor(refresh),
    workspace.onDidChangeTextDocument(event => {
      if (event.contentChanges.length) invalidate(event.document, false)
    }),
    workspace.onDidCloseTextDocument(doc => invalidate(doc, true)),
    { dispose() { for (const state of states.values()) state.controller?.abort() } }
  )
  refresh()
}

module.exports = { activate }
