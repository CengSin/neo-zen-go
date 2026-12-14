import {chromium} from 'playwright'
const b=await chromium.launch()
const page=await b.newPage()
page.on('pageerror',console.error)
page.on('console',m=>console.log(m.text()))
await page.goto(process.env.URL||'http://127.0.0.1:8093')
for(const [w,h] of [[1280,720],[390,844],[1440,900],[844,390]]) {
 await page.setViewportSize({width:w,height:h})
 await page.waitForTimeout(720)
 await page.screenshot({path:'/tmp/go'+w+'.png'})
}
await b.close()
