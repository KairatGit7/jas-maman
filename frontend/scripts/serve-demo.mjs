import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const site = resolve(dirname(fileURLToPath(import.meta.url)), '../site')
const host = '127.0.0.1'
const port = 4173
const origin = `http://${host}:${port}`
const pages = new Set(['/', '/dashboard', '/register'])
const types = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.svg', 'image/svg+xml'], ['.woff2', 'font/woff2'], ['.woff', 'font/woff'], ['.pdf', 'application/pdf'],
])

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; style-src-attr 'unsafe-inline'")
  if (request.headers.host !== `${host}:${port}` || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(403).end()
    return
  }
  try {
    const pathname = decodeURIComponent(new URL(request.url, origin).pathname)
    const isPage = pages.has(pathname) || pathname === '/admin' || pathname.startsWith('/admin/')
    const relative = isPage ? 'index.html' : pathname.slice(1)
    const file = resolve(site, relative)
    const type = types.get(extname(file))
    if (!file.startsWith(site + sep) || !type || (relative !== 'index.html' && relative !== 'favicon.svg' && !relative.startsWith('assets/'))) {
      response.writeHead(404).end()
      return
    }
    const info = await stat(file)
    if (!info.isFile()) { response.writeHead(404).end(); return }
    response.writeHead(200, { 'Content-Type': type, 'Content-Length': info.size, 'Cache-Control': 'no-store' })
    if (request.method === 'HEAD') { response.end(); return }
    const stream = createReadStream(file)
    stream.on('error', () => response.destroy())
    stream.pipe(response)
  } catch {
    response.writeHead(404).end()
  }
})
server.on('error', error => {
  console.error(`Jas Maman could not start on ${origin}. ${error.message}`)
  process.exitCode = 1
})
server.listen(port, host, () => {
  console.log(`Jas Maman demo: ${origin}. Keep this window open.`)
  const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', origin], { windowsHide: true, stdio: 'ignore' })
  browser.on('error', () => console.error(`Open ${origin} in your browser.`))
})
