import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { start } from '../public/go.js'

const url = process.env.URL || 'http://127.0.0.1:8093'
const args = process.env.TEST_HOST_IP
  ? ['--host-resolver-rules=MAP ' + new URL(url).hostname + ' ' + process.env.TEST_HOST_IP]
  : []
const defaultExec = chromium.executablePath()
const executablePath = process.env.CHROME_PATH || (existsSync(defaultExec) ? undefined : '/usr/bin/google-chrome')
const browser = await chromium.launch({ args, executablePath })

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(8000)

  await page.addInitScript(() => {
    window.__rafCount = 0
    const orig = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = cb => {
      window.__rafCount++
      return orig(cb)
    }
    window.__resetRaf = () => { window.__rafCount = 0 }
    // Observe a browser frame without counting the observer as app work.
    window.__nextFrame = () => new Promise(resolve => orig(resolve))
  })

  // Start in local mode with tier: 0 to verify idle sleep right after startup.
  await page.goto(url)
  await page.evaluate(s => {
    localStorage.setItem('neo-zen-settings-v1', JSON.stringify({ tier: 0, volume: 0, flat: false, mute: true, field: false, quality: 'high' }))
    localStorage.setItem('neo-zen-local-v1', JSON.stringify({ history: [s], dead: [], mode: 'local' }))
  }, start())
  await page.reload()
  await page.waitForFunction(() => document.querySelector('#playfield').width === 1920)
  // Wait for deferred Mist init & initial paint to settle.
  await page.waitForTimeout(500)

  const measureRaf = async (ms = 1100) => {
    await page.evaluate(() => window.__resetRaf())
    await page.waitForTimeout(ms)
    return page.evaluate(() => window.__rafCount)
  }

  // 1. Idle at tier: 0 -> 0 rAF callbacks per second.
  const idleTier0 = await measureRaf(1100)
  assert.equal(idleTier0, 0, `Expected 0 idle rAF callbacks at tier 0, got ${idleTier0}`)
  await page.screenshot({ path: '/tmp/idle-raf-tier0.png' })

  const pointCoords = i => page.evaluate(async idx => {
    const { positions } = await import(new URL('scene.js', document.baseURI))
    const el = document.querySelector('#playfield')
    const r = el.getBoundingClientRect()
    const { x, y } = positions[idx]
    return [r.left + x * r.width / 1280, r.top + y * r.height / 720]
  }, i)

  const hasFxPixels = () => page.locator('#playfield').evaluate(el => {
    const d = el.getContext('2d').getImageData(0, 0, el.width, el.height).data
    for (let i = 3; i < d.length; i += 4) if (d[i]) return true
    return false
  })

  // 2. Hover repaints immediately at tier: 0, then sleeps again (0 idle rAF while hovering).
  const [hx, hy] = await pointCoords(84)
  await page.mouse.move(hx, hy)
  await page.waitForFunction(() => document.querySelector('#playfield').style.opacity === '1')
  assert.equal(await hasFxPixels(), true, 'Hover preview should paint immediately at tier 0')
  await page.waitForTimeout(200)
  const idleWhileHovering = await measureRaf(1100)
  assert.equal(idleWhileHovering, 0, `Expected 0 idle rAF callbacks while hovering at tier 0, got ${idleWhileHovering}`)

  // 3. Stone placement repaints immediately at tier: 0, then sleeps again.
  await page.mouse.click(hx, hy)
  await page.waitForFunction(() => Number(document.querySelector('#move').textContent) === 1)
  await page.waitForTimeout(200)
  const idleAfterMove = await measureRaf(1100)
  assert.equal(idleAfterMove, 0, `Expected 0 idle rAF callbacks after stone placement at tier 0, got ${idleAfterMove}`)

  // 4. Keyboard focus ring (setBoardFocus) repaints immediately and sleeps again.
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(150)
  assert.equal(await hasFxPixels(), true, 'Keyboard focus reticle should paint immediately at tier 0')
  await page.screenshot({ path: '/tmp/idle-raf-hover-focus.png' })
  const idleAfterFocus = await measureRaf(1100)
  assert.equal(idleAfterFocus, 0, `Expected 0 idle rAF callbacks after focus ring at tier 0, got ${idleAfterFocus}`)

  // 5. Camera toggle (2D/3D) updates view immediately at tier: 0 and returns to sleep.
  await page.locator('#camera').click()
  await page.waitForFunction(() => document.querySelector('#room').classList.contains('flat'))
  await page.waitForTimeout(200)
  const idleAfterFlat = await measureRaf(1100)
  assert.equal(idleAfterFlat, 0, `Expected 0 idle rAF callbacks after 2D switch at tier 0, got ${idleAfterFlat}`)
  await page.locator('#camera').click()
  await page.waitForFunction(() => !document.querySelector('#room').classList.contains('flat'))
  await page.waitForTimeout(200)

  // 6. Window resize triggers repaint and returns to sleep.
  await page.setViewportSize({ width: 1100, height: 680 })
  await page.waitForTimeout(200)
  const idleAfterResize = await measureRaf(1100)
  assert.equal(idleAfterResize, 0, `Expected 0 idle rAF callbacks after resize at tier 0, got ${idleAfterResize}`)
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.waitForTimeout(200)

  // 7. Quality change repaints and returns to sleep at tier: 0.
  await page.locator('#quality').click()
  await page.waitForTimeout(200)
  const idleAfterQuality = await measureRaf(1100)
  assert.equal(idleAfterQuality, 0, `Expected 0 idle rAF callbacks after quality change at tier 0, got ${idleAfterQuality}`)

  // 8. Tier change to 2 wakes continuous ambient loop.
  await page.locator('#mix').click()
  await page.locator('#content').getByRole('button', { name: '中', exact: true }).click()
  await page.locator('#close').click()
  await page.waitForTimeout(200)
  const activeTier2 = await measureRaf(600)
  assert.ok(activeTier2 >= 10, `Expected active rAF loop at tier 2, got ${activeTier2} callbacks in 600ms`)
  await page.screenshot({ path: '/tmp/idle-raf-tier2.png' })

  // 9. Reduced motion at tier 2 stops continuous rAF loop (0 idle rAF/sec).
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForTimeout(300)
  const idleReducedMotion = await measureRaf(1100)
  assert.equal(idleReducedMotion, 0, `Expected 0 idle rAF callbacks under prefers-reduced-motion, got ${idleReducedMotion}`)

  // Re-enabling motion wakes ambient loop again.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.waitForTimeout(200)
  const resumedTier2 = await measureRaf(600)
  assert.ok(resumedTier2 >= 10, `Expected rAF loop to resume when reduced motion is cleared, got ${resumedTier2}`)

  // Camera movement marks the scene dirty during its own frame.
  const cameraRequests = await page.evaluate(async () => {
    document.querySelector('#camera').click()
    const counts = []
    for (let i = 0; i < 5; i++) {
      window.__resetRaf()
      await window.__nextFrame()
      counts.push(window.__rafCount)
    }
    return counts
  })
  assert.deepEqual(cameraRequests, [1, 1, 1, 1, 1], 'Camera motion must schedule only one frame at a time')

  // 10. Static ko seal at tier: 0 should not keep rAF spinning.
  const koState = start()
  for (const i of [1, 13, 27]) koState.board[i] = 1
  for (const i of [14, 2, 16, 28]) koState.board[i] = 2
  koState.turn = 1
  await page.evaluate(s => {
    localStorage.setItem('neo-zen-settings-v1', JSON.stringify({ tier: 0, volume: 0, flat: false, mute: true, field: false, quality: 'high' }))
    localStorage.setItem('neo-zen-local-v1', JSON.stringify({ history: [s], dead: [], mode: 'local' }))
  }, koState)
  await page.reload()
  await page.waitForFunction(() => document.querySelector('#playfield').width === 1920)
  await page.waitForTimeout(400)
  const [kx, ky] = await pointCoords(15)
  await page.mouse.click(kx, ky)
  await page.waitForFunction(() => document.querySelector('#ritual').dataset.ko === '14')
  await page.waitForTimeout(200)
  const idleKoTier0 = await measureRaf(1100)
  assert.equal(idleKoTier0, 0, `Expected 0 idle rAF callbacks with static ko seal at tier 0, got ${idleKoTier0}`)

  assert.deepEqual(errors, [], `Unexpected page errors: ${errors.join('; ')}`)
  console.log('Demand-driven rAF regression check passed:', {
    idleTier0,
    idleWhileHovering,
    idleAfterMove,
    idleAfterFocus,
    idleAfterFlat,
    idleAfterResize,
    idleAfterQuality,
    activeTier2,
    idleReducedMotion,
    resumedTier2,
    cameraRequests,
    idleKoTier0,
  })
} finally {
  await browser.close()
}
