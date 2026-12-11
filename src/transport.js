const { spawn } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')

function execute(provider, args, cwd, input, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const claude = provider.id === 'claude'
    const child = spawn(provider.executable, args, { cwd, windowsHide: true, stdio: ['pipe', claude ? 'pipe' : 'ignore', 'pipe'] })
    let stdout = '', stderr = '', header = '', forceKill, inputError
    function abort() {
      child.kill()
      forceKill = setTimeout(() => child.kill('SIGKILL'), 2000)
      forceKill.unref()
    }
    signal.addEventListener('abort', abort, { once: true })
    child.stdout?.setEncoding('utf8').on('data', chunk => { stdout += chunk })
    child.stderr.setEncoding('utf8').on('data', chunk => {
      if (header.length < 4096) header = (header + chunk).slice(0, 4096)
      stderr = (stderr + chunk).slice(-4096)
    })
    child.stdin.on('error', error => { inputError = error })
    child.once('error', error => reject(error.code === 'ENOENT'
      ? new Error(provider.name + ' CLI was not found. Check its executable setting.') : error))
    child.once('close', code => {
      clearTimeout(forceKill)
      signal.removeEventListener('abort', abort)
      if (signal.aborted) return reject(new Error('Review canceled.'))
      let envelope
      if (claude && stdout) {
        try { envelope = JSON.parse(stdout) } catch { /* Report the CLI exit status before a format error. */ }
      }
      if (code !== 0 || envelope?.is_error || (claude && envelope && envelope.subtype !== 'success')) {
        const detail = envelope?.result || envelope?.errors?.join(' ') || envelope?.subtype ||
          stderr.split(/\r?\n/).reverse().find(line => /error|failed|unauthorized|not logged in/i.test(line))
        return reject(new Error(provider.name + ' failed' + (detail ? ' — ' + String(detail).slice(0, 400) : ' (exit ' + code + ')')))
      }
      if (inputError) return reject(inputError)
      if (claude) {
        if (!envelope?.structured_output || typeof envelope.structured_output !== 'object') {
          return reject(new Error('Claude Code returned no structured output. Check your CLI version and login.'))
        }
        for (const model of Object.keys(envelope.modelUsage || {})) provider.models.add(model)
        return resolve(JSON.stringify(envelope.structured_output))
      }
      const model = /^model:\s*([^\s]+)\s*$/m.exec(header)?.[1]
      if (model) provider.models.add(model)
      resolve()
    })
    child.stdin.end(input)
  })
}

async function request(provider, responseSchema, prompt, signal) {
  if (provider.id === 'local') return require('./ollama').requestOllama(provider, responseSchema, prompt, signal)
  if (provider.id === 'copilot') {
    return require('./copilot').requestCopilot(provider, responseSchema, prompt, signal)
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'design-review-'))
  try {
    if (provider.id === 'claude') {
      const args = ['--print', '--output-format', 'json', '--json-schema', JSON.stringify(responseSchema),
        '--no-session-persistence', '--tools', '', '--strict-mcp-config', '--permission-mode', 'dontAsk',
        '--setting-sources', '', '--settings', '{"disableAllHooks":true}']
      if (provider.model) args.push('--model', provider.model)
      return await execute(provider, args, dir, prompt, signal)
    }
    const schemaFile = path.join(dir, 'schema.json')
    const resultFile = path.join(dir, 'result.json')
    await fs.writeFile(schemaFile, JSON.stringify(responseSchema))
    const args = ['-a', 'never', 'exec', '--sandbox', 'read-only', '--ephemeral', '--skip-git-repo-check',
      '--ignore-user-config', '--disable', 'shell_tool', '--disable', 'apps', '--disable', 'plugins',
      '--disable', 'hooks', '-c', 'web_search="disabled"', '--color', 'never',
      ...(provider.model ? ['--model', provider.model] : []), '--output-schema', schemaFile, '--output-last-message', resultFile, '-']
    await execute(provider, args, dir, prompt, signal)
    return await fs.readFile(resultFile, 'utf8')
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

module.exports = { request }
