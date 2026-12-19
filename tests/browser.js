import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const url=process.env.URL||'http://127.0.0.1:8093'
const args=process.env.TEST_HOST_IP?["--host-resolver-rules=MAP "+new URL(url).hostname+" "+process.env.TEST_HOST_IP]:[]
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined
const browser=await chromium.launch({args,executablePath})
const errors=[]
try {
  for (const [width,height] of [[1280,720],[390,844],[844,390]]) {
    const mobile=width<1000
    const page=await browser.newPage({viewport:{width,height},hasTouch:mobile})
    page.setDefaultTimeout(7500)
    page.on('pageerror',err=>errors.push(err.message))
    page.on('response',r=>{if(!r.ok()&&r.status()!==304)errors.push(r.url()+' '+r.status())})
    await page.goto(url)
    const btn=id=>page.locator('#'+id).click()
    const label=s=>page.locator('#panel button').filter({hasText:s}).first().click()
    const territory=async labelText=>{await btn('menu');await label(labelText)}
    const move=n=>page.waitForFunction(n=>Number(document.querySelector('#move').textContent)===n,n)
    const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('neo-zen-local-v1')).history.at(-1))
    const fog=()=>page.locator('#vapor').evaluate(el=>{
      const {width:w,height:h}=el
      let pixels
      const c=el.getContext('2d')
      if(c) {
        pixels=c.getImageData(0,0,w,h).data
      } else {
        const gl=el.getContext('webgl')
        pixels=new Uint8Array(w*h*4)
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      }
      let total=0,min=255,max=0
      for(let i=3;i<pixels.length;i+=4) {
        min=Math.min(min,pixels[i]);max=Math.max(max,pixels[i]);total+=pixels[i]
      }
      return {min,max,mean:total/(w*h)}
    })
    const ready=()=>page.waitForFunction(()=>document.querySelector('#playfield').width===1920)
    await ready()
    await page.waitForTimeout(550)
    assert.equal((await fog()).max,0)
    assert.equal(await page.locator('#coach:visible,#map,#oddsBlack,#oddsWhite').count(),0)
    for(const selector of ['#stage','#guides','header','#controls']) {
      const box=await page.locator(selector).boundingBox()
      assert.ok(Math.abs(box.x+box.width/2-width/2)<1,selector+' should be centered')
    }
    assert.ok(await page.evaluate(()=>{
      const mist=document.querySelector('#vapor')
      return mist.offsetWidth===innerWidth && mist.offsetHeight===innerHeight &&
        document.querySelector('#pieces').compareDocumentPosition(mist)&Node.DOCUMENT_POSITION_FOLLOWING &&
        mist.compareDocumentPosition(document.querySelector('#lights'))&Node.DOCUMENT_POSITION_FOLLOWING
    }))
    await page.screenshot({path:'/tmp/zen-'+width+'.png'})
    const locations=await page.evaluate(async()=>{
      const {Scene,positions}=await import(new URL('scene.js',document.baseURI))
      const field=document.querySelector('#playfield'),scene=new Scene(null,field)
      const r=field.getBoundingClientRect()
      return positions.map(({x,y})=>{
        x=Math.round(r.x+x*r.width/1280);y=Math.round(r.y+y*r.height/720)
        return {x,y,visible:document.elementFromPoint(x,y)===field,p:scene.hit(x,y)}
      })
    })
    locations.forEach(({p,visible},i)=>{assert.equal(p,i);assert.ok(visible,'intersection '+i+' at '+width)})
    async function put(i) {
      const {x,y}=locations[i]
      if(mobile) await page.touchscreen.tap(x,y)
      else await page.mouse.click(x,y)
    }
    await move(0)
    assert.equal((await state()).board.filter(Boolean).length,0)
    const hover=async i=>{
      const {x,y}=locations[i]
      await page.mouse.move(x,y)
    }
    const preview=async i=>{
      await page.waitForFunction(async p=>{
        const {positions}=await import(new URL('scene.js',document.baseURI))
        const {x,y}=positions[p]
        const c=document.getElementById('playfield').getContext('2d')
        return c.getImageData(x*1.5,(y-4)*1.5,1,1).data[3]>0
      },i)
    }
    await hover(48)
    await preview(48)
    await hover(0)
    await preview(0)
    if(mobile) {
      const cdp=await page.context().newCDPSession(page)
      const {x,y}=locations[48]
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
      await page.waitForTimeout(490)
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      await preview(48)
      assert.equal((await state()).move,0)
    }
    await put(84)
    await move(1)
    assert.equal((await state()).board[84],1)
    await move(2)
    assert.equal((await state()).turn,1)
    await btn('undo');await move(0)
    await btn('modes')
    await page.screenshot({path:'/tmp/menu-'+width+'.png'})
    await label('本地双人');await move(0)
    await page.screenshot({path:'/tmp/empty-'+width+'.png'})
    for(const p of [1,0]) await put(p)
    await hover(13)
    await preview(13)
    await hover(0)
    await put(0)
    assert.match(await page.locator('#message').innerText(),/白棋 · 1 气/)
    await put(13)
    await move(3)
    assert.equal((await state()).taken[1],1)
    assert.equal((await state()).board[0],0)
    await page.waitForTimeout(350)
    await page.screenshot({path:'/tmp/capture-'+width+'.png'})
    await put(0);await move(3)
    assert.match(await page.locator('#message').innerText(),/禁入/)
    await page.reload();await ready();await move(3)
    await territory('围空预览')
    assert.equal(await page.locator('#message').innerText(),'围空预览')
    await territory('收起围空')
    await btn('pass');await move(4)
    await btn('pass');await move(5)
    const verdict=page.locator('#judgement')
    assert.equal(await verdict.isVisible(),false)
    assert.equal(await page.locator('#room').evaluate(el=>el.inert),true)
    await page.keyboard.press('u')
    await page.waitForFunction(()=>{
      if(document.querySelector('#judgement').open) return false
      const el=document.querySelector('#vapor')
      const c=el.getContext('2d')
      if(c) return c.getImageData(200,110,1,1).data[3]===255
      const gl=el.getContext('webgl')
      const px=new Uint8Array(4)
      gl.readPixels(Math.min(200,el.width-1),Math.max(0,el.height-1-110),1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)
      return px[3]===255
    })
    await verdict.waitFor()
    assert.equal((await fog()).min,255)
    assert.equal((await state()).move,5)
    assert.equal(await page.locator('#glyph').innerText(),'赢')
    assert.match(await page.locator('#outcome').innerText(),/黑胜 162.5/)
    assert.ok(await page.evaluate(()=>document.fonts.check('100px Verdict','赢输和')))
    assert.equal(await verdict.evaluate(el=>el.getAnimations({subtree:true}).length),0)
    await page.screenshot({path:'/tmp/verdict-'+width+'.png'})
    await page.reload();await ready();await verdict.waitFor()
    await btn('playback');await move(0)
    await btn('next');await move(1)
    await page.waitForTimeout(100)
    assert.equal((await fog()).max,0)
    await btn('last');await move(5)
    await btn('prev');await move(4)
    assert.equal((await state()).move,5)
    await btn('exitReplay');await move(5)
    await btn('correct')
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('role')),'gridcell')
    assert.equal(await page.evaluate(()=>Number(document.activeElement?.dataset.point)),84)
    for(let i=0;i<6;i++) await page.keyboard.press('ArrowUp')
    for(let i=0;i<5;i++) await page.keyboard.press('ArrowLeft')
    assert.equal(await page.evaluate(()=>Number(document.activeElement?.dataset.point)),1)
    await page.keyboard.press('Enter')
    assert.match(await page.locator('#message').innerText(),/B13 黑棋（1子）已标记为死子/)
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('neo-zen-local-v1')).dead),[1])
    assert.equal(await page.evaluate(()=>Number(document.activeElement?.dataset.point)),1)
    await page.keyboard.press('Enter')
    assert.match(await page.locator('#message').innerText(),/B13 黑棋（1子）已恢复活子/)
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('neo-zen-local-v1')).dead),[])
    assert.equal(await page.evaluate(()=>Number(document.activeElement?.dataset.point)),1)
    await page.keyboard.press('Enter')
    assert.match(await page.locator('#message').innerText(),/B13 黑棋（1子）已标记为死子/)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowLeft')
    assert.equal(await page.evaluate(()=>Number(document.activeElement?.dataset.point)),13)
    await page.keyboard.press('Enter')
    assert.match(await page.locator('#message').innerText(),/A12 黑棋（1子）已标记为死子/)
    assert.deepEqual((await page.evaluate(()=>JSON.parse(localStorage.getItem('neo-zen-local-v1')).dead)).sort((a,b)=>a-b),[1,13])
    await btn('pass')
    await label('确认结果')
    await verdict.waitFor()
    assert.equal(await page.locator('#glyph').innerText(),'输')
    await btn('inspect')
    await btn('demo');await move(85);await btn('demo');await move(5)
    await btn('menu');await label('缩放与特效')
    await page.locator('#content').getByRole('button',{name:'关',exact:true}).click()
    await btn('close')
    await page.waitForTimeout(180)
    const alpha=id=>page.locator('#'+id).evaluate(el=>{
      const c=el.getContext('2d')
      if(c) return c.getImageData(0,0,el.width,el.height).data.some((n,i)=>i%4===3&&n>0)
      const gl=el.getContext('webgl')
      const px=new Uint8Array(el.width*el.height*4)
      gl.readPixels(0,0,el.width,el.height,gl.RGBA,gl.UNSIGNED_BYTE,px)
      for(let i=3;i<px.length;i+=4) if(px[i]>0) return true
      return false
    })
    assert.equal(await alpha('back'),false)
    assert.equal(await alpha('lights'),false)
    await btn('menu');await label('缩放与特效')
    await page.locator('#content').getByRole('button',{name:'高',exact:true}).click()
    await btn('close')
    await btn('menu');await label('沉浸模式')
    await btn('show')
    await btn('modes');await label('人机续弈');await move(84)
    await page.waitForFunction(()=>{
      const c=document.querySelector('#lights').getContext('2d')
      return c.getImageData(800,554,1,1).data[3]>15
    })
    assert.ok(await alpha('back'))
    assert.ok(await alpha('vapor'))
    assert.ok((await fog()).max<=36)
    const glints=()=>page.evaluate(async()=>{
      const {positions}=await import(new URL('scene.js',document.baseURI))
      const c=document.querySelector('#lights').getContext('2d')
      const pixels=c.getImageData(0,0,c.canvas.width,c.canvas.height)
      return positions.map(({x,y})=>pixels.data[(Math.round((y-60)*2)*pixels.width+Math.round((x-240)*2))*4+3])
    })
    const first=await glints()
    const s=await state()
    assert.deepEqual(first.map(Boolean),s.board.map(v=>!v))
    await page.waitForTimeout(300)
    assert.notDeepEqual(first,await glints())
    await territory('围空预览')
    assert.equal(await alpha('lights'),false)
    await territory('收起围空')
    if(!mobile) {
      // One dame remains between two live chains. Filling it settles the
      // board without pass buttons. No light should be hidden by the fog.
      await page.evaluate(async()=>{
        const {start}=await import(new URL('go.js',document.baseURI))
        const s=start()
        s.board=s.board.map((_,p)=>p%13<6?1:2)
        for(const p of [0,26,12,38,83]) s.board[p]=0
        s.move=164
        localStorage.setItem('neo-zen-local-v1',JSON.stringify({history:[s],mode:'local',dead:[]}))
      })
      await page.reload();await ready();await move(164)
      await page.waitForTimeout(500)
      const late=await fog()
      assert.ok(late.mean>0 && late.max<=36,'in-play veil must stay at or below 14%')
      assert.ok(Math.max(...await glints())<=146,'subtle light cores')
      assert.deepEqual((await glints()).flatMap((v,i)=>v?[i]:[]),[0,26,83])
      await put(83);await move(165)
      await verdict.waitFor()
      assert.equal((await state()).passes,0)
      assert.equal((await fog()).min,255)
      assert.equal(await alpha('lights'),false)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(150)
      assert.equal((await fog()).max,0)
      await page.emulateMedia({reducedMotion:'reduce'})
      await page.evaluate(async()=>{
        const {start,play}=await import(new URL('go.js',document.baseURI))
        const s=start(true)
        s.board[15]=0
        for(const p of [1,13,27]) s.board[p]=1
        for(const p of [14,2,16,28]) s.board[p]=2
        const t=play(s,15,[s])
        localStorage.setItem('neo-zen-local-v1',JSON.stringify({history:[s,t],mode:'local',dead:[]}))
      })
      await page.reload();await ready();await move(85)
      await page.waitForTimeout(400)
      const limited=await glints()
      assert.ok(limited.some(Boolean))
      assert.equal(limited[14],0)
      assert.equal(limited[15],0)
      assert.equal(limited[0],0)
      await page.waitForTimeout(250)
      assert.deepEqual(limited,await glints())
      await btn('menu');await label('缩放与特效')
      await page.locator('#content').getByRole('button',{name:'关',exact:true}).click()
      await btn('close')
      assert.equal(await alpha('lights'),false)
      await btn('pass');await btn('pass');await verdict.waitFor()
      await btn('again');await move(84)
      // Verify keyboard dead-stone review works in CPU mode even when turn === WHITE
      await page.evaluate(async()=>{
        const {start,WHITE}=await import(new URL('go.js',document.baseURI))
        const s=start()
        s.board[84]=1;s.board[85]=1
        s.turn=WHITE;s.passes=2;s.move=4
        localStorage.setItem('neo-zen-local-v1',JSON.stringify({history:[s],mode:'cpu',finished:false,review:true,dead:[]}))
      })
      await page.reload();await ready();await move(4)
      await page.keyboard.press('ArrowRight')
      assert.equal(await page.evaluate(()=>Number(document.activeElement?.dataset.point)),84)
      await page.keyboard.press('ArrowRight')
      assert.equal(await page.evaluate(()=>Number(document.activeElement?.dataset.point)),85)
      await page.keyboard.press('Enter')
      assert.match(await page.locator('#message').innerText(),/H7 黑棋（2子）已标记为死子/)
      assert.deepEqual((await page.evaluate(()=>JSON.parse(localStorage.getItem('neo-zen-local-v1')).dead)).sort((a,b)=>a-b),[84,85])
      await page.waitForTimeout(100)
      await page.screenshot({path:'/tmp/review-3d-group.png'})
      await page.evaluate(async()=>{
        const {start}=await import(new URL('go.js',document.baseURI))
        localStorage.setItem('neo-zen-local-v1',JSON.stringify({history:[start(true)],mode:'cpu',dead:[]}))
      })
      await page.reload();await ready();await move(0)
    }
    assert.deepEqual(errors,[])
    console.log(width+' × '+height+': centered board, 169 hits, CPU, undo, capture, suicide, reload, fog closure, auto verdict, replay, dead stones, demo, legal lights and reset passed')
    await page.close()
  }
} finally {
  console.log(errors)
  await browser.close()
}
