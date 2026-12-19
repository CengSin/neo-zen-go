import {checkPosterQR,watchShareTraffic,observePosters,checkInvitationPoster} from './poster.js'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {start,play,coord,settled,PASS} from '../public/go.js'

// Both groups have two eyes. A three-point eye keeps automatic scoring
// from preempting the passes. White has only its own territory to fill.
function endgame(whitePassed) {
  const history=[start()],sides=[[],[]]
  const eyes=new Set([14,40,21,22,23,47,48])
  for(let p=0;p<169;p++) {
    if(eyes.has(p)) continue
    const black=p%13<6 || (p%13===6 && p<65)
    sides[black?0:1].push(p)
  }
  assert.equal(sides[0].length,sides[1].length)
  for(const i of sides[0].keys()) for(const side of sides) {
    const next=play(history.at(-1),side[i],history)
    assert.ok(!next.error)
    assert.equal(settled(next.board),false)
    history.push(next)
  }
  if(whitePassed) {
    // White can leave the bottom-right corner empty and pass instead.
    history.pop()
    history.push(play(history.at(-1),PASS,history))
  }
  return history
}

const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
try {
  for(const [width,height] of [[1280,720],[390,844],[844,390]]) {
    const touch=width<1000
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'})
    await observePosters(page)
    const errors=[]
    watchShareTraffic(page,errors)
    page.on('pageerror',e=>errors.push(e.message))
    const press=selector=>touch?page.tap(selector):page.click(selector)
    const point=async name=>{
      const selector='#practiceBoard [aria-label^="'+name+' "]'
      assert.ok(await page.locator(selector).evaluate(cell=>{
        const r=cell.getBoundingClientRect()
        return r.width>=44 && r.height>=44 &&
          document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===cell
      }),name+' should be reachable')
      await press(selector)
    }
    const snapshot=()=>page.evaluate(()=>[
      localStorage.getItem('neo-zen-local-v1'),
      ...['move','bc','wc','matchType'].map(id=>document.getElementById(id).textContent)
    ])
    await page.goto(process.env.URL||'http://127.0.0.1:8093')
    await page.waitForSelector('#camera:enabled')
    assert.equal(await page.locator('dialog:open').count(),0)
    assert.equal(await page.isVisible('#coach'),false)
    if(!touch) {
      // Enter before the worker can reply to the opening move.
      await page.evaluate(()=>{
        const cell=document.querySelector('[data-point="84"]')
        cell.focus()
        cell.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
        document.querySelector('#learn').click()
      })
      assert.equal((await snapshot())[1],'1')
    } else await press('#learn')
    const before=await snapshot()
    if(!touch) {
      const game=JSON.parse(before[0])
      assert.equal(game.mode,'cpu')
      assert.equal(game.history.at(-1).board[84],1)
      assert.equal(game.history.at(-1).turn,2)
    }
    const position=()=>page.locator('#practiceBoard button').evaluateAll(cells=>cells.map(c=>c.className))
    const reject=async name=>{
      const grid=await position(),message=await page.textContent('#feedback')
      await point(name)
      assert.deepEqual(await position(),grid)
      assert.notEqual(await page.textContent('#feedback'),message)
    }
    const checkLayout=async()=>{
      assert.ok(await page.locator('#panel').evaluate(panel=>
        panel.scrollWidth<=panel.clientWidth&&panel.scrollHeight<=panel.clientHeight))
      assert.ok((await page.innerText('#instruction')).trim())
    }
    await checkLayout()
    assert.equal(await page.isVisible('#shareTutorial'),false)
    await reject('G7')
    await press('#hint')
    assert.ok(await page.locator('#practiceBoard .marked').evaluate(cell=>{
      const ring=getComputedStyle(cell,'::after')
      return ring.content!=='none' && parseFloat(ring.borderWidth)>0
    }))
    await reject('G8')
    await point('G6')
    assert.equal(await page.locator('.enclosed[aria-label^="G7 "]').count(),1)
    await press('#advance')
    await reject('G6')
    await press('#hint')
    assert.equal(await page.locator('.marked[aria-label^="G7 "]').count(),1)
    await point('G7')
    await checkLayout()
    await reject('G7')
    await reject('G6')
    assert.equal(await page.locator('#practiceBoard .black').count(),1)
    await press('#retry')
    assert.equal(await page.locator('#practiceBoard .black').count(),0)
    await point('G7')
    await page.waitForTimeout(1600)
    assert.deepEqual(await snapshot(),before)
    await press('#leave')
    if(!touch) await page.waitForFunction(()=>document.querySelector('#move').textContent==='2')
    await press('#learn')
    await press('#advance')
    assert.equal(await page.locator('#practiceBoard .black').count(),0)
    await point('G7')
    // Keep ordinary game preferences distinct from both the current game and practice.
    await page.evaluate(()=>{
      const key='neo-zen-settings-v1'
      localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),aiTier:'advanced',humanColor:2}))
    })
    await page.reload()
    await page.waitForSelector('#camera:enabled')
    await press('#learn')
    await press('#advance')
    assert.equal(await page.locator('#practiceBoard .black').count(),0)
    await point('G7')
    await press('#advance')
    assert.equal(await page.locator('#practiceBoard .white').count(),1)
    await reject('H7')
    await reject('G8')
    await press('#hint')
    assert.equal(await page.locator('.marked[aria-label^="G6 "]').count(),1)
    assert.equal(await page.evaluate(()=>localStorage.getItem('neo-zen-tutorial-v1')),'1')
    await point('G6')
    assert.equal(await page.locator('#practiceBoard .black').count(),2)
    assert.equal(await page.locator('#practiceBoard button:disabled').count(),25)
    await press('#leave')
    await press('#learn')
    let original=await snapshot()
    const count=style=>page.locator('#practiceBoard .'+style).count()
    const nextStep=async()=>{
      await press('#advance')
      await checkLayout()
      assert.equal(await page.isVisible('#advance'),false)
    }
    await nextStep()
    await reject('H8')
    await press('#hint')
    assert.equal(await count('marked'),1)
    assert.equal(await count('liberty'),0)
    for(const name of ['F7','G8','H7','G6']) await point(name)
    assert.equal(await count('liberty'),4)

    await nextStep()
    await point('H8')
    await reject('H8')
    await reject('F6')
    assert.deepEqual(await snapshot(),original)
    await press('#leave')
    await press('#learn')
    original=await snapshot()
    await nextStep()
    assert.equal(await count('liberty'),0)
    for(const name of ['H8','J7','F8','G9','G6','H6']) await point(name)
    assert.equal(await page.isVisible('#advance'),false)
    await press('#hint')
    assert.equal(await count('liberty'),6)
    await point('F7')
    assert.equal(await count('liberty'),7)

    await nextStep()
    await reject('G7')
    await reject('F8')
    await press('#hint')
    assert.equal(await count('white'),1)
    await point('F7')
    assert.equal(await count('white'),0)
    assert.equal(await count('captured[aria-label^="G7 "]'),1)
    await press('#retry')
    assert.equal(await count('white'),1)
    await point('F7')

    await nextStep()
    await reject('G8')
    await reject('H6')
    await press('#hint')
    assert.equal(await count('black'),2)
    await point('G6')
    assert.equal(await count('black'),3)
    assert.equal(await count('liberty'),2)
    for(const name of ['G5','H6']) assert.equal(await count('liberty[aria-label^="'+name+' "]'),1)

    await nextStep()
    assert.equal(await count('neutral'),2)
    await reject('G7')
    await reject('F8')
    await press('#hint')
    assert.equal(await count('enclosed'),0)
    await point('G8')
    assert.equal(await count('neutral'),0)
    for(const name of ['G7','H7']) assert.equal(await count('enclosed[aria-label^="'+name+' "]'),1)
    await checkLayout()
    assert.deepEqual(await snapshot(),original)
    await nextStep()
    await reject('E9')
    await point('G7')
    assert.equal(await count('black'),0)
    assert.equal(await count('white'),4)
    await nextStep()
    await reject('E9')
    await point('G7')
    assert.equal(await count('captured[aria-label^="G8 "]'),1)
    await nextStep()
    await reject('E9')
    await point('G7')
    assert.equal(await count('white[aria-label^="H7 "]'),1)
    assert.equal(await count('marked[aria-label^="E9 "]'),1)
    await press('#retry')
    assert.equal(await count('marked[aria-label^="G7 "]'),1)
    await point('G7')
    await press('#hint')
    await point('E9')
    await reject('G7')
    await press('#advance')
    assert.equal(await count('white[aria-label^="F9 "]'),1)
    await point('G7')
    assert.equal(await count('captured[aria-label^="H7 "]'),1)
    await press('#advance')
    await checkLayout()
    await press('#advance')
    assert.equal(await count('enclosed'),0)
    assert.equal(await page.evaluate(()=>localStorage.getItem('neo-zen-tutorial-v1')),'10')
    await press('#retry')
    await press('#advance')
    await press('#advance')
    await checkLayout()
    assert.equal(await count('black'),53)
    assert.equal(await count('white'),52)
    assert.equal(await count('enclosed'),32)
    assert.equal(await count('whiteSpace'),32)
    assert.deepEqual((await page.textContent('#feedback')).match(/[0-9.]+/g),
      ['53','32','85','52','32','6.5','90.5','5.5'])
    await press('#advance')
    assert.deepEqual(await snapshot(),original)
    const progress=()=>page.evaluate(()=>localStorage.getItem('neo-zen-tutorial-v1'))
    const completed=await progress()
    if(!touch) await page.route('**/tutorial-qr.png',route=>route.abort(),{times:1})
    await press('#shareTutorial')
    const url='https://neo-zen-go.vercel.app/?src=tutorial'
    assert.equal(await page.inputValue('#share textarea[readonly]'),url)
    assert.match(await page.inputValue('#share textarea:not([readonly])'),/^我学会了第一手围棋！.*数气、提子和围空/)
    if(!touch) await page.getByText('重试生成海报').click()
    const poster=page.locator('#share img')
    await poster.waitFor()
    assert.match(await poster.getAttribute('alt'),/我学会了第一手围棋/)
    await checkInvitationPoster(poster,['我学会了第一手围棋','我练过数气、提子和围空了'],
      [[0,0],[0,1]],[[1,0]])
    await checkPosterQR(poster,url)
    if(!touch) await page.keyboard.press('Escape')
    else await press(width>height?'#close':'#returnToLesson')
    await page.waitForSelector('#practice')
    assert.equal(await progress(),completed)
    assert.deepEqual(await snapshot(),original)
    if(!touch) {
      await press('#practice')
      assert.deepEqual(await snapshot(),original)
      assert.ok(await page.locator('#content button:first-of-type').evaluate(b=>b===document.activeElement))
      await press('#content button:first-of-type')
      assert.deepEqual(await snapshot(),original)
    } else {
      await press('#leave')
      assert.deepEqual(await snapshot(),original)
    }
    await press('#learn')
    assert.equal(await page.isVisible('#practice'),true)
    assert.equal(await page.isVisible('#shareTutorial'),true)
    assert.equal(await progress(),completed)
    await press('#practice')
    if(!touch) await press('#content button.primary')
    const practice=JSON.parse((await snapshot())[0])
    assert.equal(practice.aiTier,'novice')
    assert.equal(practice.humanColor,1)
    assert.equal(practice.mode,'cpu')
    assert.equal(practice.history.length,1)
    assert.equal(practice.history[0].board.length,169)
    assert.equal(practice.history[0].turn,1)
    assert.ok(practice.history[0].board.every(v=>!v))
    const marked=page.locator('[role=gridcell][aria-label*="建议"]')
    const suggestion=async history=>{
      assert.equal(await marked.count(),1)
      const p=Number(await marked.getAttribute('data-point'))
      const next=play(history.at(-1),p,history)
      assert.ok(!next.error)
      assert.ok((await page.innerText('#reason')).includes(coord(p)))
      return p
    }
    const put=async (p,afterReply=2)=>{
      const {x,y}=await page.evaluate(async p=>{
        const {positions}=await import('./scene.js')
        const field=document.querySelector('#playfield')
        const r=field.getBoundingClientRect()
        const x=r.left+positions[p].x*r.width/1280,y=r.top+positions[p].y*r.height/720
        if(document.elementFromPoint(x,y)!==field) throw Error('Obstructed intersection '+p)
        return {x,y}
      },p)
      if(touch) await page.touchscreen.tap(x,y)
      else await page.mouse.click(x,y)
      await page.waitForFunction(n=>Number(document.querySelector('#move').textContent)===n,afterReply)
    }
    const opening=await suggestion(practice.history)
    assert.notEqual(opening,84)
    await put(84)
    const ignored=JSON.parse((await snapshot())[0])
    assert.equal(ignored.history[1].board[84],1)
    await suggestion(ignored.history)
    await press('#undo')
    assert.equal(await suggestion(practice.history),opening)
    await put(opening)
    assert.equal(JSON.parse((await snapshot())[0]).history[1].board[opening],1)
    await press('#undo')
    await press('#suggestions')
    assert.equal(await marked.count(),0)
    assert.equal(await page.textContent('#reason'),'')
    await page.reload()
    await page.waitForSelector('#suggestions[aria-pressed=false]')
    assert.equal(await marked.count(),0)
    await put(84)
    assert.equal(await page.textContent('#reason'),'')
    await press('#suggestions')
    const played=JSON.parse((await snapshot())[0])
    assert.equal(played.history[1].board[84],1)
    await page.reload()
    await page.waitForSelector('#camera:enabled')
    const restored=JSON.parse((await snapshot())[0])
    assert.deepEqual(restored.history.map(s=>s.board),played.history.map(s=>s.board))
    await suggestion(restored.history)
    assert.equal(restored.aiTier,'novice')
    assert.equal(restored.humanColor,1)
    await press('#learn')
    await press('#retry')
    assert.equal(await page.isVisible('#shareTutorial'),false)
    assert.equal(await page.locator('#practiceBoard .black').count(),3)
    await page.keyboard.press('Escape')
    await page.waitForSelector('#panel',{state:'hidden'})
    await page.reload()
    await page.waitForSelector('#camera:enabled')
    await press('#learn')
    assert.equal(await page.locator('#practiceBoard .black').count(),3)
    await press('#leave')
    assert.deepEqual(JSON.parse((await snapshot())[0]).history.map(s=>s.board),played.history.map(s=>s.board))

    const restorePractice=async history=>{
      await page.evaluate(history=>{
        const key='neo-zen-local-v1',game=JSON.parse(localStorage.getItem(key))
        localStorage.setItem(key,JSON.stringify({...game,history}))
      },history)
      await page.reload()
      await page.waitForSelector('#coach')
    }
    // White at A13 has one liberty. Verify the reason against the capture
    // that actually happens when the player follows the marker.
    const capture=[start()]
    for(const p of [1,0]) capture.push(play(capture.at(-1),p,capture))
    await restorePractice(capture)
    const target=await suggestion(capture)
    assert.equal(target,13)
    assert.match(await page.innerText('#reason'),/提.*1/)
    await put(target,4)
    assert.deepEqual(JSON.parse((await snapshot())[0]).history[3].removed,[0])

    // In landscape resume after White passes. Else let the novice AI reply.
    const whitePassed=touch && width>height
    const history=endgame(whitePassed)
    await restorePractice(history)
    assert.equal(await marked.count(),0)
    assert.match(await page.innerText('#reason'),/停/)
    await press('#pass')
    await page.waitForSelector('#again')
    assert.equal(await page.isVisible('#coach'),false)
    const final=JSON.parse((await snapshot())[0])
    assert.deepEqual(final.history.slice(-2).map(s=>s.last),[PASS,PASS])
    assert.equal(final.history.at(-1).passes,2)
    // Black owns six columns plus five points. White gets the rest and komi.
    assert.deepEqual((await page.innerText('#detail')).match(/\d+(?:\.\d+)?/g),['83','92.5'])
    assert.match(await page.innerText('#outcome'),/白.*9\.5/)
    assert.equal(await page.innerText('#glyph'),'输')
    await press('#playback')
    assert.equal(await page.isVisible('#coach'),false)
    assert.equal(await page.innerText('#move'),'0')
    await press('#last')
    assert.equal(await page.innerText('#move'),String(final.history.length-1))
    await press('#exitReplay')
    if(touch) {
      await press('#inspect')
      await press('#modes')
      await press('#content button.primary')
    } else await press('#again')
    const ordinary=JSON.parse((await snapshot())[0])
    assert.equal(await page.isVisible('#coach'),false)
    assert.equal(ordinary.mode,'cpu')
    assert.equal(ordinary.aiTier,'advanced')
    assert.equal(ordinary.humanColor,2)
    assert.deepEqual(errors,[])
    await page.close()
    console.log('Tutorial passed',width,height)
  }
} finally { await browser.close() }
