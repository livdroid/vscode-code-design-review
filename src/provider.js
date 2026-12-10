function configuredProvider(config) {
  const id = config.get('provider', 'codex')
  if (id === 'copilot') return { id, name: 'GitHub Copilot', models: new Set() }
  const claude = id === 'claude'
  return {
    id, name: claude ? 'Claude Code' : 'Codex',
    executable: claude ? config.get('claudeExecutable', 'claude') : config.get('executable', 'codex'),
    models: new Set()
  }
}

function providerSummary(provider) {
  const models = [...provider.models].join(', ') || 'not reported by the provider'
  return provider.name + ' · Model: ' + models
}

function registerProviderPicker(vscode, namespace) {
  return vscode.commands.registerCommand(namespace + '.selectProvider', async () => {
    const config = vscode.workspace.getConfiguration(namespace)
    const current = config.get('provider', 'codex')
    const choices = [
      { label: 'Codex', id: 'codex' },
      { label: 'Claude Code', id: 'claude' },
      { label: 'GitHub Copilot', id: 'copilot' }
    ]
    for (const choice of choices) if (choice.id === current) choice.description = 'Currently selected'
    const selected = await vscode.window.showQuickPick(choices, { title: 'Select review provider' })
    if (selected) await config.update('provider', selected.id, vscode.ConfigurationTarget.Global)
  })
}

module.exports = { configuredProvider, providerSummary, registerProviderPicker }
