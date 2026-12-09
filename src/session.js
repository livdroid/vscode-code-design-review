// The extension host restarts on window reload. Keep reports in a local RAM-only
// process tied to the desktop application's lifetime. Only its endpoint is on disk.
const http = require('node:http')
const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { fork } = require('node:child_process')

async function serve(file, parentPid) {
  const values = new Map()
  const token = randomUUID()
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.headers.authorization !== token) {
      res.writeHead(403).end()
      return
    }
    try {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const [op, namespace, key, value] = JSON.parse(Buffer.concat(chunks).toString())
      if (!values.has(namespace)) values.set(namespace, new Map())
      const entries = values.get(namespace)
      if (op === 'set') entries.set(key, value)
      const result = op === 'get' ? entries.get(key) : op === 'keys' ? [...entries.keys()] : null
      res.end(JSON.stringify(result ?? null))
    } catch { res.writeHead(400).end() }
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const tmp = file + '.' + token
  try {
    await fs.writeFile(tmp, JSON.stringify({ port: server.address().port, token }), { mode: 0o600, flag: 'wx' })
    await fs.link(tmp, file)
  } catch (error) {
    server.close()
    if (error.code !== 'EEXIST') throw error
    return
  } finally { await fs.rm(tmp, { force: true }) }
  const timer = setInterval(async () => {
    try { process.kill(parentPid, 0) } catch (error) {
      if (error.code !== 'ESRCH') return
      clearInterval(timer)
      values.clear()
      server.close()
      await fs.rm(file, { force: true })
      process.exit(0)
    }
  }, 1000)
}

function sessionCache(context) {
  const pid = Number(process.env.VSCODE_PID) || process.ppid
  // The main log session directory is shared by the windows of one VS Code launch.
  const log = context.logUri.fsPath.split(path.sep)
  const window = log.findLastIndex(part => /^window\d+$/.test(part))
  const session = window >= 0 ? log.slice(0, window).join(path.sep) : String(pid)
  const storage = path.join(path.dirname(context.globalStorageUri.fsPath), 'solid-local.review-session')
  const namespace = path.basename(context.globalStorageUri.fsPath)
  const id = createHash('sha256').update([session, pid].join('\0')).digest('hex')
  const file = path.join(storage, 'session-' + id + '.json')
  let pending
  async function connect() {
    await fs.mkdir(storage, { recursive: true, mode: 0o700 })
    try { return JSON.parse(await fs.readFile(file, 'utf8')) } catch (e) { if (e.code !== 'ENOENT') throw e }
    const child = fork(__filename, [file, String(pid)], {
      detached: true, execArgv: [], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'ignore', 'ignore', 'ipc']
    })
    await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('exit', () => reject(new Error('Mémoire de session indisponible.')))
      child.once('message', msg => msg === 'ready' ? resolve() : reject(new Error(String(msg))))
    })
    child.disconnect()
    child.unref()
    return JSON.parse(await fs.readFile(file, 'utf8'))
  }
  return async (op, key, value) => {
    pending ??= connect().catch(error => { pending = undefined; throw error })
    const { port, token } = await pending
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, method: 'POST', headers: { authorization: token } }, res => {
        let reply = ''
        res.setEncoding('utf8').on('data', chunk => { reply += chunk })
        res.on('error', reject)
        res.on('end', () => {
          try {
            if (res.statusCode !== 200) throw new Error('Lecture de la mémoire de session impossible.')
            resolve(JSON.parse(reply))
          } catch (error) { reject(error) }
        })
      })
      req.on('error', reject)
      req.end(JSON.stringify([op, namespace, key, value]))
    })
  }
}

if (require.main === module) {
  serve(process.argv[2], Number(process.argv[3])).then(() => process.send('ready'), e => process.send(e.message))
}
module.exports = { sessionCache }
