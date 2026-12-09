const { spawn } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { schema, promptFor, parseReport } = require('./analysis')

const { testSchema, testsPrompt, parseTestAdditions } = require('./test-additions')
const { correctionSchema, correctionPrompt, parseCorrection } = require('./correction')

function execute(binary, args, cwd, input, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const child = spawn(binary, args, { cwd, windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] })
    let stderr = ''
    let forceKill
    function abort() {
      child.kill()
      forceKill = setTimeout(() => child.kill('SIGKILL'), 2000)
      forceKill.unref()
    }
    signal.addEventListener('abort', abort, { once: true })
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-4096) })
    let inputError
    child.stdin.on('error', error => { inputError = error })
    child.once('error', reject)
    child.once('close', code => {
      clearTimeout(forceKill)
      signal.removeEventListener('abort', abort)
      if (signal.aborted) return reject(new Error('Analyse annulée.'))
      if (code !== 0) {
        const detail = stderr.split(/\r?\n/).reverse().find(line => /error|failed|unauthorized|not logged in/i.test(line))
        return reject(new Error('Codex a quitté avec le code ' + code + (detail ? ' — ' + detail.slice(0, 400) : '.')))
      }
      if (inputError) return reject(inputError)
      resolve()
    })
    child.stdin.end(input)
  })
}

async function request(binary, responseSchema, prompt, signal) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'solid-codex-'))
  const schemaFile = path.join(dir, 'schema.json')
  const resultFile = path.join(dir, 'result.json')
  try {
    await fs.writeFile(schemaFile, JSON.stringify(responseSchema))
    const args = ['-a', 'never', 'exec', '--sandbox', 'read-only', '--ephemeral', '--skip-git-repo-check',
      '--ignore-user-config', '--disable', 'shell_tool', '--disable', 'apps', '--disable', 'plugins',
      '--disable', 'hooks', '-c', 'web_search="disabled"', '--color', 'never',
      '--output-schema', schemaFile, '--output-last-message', resultFile, '-']
    try {
      await execute(binary, args, dir, prompt, signal)
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('CLI Codex introuvable. Vérifiez le réglage solidCodex.executable.')
      throw error
    }
    return await fs.readFile(resultFile, 'utf8')
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

async function analyze(binary, language, source, lineCount, signal, coverage) {
  return parseReport(await request(binary, schema, promptFor(language, source), signal), lineCount, coverage)
}

async function correct(binary, language, source, principle, passage, signal) {
  const prompt = correctionPrompt(language, source, principle, passage)
  return parseCorrection(await request(binary, correctionSchema, prompt, signal))
}

async function generateTests(binary, input, signal) {
  const result = await request(binary, testSchema, testsPrompt(input), signal)
  return parseTestAdditions(result, input.testContent)
}

module.exports = { request, analyze, correct, generateTests }
