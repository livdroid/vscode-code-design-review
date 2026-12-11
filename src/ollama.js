const defaultModel = 'qwen2.5-coder:7b'

async function api(endpoint, body, signal) {
  let response
  try {
    response = await fetch('http://127.0.0.1:11434/api/' + endpoint, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    })
  } catch (error) {
    signal?.throwIfAborted()
    throw new Error('Cannot reach local Ollama on port 11434. Start Ollama and try again.', { cause: error })
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}))
    throw new Error('Ollama: ' + (detail.error || response.statusText))
  }
  return response.json()
}

async function listModels() {
  const { models } = await api('tags', undefined, AbortSignal.timeout(5000))
  return models.filter(m => !m.remote_model && !m.remote_host).map(m => m.name)
}

async function requestOllama(provider, schema, prompt, signal) {
  const model = provider.model || defaultModel
  const info = await api('show', { model }, signal)
  if (info.remote_model || info.remote_host) throw new Error('Select a locally installed Ollama model. This model runs in the cloud.')
  const result = await api('chat', {
    model, stream: false, truncate: false, shift: false, format: schema, options: { temperature: 0 },
    messages: [
      { role: 'system', content: 'Return one JSON object matching this schema. Keep answers concise.\n' + JSON.stringify(schema) },
      { role: 'user', content: prompt }
    ]
  }, signal)
  if (!result.done || result.done_reason === 'length' || !result.message?.content) {
    throw new Error('Ollama returned an incomplete response. Try a shorter input or another model.')
  }
  provider.models.add(result.model || model)
  return result.message.content
}

module.exports = { defaultModel, listModels, requestOllama }
