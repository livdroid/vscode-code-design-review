const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { parseLcov } = require('./crap')

function mirrorTest(project, filename) {
  const relative = path.relative(project, filename)
  if (relative.startsWith('lib' + path.sep)) {
    return path.join(project, 'test', relative.slice(4).replace(/\.dart$/i, '_test.dart'))
  }
}

async function testTarget(filename, root) {
  let project = path.dirname(filename)
  while (project === root || project.startsWith(root.endsWith(path.sep) ? root : root + path.sep)) {
    try {
      await fs.access(path.join(project, 'pubspec.yaml'))
      const relative = path.relative(project, filename)
      let test
      if (relative.endsWith('_test.dart')) test = filename
      else if (relative.startsWith('lib' + path.sep)) {
        const candidate = mirrorTest(project, filename)
        try { if ((await fs.stat(candidate)).isFile()) test = candidate } catch (e) { if (e.code !== 'ENOENT') throw e }
      }
      return { project, test }
    } catch (error) { if (error.code !== 'ENOENT') throw error }
    if (project === root) break
    project = path.dirname(project)
  }
  throw Object.assign(new Error('Aucun pubspec.yaml trouvé dans le dossier ouvert.'), { code: 'NO_PUBSPEC' })
}

async function flutterCoverage(vscode, doc, folder, signal) {
  const { project, test } = await testTarget(doc.uri.fsPath, folder.uri.fsPath)
  signal.throwIfAborted()
  let target = test
  if (!target) {
    const picked = await vscode.window.showOpenDialog({ defaultUri: vscode.Uri.file(project),
      canSelectMany: false, canSelectFiles: true, canSelectFolders: false,
      filters: { 'Tests Dart': ['dart'] }, openLabel: 'Choisir le test de ' + path.basename(doc.uri.fsPath) })
    if (!picked?.length) return
    target = picked[0].fsPath
    if (!target.startsWith(project + path.sep) || !target.endsWith('_test.dart')) {
      throw new Error('Choisissez un fichier _test.dart de ce paquet.')
    }
  }
  signal.throwIfAborted()
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'solid-flutter-'))
  const report = path.join(directory, 'lcov.info')
  try {
    let executable = process.platform === 'win32' ? 'flutter.bat' : 'flutter'
    const sdk = vscode.workspace.getConfiguration('dart', doc.uri).get('flutterSdkPath')
    for (const dir of [sdk, path.join(project, '.fvm', 'flutter_sdk')].filter(Boolean)) {
      const file = path.resolve(project, dir, 'bin', executable)
      try { await fs.access(file); executable = file; break } catch (e) { if (e.code !== 'ENOENT') throw e }
    }
    const args = ['test', '--coverage', '--coverage-path', report, path.relative(project, target)]
    const id = randomUUID()
    const task = new vscode.Task({ type: 'solid-flutter', id }, folder, 'Couverture · ' + path.basename(target),
      'SOLID', new vscode.ProcessExecution(executable, args, { cwd: project }))
    task.presentationOptions = { reveal: vscode.TaskRevealKind.Always, focus: false }
    await new Promise((resolve, reject) => {
      let execution
      const matches = event => event.execution.task.definition.id === id
      const processEnd = vscode.tasks.onDidEndTaskProcess(event => {
        if (!matches(event)) return
        finish(event.exitCode === 0 ? undefined : new Error('Les tests ont échoué ou ont été interrompus. Consultez le terminal de la tâche.'))
      })
      const taskEnd = vscode.tasks.onDidEndTask(event => {
        if (matches(event)) finish(new Error('La tâche Flutter s’est arrêtée. Consultez son terminal.'))
      })
      function finish(error) {
        processEnd.dispose()
        taskEnd.dispose()
        signal.removeEventListener('abort', stop)
        if (error) reject(error)
        else resolve()
      }
      function stop() { execution?.terminate() }
      signal.addEventListener('abort', stop, { once: true })
      if (signal.aborted) return finish(new Error('Tests annulés.'))
      vscode.tasks.executeTask(task).then(result => {
        execution = result
        if (signal.aborted) stop()
      }, finish)
    })
    signal.throwIfAborted()
    const data = parseLcov(await fs.readFile(report, 'utf8'), doc.uri.fsPath, project)
    const name = path.relative(project, target)
    data.message = data.lines.size ? undefined : 'Le test ' + name + ' ne fournit aucune mesure pour ce fichier.'
    data.test = name
    return data
  } finally { await fs.rm(directory, { recursive: true, force: true }) }
}
module.exports = { testTarget, mirrorTest, flutterCoverage }
