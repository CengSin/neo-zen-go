import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {start} from '../public/go.js'

const url=process.env.URL||'http://127.0.0.1:8093'
const args=process.env.TEST_HOST_IP?['--host-resolver-rules=MAP '+new URL(url).hostname+' '+process.env.TEST_HOST_IP]:[]
const browser=await chromium.launch({args})
try {
  const page=await browser.newPage({viewport:{width:1280,height:730}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const s=start()
  s.board=
    ['.............','..O..OOX.X...','.XXXXOXXXXXO.','.OOOXOOXXXOO.','.XXXOOXOXOOX.',
     '.XOOOOXOOOXX.','..OOOOXXOOX..','..OO.OOXXOXO.','..OOOOOXXXOO.','.O.OXXOOOXX..',
     '...OOXOOXX.X.','..O.OXX..X...','.............'].join('')
    .split('').map(c=>'.XO'.indexOf(c))
  Object.assign(s,{move:153,turn:2,last:27,clocks:[0,578,727],taken:[0,12,12]})
  await page.addInitScript(s=>localStorage.setItem('neo-zen-local-v1',JSON.stringify({
    history:[s],mode:'local',dead:[],finished:false
  })),s)
  await page.goto(url)
  await page.waitForFunction(()=>document.getElementById('move').textContent==='153')
  // Start the audio graph before both measurements.
  await page.keyboard.press('Shift')
  for(const field of [false,true]) {
    if(field) await page.click('#influence')
    await page.waitForTimeout(900)
    const result=await page.evaluate(async()=>{
      const {diagnostics}=await import(new URL('main.js',document.baseURI))
      const times=[]
      let last
      const start=await new Promise(resolve=>requestAnimationFrame(resolve))
      last=start
      await new Promise(resolve=>requestAnimationFrame(function tick(t) {
        times.push(t-last)
        last=t
        if(t-start<4000) requestAnimationFrame(tick)
        else resolve()
      }))
      const el=document.getElementById('vapor')
      let data
      const c=el.getContext('2d')
      if(c) {
        data=c.getImageData(0,0,el.width,el.height).data
      } else {
        const gl=el.getContext('webgl')
        data=new Uint8Array(el.width*el.height*4)
        gl.readPixels(0,0,el.width,el.height,gl.RGBA,gl.UNSIGNED_BYTE,data)
      }
      let maxFog=0
      for(let i=3;i<data.length;i+=4) maxFog=Math.max(maxFog,data[i])
      const {tier,field,audio,active,pool,paths}=diagnostics()
      return {field,tier,audio,active,pool,paths,maxFog,
        fps:Math.round(1000*times.length/(last-start)),p95ms:Math.round(times.sort((a,b)=>a-b)[Math.floor(times.length*.95)])}
    })
    console.log('153',result)
    assert.equal(result.field,field)
    assert.equal(result.audio,'running')
    assert.equal(result.tier,2)
    assert.equal(result.active,0)
    assert.equal(result.pool,field?1:0)
    assert.equal(result.paths,64)
    assert.ok(result.maxFog>0&&result.maxFog<=36)
    await page.screenshot({path:'/tmp/zen-153-'+(field?'field':'plain')+'.png'})
  }
  assert.deepEqual(errors,[])
} finally {await browser.close()}
