import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const url=process.env.URL||'http://127.0.0.1:8093'
const args=process.env.TEST_HOST_IP?['--host-resolver-rules=MAP '+new URL(url).hostname+' '+process.env.TEST_HOST_IP]:[]
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined
const browser=await chromium.launch({args,executablePath})
const errors=[]

try {
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  page.setDefaultTimeout(8000)
  page.on('pageerror',err=>errors.push(err.message))
  page.on('response',r=>{if(!r.ok()&&r.status()!==304)errors.push(r.url()+' '+r.status())})

  // Hold ebony.webp briefly so we can assert procedural texture filtering before upgradeTextures finishes.
  let releaseEbony
  const ebonyGate=new Promise(resolve=>{releaseEbony=resolve})
  let ebonyIntercepted=false
  await page.route('**/ebony.webp',async route=>{
    ebonyIntercepted=true
    await ebonyGate
    await route.continue()
  })

  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>Boolean(document.querySelector('#stage3d')?.__stage3d))

  const readTextureState=()=>page.evaluate(async()=>{
    const {LinearFilter,LinearMipmapLinearFilter}=await import('/vendor/three.module.js')
    const s=document.querySelector('#stage3d').__stage3d
    const maxCap=s.renderer.capabilities.getMaxAnisotropy()
    const expectedAniso=Math.max(1,Math.min(8,maxCap))
    const {map,roughnessMap,albedo}=s.boardTex
    // Sample a clean wood pixel near a cell center on the albedo canvas
    const ac=albedo.getContext('2d')
    const px=ac.getImageData(Math.round(albedo.width*0.5+40),Math.round(albedo.height*0.5+40),1,1).data
    return {
      LinearFilter,
      LinearMipmapLinearFilter,
      maxCap,
      expectedAniso,
      mapVersion:map.version,
      map:{
        generateMipmaps:map.generateMipmaps,
        minFilter:map.minFilter,
        magFilter:map.magFilter,
        anisotropy:map.anisotropy,
      },
      roughnessMap:{
        generateMipmaps:roughnessMap.generateMipmaps,
        minFilter:roughnessMap.minFilter,
        magFilter:roughnessMap.magFilter,
        anisotropy:roughnessMap.anisotropy,
      },
      woodSampleRgb:[px[0],px[1],px[2]],
      boardMat:{
        roughness:s.boardMat.roughness,
        clearcoat:s.boardMat.clearcoat,
      },
    }
  })

  const before=await readTextureState()
  assert.equal(ebonyIntercepted,true,'ebony.webp request should be intercepted before upgrade')

  // Verify trilinear mipmaps and capability-capped anisotropy BEFORE ebony.webp upgrade.
  for(const key of ['map','roughnessMap']) {
    assert.equal(before[key].generateMipmaps,true,`${key}.generateMipmaps must be true before upgrade`)
    assert.equal(before[key].minFilter,before.LinearMipmapLinearFilter,`${key}.minFilter must be LinearMipmapLinearFilter before upgrade`)
    assert.equal(before[key].magFilter,before.LinearFilter,`${key}.magFilter must be LinearFilter before upgrade`)
    assert.equal(before[key].anisotropy,before.expectedAniso,`${key}.anisotropy must be capped to min(8, maxAnisotropy) before upgrade`)
  }
  // Procedural honey-kaya wood should be warm (R > G > B) and brighter than legacy dark ebony.
  assert.ok(before.woodSampleRgb[0]>before.woodSampleRgb[1]&&before.woodSampleRgb[1]>before.woodSampleRgb[2],'procedural wood should have warm honey-kaya hue')

  // Release ebony.webp and wait for upgradeBoardWithEbony to bump texture version.
  releaseEbony()
  await page.waitForFunction(prev=>document.querySelector('#stage3d').__stage3d.boardTex.map.version>prev,before.mapVersion)

  const after=await readTextureState()
  for(const key of ['map','roughnessMap']) {
    assert.equal(after[key].generateMipmaps,true,`${key}.generateMipmaps must remain true after ebony.webp upgrade`)
    assert.equal(after[key].minFilter,after.LinearMipmapLinearFilter,`${key}.minFilter must remain LinearMipmapLinearFilter after ebony.webp upgrade`)
    assert.equal(after[key].magFilter,after.LinearFilter,`${key}.magFilter must remain LinearFilter after ebony.webp upgrade`)
    assert.equal(after[key].anisotropy,after.expectedAniso,`${key}.anisotropy must remain capped to min(8, maxAnisotropy) after ebony.webp upgrade`)
  }
  assert.ok(after.woodSampleRgb[0]>after.woodSampleRgb[1]&&after.woodSampleRgb[1]>after.woodSampleRgb[2],'upgraded honey-kaya wood should keep warm hue')

  // Switch to 2D overhead view and verify overhead board roughness/clearcoat anti-glare calibration and dark-bronze grid contrast.
  await page.locator('#camera').click()
  await page.waitForFunction(()=>document.querySelector('#stage3d').__stage3d.viewT===1)
  await page.waitForTimeout(150)

  const overhead=await page.evaluate(()=>{
    const s=document.querySelector('#stage3d').__stage3d
    const {albedo}=s.boardTex
    const ac=albedo.getContext('2d')
    // Sample grid line at tengen center and clean wood offset from tengen
    const mid=albedo.width>>1
    const gridPx=ac.getImageData(mid,mid+50,1,1).data
    const woodPx=ac.getImageData(mid+50,mid+50,1,1).data
    const relLum=([r,g,b])=>{
      const lin=c=>{c/=255;return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4}
      return 0.2126*lin(r)+0.7152*lin(g)+0.0722*lin(b)
    }
    const wl=relLum(woodPx), gl=relLum(gridPx)
    return {
      clearcoat:s.boardMat.clearcoat,
      roughness:s.boardMat.roughness,
      albedoGridContrast:(Math.max(wl,gl)+0.05)/(Math.min(wl,gl)+0.05),
      gridDarkerThanWood:gl<wl,
    }
  })
  assert.equal(overhead.clearcoat,0,'2D overhead board clearcoat must be 0 to prevent glare')
  assert.ok(overhead.roughness>=0.85,`2D overhead board roughness (${overhead.roughness}) must be >= 0.85`)
  assert.equal(overhead.gridDarkerThanWood,true,'dark-bronze ink grid must be darker than honey-kaya wood')
  assert.ok(overhead.albedoGridContrast>=3.0,`grid vs wood albedo contrast (${overhead.albedoGridContrast.toFixed(2)}) must be >= 3.0`)

  assert.deepEqual(errors,[])
  console.log('Board texture trilinear mipmaps, capped anisotropy (before/after upgrade), overhead anti-glare, and dark-bronze grid contrast passed')
} finally {
  if(errors.length) console.error(errors)
  await browser.close()
}
