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

  // Clicking #correct should move focus straight to the board's active gridcell (B13 = 1)
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('role')),'gridcell')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),1)
  assert.equal(await page.evaluate(()=>window.stats().hover),1,'hover should stay active in review mode')
  assert.match(await page.locator('[data-point="1"]').getAttribute('aria-label'),/B13，黑棋.*可标记死子/)
  await page.waitForTimeout(100)
  // Review cursor must NOT draw liberty dots on adjacent empty intersection A13 (0)
  const libertyAlpha=await page.evaluate(async()=>{
    const {flatPositions}=await import(new URL('scene.js',document.baseURI))
    const {x,y}=flatPositions[0]
    const ctx=document.querySelector('#playfield').getContext('2d')
    return ctx.getImageData(Math.round(x*1.5),Math.round(y*1.5),1,1).data[3]
  })
  assert.equal(libertyAlpha,0,'review mode should not draw liberty dots')
  await page.screenshot({path:'/tmp/a11y-2d-review-focus.png'})

  await page.keyboard.press('Enter')
  assert.match(await page.locator('[data-point="1"]').getAttribute('aria-label'),/B13，黑棋.*已标记死子/)
  assert.match(await page.locator('#message').textContent(),/B13 黑棋（1子）已标记为死子/)
  assert.match(await page.locator('#liveStatus').textContent(),/B13 黑棋（1子）已标记为死子/)
  assert.equal(await page.evaluate(()=>window.stats().hover),1,'hover must persist after toggling dead stone')

  // Repeated Enter toggles back to alive without cursor jumping away
  await page.keyboard.press('Enter')
  assert.match(await page.locator('[data-point="1"]').getAttribute('aria-label'),/B13，黑棋.*可标记死子/)
  assert.match(await page.locator('#message').textContent(),/B13 黑棋（1子）已恢复活子/)
  assert.match(await page.locator('#liveStatus').textContent(),/B13 黑棋（1子）已恢复活子/)
  assert.equal(await page.evaluate(()=>window.stats().hover),1)
  await page.keyboard.press('Enter')
  assert.match(await page.locator('[data-point="1"]').getAttribute('aria-label'),/B13，黑棋.*已标记死子/)

  // Navigate with ArrowDown+ArrowLeft to A12 (13) in review mode and toggle dead stone
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await page.evaluate(()=>Number(document.activeElement.dataset.point)),13)
  assert.equal(await page.evaluate(()=>window.stats().hover),13)
  await page.keyboard.press('Enter')
  assert.match(await page.locator('[data-point="13"]').getAttribute('aria-label'),/A12，黑棋.*已标记死子/)
  assert.match(await page.locator('#message').textContent(),/A12 黑棋（1子）已标记为死子/)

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

  // 7b. Character key shortcuts (u / Space): focus scoping, modifier guards, and persisted Settings opt-out (WCAG 2.2 SC 2.1.4)
  await page.locator('#modes').click()
  await page.locator('#panel button').filter({hasText:'本地双人'}).first().click()
  await page.locator('#panel button').filter({hasText:'开始新局'}).first().click()
  await page.waitForFunction(()=>Number(document.querySelector('#move').textContent)===0)

  // Place one stone at G7 (84) so undo can be observed cleanly
  await page.evaluate(()=>document.querySelector('#boardGrid [tabindex="0"]').focus())
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>Number(document.querySelector('#move').textContent)===1)

  // Focus #camera: pressing 'u' or 'Space' must NOT undo or pass
  await page.locator('#camera').focus()
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'camera')
  await page.keyboard.press('u')
  await page.waitForTimeout(80)
  assert.equal(await page.locator('#move').textContent(),'1','u on #camera must not undo')
  await page.keyboard.press(' ')
  await page.waitForTimeout(80)
  assert.equal(await page.locator('#move').textContent(),'1','Space on #camera must not pass')
  // Restore camera view if Space activated the focused #camera button
  if(await page.evaluate(()=>JSON.parse(localStorage.getItem('neo-zen-settings-v1'))?.flat)) {
    await page.locator('#camera').click()
  }

  // Blur focus to document.body (outside board): 'u' and 'Space' must NOT undo or pass
  await page.evaluate(()=>{document.activeElement?.blur()})
  assert.equal(await page.evaluate(()=>document.activeElement===document.body),true)
  await page.keyboard.press('u')
  await page.keyboard.press(' ')
  await page.waitForTimeout(80)
  assert.equal(await page.locator('#move').textContent(),'1','u and Space on document.body must not undo or pass')

  // Focus board: modified keys (Ctrl/Alt/Meta + u/Space) must NOT undo or pass
  await page.evaluate(()=>document.querySelector('#boardGrid [tabindex="0"]').focus())
  for(const combo of ['Control+u','Alt+u','Meta+u','Control+Space','Alt+Space','Meta+Space']) {
    await page.keyboard.press(combo)
  }
  await page.waitForTimeout(80)
  assert.equal(await page.locator('#move').textContent(),'1','modifier + u/Space on board must be ignored')

  // With board focus and shortcuts enabled (default), Space passes and u undoes
  await page.keyboard.press(' ')
  await page.waitForFunction(()=>Number(document.querySelector('#move').textContent)===2)
  await page.keyboard.press('u')
  await page.waitForFunction(()=>Number(document.querySelector('#move').textContent)===1)

  // Open Settings, verify "快捷键" toggle defaults to 开启, switch to 关闭, screenshot, and reload
  await page.locator('#mix').click()
  await page.waitForFunction(()=>document.querySelector('#panel').open)
  assert.match(await page.locator('#content').textContent(),/快捷键/)
  const shortcutsOnBtn=page.locator('#content').getByRole('button',{name:'开启',exact:true})
  const shortcutsOffBtn=page.locator('#content').getByRole('button',{name:'关闭',exact:true})
  assert.equal(await shortcutsOnBtn.getAttribute('aria-pressed'),'true')
  assert.equal(await shortcutsOffBtn.getAttribute('aria-pressed'),'false')
  await shortcutsOffBtn.click()
  assert.equal(await shortcutsOnBtn.getAttribute('aria-pressed'),'false')
  assert.equal(await shortcutsOffBtn.getAttribute('aria-pressed'),'true')
  await page.screenshot({path:'/tmp/a11y-settings-shortcuts.png'})
  await page.locator('#close').click()
  await page.waitForFunction(()=>!document.querySelector('#panel').open)
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('neo-zen-settings-v1')).shortcuts),false)

  // Reload and verify setting persists, u/Space are disabled even on board focus, while Arrow keys & Enter still work
  await page.reload()
  await page.waitForFunction(()=>document.querySelector('#playfield').width===1920)
  await page.waitForFunction(()=>Number(document.querySelector('#move').textContent)===1)
  await page.locator('#mix').click()
  await page.waitForFunction(()=>document.querySelector('#panel').open)
  assert.equal(await page.locator('#content').getByRole('button',{name:'开启',exact:true}).getAttribute('aria-pressed'),'false')
  assert.equal(await page.locator('#content').getByRole('button',{name:'关闭',exact:true}).getAttribute('aria-pressed'),'true')
  await page.locator('#close').click()
  await page.waitForFunction(()=>!document.querySelector('#panel').open)

  await page.evaluate(()=>document.querySelector('#boardGrid [tabindex="0"]').focus())
  const pointBeforeArrow=await page.evaluate(()=>Number(document.activeElement.dataset.point))
  await page.keyboard.press('u')
  await page.keyboard.press(' ')
  await page.waitForTimeout(80)
  assert.equal(await page.locator('#move').textContent(),'1','u and Space must be disabled on board focus when shortcuts are off')

  // Arrow key + Enter must still navigate and place a stone on board focus
  await page.keyboard.press('ArrowRight')
  const pointAfterArrow=await page.evaluate(()=>Number(document.activeElement.dataset.point))
  assert.notEqual(pointAfterArrow,pointBeforeArrow,'ArrowRight must still move focus when shortcuts are off')
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>Number(document.querySelector('#move').textContent)===2)

  // Verify help text mentions board focus and Settings opt-out
  await page.locator('#menu').click()
  await page.locator('#panel button').filter({hasText:'玩法'}).first().click()
  assert.match(await page.locator('#content').textContent(),/聚焦棋盘.*设置.*快捷键/)
  await page.locator('#close').click()

  // Re-enable shortcuts in Settings and verify persistence
  await page.locator('#mix').click()
  await page.locator('#content').getByRole('button',{name:'开启',exact:true}).click()
  await page.locator('#close').click()
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('neo-zen-settings-v1')).shortcuts),true)

  // 8. Responsive HUD accessibility: WCAG 2.2 SC 1.4.4 (200% zoom / rem text) & SC 2.5.8 (>=24x24px targets)
  const hudPage=await browser.newPage({viewport:{width:1280,height:800}})
  hudPage.setDefaultTimeout(8000)
  hudPage.on('pageerror',err=>errors.push(err.message))
  hudPage.on('response',r=>{if(!r.ok()&&r.status()!==304)errors.push(r.url()+' '+r.status())})
  await hudPage.goto(url)
  await hudPage.waitForFunction(()=>document.querySelector('#playfield').width===1920)
  await hudPage.evaluate(async()=>{
    window.stats=(await import(new URL('main.js',document.baseURI))).diagnostics
  })

  const measureHud=()=>hudPage.evaluate(()=>{
    const vw=innerWidth,vh=innerHeight
    const rect=el=>{
      if(!el) return null
      const style=getComputedStyle(el)
      if(style.display==='none'||style.visibility==='hidden'||el.hidden) return null
      const r=el.getBoundingClientRect()
      if(r.width<=0||r.height<=0) return null
      return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}
    }
    const buttons=[...document.querySelectorAll('#dock button,#controls button,#replay button,#bowls button')]
      .map(b=>{
        const r=rect(b)
        return r?{id:b.id,width:r.width,height:r.height,left:r.left,top:r.top,right:r.right,bottom:r.bottom}:null
      }).filter(Boolean)
    const fonts={}
    for(const [k,sel] of [['match','#match'],['counter','.counter'],['em','#black em'],['small','#black small'],['stat','.stat'],['dock','#dock'],['nav','#controls']]) {
      const el=document.querySelector(sel)
      if(el) fonts[k]=parseFloat(getComputedStyle(el).fontSize)
    }
    return {
      vw,vh,
      hudTransform:getComputedStyle(document.querySelector('#hud')).transform,
      match:rect(document.querySelector('#match')),
      header:rect(document.querySelector('#hud header')),
      dock:rect(document.querySelector('#dock')),
      bowls:rect(document.querySelector('#bowls')),
      blackBowl:rect(document.querySelector('#blackBowl')),
      whiteBowl:rect(document.querySelector('#whiteBowl')),
      nav:rect(document.querySelector('#controls:not([hidden]), #replay:not([hidden])')),
      base:(()=>{const r=document.querySelector('#base').getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}})(),
      buttons,
      fonts,
    }
  })
  const overlaps=(a,b)=>Boolean(a&&b&&a.left<b.right-0.5&&a.right>b.left+0.5&&a.top<b.bottom-0.5&&a.bottom>b.top+0.5)
  const insideViewport=(r,vw,vh)=>r.left>=-0.5&&r.top>=-0.5&&r.right<=vw+0.5&&r.bottom<=vh+0.5

  // 8a. 1280x800 (100% zoom)
  const m100=await measureHud()
  assert.equal(m100.hudTransform,'none','#hud must not use scale transform at 1280x800')
  for(const b of m100.buttons) {
    assert.ok(b.width>=24&&b.height>=24,`1280x800 button #${b.id} (${b.width.toFixed(1)}x${b.height.toFixed(1)}) must be >=24x24`)
  }
  for(const [name,r] of Object.entries({match:m100.match,header:m100.header,dock:m100.dock,bowls:m100.bowls,nav:m100.nav})) {
    assert.ok(r&&insideViewport(r,1280,800),`1280x800 ${name} must stay inside viewport`)
  }
  assert.equal(overlaps(m100.match,m100.header),false,'1280x800 #match and header must not overlap')
  assert.equal(overlaps(m100.header,m100.dock),false,'1280x800 header and #dock must not overlap')
  await hudPage.screenshot({path:'/tmp/hud-1280x800-3d.png'})

  // Verify 200% text-only zoom (root font-size: 200%) scales rem HUD typography
  await hudPage.evaluate(()=>{document.documentElement.style.fontSize='200%'})
  const mTextZoom=await measureHud()
  for(const k of ['match','counter','em','small','stat','dock','nav']) {
    assert.ok(Math.abs(mTextZoom.fonts[k]/m100.fonts[k]-2)<0.05,`root 200% font-size should double ${k} font size`)
  }
  await hudPage.evaluate(()=>{document.documentElement.style.fontSize=''})

  // 8b. 1280x800 in 2D overhead mode: board must clear top HUD bars and bottom nav
  await hudPage.locator('#camera').click()
  await hudPage.waitForFunction(()=>window.stats().view===1)
  const m100Flat=await measureHud()
  assert.ok(m100Flat.base.top>=Math.max(m100Flat.header.bottom,m100Flat.dock.bottom)-0.5,'1280x800 2D board must clear top HUD')
  assert.ok(m100Flat.base.bottom<=m100Flat.nav.top+0.5,'1280x800 2D board must clear bottom nav')
  await hudPage.screenshot({path:'/tmp/hud-1280x800-2d.png'})

  // 8c. 640x400 (200% zoom of 1280x800) in 2D and 3D modes
  await hudPage.setViewportSize({width:640,height:400})
  await hudPage.waitForTimeout(120)
  const m200Flat=await measureHud()
  assert.equal(m200Flat.hudTransform,'none','#hud must not use scale transform at 640x400')
  for(const k of ['match','counter','em','small','stat','dock','nav']) {
    assert.ok(Math.abs(m200Flat.fonts[k]-m100.fonts[k])<0.5,`640x400 ${k} CSS font-size must match 100% zoom so 200% browser zoom doubles visual size`)
  }
  for(const b of m200Flat.buttons) {
    assert.ok(b.width>=24&&b.height>=24,`640x400 button #${b.id} (${b.width.toFixed(1)}x${b.height.toFixed(1)}) must be >=24x24`)
  }
  for(const [name,r] of Object.entries({match:m200Flat.match,header:m200Flat.header,dock:m200Flat.dock,bowls:m200Flat.bowls,nav:m200Flat.nav})) {
    assert.ok(r&&insideViewport(r,640,400),`640x400 ${name} must stay inside viewport`)
  }
  assert.equal(overlaps(m200Flat.match,m200Flat.header),false,'640x400 #match and header must not overlap')
  assert.equal(overlaps(m200Flat.header,m200Flat.dock),false,'640x400 header and #dock must not overlap')
  assert.equal(overlaps(m200Flat.match,m200Flat.dock),false,'640x400 #match and #dock must not overlap')
  assert.equal(overlaps(m200Flat.bowls,m200Flat.match),false,'640x400 #bowls and #match must not overlap')
  assert.equal(overlaps(m200Flat.bowls,m200Flat.nav),false,'640x400 #bowls and nav must not overlap')
  assert.ok(m200Flat.base.top>=Math.max(m200Flat.header.bottom,m200Flat.dock.bottom)-0.5,'640x400 2D board must clear top HUD')
  assert.ok(m200Flat.base.bottom<=m200Flat.nav.top+0.5,'640x400 2D board must clear bottom nav')
  assert.ok(m200Flat.blackBowl&&m200Flat.whiteBowl&&insideViewport(m200Flat.blackBowl,640,400)&&insideViewport(m200Flat.whiteBowl,640,400),'640x400 capture bowls must stay visible inside viewport')
  await hudPage.screenshot({path:'/tmp/hud-640x400-2d.png'})

  // Switch back to 3D at 640x400 and screenshot
  await hudPage.locator('#camera').click()
  await hudPage.waitForFunction(()=>window.stats().view===0)
  await hudPage.screenshot({path:'/tmp/hud-640x400-3d.png'})

  // 8d. Replay bar target sizes at 640x400
  await hudPage.locator('#modes').click()
  await hudPage.locator('#panel button').filter({hasText:'本地双人'}).first().click()
  await hudPage.locator('#pass').click()
  await hudPage.locator('#pass').click()
  await hudPage.locator('#judgement').waitFor()
  await hudPage.locator('#playback').click()
  await hudPage.waitForFunction(()=>!document.querySelector('#replay').hidden)
  const m200Replay=await measureHud()
  for(const b of m200Replay.buttons) {
    assert.ok(b.width>=24&&b.height>=24,`640x400 replay button #${b.id} (${b.width.toFixed(1)}x${b.height.toFixed(1)}) must be >=24x24`)
  }
  assert.ok(m200Replay.nav&&insideViewport(m200Replay.nav,640,400),'640x400 #replay must stay inside viewport')

  // 8e. 320x256 narrow viewport: >=24x24px targets, no overlap/clipping
  await hudPage.locator('#exitReplay').click()
  await hudPage.locator('#judgement').waitFor()
  await hudPage.locator('#again').click()
  await hudPage.setViewportSize({width:320,height:256})
  await hudPage.waitForTimeout(120)
  const m320=await measureHud()
  assert.equal(m320.hudTransform,'none','#hud must not use scale transform at 320x256')
  for(const b of m320.buttons) {
    assert.ok(b.width>=24&&b.height>=24,`320x256 button #${b.id} (${b.width.toFixed(1)}x${b.height.toFixed(1)}) must be >=24x24`)
  }
  for(const [name,r] of Object.entries({header:m320.header,dock:m320.dock,bowls:m320.bowls,nav:m320.nav})) {
    assert.ok(r&&insideViewport(r,320,256),`320x256 ${name} must stay inside viewport`)
  }
  assert.equal(overlaps(m320.header,m320.dock),false,'320x256 header and #dock must not overlap')
  assert.equal(overlaps(m320.header,m320.bowls),false,'320x256 header and #bowls must not overlap')
  assert.equal(overlaps(m320.bowls,m320.dock),false,'320x256 #bowls and #dock must not overlap')
  await hudPage.screenshot({path:'/tmp/hud-320x256-3d.png'})
  await hudPage.close()

  // 9. ARIA semantics: heading hierarchy, dialog labeling, HUD Label-in-Name (WCAG 2.5.3),
  //    #demo aria-pressed, active-turn aria-current & sr-only, settings fieldset/legend, slider aria-valuetext & focus ring
  const ariaPage=await browser.newPage({viewport:{width:1280,height:720}})
  ariaPage.setDefaultTimeout(8000)
  ariaPage.on('pageerror',err=>errors.push(err.message))
  ariaPage.on('response',r=>{if(!r.ok()&&r.status()!==304)errors.push(r.url()+' '+r.status())})
  await ariaPage.goto(url)
  await ariaPage.waitForFunction(()=>document.querySelector('#playfield').width===1920)

  // 9a. Single .sr-only <h1> inside <main id="room"> preceding any <h2>, and #panel aria-labelledby="panelTitle"
  const docSemantics=await ariaPage.evaluate(()=>{
    const h1s=[...document.querySelectorAll('h1')]
    const h2=document.querySelector('h2')
    const panel=document.querySelector('#panel')
    const panelTitle=document.querySelector('#panelTitle')
    return {
      h1Count:h1s.length,
      h1InMain:Boolean(h1s[0]&&document.querySelector('main#room')?.contains(h1s[0])),
      h1SrOnly:Boolean(h1s[0]?.classList.contains('sr-only')),
      h1Text:h1s[0]?.textContent?.trim(),
      h1BeforeH2:Boolean(h1s[0]&&h2&&(h1s[0].compareDocumentPosition(h2)&Node.DOCUMENT_POSITION_FOLLOWING)),
      panelLabelledBy:panel?.getAttribute('aria-labelledby'),
      panelTitleTag:panelTitle?.tagName,
      panelContainsTitle:Boolean(panel&&panelTitle&&panel.contains(panelTitle)),
    }
  })
  assert.equal(docSemantics.h1Count,1,'page must have exactly one <h1>')
  assert.equal(docSemantics.h1InMain,true,'<h1> must be inside <main id="room">')
  assert.equal(docSemantics.h1SrOnly,true,'<h1> must have .sr-only class')
  assert.equal(docSemantics.h1Text,'十三路围棋 · 云墨道场')
  assert.equal(docSemantics.h1BeforeH2,true,'<h1> must precede any <h2>')
  assert.equal(docSemantics.panelLabelledBy,'panelTitle')
  assert.equal(docSemantics.panelTitleTag,'H2')
  assert.equal(docSemantics.panelContainsTitle,true)

  // Helper to verify WCAG 2.5.3 Label in Name on all visible HUD buttons with visible text
  const assertHudLabelsInName=async context=>{
    const mismatches=await ariaPage.evaluate(()=>{
      const bad=[]
      for(const b of document.querySelectorAll('#hud button')) {
        if(b.hidden||getComputedStyle(b).display==='none') continue
        const visible=b.textContent.trim()
        const aria=b.getAttribute('aria-label')
        if(visible&&aria&&!aria.includes(visible)) {
          bad.push({id:b.id,visible,aria})
        }
      }
      return bad
    })
    assert.deepEqual(mismatches,[],`WCAG 2.5.3 mismatch (${context}): ${JSON.stringify(mismatches)}`)
  }
  await assertHudLabelsInName('initial 3D')

  // Verify specific HUD button labels & #camera 2D/3D toggle
  const readBtn=id=>ariaPage.locator('#'+id).evaluate(el=>({
    text:el.textContent.trim(),
    aria:el.getAttribute('aria-label'),
    title:el.getAttribute('title'),
    pressed:el.getAttribute('aria-pressed'),
    on:el.classList.contains('on'),
  }))
  const mixBtn=await readBtn('mix')
  assert.equal(mixBtn.text,'设置')
  assert.equal(mixBtn.aria,'设置：背景主题、音效与动效')
  assert.equal(mixBtn.title,'设置：背景主题、音效与动效')

  const cam3d=await readBtn('camera')
  assert.equal(cam3d.text,'2D')
  assert.equal(cam3d.aria,'2D 俯视切换')
  await ariaPage.locator('#camera').click()
  const cam2d=await readBtn('camera')
  assert.equal(cam2d.text,'3D')
  assert.equal(cam2d.aria,'3D 斜视切换')
  await assertHudLabelsInName('2D view')
  await ariaPage.locator('#camera').click()

  // 9b. #demo aria-pressed synced with .on and Label in Name in idle & active states
  const demoIdle=await readBtn('demo')
  assert.equal(demoIdle.text,'演武')
  assert.equal(demoIdle.aria,'演武：自动演武')
  assert.equal(demoIdle.pressed,'false')
  assert.equal(demoIdle.on,false)
  await ariaPage.locator('#demo').click()
  const demoActive=await readBtn('demo')
  assert.equal(demoActive.text,'暂停')
  assert.equal(demoActive.aria,'暂停演武，返回原局')
  assert.equal(demoActive.pressed,'true')
  assert.equal(demoActive.on,true)
  await assertHudLabelsInName('demo active')
  await ariaPage.locator('#demo').click()
  const demoRestored=await readBtn('demo')
  assert.equal(demoRestored.pressed,'false')
  assert.equal(demoRestored.on,false)

  // 9c. Active-turn aria-current="true" and .sr-only "当前落子" synced with .active
  await ariaPage.locator('#modes').click()
  await ariaPage.locator('#panel button').filter({hasText:'本地双人'}).first().click()
  await ariaPage.waitForFunction(()=>Number(document.querySelector('#move').textContent)===0)
  const readTurns=()=>ariaPage.evaluate(()=>({
    black:{
      active:document.querySelector('#black').classList.contains('active'),
      ariaCurrent:document.querySelector('#black').getAttribute('aria-current'),
      srText:document.querySelector('#black .sr-only')?.textContent?.trim(),
    },
    white:{
      active:document.querySelector('#white').classList.contains('active'),
      ariaCurrent:document.querySelector('#white').getAttribute('aria-current'),
      srText:document.querySelector('#white .sr-only')?.textContent?.trim(),
    },
  }))
  const turnBlack=await readTurns()
  assert.deepEqual(turnBlack,{
    black:{active:true,ariaCurrent:'true',srText:'当前落子'},
    white:{active:false,ariaCurrent:null,srText:''},
  })
  // Pass once to advance turn to White
  await ariaPage.locator('#pass').click()
  await ariaPage.waitForFunction(()=>Number(document.querySelector('#move').textContent)===1)
  const turnWhite=await readTurns()
  assert.deepEqual(turnWhite,{
    black:{active:false,ariaCurrent:null,srText:''},
    white:{active:true,ariaCurrent:'true',srText:'当前落子'},
  })

  // 9d. #pass Label in Name in finished & review states
  await ariaPage.locator('#pass').click()
  await ariaPage.locator('#judgement').waitFor()
  await ariaPage.locator('#inspect').click()
  await ariaPage.waitForFunction(()=>!document.querySelector('#judgement').open)
  const passFinished=await readBtn('pass')
  assert.equal(passFinished.text,'终局')
  assert.equal(passFinished.aria,'终局：查看结果')
  assert.equal(passFinished.title,'终局：查看结果')
  await assertHudLabelsInName('finished state')

  await ariaPage.locator('#pass').click()
  await ariaPage.locator('#judgement').waitFor()
  await ariaPage.locator('#correct').click()
  await ariaPage.waitForFunction(()=>!document.querySelector('#judgement').open)
  const passReview=await readBtn('pass')
  assert.equal(passReview.text,'确认')
  assert.equal(passReview.aria,'确认计分')
  await assertHudLabelsInName('review state')

  // 9e. Settings dialog (#panel via #mix): aria-labelledby title, fieldset/legend groups, zero raw text nodes,
  //     slider aria-valuetext init & input updates, and slider :focus-visible outline
  await ariaPage.locator('#mix').click()
  await ariaPage.waitForFunction(()=>document.querySelector('#panel').open)
  const settingsAudit=await ariaPage.evaluate(()=>{
    const panel=document.querySelector('#panel')
    const titleId=panel.getAttribute('aria-labelledby')
    const titleText=document.getElementById(titleId)?.textContent?.trim()
    const content=document.querySelector('#content')
    const rawTextNodes=[...content.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE&&n.nodeValue.trim().length>0).map(n=>n.nodeValue.trim())
    const fieldsets=[...content.querySelectorAll('fieldset')].map(fs=>({
      legend:fs.querySelector('legend')?.textContent?.trim(),
      hasLevels:Boolean(fs.querySelector('.levels')),
      buttons:[...fs.querySelectorAll('.levels button')].map(b=>({
        text:b.textContent.trim(),
        pressed:b.getAttribute('aria-pressed'),
      })),
    }))
    const levelsOutsideFieldset=[...content.querySelectorAll('.levels')].filter(el=>!el.closest('fieldset')).length
    const sliders=[...content.querySelectorAll('input[type="range"]')].map(el=>({
      ariaLabel:el.getAttribute('aria-label'),
      value:el.value,
      valuetext:el.getAttribute('aria-valuetext'),
    }))
    return {titleId,titleText,rawTextNodes,fieldsets,levelsOutsideFieldset,sliders}
  })
  assert.equal(settingsAudit.titleId,'panelTitle')
  assert.equal(settingsAudit.titleText,'画面与音效')
  assert.deepEqual(settingsAudit.rawTextNodes,[],'#content must not contain raw text nodes')
  assert.equal(settingsAudit.levelsOutsideFieldset,0,'all .levels rows must be inside a <fieldset>')
  assert.deepEqual(settingsAudit.fieldsets.map(f=>f.legend),['背景主题','音效开关','环境音','画面质量','动效强度','快捷键'])
  const themes=ariaPage.getByRole('group',{name:'背景主题'})
  const selectedTheme=()=>themes.getByRole('button',{pressed:true}).allTextContents()
  const background=()=>ariaPage.locator('#room').evaluate(el=>getComputedStyle(el).backgroundImage)
  const ink=await background()
  assert.deepEqual(await selectedTheme(),['水墨'])
  await themes.getByRole('button',{name:'清雅'}).click()
  assert.notEqual(await background(),ink)
  await ariaPage.locator('#close').click()
  await ariaPage.locator('#mix').click()
  assert.deepEqual(await selectedTheme(),['清雅'])
  await themes.getByRole('button',{name:'水墨'}).click()
  assert.equal(await background(),ink)
  assert.deepEqual(await selectedTheme(),['水墨'])
  for(const fs of settingsAudit.fieldsets) {
    assert.equal(fs.hasLevels,true,`fieldset ${fs.legend} must contain .levels`)
    assert.ok(fs.buttons.length>=2,`fieldset ${fs.legend} must have toggle buttons`)
    for(const b of fs.buttons) {
      assert.ok(b.pressed==='true'||b.pressed==='false',`button ${b.text} must have aria-pressed`)
    }
  }
  assert.equal(settingsAudit.sliders.length,3)
  assert.equal(settingsAudit.sliders[0].ariaLabel,'总音量')
  assert.equal(settingsAudit.sliders[0].valuetext,settingsAudit.sliders[0].value+'%')
  assert.equal(settingsAudit.sliders[1].ariaLabel,'环境音量')
  assert.equal(settingsAudit.sliders[1].valuetext,settingsAudit.sliders[1].value+'%')
  assert.equal(settingsAudit.sliders[2].ariaLabel,'视角缩放')
  assert.equal(settingsAudit.sliders[2].valuetext,settingsAudit.sliders[2].value+'×')

  // Focus first slider with keyboard to trigger :focus-visible and update value via ArrowRight
  const volSlider=ariaPage.getByRole('slider',{name:'总音量'})
  await volSlider.focus()
  await ariaPage.keyboard.press('ArrowRight')
  const volAfter=await volSlider.evaluate(el=>({
    value:el.value,
    valuetext:el.getAttribute('aria-valuetext'),
    outlineStyle:getComputedStyle(el).outlineStyle,
    outlineWidth:parseFloat(getComputedStyle(el).outlineWidth),
  }))
  assert.equal(volAfter.valuetext,volAfter.value+'%')
  assert.notEqual(volAfter.valuetext,settingsAudit.sliders[0].valuetext,'总音量 aria-valuetext must update on input')
  assert.notEqual(volAfter.outlineStyle,'none','range slider must have visible :focus-visible outline')
  assert.ok(volAfter.outlineWidth>=1,'range slider outline width must be >= 1px')

  const zoomSlider=ariaPage.getByRole('slider',{name:'视角缩放'})
  await zoomSlider.focus()
  await ariaPage.keyboard.press('ArrowRight')
  const zoomAfter=await zoomSlider.evaluate(el=>({
    value:el.value,
    valuetext:el.getAttribute('aria-valuetext'),
  }))
  assert.equal(zoomAfter.valuetext,zoomAfter.value+'×')
  assert.notEqual(zoomAfter.valuetext,settingsAudit.sliders[2].valuetext,'视角缩放 aria-valuetext must update on input')

  await ariaPage.screenshot({path:'/tmp/a11y-settings-aria-desktop.png'})
  await ariaPage.setViewportSize({width:390,height:844})
  await ariaPage.waitForTimeout(100)
  await ariaPage.screenshot({path:'/tmp/a11y-settings-aria-mobile.png'})
  await ariaPage.close()

  assert.deepEqual(errors,[])
  console.log('Accessibility tests passed: ARIA grid, single Tab stop, focus ring, reticle, clamped arrows, labels, live regions, review mode, ko/suicide alerts, scoped shortcuts, responsive HUD zoom/targets, and dialog/HUD/settings ARIA semantics')
  await page.close()
} finally {
  if(errors.length) console.error(errors)
  await browser.close()
}
