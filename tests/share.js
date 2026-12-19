import {checkPosterQR,watchShareTraffic,observePosters,checkInvitationPoster} from './poster.js'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'

const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
try {
  for(const [width,height] of [[1280,740],[360,740],[740,360]]) {
    const touch=width<1000
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,
      reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write']})
    const errors=[]
    watchShareTraffic(page,errors)
    page.on('pageerror',e=>errors.push(e.message))
    await observePosters(page)
    await page.goto(process.env.URL||'http://127.0.0.1:8093')
    await page.waitForSelector('#camera:enabled')
    const saved=()=>page.evaluate(()=>localStorage.getItem('neo-zen-local-v1'))
    const before=await saved()
    const press=button=>touch?button.tap():button.click()
    const click=text=>press(page.locator('#content button').filter({hasText:text}))
    async function open() {
      await press(page.locator('#menu'))
      await click('邀请朋友')
    }
    await open()
    const image=page.locator('#share img')
    await image.waitFor()
    await checkInvitationPoster(image,['十三路围棋','邀你来下一盘'],
      [[3,-3],[-4,3],[2,4]],[[-3,-3],[3,3],[-2,4]])
    const url='https://neo-zen-go.vercel.app/?src=invite'
    const download=page.waitForEvent('download')
    await click('保存图片')
    const data=await readFile(await (await download).path())
    assert.equal(await image.getAttribute('src'),'data:image/png;base64,'+data.toString('base64'))
    await checkPosterQR(image,url)
    const clipboard=()=>page.evaluate(()=>navigator.clipboard.readText())
    await click('复制链接')
    assert.equal(await clipboard(),url)
    await page.locator('#share textarea').last().fill('一起下棋吧')
    await click('复制配文')
    assert.equal(await clipboard(),'一起下棋吧')
    await page.keyboard.press('Escape')
    assert.equal(await saved(),before)

    await page.route('**/invite-qr.png',route=>route.abort(),{times:1})
    await page.reload()
    await page.waitForSelector('#camera:enabled')
    await open()
    await page.getByText('重试生成海报').waitFor()
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,
      value:{writeText:async()=>{throw new Error('denied')}}}))
    await click('复制链接')
    const selection=()=>page.evaluate(()=>window.getSelection().toString())
    assert.equal(await selection(),url)
    assert.match(await page.textContent('#share [role=status]'),/无法自动复制/)
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}))
    await click('复制配文')
    assert.match(await selection(),/十三路围棋/)
    await click('重试生成海报')
    await image.waitFor()
    await page.evaluate(()=>{HTMLAnchorElement.prototype.click=()=>{throw new Error('blocked')}})
    await click('保存图片')
    assert.match(await page.textContent('#share [role=status]'),/无法下载/)
    await click('返回棋盘')
    assert.equal(await page.locator('dialog:open').count(),0)
    assert.equal(await saved(),before)
    assert.deepEqual(errors,[])
    await page.close()
  }
} finally {
  await browser.close()
}
