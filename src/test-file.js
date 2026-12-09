const fs = require('node:fs/promises')
const path = require('node:path')
const { testTarget, mirrorTest } = require('./flutter-test')
const { generateTests } = require('./codex')

async function chooseTarget(vscode, doc, folder, coverageTest) {
  const filename = doc.uri.fsPath
  const root = folder.uri.fsPath
  if (filename.endsWith('.dart')) {
    const pkg = await testTarget(filename, root).catch(error => {
      if (error.code !== 'NO_PUBSPEC') throw error
    })
    if (pkg && !filename.endsWith('_test.dart')) {
      const target = coverageTest ? path.resolve(pkg.project, coverageTest) : (pkg.test || mirrorTest(pkg.project, filename))
      if (target?.startsWith(pkg.project + path.sep) && target.endsWith('_test.dart')) {
        const manifest = await fs.readFile(path.join(pkg.project, 'pubspec.yaml'), 'utf8')
        const name = /^name:\s*['"]?([a-z][a-z0-9_]*)/m.exec(manifest)?.[1]
        const testFramework = /^\s+flutter_test\s*:/m.test(manifest) ? 'flutter_test' :
          (/^\s+test\s*:/m.test(manifest) ? 'test' : undefined)
        return { uri: vscode.Uri.file(target), root: pkg.project, packageName: name, testFramework }
      }
    }
  }
  const action = await vscode.window.showQuickPick(['Compléter un fichier de test', 'Créer un fichier de test'], {
    placeHolder: 'Où ajouter les tests de ' + path.basename(filename) + ' ?'
  })
  let uri
  if (action === 'Compléter un fichier de test') {
    const selected = await vscode.window.showOpenDialog({ defaultUri: folder.uri, canSelectMany: false,
      canSelectFiles: true, canSelectFolders: false, openLabel: 'Compléter ce fichier de test' })
    uri = selected?.[0]
  } else if (action) {
    uri = await vscode.window.showSaveDialog({ defaultUri: folder.uri, saveLabel: 'Utiliser ce fichier de test' })
  }
  if (uri) return { uri, root }
}

async function addTests(vscode, sourceDoc, passage, coverageTest, binary, signal) {
  const folder = vscode.workspace.getWorkspaceFolder(sourceDoc.uri)
  if (!folder || sourceDoc.uri.scheme !== 'file') throw new Error('Ouvrez le dossier du fichier dans VS Code.')
  const target = await chooseTarget(vscode, sourceDoc, folder, coverageTest)
  if (!target || signal.aborted) return
  const { uri, root, packageName, testFramework } = target
  const targetFolder = vscode.workspace.getWorkspaceFolder(uri)
  if (uri.scheme !== 'file' || !targetFolder || uri.fsPath === sourceDoc.uri.fsPath) {
    throw new Error('Choisissez un fichier de test distinct du fichier analysé dans l’espace de travail.')
  }
  // Resolve the closest existing ancestor as new mirrored test directories may not exist yet.
  let ancestor = uri.fsPath
  let resolved
  for (;;) {
    try { resolved = await fs.realpath(ancestor); break } catch (error) {
      if (error.code !== 'ENOENT' || ancestor === path.dirname(ancestor)) throw error
      ancestor = path.dirname(ancestor)
    }
  }
  const relative = path.relative(await fs.realpath(targetFolder.uri.fsPath), resolved)
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw new Error('La destination du fichier de test est hors de l’espace de travail.')
  }
  let testDoc
  if (ancestor === uri.fsPath) {
    const [sourceStat, testStat] = await Promise.all([fs.stat(sourceDoc.uri.fsPath), fs.stat(uri.fsPath)])
    if (sourceStat.ino === testStat.ino && sourceStat.dev === testStat.dev) throw new Error('Le fichier de test désigne le fichier analysé.')
    testDoc = await vscode.workspace.openTextDocument(uri)
  }
  const testContent = testDoc?.getText() ?? ''
  const version = testDoc?.version
  const result = await generateTests(binary, {
    sourceFile: path.relative(root, sourceDoc.uri.fsPath), language: sourceDoc.languageId,
    source: sourceDoc.getText(), functionName: passage.name, start: passage.start, end: passage.end,
    uncoveredLines: passage.uncovered ?? null, coverageTest, packageName, testFramework,
    testFile: path.relative(root, uri.fsPath), testContent
  }, signal)
  if (signal.aborted) return
  if (!result.insertions.length) {
    vscode.window.showInformationMessage(result.explanation)
    return
  }
  if (testDoc && (testDoc.isClosed || testDoc.version !== version)) throw new Error('Le fichier de test a changé. Relancez la demande.')
  const edits = new vscode.WorkspaceEdit()
  if (!testDoc) edits.createFile(uri, { overwrite: false, ignoreIfExists: false })
  const eol = testDoc?.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n'
  for (const { beforeLine, lines } of result.insertions) {
    const append = !testDoc || beforeLine > testDoc.lineCount
    const position = append ? (testDoc?.positionAt(testContent.length) || new vscode.Position(0, 0)) :
      new vscode.Position(beforeLine - 1, 0)
    const prefix = append && testContent && !/[\r\n]$/.test(testContent) ? eol : ''
    edits.insert(uri, position, prefix + lines.join(eol) + eol)
  }
  if (!await vscode.workspace.applyEdit(edits)) throw new Error('VS Code n’a pas pu appliquer les ajouts au fichier de test.')
  await vscode.window.showTextDocument(uri, { preview: false })
  vscode.window.showInformationMessage('Tests ajoutés. Enregistrez-les puis lancez la couverture pour actualiser le score CRAP.')
}
module.exports = { addTests }
