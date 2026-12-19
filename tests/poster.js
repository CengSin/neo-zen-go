import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

// The local static game only needs same-origin reads. Never log request payloads.
export function watchShareTraffic(page,errors) {
  const origin=new URL(process.env.URL||'http://127.0.0.1:8093').origin
  page.on('request',request=>{
    const url=new URL(request.url())
    if(!['http:','https:'].includes(url.protocol)) return
    if(url.origin!==origin||request.method()!=='GET'||(!request.isNavigationRequest()&&url.search)||
      ['fetch','xhr','ping','eventsource'].includes(request.resourceType()))
      errors.push('Unexpected network request during sharing: '+request.resourceType())
  })
  page.on('websocket',()=>errors.push('Unexpected WebSocket during sharing'))
}

export async function observePosters(page) {
  await page.addInitScript({path:createRequire(import.meta.url).resolve('jsqr')})
  await page.addInitScript(()=>{
    const proto=CanvasRenderingContext2D.prototype
    const draw=proto.fillText
    window.labels=[]
    proto.fillText=function(...args){
      if(this.canvas.width===1080&&this.canvas.height===1620) window.labels.push(args[0])
      return draw.apply(this,args)
    }
  })
}

export async function checkInvitationPoster(image,headings,black,white) {
  const {labels,stones}=await image.evaluate(img=>{
    const canvas=document.createElement('canvas')
    canvas.width=1080
    canvas.height=1620
    const ctx=canvas.getContext('2d')
    ctx.drawImage(img,0,0)
    const stones={black:[],white:[]}
    for(let y=-6;y<=6;y++) for(let x=-6;x<=6;x++) {
      const rgb=ctx.getImageData(540+x*42,840+y*42,1,1).data.slice(0,3).join()
      if(rgb==='22,27,28') stones.black.push([x,y])
      if(rgb==='255,254,250') stones.white.push([x,y])
    }
    return {labels:window.labels,stones}
  })
  assert.deepEqual(labels,['云 墨 道 场',...headings,'扫码入道场','从第一手开始学围棋'])
  assert.deepEqual(stones,{black,white})
}

export async function checkPosterQR(image,url) {
  assert.equal(await image.page().inputValue('#share textarea[readonly]'),url)
  assert.ok(await image.page().locator('#panel').evaluate(el=>el.scrollWidth<=el.clientWidth))
  for(const [size,quality] of [[1080,null],[720,.70],[540,.65]]) {
    const decoded=await image.evaluate(async(img,[size,quality])=>{
      await img.decode()
      if(img.naturalWidth!==1080||img.naturalHeight!==1620) throw Error('Unexpected poster dimensions')
      const canvas=document.createElement('canvas')
      canvas.width=size
      canvas.height=size*1.5
      const ctx=canvas.getContext('2d')
      ctx.drawImage(img,0,0,size,canvas.height)
      if(quality!==null) {
        const jpeg=new Image()
        jpeg.src=canvas.toDataURL('image/jpeg',quality)
        if(!jpeg.src.startsWith('data:image/jpeg;')) throw Error('JPEG encoding unavailable')
        await jpeg.decode()
        ctx.drawImage(jpeg,0,0)
      }
      const pixels=ctx.getImageData(0,0,size,canvas.height)
      return window.jsQR(pixels.data,size,canvas.height)?.data
    },[size,quality])
    assert.equal(decoded,url,`${url} width=${size} quality=${quality??'PNG'}`)
  }
}
