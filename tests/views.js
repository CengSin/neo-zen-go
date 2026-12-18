import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const url=process.env.URL||'http://127.0.0.1:8093'
const args=process.env.TEST_HOST_IP?['--host-resolver-rules=MAP '+new URL(url).hostname+' '+process.env.TEST_HOST_IP]:[]
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined
const browser=await chromium.launch({args,executablePath})
try {
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(8000)
  await page.addInitScript(()=>{
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(...args) {
      if(args[0]===this.context.destination) {
        const meter=this.context.createAnalyser()
        meter.fftSize=16384
        connect.call(this,meter)
        const data=new Float32Array(meter.fftSize)
        window.peak=()=>{meter.getFloatTimeDomainData(data);return Math.max(...data)}
      }
      return connect.apply(this,args)
    }
    window.cues=[]
    document.addEventListener('zen:cue',e=>window.cues.push(e.detail.name))
    if(!localStorage.getItem('neo-zen-settings-v1'))
      localStorage.setItem('neo-zen-settings-v1',JSON.stringify({music:true,fx:true,volume:68}))
  })
  const ready=()=>page.evaluate(async()=>{
    window.stats=(await import(new URL('main.js',document.baseURI))).diagnostics
  })
  const state=()=>page.evaluate(()=>{
    const {board,move,taken,turn}=JSON.parse(localStorage.getItem('neo-zen-local-v1')).history.at(-1)
    return {board,move,taken,turn}
  })
  async function grid() {
    return page.evaluate(async()=>{
      const {camera}=await import(new URL('camera.js',document.baseURI))
      const el=document.querySelector('#playfield'),r=el.getBoundingClientRect()
      const view=camera(window.stats().view)
      const face=document.querySelector('#base')
      const matrix=new DOMMatrix(face.style.transform)
      return view.grid.map(({worldX,worldY})=>{
        const projected=matrix.transformPoint({x:worldX,y:worldY})
        let x=640+projected.x/projected.w,y=360+projected.y/projected.w
        x=Math.round(r.left+x*r.width/1280);y=Math.round(r.top+y*r.height/720)
        return {x,y,idx:document.elementFromPoint(x,y)===el?view.hit((x-r.left)*1280/r.width,(y-r.top)*720/r.height):-1}
      })
    })
  }
  const button=id=>page.locator('#'+id).click()
  const settled=()=>page.waitForFunction(()=>window.stats().view===Number(window.stats().flat))
  const check=async()=>{
    await settled()
    const pts=await grid()
    pts.forEach(({idx},i)=>assert.equal(idx,i))
    if(await page.evaluate(()=>window.stats().flat))
      assert.ok(Math.abs((pts[12].x-pts[0].x)-(pts[156].y-pts[0].y))<=1)
  }
  const put=async p=>{
    const {x,y}=(await grid())[p]
    await page.mouse.click(x,y)
  }
  await page.goto(url);await ready()
  assert.equal(await page.evaluate(()=>window.stats().flat),false)
  await button('modes')
  await page.getByText('本地双人',{exact:false}).first().click()
  await page.evaluate(()=>{window.wood=document.querySelector('#base')})
  await button('camera')
  await page.waitForFunction(()=>window.stats().view>.15&&window.stats().view<.8)
  const midway=await page.evaluate(()=>window.stats().view)
  assert.ok(midway>0&&midway<1)
  await settled()
  assert.ok(await page.evaluate(()=>{
    const size=id=>document.querySelector(id).getBoundingClientRect().width
    return window.wood===document.querySelector('#base') && size('#slate')>size('#trim') &&
      size('#trim')>size('#base') && document.querySelector('#fascia').getBoundingClientRect().height<.1
  }))
  await page.waitForFunction(()=>window.stats().audio==='running')
  assert.equal(await page.evaluate(()=>window.peak()),0)
  await put(1)
  await page.waitForFunction(()=>window.peak()>.02)
  await page.waitForTimeout(720)
  assert.equal(await page.evaluate(()=>window.peak()),0)
  assert.deepEqual(await page.evaluate(()=>window.cues),['land'])
  await put(0)
  const before=await state()
  await button('camera')
  await settled()
  assert.deepEqual(await state(),before)
  await put(13)
  await page.waitForFunction(()=>window.cues.includes('dissolve'))
  await button('camera')
  await page.waitForFunction(()=>window.cues.includes('bowl'))
  assert.equal(await page.locator('#bTaken').textContent(),'1')
  const after=await state()
  assert.equal(after.move,3)
  assert.equal(after.board[0],0)
  assert.equal(await page.evaluate(()=>window.stats().paths),64)
  await button('influence')
  await page.reload();await ready()
  assert.deepEqual(await state(),after)
  assert.deepEqual(await page.evaluate(()=>[window.stats().flat,window.stats().field]),[true,true])
  await button('undo')
  assert.deepEqual(await state(),before)
  for(const [width,height] of [[1280,720],[390,844],[844,390],[768,975],[320,540]]) {
    await page.setViewportSize({width,height})
    await page.waitForTimeout(180)
    await check()
    await button('camera');await check()
    await button('camera')
  }
  await page.setViewportSize({width:1280,height:720})
  await settled()
  await button('camera')
  await page.waitForFunction(()=>window.stats().view<.65)
  const reversal=await page.evaluate(()=>{
    const from=stats().view
    document.querySelector('#camera').click()
    return [from,stats().view]
  })
  assert.ok(reversal[0]>0&&reversal[0]<1)
  assert.equal(reversal[0],reversal[1])
  await settled()
  await put(168)
  assert.equal((await state()).board[168],1)
  await button('pass');await button('pass')
  await page.waitForFunction(()=>window.cues.includes('scan'))
  await page.locator('#judgement').waitFor()
  await button('playback')
  await button('camera');await button('next')
  assert.equal(await page.locator('#move').textContent(),'1')
  await button('camera');await button('last')
  assert.equal(await page.locator('#move').textContent(),'5')
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.reload();await ready()
  if(await page.locator('#judgement').isVisible()) await button('playback')
  assert.ok(await page.evaluate(()=>{
    const start=stats().view
    document.querySelector('#camera').click()
    return stats().view===1-start
  }))
  assert.deepEqual(errors,[])
  console.log('2D and 3D grid hits, dry tap, idle silence, capture switch, persistence, undo, score and replay passed')
} finally {await browser.close()}
