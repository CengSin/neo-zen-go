import test from 'node:test'
import assert from 'node:assert/strict'
import { start, BLACK, WHITE } from '../public/go.js'
import { evaluate } from '../public/advisor.js'
import { camera, side, overhead } from '../public/camera.js'
import { Mist, encodeTerritory, cameraParams } from '../public/mist.js'

test('encodeTerritory maps Black/White corners to opposite balance ends and isolates contestation to disputed fronts', () => {
  const neutral = encodeTerritory(null)
  assert.equal(neutral.length, 169 * 4)
  assert.equal(neutral[0], 128)
  assert.equal(neutral[1], 0)
  assert.equal(neutral[3], 255)

  // Isolated opposite corners: Black top-left, White bottom-right.
  const corners = start()
  for (const p of [14, 15, 27, 28]) corners.board[p] = BLACK
  for (const p of [140, 141, 153, 154]) corners.board[p] = WHITE
  const cornerTex = encodeTerritory(evaluate(corners).field)
  // Top-left Black stronghold -> high R (>200), zero contestation
  assert.ok(cornerTex[14 * 4] > 200, `Expected strong Black R at p=14, got ${cornerTex[14 * 4]}`)
  assert.equal(cornerTex[14 * 4 + 1], 0, 'Isolated Black stronghold should have 0 contestation')
  // Bottom-right White stronghold -> low R (<55), zero contestation
  assert.ok(cornerTex[154 * 4] < 55, `Expected strong White R at p=154, got ${cornerTex[154 * 4]}`)
  assert.equal(cornerTex[154 * 4 + 1], 0, 'Isolated White stronghold should have 0 contestation')

  // Adjacent opposing groups in the center produce a contestation seam along their boundary.
  const fight = start()
  for (const p of [69, 82, 95]) fight.board[p] = BLACK // col 4, rows 5-7
  for (const p of [71, 84, 97]) fight.board[p] = WHITE // col 6, rows 5-7
  const fightTex = encodeTerritory(evaluate(fight).field)
  const boundaryContest = fightTex[83 * 4 + 1] // col 5, row 6 (between Black and White)
  const farCornerContest = fightTex[0 * 4 + 1]
  assert.ok(boundaryContest > 80, `Expected high contestation along opposing front, got ${boundaryContest}`)
  assert.ok(boundaryContest > farCornerContest * 3 + 40, 'Contestation should concentrate on the disputed front')
})

test('cameraParams inverse projection matches camera.js project() across 3D, mid-orbit, and 2D views', () => {
  for (const view of [side, camera(0.5), overhead]) {
    const cam = cameraParams(view, view.t)
    const fallbackCam = cameraParams(null, view.t)
    assert.ok(Math.abs(cam.cy - fallbackCam.cy) < 1e-6)
    assert.ok(Math.abs(cam.scaleSin - fallbackCam.scaleSin) < 1e-6)
    assert.ok(Math.abs(cam.invDistCos2 - fallbackCam.invDistCos2) < 1e-6)
    assert.ok(Math.abs(cam.scaleStep - fallbackCam.scaleStep) < 1e-6)

    for (const p of [0, 12, 84, 156, 168]) {
      const col = p % 13, row = Math.floor(p / 13)
      const pt = view.grid[p]
      const cdy = pt.y - cam.cy
      const depthZ = cdy / (cam.scaleSin + cdy * cam.invDistCos2)
      const rowF = depthZ / 45 + 6
      const colF = (pt.x - 640) * (1 - cam.invDistCos2 * depthZ) / cam.scaleStep + 6
      assert.ok(Math.abs(colF - col) < 1e-4, `col mismatch at t=${view.t}, p=${p}: ${colF} vs ${col}`)
      assert.ok(Math.abs(rowF - row) < 1e-4, `row mismatch at t=${view.t}, p=${p}: ${rowF} vs ${row}`)
    }
  }
})

