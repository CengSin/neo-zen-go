import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {createRequire} from 'node:module'
import {invitationUrl} from '../public/invitation.js'

const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
try {
  for(const width of [1280,360]) {
    const page=await browser.newPage({viewport:{width,height:740},hasTouch:width<500,
      reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write']})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript({path:createRequire(import.meta.url).resolve('jsqr')})
    await page.goto(process.env.URL||'http://127.0.0.1:8093')
    await page.waitForSelector('#camera:enabled')
    const saved=()=>page.evaluate(()=>localStorage.getItem('neo-zen-local-v1'))
    const before=await saved()
    const click=text=>page.locator('#content button').filter({hasText:text}).click()
    async function open() {
      await page.click('#menu')
      await click('邀请朋友')
    }
    await open()
    const image=page.locator('#share img')
    await image.waitFor()
    assert.ok(await page.locator('#panel').evaluate(el=>el.scrollWidth<=el.clientWidth))
    const url=invitationUrl('invite')
    const download=page.waitForEvent('download')
    await click('保存图片')
    const data=await readFile(await (await download).path())
    assert.equal(await image.getAttribute('src'),'data:image/png;base64,'+data.toString('base64'))
    for(const size of [1080,540]) {
      const decoded=await image.evaluate(async(img,size)=>{
        const canvas=document.createElement('canvas')
        canvas.width=size
        canvas.height=size*1.5
        const ctx=canvas.getContext('2d')
        ctx.drawImage(img,0,0,size,canvas.height)
        if(size<img.naturalWidth) {
          const jpeg=new Image()
          jpeg.src=canvas.toDataURL('image/jpeg',.65)
          await jpeg.decode()
          ctx.drawImage(jpeg,0,0)
        }
        const pixels=ctx.getImageData(0,0,size,canvas.height)
        return window.jsQR(pixels.data,size,canvas.height)?.data
      },size)
      assert.equal(decoded,url)
    }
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
    assert.deepEqual(errors,[])
    await page.close()
  }
} finally {
  await browser.close()
}
