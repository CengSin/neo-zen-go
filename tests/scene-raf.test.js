import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '/vendor/three.module.js') {
      return {
        shortCircuit: true,
        url: new URL('../public/vendor/three.module.js', import.meta.url).href,
      }
    }
    return nextResolve(specifier, context)
  },
})

function makeCanvas() {
  const ctx = {
    canvas: null,
    globalAlpha: 1,
    scale() {},
    translate() {},
    setTransform() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    ellipse() {},
    arc() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    clip() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    drawImage() {},
    fillText() {},
    createRadialGradient() { return { addColorStop() {} } },
    createLinearGradient() { return { addColorStop() {} } },
  }
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    dataset: {},
    getContext() { return ctx },
    getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 } },
    addEventListener() {},
    cloneNode() { return makeCanvas() },
    replaceWith() {},
  }
  ctx.canvas = canvas
  return canvas
}

// Install minimal DOM stubs before importing scene.js (which creates module-level Image/canvas surfaces).
const docListeners = new Map()
let docHidden = false
let reducedMatches = false
let reducedListener = null

globalThis.Image = class {
  constructor() { this.complete = true; this.naturalWidth = 0 }
  addEventListener() {}
}
globalThis.matchMedia = () => ({
  get matches() { return reducedMatches },
  addEventListener(type, fn) { if (type === 'change') reducedListener = fn },
})
globalThis.document = {
  get hidden() { return docHidden },
  createElement() { return makeCanvas() },
  getElementById() { return null },
  addEventListener(type, fn) {
    if (!docListeners.has(type)) docListeners.set(type, [])
    docListeners.get(type).push(fn)
  },
}

let nextRafId = 1
const rafQueue = new Map()
globalThis.requestAnimationFrame = fn => {
  const id = nextRafId++
  rafQueue.set(id, fn)
  return id
}
globalThis.cancelAnimationFrame = id => { rafQueue.delete(id) }

const { Scene } = await import('../public/scene.js')

function flushRaf(now) {
  const entries = [...rafQueue.entries()]
  rafQueue.clear()
  for (const [, fn] of entries) fn(now)
  return entries.length
}

function makeScene() {
  rafQueue.clear()
  docHidden = false
  reducedMatches = false
  const s = new Scene(makeCanvas(), makeCanvas())
  s.target = 0
  s.phase = 0
  s.tier = 0
  s.intensity = 0
  s.state = { board: new Array(169).fill(0), last: -1, passes: 0, move: 0, turn: 1, removed: [] }
  s.aura = { dirty: false }
  s.ritual = {
    dirty: false,
    moves: [],
    counting: null,
    ko: [],
    shock: -Infinity,
    get animated() { return s.motion && s.intensity > 0 },
  }
  s._loop = now => {
    s.rafId = 0
    s.dirty = false
    if (!document.hidden && s.shouldContinue(now)) {
      s.rafId = requestAnimationFrame(s._loop)
    }
  }
  return s
}

test('dirty setter wakes loop once and does not double-schedule rAF', () => {
  const s = makeScene()
  assert.equal(s.rafId, 0)
  s.dirty = true
  assert.ok(s.rafId > 0)
  const firstId = s.rafId
  s.dirty = true
  assert.equal(s.rafId, firstId)
  assert.equal(rafQueue.size, 1)

  // Flushing executes one frame and stops because tier === 0 and dirty clears.
  flushRaf(1000)
  assert.equal(s.rafId, 0)
  assert.equal(rafQueue.size, 0)
})

test('shouldContinue returns false before state is assigned even when dirty', () => {
  const s = makeScene()
  s.state = undefined
  s._dirty = true
  assert.equal(s.shouldContinue(1000), false)
})

test('shouldContinue excludes static hover and gates ambient effects', () => {
  const s = makeScene()
  s.hover = 84
  assert.equal(s.shouldContinue(1000), false)

  // Tier > 0 with motion enabled keeps ambient effects active.
  s.intensity = 0.8
  assert.equal(s.shouldContinue(1000), true)

  // Reduced motion stops ambient effects.
  reducedMatches = true
  assert.equal(s.shouldContinue(1000), false)
  reducedMatches = false

  // Full cover or 2 passes stops ambient effects.
  s.cover = 1
  assert.equal(s.shouldContinue(1000), false)
  s.cover = 0
  s.state.passes = 2
  assert.equal(s.shouldContinue(1000), false)
})

test('shouldContinue gates ko seals and shock decay by ritual.animated', () => {
  const s = makeScene()
  s.ritual.ko = [14]
  // tier === 0 -> animated is false -> ko seal is static -> should not spin
  assert.equal(s.shouldContinue(1000), false)

  // Shock decay at tier === 0 -> animated is false -> should not spin
  s.ritual.ko = []
  s.ritual.shock = 900
  assert.equal(s.shouldContinue(1000), false)

  // With animated true (even if cover === 1 so ambient branch is false):
  s.intensity = 0.8
  s.cover = 1
  s.ritual.shock = -Infinity
  s.ritual.ko = [14]
  assert.equal(s.shouldContinue(1000), true)

  s.ritual.ko = []
  s.ritual.shock = 1000
  assert.equal(s.shouldContinue(2500), true)
  assert.equal(s.shouldContinue(3000), false)
})

test('shouldContinue stays active for camera orbit, impact, ritual moves, and counting', () => {
  const s = makeScene()
  s.target = 1
  assert.equal(s.shouldContinue(1000), true)
  s.target = 0

  s.impact = 1000
  assert.equal(s.shouldContinue(1000), true)
  s.impact = null

  s.ritual.moves = [{}]
  assert.equal(s.shouldContinue(1000), true)
  s.ritual.moves = []

  s.ritual.counting = {}
  assert.equal(s.shouldContinue(1000), true)
  s.ritual.counting = null

  assert.equal(s.shouldContinue(1000), false)
})

test('wake respects document.hidden and _enterFallback/_exitFallback mark dirty', () => {
  const s = makeScene()
  docHidden = true
  s.dirty = true
  assert.equal(s.rafId, 0)
  assert.equal(rafQueue.size, 0)

  docHidden = false
  s.wake()
  assert.ok(s.rafId > 0)
  flushRaf(1000)
  assert.equal(s.rafId, 0)

  s.paint = () => {}
  s._enterFallback()
  assert.equal(s.dirty, true)
  assert.ok(s.rafId > 0)
  flushRaf(1100)
  assert.equal(s.rafId, 0)

  s.stage3d = { setQuality() {}, syncCamera() {}, render() {} }
  s._exitFallback()
  assert.equal(s.dirty, true)
  assert.ok(s.rafId > 0)
})
