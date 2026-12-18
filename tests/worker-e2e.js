import http from 'node:http'
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const PUBLIC_DIR = path.resolve(import.meta.dirname, '../public')
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0]
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
  const filePath = path.resolve(PUBLIC_DIR, rel)
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end('Forbidden')
    return
  }
  try {
    const body = await fs.readFile(filePath)
    const ext = path.extname(filePath)
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    })
    res.end(body)
  } catch {
    res.writeHead(404).end('Not Found')
  }
})

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const { port } = server.address()
const url = `http://127.0.0.1:${port}`

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined
const browser = await chromium.launch({ executablePath })
const errors = []

async function attachErrorListeners(page) {
  page.on('pageerror', err => errors.push('pageerror: ' + err.message))
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push('console.error: ' + msg.text())
  })
  page.on('response', r => {
    if (!r.ok() && r.status() !== 304) errors.push('http: ' + r.url() + ' ' + r.status())
  })
}

async function waitReady(page) {
  await page.waitForFunction(() => document.querySelector('#playfield')?.width === 1920)
  await page.evaluate(async () => {
    window.__diag = (await import(new URL('main.js', document.baseURI))).diagnostics
  })
}

async function placeStone(page, point) {
  await page.evaluate(p => {
    const cell = document.querySelector(`[data-point="${p}"]`)
    cell.focus()
  }, point)
  await page.keyboard.press('Enter')
}

