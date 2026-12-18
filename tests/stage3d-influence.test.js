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
  let putCalls = 0
  const ctx = {
    canvas: null,
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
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
    createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } },
    putImageData() { putCalls++ },
    get _putCalls() { return putCalls },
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
    removeEventListener() {},
    cloneNode() { return makeCanvas() },
    replaceWith() {},
  }
  ctx.canvas = canvas
  return canvas
}

const roomProps = {}
const emberStyle = { opacity: 0 }
globalThis.Image = class {
  constructor() { this.complete = true; this.naturalWidth = 0 }
  addEventListener() {}
}
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} })
globalThis.requestAnimationFrame = () => 1
globalThis.cancelAnimationFrame = () => {}
globalThis.document = {
  hidden: false,
  createElement() { return makeCanvas() },
  getElementById(id) {
    if (id === 'ember') return { style: emberStyle }
    if (id === 'room') return { style: { setProperty(k, v) { roomProps[k] = v } } }
    return null
  },
  addEventListener() {},
}

const { Scene } = await import('../public/scene.js')
const { Stage3D } = await import('../public/stage3d.js')
const { Influence } = await import('../public/field.js')
const { wood } = await import('../public/camera.js')

test('Stage3D._buildInfluenceDecal configures Z=0.03 plane, material flags, renderOrder, and lazy texture uploads', () => {
  const added = []
  const fakeStage = Object.create(Stage3D.prototype)
  fakeStage.scene = { add(obj) { added.push(obj) } }
  fakeStage._buildInfluenceDecal()

  assert.equal(added.length, 1)
  const mesh = fakeStage.influenceMesh
  assert.equal(mesh.position.z, 0.03)
  assert.equal(mesh.renderOrder, 1)
  assert.equal(mesh.visible, false)
  assert.equal(mesh.geometry.parameters.width, wood * 2)
  assert.equal(mesh.geometry.parameters.height, wood * 2)

  const mat = fakeStage.influenceMat
  assert.equal(mat.transparent, true)
  assert.equal(mat.depthWrite, false)
  assert.equal(mat.polygonOffset, true)
  assert.equal(mat.toneMapped, false)

  // First upload with base1
  const base1 = { field: new Float32Array(169) }
  const texels1 = new Uint8Array(169).fill(200)
  const beforePuts = fakeStage.influenceCtx._putCalls
  assert.equal(fakeStage.setInfluence(base1, texels1, true, 0.828), true)
  assert.equal(mesh.visible, true)
  assert.ok(Math.abs(fakeStage.influenceUniforms.uOpacity.value - 0.828) < 1e-6)
  assert.equal(fakeStage.influenceCtx._putCalls, beforePuts + 1)
  assert.equal(fakeStage.influenceImage.data[0], 200)
  assert.equal(fakeStage.influenceImage.data[3], 255)

  // Calling again with same base, visibility, and opacity does not re-upload
  assert.equal(fakeStage.setInfluence(base1, texels1, true, 0.828), false)
  assert.equal(fakeStage.influenceCtx._putCalls, beforePuts + 1)

  // Changing opacity updates uniform without re-uploading texture
  assert.equal(fakeStage.setInfluence(base1, texels1, true, 0.93), true)
  assert.equal(fakeStage.influenceCtx._putCalls, beforePuts + 1)

  // Toggling off hides mesh and zeroes opacity
  assert.equal(fakeStage.setInfluence(base1, texels1, false, 0), true)
  assert.equal(mesh.visible, false)
  assert.equal(fakeStage.influenceUniforms.uOpacity.value, 0)

  // New base triggers texture upload
  const base2 = { field: new Float32Array(169) }
  const texels2 = new Uint8Array(169).fill(42)
  assert.equal(fakeStage.setInfluence(base2, texels2, true, 0.828), true)
  assert.equal(fakeStage.influenceCtx._putCalls, beforePuts + 2)
  assert.equal(fakeStage.influenceImage.data[0], 42)
})

test('Influence.render updates ember and --strain while skipping #aura draws when skipDraw is true', () => {
  const canvas = makeCanvas()
  let drawn = 0
  const origArc = canvas.getContext('2d').arc
  canvas.getContext('2d').arc = (...a) => { drawn++; return origArc(...a) }
  // Force Canvas 2D path on #aura
  const origGetContext = canvas.getContext.bind(canvas)
  canvas.getContext = kind => kind === 'webgl' ? null : origGetContext(kind)

  const aura = new Influence(canvas)
  const base = { field: new Float32Array(169).fill(1.5) }
  aura.update(base, true)
  aura.render(100, 0.8, 0.5, true, true)
  assert.equal(drawn, 0, 'skipDraw=true should not draw to #aura canvas')
  assert.ok(aura.emberOpacity > 0, 'emberOpacity should still update when skipDraw=true')
  assert.equal(roomProps['--strain'], 0.4, '--strain CSS variable should still update')

  // Fallback path (skipDraw=false) draws #aura normally
  aura.dirty = true
  aura.render(120, 0.8, 0.5, true, false)
  assert.ok(drawn > 0, 'skipDraw=false should draw to #aura canvas')
})

test('Scene forwards influence to Stage3D in WebGL2 mode and restores #aura on fallback', () => {
  const s = new Scene(makeCanvas(), makeCanvas())
  const calls = []
  let tablePositioned = 0
  let auraUploaded = 0
  const base = { field: new Float32Array(169).fill(1) }
  const texels = new Uint8Array(169).fill(190)

  s.use3D = true
  s.intensity = 0.8
  s.base = base
  s.state = { board: new Array(169).fill(0), last: -1, passes: 0, move: 0, turn: 1, removed: [] }
  s.dead = new Set()
  s.stageEl = { classList: { remove() {}, add() {} }, dataset: {} }
  s.table = { paintSurfaces() {}, position() { tablePositioned++ } }
  s.aura = {
    base,
    texels,
    visible: true,
    dirty: false,
    canvas: { style: {} },
    upload() { auraUploaded++ },
  }
  s.stage3d = {
    setQuality() {},
    syncCamera() {},
    syncBoard() {},
    render() {},
    setInfluence(...args) { calls.push(args); return true },
  }

  assert.equal(s._syncStageInfluence(), true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], base)
  assert.equal(calls[0][1], texels)
  assert.equal(calls[0][2], true)
  assert.ok(Math.abs(calls[0][3] - (0.42 + 0.8 * 0.51)) < 1e-6)

  // Entering fallback positions table/aura and re-uploads aura texels
  s.paint = () => {}
  s._enterFallback()
  assert.equal(s.use3D, false)
  assert.equal(tablePositioned, 1)
  assert.equal(auraUploaded, 1)
  assert.equal(s.aura.dirty, true)

  // Exiting fallback returns to WebGL2 and syncs Stage3D influence
  s._exitFallback()
  assert.equal(s.use3D, true)
  assert.equal(calls.length, 2)
})
