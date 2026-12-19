import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
try {
  for(const [width,height] of [[1280,720],[390,844],[844,390]]) {
    const touch=width<1000
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const press=selector=>touch?page.tap(selector):page.click(selector)
    const point=name=>press('#practiceBoard [aria-label^="'+name+' "]')
    const snapshot=()=>page.evaluate(()=>[
      localStorage.getItem('neo-zen-local-v1'),
      ...['move','bc','wc','matchType'].map(id=>document.getElementById(id).textContent)
    ])
    await page.goto(process.env.URL||'http://127.0.0.1:8093')
    await page.waitForSelector('#camera:enabled')
    assert.equal(await page.locator('dialog:open').count(),0)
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
    const initial=await page.textContent('#feedback')
    await point('G7')
    assert.notEqual(await page.textContent('#feedback'),initial)
    await press('#hint')
    assert.equal(await page.locator('.marked').count(),1)
    await point('G6')
    await press('#advance')
    await point('G7')
    await point('G7')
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
    await page.reload()
    await page.waitForSelector('#camera:enabled')
    await press('#learn')
    await press('#advance')
    assert.equal(await page.locator('#practiceBoard .black').count(),0)
    await point('G7')
    await point('G6')
    assert.equal(await page.locator('#practiceBoard .white').count(),1)
    await press('#leave')
    await press('#learn')
    assert.equal(await page.isVisible('#advance'),false)
    await press('#retry')
    assert.equal(await page.locator('#practiceBoard .black').count(),3)
    await page.keyboard.press('Escape')
    await page.waitForSelector('#panel',{state:'hidden'})
    assert.deepEqual(errors,[])
    await page.close()
    console.log('Tutorial passed',width,height)
  }
} finally { await browser.close() }
