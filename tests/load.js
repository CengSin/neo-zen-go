import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const url=process.env.URL||'http://127.0.0.1:8093'
const args=process.env.TEST_HOST_IP?["--host-resolver-rules=MAP "+new URL(url).hostname+" "+process.env.TEST_HOST_IP]:[]
const b=await chromium.launch({args})
try {
  const initTracker=({disableWebGL2=false}={})=>{
    window.drawImageCalls=0
    const origDraw=CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage=function(...a){
      window.drawImageCalls++
      return origDraw.apply(this,a)
    }
    if(disableWebGL2) {
      const origGetContext=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(type,...rest){
        if(type==='webgl2') return null
        return origGetContext.call(this,type,...rest)
      }
    }
    new MutationObserver((changes,obs)=>{
      if(document.getElementById('ritual')?.dataset.tension){
        window.readyAt=performance.now()
        window.readyDrawImageCalls=window.drawImageCalls
        obs.disconnect()
      }
    }).observe(document,{subtree:true,childList:true})
  }

  for(let trial=1;trial<=3;trial++){
    const p=await b.newPage()
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    const cdp=await p.context().newCDPSession(p)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:60,downloadThroughput:1000000,uploadThroughput:500000})
    await p.addInitScript(initTracker,{disableWebGL2:false})
    for(const name of ['cold','warm']) {
      await p.goto(url)
      await p.waitForFunction(()=>window.readyAt>0)
      await p.waitForLoadState('networkidle')
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
      const stats=await p.evaluate(()=>{
        const res=performance.getEntriesByType('resource')
        const page=performance.getEntriesByType('navigation')[0]
        return {
          renderer:document.getElementById('stage')?.dataset.renderer||'unknown',
          ready:Math.round(window.readyAt),
          load:Math.round(page.loadEventEnd),
          drawImageCalls:window.drawImageCalls,
          readyDrawImageCalls:window.readyDrawImageCalls,
          bytes:res.reduce((sum,r)=>sum+r.transferSize,page.transferSize),
          cached:res.filter(r=>!r.transferSize).length,
          files:res.map(r=>[r.name.split('/').pop(),r.transferSize]),
        }
      })
      if(trial>1||name==='warm') delete stats.files
      console.log(name,trial,stats)
      assert.equal(errors.length,0,'page errors: '+errors.join('; '))
      assert.ok(stats.ready>0 && stats.ready<10000,`ready ${stats.ready}ms should be < 10000ms`)
      assert.ok(name==='warm' || stats.bytes>0)
      assert.ok(stats.drawImageCalls<20,`drawImageCalls ${stats.drawImageCalls} should be < 20`)
    }
    await p.close()
  }

  // Verify Canvas 2D fallback mode also initializes under 20 drawImage calls and < 10s.
  {
    const p=await b.newPage()
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    const cdp=await p.context().newCDPSession(p)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:60,downloadThroughput:1000000,uploadThroughput:500000})
    await p.addInitScript(initTracker,{disableWebGL2:true})
    await p.goto(url)
    await p.waitForFunction(()=>window.readyAt>0)
    await p.waitForLoadState('networkidle')
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    const stats=await p.evaluate(()=>{
      const res=performance.getEntriesByType('resource')
      const page=performance.getEntriesByType('navigation')[0]
      return {
        renderer:document.getElementById('stage')?.dataset.renderer||'unknown',
        ready:Math.round(window.readyAt),
        load:Math.round(page.loadEventEnd),
        drawImageCalls:window.drawImageCalls,
        readyDrawImageCalls:window.readyDrawImageCalls,
        bytes:res.reduce((sum,r)=>sum+r.transferSize,page.transferSize),
      }
    })
    console.log('canvas-fallback',stats)
    assert.equal(errors.length,0,'page errors: '+errors.join('; '))
    assert.equal(stats.renderer,'canvas','fallback should use canvas renderer')
    assert.ok(stats.ready>0 && stats.ready<10000,`fallback ready ${stats.ready}ms should be < 10000ms`)
    assert.ok(stats.drawImageCalls<20,`fallback drawImageCalls ${stats.drawImageCalls} should be < 20`)
    await p.close()
  }
}finally{await b.close()}