try {
  // 1. CSP compliance + real module Web Worker in CPU & Demo modes + thinking badge screenshot
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    page.setDefaultTimeout(8000)
    await attachErrorListeners(page)
    let workerScriptLoaded = false
    page.on('response', r => {
      if (r.url().endsWith('/ai-worker.js') && r.ok()) workerScriptLoaded = true
    })

    await page.goto(url)
    await waitReady(page)
    assert.equal(await page.locator('#move').textContent(), '0')

    // Place Black stone at G7 (84) -> triggers White AI turn via Web Worker
    await placeStone(page, 84)
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 1)

    // Immediately verify thinking state on #white while adaptive pacing holds before commit
    const thinkingState = await page.evaluate(() => ({
      diag: window.__diag(),
      whiteThinking: document.querySelector('#white').classList.contains('thinking'),
      whiteBusy: document.querySelector('#white').getAttribute('aria-busy'),
      whiteSr: document.querySelector('#white .turn-state').textContent,
      blackBusy: document.querySelector('#black').getAttribute('aria-busy'),
    }))
    assert.equal(thinkingState.diag.aiWorker, true, 'Web Worker should be initialized')
    assert.equal(thinkingState.diag.aiThinking, 2, 'White AI should be thinking')
    assert.equal(thinkingState.whiteThinking, true)
    assert.equal(thinkingState.whiteBusy, 'true')
    assert.equal(thinkingState.whiteSr, '当前落子，思考中')
    assert.equal(thinkingState.blackBusy, null)

    await page.screenshot({ path: '/tmp/ai-worker-thinking.png' })

    // Wait for White to commit move 2
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 2)
    assert.equal(workerScriptLoaded, true, 'ai-worker.js should be fetched as a same-origin module')

    const afterReply = await page.evaluate(() => ({
      diag: window.__diag(),
      whiteThinking: document.querySelector('#white').classList.contains('thinking'),
      whiteBusy: document.querySelector('#white').getAttribute('aria-busy'),
      blackActive: document.querySelector('#black').classList.contains('active'),
      blackBusy: document.querySelector('#black').getAttribute('aria-busy'),
      blackSr: document.querySelector('#black .turn-state').textContent,
    }))
    assert.equal(afterReply.diag.aiThinking, 0)
    assert.equal(afterReply.whiteThinking, false)
    assert.equal(afterReply.whiteBusy, null)
    assert.equal(afterReply.blackActive, true)
    assert.equal(afterReply.blackBusy, null)
    assert.equal(afterReply.blackSr, '当前落子')

    // Demo mode runs via worker and pauses cleanly
    await page.locator('#demo').click()
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 84)
    const demoThinking = await page.evaluate(() => ({
      blackThinking: document.querySelector('#black').classList.contains('thinking'),
      blackBusy: document.querySelector('#black').getAttribute('aria-busy'),
    }))
    assert.equal(demoThinking.blackThinking, true)
    assert.equal(demoThinking.blackBusy, 'true')
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 85)
    await page.locator('#demo').click()
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 2)
    await page.close()
  }

  // 2. Artificial 500ms worker delay: undo, reset, toggleDemo, and openPanel cancel cleanly with zero stale moves
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    page.setDefaultTimeout(8000)
    await attachErrorListeners(page)
    await page.addInitScript(() => {
      const NativeWorker = window.Worker
      window.__workerCancelCount = 0
      window.__workerDelayedReplies = 0
      window.Worker = class DelayedWorker {
        constructor(scriptUrl, opts) {
          this._w = new NativeWorker(scriptUrl, opts)
          this._onmessage = null
          this._w.onmessage = ev => {
            window.__workerDelayedReplies++
            setTimeout(() => {
              if (this._onmessage) this._onmessage(ev)
            }, 500)
          }
        }
        set onmessage(fn) { this._onmessage = fn }
        get onmessage() { return this._onmessage }
        set onerror(fn) { this._w.onerror = fn }
        get onerror() { return this._w.onerror }
        postMessage(msg, transfer) {
          if (msg && msg.type === 'cancel') window.__workerCancelCount++
          this._w.postMessage(msg, transfer)
        }
        terminate() { this._w.terminate() }
      }
    })

    await page.goto(url)
    await waitReady(page)

    // 2a. Interrupt with undo during 500ms delayed reply
    await placeStone(page, 84)
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 1)
    await page.waitForTimeout(100)
    await page.locator('#undo').click()
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 0)
    await page.waitForTimeout(700)
    assert.equal(await page.locator('#move').textContent(), '0', 'stale worker move must not apply after undo')
    assert.equal(await page.evaluate(() => document.querySelector('#white').getAttribute('aria-busy')), null)

    // 2b. Interrupt with openPanel (#menu) during 500ms delayed reply
    await placeStone(page, 84)
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 1)
    await page.waitForTimeout(100)
    await page.locator('#menu').click()
    await page.waitForFunction(() => document.querySelector('#panel').open)
    await page.waitForTimeout(700)
    assert.equal(await page.locator('#move').textContent(), '1', 'stale worker move must not apply while panel is open')
    assert.equal(await page.evaluate(() => document.querySelector('#white').getAttribute('aria-busy')), null)
    // Close panel -> AI resumes and completes move 2
    await page.locator('#close').click()
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 2)

    // 2c. Interrupt with toggleDemo during 500ms delayed reply
    await placeStone(page, 40)
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 3)
    await page.waitForTimeout(100)
    await page.locator('#demo').click()
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 84)
    await page.waitForTimeout(700)
    // Demo mode pacing is 1540ms, so at ~700ms move should still be 84 (not corrupted by stale move 4!)
    assert.equal(await page.locator('#move').textContent(), '84', 'stale CPU move must not corrupt demo mode')
    // Exit demo back to move 3
    await page.locator('#demo').click()
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 3)

    // 2d. Interrupt with reset (new game -> 本地双人) during 500ms delayed reply
    await page.locator('#modes').click()
    await page.locator('#panel button').filter({ hasText: '本地双人' }).first().click()
    await page.locator('#panel button').filter({ hasText: '开始新局' }).first().click()
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 0)
    await page.waitForTimeout(700)
    assert.equal(await page.locator('#move').textContent(), '0', 'stale worker move must not apply after reset')

    const cancelCount = await page.evaluate(() => window.__workerCancelCount)
    assert.ok(cancelCount >= 4, `expected >= 4 worker cancel messages, got ${cancelCount}`)
    await page.close()
  }

  // 3. Synchronous fallback when Worker is unavailable
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    page.setDefaultTimeout(8000)
    await attachErrorListeners(page)
    await page.addInitScript(() => {
      Object.defineProperty(window, 'Worker', { value: undefined, configurable: true })
    })
    await page.goto(url)
    await waitReady(page)

    await placeStone(page, 84)
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 1)
    assert.equal(await page.evaluate(() => window.__diag().aiWorker), false)
    await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 2)
    await page.close()
  }

  assert.deepEqual(errors, [], `Unexpected browser/CSP errors: ${errors.join('\n')}`)
  console.log('Worker E2E tests passed: CSP compliance, module worker in CPU/demo, thinking badge, 500ms-delay cancellation (undo/openPanel/toggleDemo/reset), and sync fallback')
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
  server.close()
}
