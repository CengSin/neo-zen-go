import {watchShareTraffic} from './poster.js'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {invitationUrl} from '../public/invitation.js'

const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'})
  const errors=[]
  watchShareTraffic(page,errors)
  page.on('pageerror',e=>errors.push(e.message))
  const base=process.env.URL||'http://127.0.0.1:8093'
  const game=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('neo-zen-local-v1')))
  const prefs=()=>page.evaluate(()=>localStorage.getItem('neo-zen-settings-v1'))
  const choose=text=>page.locator('#content button').filter({hasText:text}).tap()
  async function visit(source,phrase) {
    await page.goto(new URL(new URL(invitationUrl(source)).search,base).href)
    await page.waitForSelector('#panel:open')
    assert.equal(await page.textContent('#panelTitle'),'欢迎来到云墨道场')
    assert.ok((await page.textContent('#content')).includes(phrase))
    assert.equal(new URL(page.url()).search,'')
  }
  await visit('invite','邀你')
  await choose('人机开局')
  const initial=await game()
  assert.equal(initial.practice,true)
  assert.equal(initial.aiTier,'novice')
  assert.equal(initial.humanColor,1)
  assert.deepEqual(initial.history[0].board,Array(169).fill(0))
  await page.waitForSelector('#coach')
  await page.locator('[data-point="84"]').press('Enter')
  await page.waitForFunction(()=>document.querySelector('#move').textContent==='2')
  const original=await game()
  assert.equal(original.history[1].board[84],1)
  assert.equal(original.history[2].board[original.history[2].last],2)
  await page.evaluate(()=>{
    const key='neo-zen-settings-v1'
    localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),aiTier:'advanced',humanColor:2}))
  })
  const settings=await prefs()
  async function preserved() {
    const saved=await game()
    assert.deepEqual(saved.history.map(({clocks,...position})=>position),
      original.history.map(({clocks,...position})=>position))
    assert.equal(await page.textContent('#move'),'2')
    assert.equal(await prefs(),settings)
  }
  await visit('tutorial','学棋成果')
  await choose('新手教学')
  await page.tap('#practiceBoard [aria-label^="G6 "]')
  await page.waitForSelector('#advance')
  await page.tap('#leave')
  await preserved()
  await visit('invite','邀你')
  await choose('新手教学')
  assert.equal(await page.textContent('#advance'),'继续学习')
  assert.match(await page.textContent('#instruction'),/黑先，白后/)
  await page.tap('#advance')
  await page.tap('#practiceBoard [aria-label^="G7 "]')
  await page.waitForSelector('#practiceBoard .black')
  await page.tap('#leave')
  await preserved()
  await visit('report','十三路战报')
  await page.tap('#close')
  await preserved()
  await visit('invite','邀你')
  await choose('人机开局')
  assert.match(await page.textContent('#content'),/替换原对局存档/)
  await choose('取消')
  await preserved()
  await visit('report','十三路战报')
  await choose('人机开局')
  await choose('确认开始练习')
  await page.reload()
  await page.waitForSelector('#coach')
  assert.equal(await page.locator('dialog:open').count(),0)
  assert.deepEqual(await game(),initial)
  assert.equal(await prefs(),settings)
  await page.goto(new URL('?src=invite&src=report',base).href)
  await page.waitForSelector('#camera:enabled')
  assert.equal(await page.locator('dialog:open').count(),0)
  // A restored result must wait for the invitation and its confirmation to close.
  const finished={...original,finished:true,resigned:2}
  await page.evaluate(saved=>localStorage.setItem('neo-zen-local-v1',JSON.stringify(saved)),finished)
  await visit('tutorial','学棋成果')
  await choose('人机开局')
  assert.equal(await page.isVisible('#judgement'),false)
  await choose('取消')
  await page.waitForSelector('#judgement:open')
  assert.equal(await page.textContent('#outcome'),'黑中盘胜')
  assert.deepEqual(await game(),finished)
  assert.deepEqual(errors,[])
  console.log('Invitation flows passed')
} finally {
  await browser.close()
}
