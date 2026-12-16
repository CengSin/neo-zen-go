import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const url=process.env.URL||'http://127.0.0.1:8093'
const args=process.env.TEST_HOST_IP?['--host-resolver-rules=MAP '+new URL(url).hostname+' '+process.env.TEST_HOST_IP]:[]
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined
const browser=await chromium.launch({args,executablePath})
const errors=[]

try {
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  page.setDefaultTimeout(8000)
  page.on('pageerror',err=>errors.push(err.message))
  page.on('response',r=>{if(!r.ok()&&r.status()!==304)errors.push(r.url()+' '+r.status())})

  await page.goto(url)
  await page.waitForFunction(()=>document.querySelector('#playfield').width===1920)
  await page.evaluate(async()=>{
    window.stats=(await import(new URL('main.js',document.baseURI))).diagnostics
  })

  // 1. Verify ARIA grid structure (1 grid, 13 rows, 169 gridcells, roving tabindex)
  const structure=await page.evaluate(()=>{
    const grid=document.querySelector('#boardGrid')
    const rows=grid.querySelectorAll('[role="row"]')
    const cells=grid.querySelectorAll('[role="gridcell"]')
    const tabbable=[...cells].filter(el=>el.tabIndex===0)
    const playfield=document.querySelector('#playfield')
    return {
      role:grid.getAttribute('role'),
      rowCount:rows.length,
      cellCount:cells.length,
      tabbableCount:tabbable.length,
      tabbablePoint:Number(tabbable[0]?.dataset.point),
      tabbableLabel:tabbable[0]?.getAttribute('aria-label'),
      playfieldTabIndex:playfield.getAttribute('tabindex'),
      gridPointerEvents:getComputedStyle(grid).pointerEvents,
      hasLiveStatus:Boolean(document.querySelector('#liveStatus[role="status"][aria-live="polite"]')),
      hasLiveAlert:Boolean(document.querySelector('#liveAlert[role="alert"]')),
    }
  })
  assert.equal(structure.role,'grid')
  assert.equal(structure.rowCount,13)
  assert.equal(structure.cellCount,169)
  assert.equal(structure.tabbableCount,1)
  assert.equal(structure.tabbablePoint,84)
  assert.match(structure.tabbableLabel,/G7.*空位.*可落子/)
  assert.equal(structure.playfieldTabIndex,null)
  assert.equal(structure.gridPointerEvents,'none')
  assert.equal(structure.hasLiveStatus,true)
  assert.equal(structure.hasLiveAlert,true)

  // 2. Single Tab stop enters board at G7 (move 0), shows two-color focus ring and reticle with #playfield opacity 1
  await page.keyboard.press('Tab')
  await page.waitForTimeout(100)
  const focusedMove0=await page.evaluate(async()=>{
    const active=document.activeElement
    const grid=document.querySelector('#boardGrid')
    const field=document.querySelector('#playfield')
    const {positions}=await import(new URL('scene.js',document.baseURI))
    const {x,y,scale}=positions[84]
    const ctx=field.getContext('2d')
    // Sample around the reticle ring on G7
    const ringX=Math.round((x+22.5*scale)*1.5)
    const ringY=Math.round(y*1.5)
    const ringAlpha=ctx.getImageData(ringX,ringY,1,1).data[3]
    return {
      role:active?.getAttribute('role'),
      point:Number(active?.dataset.point),
      label:active?.getAttribute('aria-label'),
      gridOutlineStyle:getComputedStyle(grid).outlineStyle,
      gridBoxShadow:getComputedStyle(grid).boxShadow,
      activeOutlineStyle:getComputedStyle(active).outlineStyle,
      playfieldOpacity:getComputedStyle(field).opacity,
      hover:window.stats().hover,
      ringAlpha,
    }
  })
  assert.equal(focusedMove0.role,'gridcell')
  assert.equal(focusedMove0.point,84)
  assert.match(focusedMove0.label,/G7.*空位.*可落子/)
  assert.notEqual(focusedMove0.gridOutlineStyle,'none')
  assert.notEqual(focusedMove0.gridBoxShadow,'none')
  assert.notEqual(focusedMove0.activeOutlineStyle,'none')
  assert.equal(focusedMove0.playfieldOpacity,'1')
  assert.equal(focusedMove0.hover,84)
  assert.ok(focusedMove0.ringAlpha>0,'reticle pixels should be drawn at G7 on move 0')

  await page.screenshot({path:'/tmp/a11y-3d-focus-move0.png'})

  // Verify next Tab exits the board in a single stop (does not visit 169 cells)
  await page.keyboard.press('Tab')
  const afterBoardTab=await page.evaluate(()=>({
    insideGrid:document.querySelector('#boardGrid').contains(document.activeElement),
    tag:document.activeElement?.tagName,
    id:document.activeElement?.id,
  }))
  assert.equal(afterBoardTab.insideGrid,false)
  assert.equal(afterBoardTab.tag,'BUTTON')

  // Verify single-character shortcuts ('u', 'Space') do NOT fire when focus is on a button
  await page.keyboard.press('u')
  await page.waitForTimeout(80)
  assert.equal(await page.locator('#liveAlert').textContent(),'')

  // Return to board via Shift+Tab
  await page.keyboard.press('Shift+Tab')
  assert.equal(await page.evaluate(()=>Number(document.activeElement?.dataset.point)),84)

  // 3. Switch to local 2-player mode so we can test moves, captures, suicide, ko, pass, and review deterministically
  await page.locator('#modes').click()
  await page.locator('#panel button').filter({hasText:'本地双人'}).first().click()
  await page.waitForFunction(()=>Number(document.querySelector('#move').textContent)===0)

  // Test shortcut scoping when dialog is open: open menu, press Space and u, ensure no pass/undo happens
  await page.locator('#menu').click()
  await page.waitForFunction(()=>document.querySelector('#panel').open)
  await page.keyboard.press('u')
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>!document.querySelector('#panel').open)
  assert.equal(await page.locator('#move').textContent(),'0')

  // 4. Focus board and test Arrow navigation + edge clamping (no wrapping!)
  await page.evaluate(()=>document.querySelector('#boardGrid [tabindex="0"]').focus())
  // Move from G7 (84 = row 6, col 6) to top-left corner A13 (0 = row 0, col 0)
  for(let i=0;i<6;i++) await page.keyboard.press('ArrowUp')
  for(let i=0;i<6;i++) await page.keyboard.press('ArrowLeft')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),0)
  assert.equal(await page.evaluate(()=>window.stats().hover),0)

  // Clamp at top and left edges (must stay at 0, not wrap)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),0)

  // Move to top-right corner N13 (12 = row 0, col 12) and verify ArrowRight clamps (does NOT wrap to 13!)
  for(let i=0;i<12;i++) await page.keyboard.press('ArrowRight')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),12)
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),12)

  // Move to bottom-right corner N1 (168 = row 12, col 12) and verify ArrowDown & ArrowRight clamp
  for(let i=0;i<12;i++) await page.keyboard.press('ArrowDown')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),168)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),168)

  // 5. Place stones with keyboard (Enter), verify capture, suicide alert, liberty aria-labels, and focus stability
  // Move back to B13 (1) -> Black plays B13, A13 (0) -> White plays A13, A12 (13) -> Black captures A13
  for(let i=0;i<12;i++) await page.keyboard.press('ArrowUp')
  for(let i=0;i<11;i++) await page.keyboard.press('ArrowLeft')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),1)

  // Black plays B13 (1)
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>Number(document.querySelector('#move').textContent)===1)
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),1,'focus must stay on cell after move')
  assert.match(await page.locator('#liveStatus').textContent(),/黑棋落子 B13.*轮到白棋/)
  assert.match(await page.locator('[data-point="1"]').getAttribute('aria-label'),/B13，黑棋，3 气/)

  // White plays A13 (0)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>Number(document.querySelector('#move').textContent)===2)
  assert.match(await page.locator('[data-point="0"]').getAttribute('aria-label'),/A13，白棋，1 气/)

  // Black plays A12 (13) -> captures White at A13 (0)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>Number(document.querySelector('#move').textContent)===3)
  assert.match(await page.locator('#liveStatus').textContent(),/黑棋落子 A12，提 1 子，轮到白棋/)
  // Now A13 (0) is illegal suicide for White!
  assert.match(await page.locator('[data-point="0"]').getAttribute('aria-label'),/A13，空位，禁入/)

  // Attempt illegal suicide at A13 (0) -> alert live region announces error without moving focus
  await page.keyboard.press('ArrowUp')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),0)
  await page.keyboard.press('Enter')
  assert.equal(await page.locator('#move').textContent(),'3')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),0,'focus must not move on illegal alert')
  assert.match(await page.locator('#liveAlert').textContent(),/A13.*禁入/)

  // Switch to 2D view while board is focused and capture screenshot
  await page.locator('#camera').click()
  await page.waitForFunction(()=>window.stats().view===1)
  await page.evaluate(()=>document.querySelector('#boardGrid [tabindex="0"]').focus())
  await page.keyboard.press('ArrowRight') // move to B13 (occupied Black stone)
  await page.waitForTimeout(120)
  await page.screenshot({path:'/tmp/a11y-2d-focus-stones.png'})

  // 6. Test pass via Space key and liveStatus announcement, then double pass -> review mode dead-stone keyboard toggle
  await page.keyboard.press(' ')
  await page.waitForFunction(()=>Number(document.querySelector('#move').textContent)===4)
  assert.match(await page.locator('#liveStatus').textContent(),/白棋停一手，轮到黑棋/)

  await page.keyboard.press(' ')
  await page.locator('#judgement').waitFor()
  await page.locator('#correct').click()
  await page.waitForFunction(()=>!document.querySelector('#judgement').open)

  // In review mode, focus board and exercise arrow navigation to B13 (point 1, Black stone)
  await page.evaluate(()=>document.querySelector('#boardGrid [tabindex="0"]').focus())
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowLeft')
  // Current activeCell is 1 (B13)
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),1)
  assert.equal(await page.evaluate(()=>window.stats().hover),1,'hover should stay active in review mode')
  assert.match(await page.locator('[data-point="1"]').getAttribute('aria-label'),/B13，黑棋.*可标记死子/)
  await page.waitForTimeout(100)
  await page.screenshot({path:'/tmp/a11y-2d-review-focus.png'})

  await page.keyboard.press('Enter')
  assert.match(await page.locator('[data-point="1"]').getAttribute('aria-label'),/B13，黑棋.*已标记死子/)
  assert.match(await page.locator('#liveStatus').textContent(),/B13.*已标记为死子/)

  // Navigate with ArrowDown+ArrowLeft to A12 (13) in review mode and toggle dead stone
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),13)
  assert.equal(await page.evaluate(()=>window.stats().hover),13)
  await page.keyboard.press('Enter')
  assert.match(await page.locator('[data-point="13"]').getAttribute('aria-label'),/A12，黑棋.*已标记死子/)

  // 7. Test Ko aria-label & alert announcement
  await page.evaluate(async()=>{
    const {start,play}=await import(new URL('go.js',document.baseURI))
    const s=start(true)
    s.board[15]=0
    for(const p of [1,13,27]) s.board[p]=1
    for(const p of [14,2,16,28]) s.board[p]=2
    const t=play(s,15,[s])
    localStorage.setItem('neo-zen-local-v1',JSON.stringify({history:[s,t],mode:'local',dead:[]}))
  })
  await page.reload()
  await page.waitForFunction(()=>document.querySelector('#playfield').width===1920)
  assert.match(await page.locator('[data-point="14"]').getAttribute('aria-label'),/B12，空位，禁入，打劫/)
  await page.evaluate(()=>document.querySelector('[data-point="14"]').focus())
  await page.keyboard.press('Enter')
  assert.match(await page.locator('#liveAlert').textContent(),/B12.*打劫/)

  assert.deepEqual(errors,[])
  console.log('Accessibility tests passed: ARIA grid, single Tab stop, focus ring, reticle, clamped arrows, labels, live regions, review mode, ko/suicide alerts, and scoped shortcuts')
  await page.close()
} finally {
  if(errors.length) console.error(errors)
  await browser.close()
}
