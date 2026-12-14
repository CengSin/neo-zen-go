import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const url=process.env.URL||'http://127.0.0.1:8093'
const args=process.env.TEST_HOST_IP?["--host-resolver-rules=MAP "+new URL(url).hostname+" "+process.env.TEST_HOST_IP]:[]
const b=await chromium.launch({args})
try {
  for(let trial=1;trial<=3;trial++){
    const p=await b.newPage()
    const cdp=await p.context().newCDPSession(p)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:60,downloadThroughput:1000000,uploadThroughput:500000})
    await p.addInitScript(()=>{
      new MutationObserver((changes,obs)=>{
        if(document.getElementById('ritual')?.dataset.tension){
          window.readyAt=performance.now()
          obs.disconnect()
        }
      }).observe(document,{subtree:true,childList:true})
    })
    for(const name of ['cold','warm']) {
      await p.goto(url)
      await p.waitForFunction(()=>window.readyAt>0)
      await p.waitForLoadState('networkidle')
      const stats=await p.evaluate(()=>{
        const res=performance.getEntriesByType('resource')
        const page=performance.getEntriesByType('navigation')[0]
        return {ready:Math.round(window.readyAt),load:Math.round(page.loadEventEnd),bytes:res.reduce((sum,r)=>sum+r.transferSize,page.transferSize),cached:res.filter(r=>!r.transferSize).length,files:res.map(r=>[r.name.split('/').pop(),r.transferSize])}
      })
      if(trial>1||name==='warm') delete stats.files
      console.log(name,trial,stats)
      assert.ok(stats.ready>0 && stats.bytes>0)
    }
    await p.close()
  }
}finally{await b.close()}
