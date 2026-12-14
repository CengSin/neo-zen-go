import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {start} from '../public/go.js'
const url=process.env.URL||'http://127.0.0.1:8093'
const args=process.env.TEST_HOST_IP?['--host-resolver-rules=MAP '+new URL(url).hostname+' '+process.env.TEST_HOST_IP]:[]
const browser=await chromium.launch({args})
try {
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.resourceType()==='media'||new URL(r.url()).origin!==new URL(url).origin) errors.push(r.url())})
  page.setDefaultTimeout(8000)
  await page.addInitScript(()=>{
    // Sample the actual Web Audio output upstream of the device.
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(...args) {
      if(args[0]===this.context.destination) {
        const meter=this.context.createAnalyser()
        connect.call(this,meter)
        const samples=new Float32Array(meter.fftSize)
        window.peak=()=>{
          meter.getFloatTimeDomainData(samples)
          return Math.max(...samples)
        }
      }
      return connect.apply(this,args)
    }
    window.events=[]
    document.addEventListener('zen:cue',({detail:d})=>events.push({...d,t:performance.now(),
      black:+document.querySelector('#bTaken').textContent,white:+document.querySelector('#wTaken').textContent,
      bowl:document.querySelector('#bowls .arrival')?.id}))
  })
  await page.goto(url)
  async function setup(black,white=[],turn=1) {
    const s=start()
    for(const i of black) s.board[i]=1
    for(const i of white) s.board[i]=2
    s.turn=turn
    await page.evaluate(s=>localStorage.setItem('neo-zen-local-v1',JSON.stringify({history:[s],dead:[],mode:'local'})),s)
    await page.reload()
    await page.evaluate(async()=>{
      const {positions}=await import(new URL('scene.js',document.baseURI))
      window.stats=(await import(new URL('main.js',document.baseURI))).diagnostics
      window.playPoint=i=>{
        const el=document.querySelector('#playfield'),r=el.getBoundingClientRect()
        const {x,y}=positions[i]
        return [r.left+x*r.width/1280,r.top+y*r.height/720]
      }
    })
  }
  const put=async i=>page.mouse.click(...await page.evaluate(i=>window.playPoint(i),i))
  const stats=()=>page.evaluate(()=>window.stats())
  const button=id=>page.locator('#'+id).click()
  const option=name=>page.locator('#content').getByRole('button',{name,exact:true}).click()
  const event=async (name,n=1)=>{
    const result=await page.waitForFunction(([key,n])=>events.filter(e=>e.name===key)[n-1],[name,n])
    return result.jsonValue()
  }
  const pixels=()=>page.locator('#ritual').evaluate(el=>{
    const c=el.getContext('2d'),data=c.getImageData(0,0,el.width,el.height).data
    for(let i=3;i<data.length;i+=4) if(data[i]) return true
    return false
  })
  await setup([1,13,27,168],[14,2,16,28])
  assert.equal((await stats()).audio,'locked')
  assert.equal(await page.locator('#aura').getAttribute('data-renderer'),'webgl')
  await button('influence')
  assert.equal((await event('field')).played,true)
  await page.waitForFunction(()=>window.stats().audio==='running')
  assert.equal((await stats()).field,true)
  await page.waitForFunction(()=>window.peak()>.001)
  assert.equal(await page.locator('#aura').evaluate(el=>el.getContext('webgl').getError()),0)
  await button('influence')
  assert.equal((await stats()).field,false)
  await button('mix')
  for(const [name,i] of [['低',1],['高',3],['关',0],['中',2]]) {
    await option(name)
    assert.equal((await stats()).tier,i)
  }
  assert.equal(await page.getByText('音乐',{exact:true}).count(),0)
  await option('静音')
  await button('close')
  await put(15)
  assert.equal((await event('land')).played,false)
  assert.equal((await stats()).tension,1)
  assert.equal(await page.locator('#ritual').getAttribute('data-ko'),'14')
  await put(14)
  assert.equal((await event('forbidden')).played,false)
  await event('bowl')
  assert.ok(await pixels())
  await page.screenshot({path:'/tmp/zen-seal.png'})
  await button('mix')
  await option('音效开启')
  await button('close')
  await page.waitForTimeout(1100)
  assert.equal((await stats()).active,0)
  assert.ok(await page.evaluate(()=>window.peak()<.00001))
  await put(14)
  assert.equal((await event('forbidden',2)).played,true)
  await put(167)
  assert.equal(await page.locator('#ritual').getAttribute('data-ko'),'')
  assert.ok((await event('tight',2)).played)
  await put(155)
  assert.ok((await event('thread')).played)
  await button('mute')
  await put(14)
  assert.equal((await event('bowl',2)).played,false)
  assert.equal(await page.locator('#wTaken').textContent(),'1')
  assert.ok(await page.evaluate(()=>window.peak()<.00001))
  await button('mute')
  console.log('WebGL field, audio unlock, tiers, ko seal, blocked sound, forcing exchange, idle silence and mute passed')

  await setup([13,14,15,16],[0,1,2,3])
  assert.equal((await stats()).tension,.8)
  await put(4)
  const a=await event('dissolve')
  assert.equal(a.black,0)
  assert.equal(a.count,4)
  assert.equal((await stats()).paths,60)
  assert.equal(await page.locator('#ritual').getAttribute('data-flights'),'1')
  assert.ok((await event('battle')).played)
  await page.waitForTimeout(210)
  await page.screenshot({path:'/tmp/zen-flight.png'})
  const b=await event('bowl')
  assert.equal(b.black,4)
  assert.equal(b.bowl,'blackBowl')
  assert.ok(b.played&&b.t-a.t>500)
  assert.equal((await stats()).paths,64)
  assert.equal((await stats()).tension,0)
  await button('undo')
  await put(4)
  await event('dissolve',2)
  await button('undo')
  await page.waitForTimeout(970)
  assert.equal((await stats()).paths,64)
  assert.equal(await page.locator('#bTaken').textContent(),'0')
  assert.equal(await page.evaluate(()=>events.filter(e=>e.name==='bowl').length),1)
  console.log('Capture flight, counter, battle, pooled buffers and cancellation passed')

  await setup([1,3,13,14,15,17])
  await put(16)
  assert.ok((await event('eyes')).played)
  assert.ok((await event('form')).played)
  await page.waitForTimeout(360)
  assert.ok(await pixels())
  await page.screenshot({path:'/tmp/zen-eyes.png'})
  await page.waitForTimeout(2350)
  assert.equal(await pixels(),false)
  await button('mix')
  await page.getByRole('slider',{name:'总音量'}).press('Home')
  await button('close')
  await put(84)
  assert.equal((await event('land',2)).played,false)
  await button('mix')
  await page.getByRole('slider',{name:'总音量'}).press('End')
  await button('close')
  await button('pass');await button('pass')
  assert.ok((await event('scan')).played)
  await page.waitForTimeout(800)
  assert.ok(await pixels())
  await page.screenshot({path:'/tmp/zen-scan.png'})
  assert.ok((await event('resolve')).played)
  await page.locator('#judgement').waitFor()
  await page.waitForFunction(()=>window.stats().active===0)
  const {pool}=await stats()
  assert.ok(pool>0&&pool<=48)
  await page.addInitScript(()=>{
    const context=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(name,...args){
      return name==='webgl'?null:context.call(this,name,...args)
    }
  })
  await setup([13,14,15,16],[0,1,2,3])
  assert.equal(await page.locator('#aura').getAttribute('data-renderer'),'canvas')
  await button('influence')
  await page.waitForFunction(()=>{
    const el=document.getElementById('aura')
    return el.getContext('2d').getImageData(0,0,el.width,el.height).data.some((x,i)=>i%4===3&&x>0)
  })
  await button('mix')
  await option('关')
  await button('close')
  await put(4)
  const instant=await event('bowl')
  assert.equal(instant.black,4)
  assert.ok(!instant.bowl)
  assert.equal((await stats()).paths,64)
  assert.equal(await pixels(),false)
  assert.deepEqual(errors,[])
  console.log('Eyes, temporary dragon, volume, synchronized count, verdict, audio recycling passed')
} finally {await browser.close()}
