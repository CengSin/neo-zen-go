import assert from 'node:assert/strict'

export async function checkPosterQR(image,url) {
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
}
