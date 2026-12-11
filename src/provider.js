const { execFile } = require('node:child_process')
const { promisify } = require('node:util')

function configuredProvider(config) {
  const id = config.get('provider', 'codex')
  const model = config.get(id + 'Model', '').trim()
  if (id === 'local') return { id, model: model || require('./ollama').defaultModel, name: 'Local LLM', models: new Set() }
  if (id === 'copilot') return { id, model, name: 'GitHub Copilot', models: new Set() }
  const claude = id === 'claude'
  return {
    id, model, name: claude ? 'Claude Code' : 'Codex',
    executable: claude ? config.get('claudeExecutable', 'claude') : config.get('executable', 'codex'),
    models: new Set()
  }
}

function providerSummary(provider) {
  const models = [...provider.models].join(', ') || 'not reported by the provider'
  return provider.name + ' · Model: ' + models
}

async function modelChoices(vscode, provider) {
  if (provider.id === 'local') {
    const installed = await require('./ollama').listModels()
    if (!installed.length) throw new Error('Install a local model with ollama pull, then try again.')
    return installed.map(value => ({ label: value, value }))
  }
  const choices = [{ label: 'Provider default', value: '' }]
  if (provider.id === 'copilot') {
    const models = await vscode.lm?.selectChatModels({ vendor: 'copilot' }) || []
    choices.push(...models.map(m => ({ label: m.name, description: m.id, value: m.id })))
    if (!models.length) vscode.window.showInformationMessage('No Copilot models are available. Check your GitHub sign-in.')
    return choices
  }
  if (provider.id === 'claude') {
    choices.push(...['sonnet', 'opus', 'haiku'].map(value => ({ label: value, value })))
  } else {
    try {
      const { stdout } = await promisify(execFile)(provider.executable, ['debug', 'models', '--bundled'],
        { timeout: 5000, maxBuffer: 8 * 1024 * 1024 })
      const catalog = JSON.parse(stdout).models.filter(m => m.visibility === 'list')
      choices.push(...catalog.map(m => ({ label: m.display_name || m.slug, description: m.slug, value: m.slug })))
    } catch { /* Older CLIs still accept an explicit model ID. */ }
  }
  if (provider.model && !choices.some(item => item.value === provider.model)) {
    choices.push({ label: provider.model, value: provider.model })
  }
  choices.push({ label: 'Enter model ID…' })
  return choices
}

function registerProviderPicker(vscode, namespace) {
  const providers = vscode.commands.registerCommand(namespace + '.selectProvider', async () => {
    const config = vscode.workspace.getConfiguration(namespace)
    const current = config.get('provider', 'codex')
    const choices = [
      { label: 'Codex', id: 'codex' },
      { label: 'Claude Code', id: 'claude' },
      { label: 'GitHub Copilot', id: 'copilot' },
      { label: 'Local LLM (Ollama)', id: 'local' }
    ]
    for (const choice of choices) if (choice.id === current) choice.description = 'Currently selected'
    const selected = await vscode.window.showQuickPick(choices, { title: 'Select review provider' })
    if (selected) await config.update('provider', selected.id, vscode.ConfigurationTarget.Global)
  })
  const models = vscode.commands.registerCommand(namespace + '.selectModel', async () => {
    const config = vscode.workspace.getConfiguration(namespace)
    const provider = configuredProvider(config)
    try {
      const choices = await modelChoices(vscode, provider)
      for (const item of choices) if (item.value === provider.model) item.detail = 'Currently selected'
      const choice = await vscode.window.showQuickPick(choices, { title: provider.name + ' · Select review model', matchOnDescription: true })
      if (!choice) return
      let value = choice.value
      if (value === undefined) {
        value = (await vscode.window.showInputBox({ title: provider.name + ' · Enter model ID', value: provider.model }))?.trim()
        if (!value) return
      }
      await config.update(provider.id + 'Model', value, vscode.ConfigurationTarget.Global)
    } catch (error) {
      vscode.window.showErrorMessage('Could not select model. ' + error.message)
    }
  })
  return vscode.Disposable.from(providers, models)
}

module.exports = { configuredProvider, providerSummary, registerProviderPicker }
