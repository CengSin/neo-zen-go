import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {start,BLACK,WHITE} from '../public/go.js'
import {checkPosterQR,watchShareTraffic,observePosters} from './poster.js'

const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
try {
  const page=await browser.newPage({reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write']})
  const errors=[]
  watchShareTraffic(page,errors)
  page.on('pageerror',e=>errors.push(e.message))
  await observePosters(page)
  const url=process.env.URL||'http://127.0.0.1:8093'
  const click=id=>page.click('#'+id)
  async function load(state,options={}) {
    await page.evaluate(saved=>localStorage.setItem('neo-zen-local-v1',JSON.stringify(saved)),{
      history:[state],mode:'local',dead:[],...options
    })
    await page.reload()
    await page.waitForSelector('#camera:enabled')
  }
  const image=page.locator('#share img')
  async function report(kind,outcome,detail,player='') {
    await page.evaluate(()=>window.labels=[])
    assert.equal(await page.textContent('#outcome'),outcome)
    await click('report')
    await image.waitFor()
    const labels=await page.evaluate(()=>window.labels)
    for(const text of ['云 墨 道 场','扫码入道场','我的十三路战报',player?kind+' · '+player:kind,outcome,detail])
      assert.ok(labels.includes(text),JSON.stringify(labels))
    const caption=await page.locator('#share textarea').last().inputValue()
    assert.ok(caption.includes([kind,player,outcome].filter(Boolean).join('，')))
    if(!player) assert.doesNotMatch(caption,/我执/)
  }
  await page.goto(url)
  const s=start()
  s.board[15]=BLACK
  s.board[84]=WHITE
  await load(s)
  assert.equal(await page.isVisible('#report'),false)
  await click('pass')
  await click('pass')
  await page.waitForSelector('#report')
  const score='黑 1 目　白 7.5 目（含贴 6.5 目）'
  await report('本地双人','白胜 6.5 目',score)
  const link='https://neo-zen-go.vercel.app/?src=report'
  await checkPosterQR(image,link)
  await page.getByText('复制链接').click()
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),link)
  const pixels=()=>image.evaluate(img=>{
    const c=document.createElement('canvas')
    c.width=1080;c.height=1620
    const ctx=c.getContext('2d')
    ctx.drawImage(img,0,0)
    return [15,84].map(p=>Array.from(ctx.getImageData(540+(p%13-6)*46.2,770+(Math.floor(p/13)-6)*46.2,1,1).data))
  })
  assert.deepEqual(await pixels(),[[22,27,28,255],[255,254,250,255]])
  const poster=()=>image.evaluate(async img=>{
    await img.decode()
    const canvas=document.createElement('canvas')
    canvas.width=img.naturalWidth
    canvas.height=img.naturalHeight
    canvas.getContext('2d').drawImage(img,0,0)
    return canvas.toDataURL()
  })
  const original=await poster()
  await page.keyboard.press('Escape')
  await click('inspect')
  await click('mix')
  await page.getByRole('button',{name:'清雅'}).click()
  await click('close')
  await click('pass')
  await report('本地双人','白胜 6.5 目',score)
  assert.ok(await poster()===original,'Changing the room theme must preserve all poster pixels')
  await page.keyboard.press('Escape')
  await click('correct')
  await page.keyboard.press('Enter')
  await click('pass')
  await page.getByText('确认结果').click()
  await report('本地双人','黑胜 162.5 目','黑 169 目　白 6.5 目（含贴 6.5 目）')
  assert.deepEqual((await pixels())[1],[226,75,50,255])
  await page.getByText('返回结算').click()
  await click('playback')
  assert.equal(await page.isVisible('#report'),false)
  await click('exitReplay')
  await click('correct')
  await click('pass')
  await page.getByText('继续对局').click()
  assert.equal(await page.isVisible('#report'),false)
  assert.equal(await page.locator('#share img').count(),0)

  await page.setViewportSize({width:360,height:740})
  for(const humanColor of [BLACK,WHITE]) {
    const practice=humanColor===BLACK
    await load(s,{mode:'cpu',practice,humanColor,finished:true})
    await report(practice?'新手人机练习':'人机对弈','白胜 6.5 目',score,practice?'我执黑':'我执白')
    await click('close')
    await click('inspect')
  }
  await load({...s,move:2},{mode:'cpu',humanColor:BLACK,resigned:WHITE,finished:true})
  await report('人机对弈','黑中盘胜','白棋认输 · 第 2 手','我执黑')
  await click('close')
  const end=start()
  end.board=end.board.map((_,p)=>p%13<6?BLACK:WHITE)
  for(const p of [0,1,26,12,38,84]) end.board[p]=0
  end.turn=WHITE
  await load(end)
  await page.focus('#boardGrid [tabindex="0"]')
  await page.keyboard.press('Enter')
  await page.waitForSelector('#report')
  await page.route('**/report-qr.png',route=>route.abort(),{times:1})
  await click('report')
  await page.getByText('重试生成海报').waitFor()
  await click('close')
  await report('本地双人','白胜 19.5 目','黑 78 目　白 97.5 目（含贴 6.5 目）')
  await click('close')
  await click('again')
  await page.waitForFunction(()=>document.querySelector('#move').textContent==='0')
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}