function makeStubEnv({ withWebGL = true } = {}) {
  const drawImageCalls = []
  const glCalls = { back: [], vapor: [] }
  const listeners = { back: new Map(), vapor: new Map() }
  const elements = {}

  function make2DCtx(canvas) {
    return {
      canvas,
      clearRect() {},
      drawImage(...args) { drawImageCalls.push(args) },
      createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } },
      putImageData(img) { canvas._lastImage = img },
    }
  }

  function makeGLCtx(id) {
    let texUnit = 0
    const log = glCalls[id]
    return {
      VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
      BLEND: 5, DEPTH_TEST: 6, ARRAY_BUFFER: 7, STATIC_DRAW: 8, FLOAT: 9,
      TEXTURE0: 0, TEXTURE1: 1, TEXTURE_2D: 10, TEXTURE_WRAP_S: 11, TEXTURE_WRAP_T: 12,
      TEXTURE_MIN_FILTER: 13, TEXTURE_MAG_FILTER: 14, REPEAT: 15, CLAMP_TO_EDGE: 16,
      LINEAR: 17, UNPACK_ALIGNMENT: 18, LUMINANCE: 19, RGBA: 20, UNSIGNED_BYTE: 21,
      TRIANGLES: 22, COLOR_BUFFER_BIT: 23,
      createProgram() { return {} },
      createShader() { return {} },
      shaderSource() {},
      compileShader() {},
      getShaderParameter() { return true },
      attachShader() {},
      deleteShader() {},
      linkProgram() {},
      getProgramParameter() { return true },
      useProgram() {},
      disable() {},
      createBuffer() { return {} },
      bindBuffer() {},
      bufferData() {},
      getAttribLocation() { return 0 },
      enableVertexAttribArray() {},
      vertexAttribPointer() {},
      createTexture() { return { id: log.length } },
      activeTexture(u) { texUnit = u },
      bindTexture() {},
      texParameteri() {},
      pixelStorei() {},
      texImage2D(target, level, internal, w, h, border, format, type, data) {
        log.push({ op: 'texImage2D', texUnit, w, h, len: data?.length })
      },
      getUniformLocation(_prog, name) { return name },
      uniform1i() {},
      uniform2f() {},
      uniform4f(loc, ...vals) { log.push({ op: 'uniform4f', loc, vals }) },
      viewport() {},
      clearColor() {},
      clear() { log.push({ op: 'clear' }) },
      drawArrays() { log.push({ op: 'drawArrays' }) },
    }
  }

  function makeCanvas(id, allowWebGL = withWebGL) {
    let mode = null
    let ctx2d = null
    let ctxGL = null
    const map = listeners[id] || new Map()
    const canvas = {
      id,
      width: 432,
      height: 246,
      dataset: {},
      _lastImage: null,
      getContext(type) {
        if (type === 'webgl') {
          if (!allowWebGL || mode === '2d') return null
          mode = 'webgl'
          if (!ctxGL) ctxGL = makeGLCtx(id)
          return ctxGL
        }
        if (type === '2d') {
          if (mode === 'webgl') return null
          mode = '2d'
          if (!ctx2d) ctx2d = make2DCtx(canvas)
          return ctx2d
        }
        return null
      },
      addEventListener(type, fn) { map.set(type, fn) },
      cloneNode() { return makeCanvas(id, false) },
      replaceWith(next) { elements[id] = next },
    }
    return canvas
  }

  elements.back = makeCanvas('back')
  elements.vapor = makeCanvas('vapor')
  elements.stage = {
    getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 } },
  }

  const prev = {
    document: globalThis.document,
    innerWidth: globalThis.innerWidth,
    innerHeight: globalThis.innerHeight,
  }
  globalThis.document = {
    getElementById(id) { return elements[id] ?? null },
    createElement() { return makeCanvas('offscreen', false) },
  }
  globalThis.innerWidth = 1280
  globalThis.innerHeight = 720

  return {
    elements,
    glCalls,
    drawImageCalls,
    listeners,
    restore() {
      globalThis.document = prev.document
      globalThis.innerWidth = prev.innerWidth
      globalThis.innerHeight = prev.innerHeight
    },
  }
}

