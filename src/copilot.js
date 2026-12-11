async function requestCopilot(provider, schema, prompt, signal, vscode = require('vscode')) {
  signal.throwIfAborted()
  if (!vscode.lm?.selectChatModels) {
    throw new Error('GitHub Copilot reviews require VS Code 1.90 or later.')
  }
  const cancel = new vscode.CancellationTokenSource()
  const abort = () => cancel.cancel()
  signal.addEventListener('abort', abort, { once: true })
  try {
    const models = await vscode.lm.selectChatModels({ vendor: 'copilot' })
    signal.throwIfAborted()
    const model = provider.model ? models.find(m => m.id === provider.model) : models[0]
    if (!model) {
      if (provider.model) throw new Error('Selected Copilot model is unavailable: ' + provider.model + '. Select another review model.')
      throw new Error('No GitHub Copilot model is available. Enable Copilot and sign in to GitHub in this VS Code profile.')
    }
    const format = 'Respond with one JSON object matching this JSON Schema, without Markdown or commentary.'
    const messages = [vscode.LanguageModelChatMessage.User(format + '\n' + JSON.stringify(schema) + '\n\n' + prompt)]
    const response = await model.sendRequest(messages, {}, cancel.token)
    let text = ''
    for await (const part of response.text) {
      signal.throwIfAborted()
      text += part
    }
    signal.throwIfAborted()
    const content = text.trim()
    const json = /^```(?:json)?\s*\n([\s\S]*?)\n```$/i.exec(content)?.[1] ?? content
    let result
    try { result = JSON.parse(json) } catch { /* The provider may return prose or an incomplete stream. */ }
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      throw new Error('GitHub Copilot returned an incomplete or invalid JSON response. Retry the request.')
    }
    provider.models.add(model.id)
    return json
  } finally {
    signal.removeEventListener('abort', abort)
    cancel.dispose()
  }
}

module.exports = { requestCopilot }
