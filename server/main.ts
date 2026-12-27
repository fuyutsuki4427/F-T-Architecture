import { parameterRequest } from './parameters.ts'
import { createServer } from 'node:http'
import { readFileSync, mkdirSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { Store } from './store.ts'
const root = fileURLToPath(new URL('../', import.meta.url))
const env = process.env,
  demo = !process.argv.includes('--clean')
const dir = resolve(env.TA_DATA || resolve(root, 'data'), demo ? 'sandbox' : 'production')
mkdirSync(dir, { recursive: true })
const port = Number(env.TA_PORT || (demo ? 17840 : 17841))
const proxy = env.TA_ORIGIN
if (
  proxy &&
  (!proxy.startsWith('https://') ||
    new URL(proxy).origin !== proxy ||
    !env.TA_PROXY_KEY ||
    env.TA_PROXY_KEY.length < 32)
)
  throw Error('请配置内网 HTTPS 来源及独立代理密钥')
const local = 'http://127.0.0.1:' + port
const origin = proxy || local
const db = new Store(resolve(dir, 'architecture.sqlite'), demo)
const server = createServer(async (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  )
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  function reply(code: number, data: unknown) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(data))
  }
  if (
    (proxy ? req.headers['x-ta-key'] !== env.TA_PROXY_KEY : req.headers.host !== new URL(local).host) ||
    (req.headers.origin && req.headers.origin !== origin)
  )
    return reply(403, '来源不符')
  try {
    const path = new URL(req.url || '/', local).pathname
    if (req.method === 'GET') {
      if (path === '/api/state') return reply(200, db.state())
      if (/^\/api\/history\/[A-Za-z0-9_.-]+$/.test(path))
        return reply(200, db.history(path.split('/').pop()!))
      const file = path === '/' ? 'index.html' : path.slice(1)
      if (file !== 'index.html' && !/^assets\/[\w.-]+\.(js|css|glb)$/.test(file))
        return reply(404, '无此资源')
      const data = readFileSync(resolve(root, 'web', file))
      res.writeHead(200, {
        'Content-Type':
          (
            {
              '.html': 'text/html',
              '.css': 'text/css',
              '.glb': 'model/gltf-binary',
              '.js': 'text/javascript',
            } as Record<string, string>
          )[extname(file)] + '; charset=utf-8',
      })
      res.end(data)
    } else if (req.method === 'POST' && path.startsWith('/api/parameters/')) {
      const op = path.slice('/api/parameters/'.length)
      if (
        req.headers.origin !== origin ||
        req.headers['content-type'] !==
          (op === 'read' ? 'application/octet-stream' : 'application/json')
      )
        return reply(403, '请求来源或格式不符')
      const chunks: Buffer[] = []
      let length = 0
      for await (const chunk of req) {
        length += chunk.length
        if (length > (op === 'read' ? 32 : 64) * 1024 * 1024)
          return reply(413, '文件或批次太大，请分批导入')
        chunks.push(chunk)
      }
      const bytes = Buffer.concat(chunks)
      const result = parameterRequest(db, op, op === 'read' ? bytes : JSON.parse(bytes.toString()))
      if (Buffer.isBuffer(result)) {
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        })
        res.end(result)
      } else reply(200, result)
    } else if (req.method === 'POST' && path === '/api/change') {
      if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')
        return reply(403, '请求来源或格式不符')
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 150000) return reply(413, '清单过大')
      }
      const { action, payload, rev } = JSON.parse(body)
      db.change(action, payload, rev)
      reply(200, db.state())
    } else reply(404, '无此操作')
  } catch (e) {
    reply(
      400,
      e instanceof Error && !/SQLITE|[A-Z]:\\|ENOENT/.test(e.message)
        ? e.message
        : '操作失败，请核对输入或本机数据目录',
    )
  }
})
function openBrowser() {
  if (process.argv.includes('--open') && !proxy && process.platform === 'win32')
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', local], { windowsHide: true })
}
server.on('error', async (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE' && !proxy && process.argv.includes('--open')) {
    try {
      const r = await fetch(local + '/api/state', {
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
      })
      if (((await r.json()) as { demo: boolean }).demo === demo) {
        openBrowser()
        return
      }
    } catch {}
  }
  console.error(e.message)
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () => {
  console.log(
    'T-Architecture | ' +
      (demo ? '模拟库' : '正式库') +
      ' | ' +
      origin +
      '\n' +
      dir +
      '\nCtrl+C 停止服务',
  )
  openBrowser()
})