test('Mist uses direct WebGL on #back and #vapor with zero drawImage readbacks, uploads territory on base change, and handles context loss/restore', () => {
  const env = makeStubEnv({ withWebGL: true })
  try {
    let restoredCalls = 0
    const mist = new Mist({ onRestore: () => { restoredCalls++ } })
    assert.equal(env.elements.back.dataset.renderer, 'webgl')
    assert.equal(env.elements.vapor.dataset.renderer, 'webgl')

    const s = start()
    s.board[14] = BLACK
    s.board[154] = WHITE
    const base1 = evaluate(s)

    const countTerrUploads = id => env.glCalls[id].filter(c => c.op === 'texImage2D' && c.w === 13 && c.h === 13).length
    // Initial upload during initProgram
    assert.equal(countTerrUploads('back'), 1)
    assert.equal(countTerrUploads('vapor'), 1)

    // Updating with a new base uploads once to each layer
    mist.update(base1, 0, 0.7)
    assert.equal(countTerrUploads('back'), 2)
    assert.equal(countTerrUploads('vapor'), 2)

    // Updating with the same base reference does not re-upload
    mist.update(base1, 0, 0.75)
    assert.equal(countTerrUploads('back'), 2)
    assert.equal(countTerrUploads('vapor'), 2)

    // Direct WebGL render performs zero drawImage calls and passes uCamera
    mist.render(1000, 0.8, true, false, 0, 0, 0, 0, side)
    assert.equal(env.drawImageCalls.length, 0)
    assert.ok(env.glCalls.back.some(c => c.op === 'drawArrays'))
    assert.ok(env.glCalls.vapor.some(c => c.op === 'drawArrays'))
    assert.ok(env.glCalls.vapor.some(c => c.op === 'uniform4f' && c.loc === 'uCamera'))

    // Simulate webglcontextlost -> clean fallback to Canvas 2D without throwing
    let prevented = false
    env.listeners.vapor.get('webglcontextlost')({ preventDefault() { prevented = true } })
    assert.equal(prevented, true)
    assert.equal(env.elements.back.dataset.renderer, 'canvas')
    assert.equal(env.elements.vapor.dataset.renderer, 'canvas')
    assert.ok(restoredCalls >= 1)

    mist.render(1200, 0.8, true, false, 0, 0, 0, 1, overhead)
    assert.ok(env.elements.vapor._lastImage, 'Fallback render2D should paint ImageData while context is lost')

    // Simulate webglcontextrestored -> swaps direct WebGL canvases back in
    env.listeners.vapor.get('webglcontextrestored')()
    assert.equal(env.elements.back.dataset.renderer, 'webgl')
    assert.equal(env.elements.vapor.dataset.renderer, 'webgl')
    assert.equal(mist.contextLost, false)
  } finally {
    env.restore()
  }
})

test('Mist.render2D aligns mist tones with local Black/White corners and warm contestation fronts', () => {
  const env = makeStubEnv({ withWebGL: false })
  try {
    const mist = new Mist()
    assert.equal(env.elements.back.dataset.renderer, 'canvas')
    assert.equal(env.elements.vapor.dataset.renderer, 'canvas')

    // Put Black in BOTTOM-RIGHT and White in TOP-LEFT (opposite of the old fixed diagonal!)
    const s = start()
    for (const p of [140, 141, 153, 154, 127, 128]) s.board[p] = BLACK
    for (const p of [14, 15, 27, 28, 40, 41]) s.board[p] = WHITE
    const base = evaluate(s)
    mist.update(base, 0, 0.85)
    mist.render(1000, 1.0, false, false, 0, 0, 0, 1, overhead)

    const img = env.elements.back._lastImage
    const vaporImg = env.elements.vapor._lastImage
    assert.ok(img && vaporImg)

    const sampleLuma = (image, pt) => {
      const x = Math.round(pt.x / 1280 * image.width)
      const y = Math.round(pt.y / 720 * image.height)
      let sum = 0, n = 0
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const i = ((y + dy) * image.width + (x + dx)) * 4
          sum += (image.data[i] + image.data[i + 1] + image.data[i + 2]) / 3
          n++
        }
      }
      return sum / n
    }

    const whiteCornerLuma = sampleLuma(img, overhead.grid[28])
    const blackCornerLuma = sampleLuma(img, overhead.grid[140])
    assert.ok(
      whiteCornerLuma > blackCornerLuma + 60,
      `Expected White corner (${whiteCornerLuma.toFixed(1)}) much brighter than Black corner (${blackCornerLuma.toFixed(1)})`
    )

    // Verify 2D vapor stays legible without exceeding the 2D cap (<= 0.105 * 255 = 27)
    let maxAlpha = 0
    for (let i = 3; i < vaporImg.data.length; i += 4) maxAlpha = Math.max(maxAlpha, vaporImg.data[i])
    assert.ok(maxAlpha >= 14 && maxAlpha <= 28, `Expected 2D vapor max alpha in [14, 28], got ${maxAlpha}`)
  } finally {
    env.restore()
  }
})
