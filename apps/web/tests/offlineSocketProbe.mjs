// Temporary probe: when does Chromium report a closed WebSocket while the context is offline?
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { chromium } from '@playwright/test'

const server = createServer((_request, response) => {
  response.setHeader('content-type', 'text/html')
  response.end('<!doctype html><title>probe</title>')
})
server.on('upgrade', (request, socket) => {
  const accept = createHash('sha1')
    .update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64')
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`
  )
  socket.on('error', () => undefined)
  socket.on('data', (data) => {
    // A close frame is answered with an empty close frame; data frames are ignored.
    if ((data[0] & 0x0f) === 8) socket.end(Buffer.from([0x88, 0x00]))
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const { port } = server.address()

const browser = await chromium.launch({ headless: true })
console.log('PROBE chromium', browser.version())
for (const order of ['offline,close', 'offline,send,close', 'close,offline', 'send,close,offline'])
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.goto(`http://127.0.0.1:${port}/`)
    let closedAt = null
    page.on('websocket', (socket) => socket.on('close', () => (closedAt = performance.now())))
    await page.evaluate(
      `new Promise((resolve) => { window.probe = new WebSocket('ws://127.0.0.1:${port}/'); probe.onopen = resolve; probe.onclose = (event) => { window.closedCode = event.code } })`
    )
    const startedAt = performance.now()
    for (const step of order.split(',')) {
      if (step === 'offline') await context.setOffline(true)
      if (step === 'send') await page.evaluate("probe.send('frame')")
      if (step === 'close') await page.evaluate("probe.close(1000, 'probe')")
    }
    const deadline = startedAt + 20_000
    while (closedAt === null && performance.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 20))
    const pageState = await page.evaluate('[probe.readyState, window.closedCode ?? null]')
    await context.setOffline(false)
    await new Promise((resolve) => setTimeout(resolve, 500))
    console.log(
      'PROBE',
      order,
      closedAt === null
        ? 'NOT CLOSED in 20 s'
        : `closed after ${Math.round(closedAt - startedAt)} ms`,
      JSON.stringify(pageState),
      'after online:',
      JSON.stringify(await page.evaluate('[probe.readyState, window.closedCode ?? null]'))
    )
    await context.close()
  }
await browser.close()
server.close()
