import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {start,play} from '../public/go.js'

const url=process.env.URL||'http://127.0.0.1:8093'
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
const preferences='neo-zen-settings-v1',game='neo-zen-local-v1',progress='neo-zen-tutorial-v1'
const history=[start()]
for(const p of [1,0,13,42,84,126,120,48]) history.push(play(history.at(-1),p,history))
const legacy={flat:true,quality:'standard',field:true,mute:true,tier:0,volume:37,aiTier:'advanced',humanColor:2}
const errors=[]
try {
  const context=await browser.newContext({viewport:{width:1440,height:900},storageState:{
    cookies:[],origins:[{origin:new URL(url).origin,localStorage:[
      {name:preferences,value:JSON.stringify(legacy)},
      {name:game,value:JSON.stringify({history,mode:'local',dead:[]})},
      {name:progress,value:'4'}
    ]}]
  }})
  async function open() {
    const page=await context.newPage()
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(url)
    await page.waitForSelector('#camera:enabled')
    return page
  }
  let page=await open()
  const read=key=>page.evaluate(key=>localStorage.getItem(key),key)
  async function checkBoard(paper) {
    const actual=await page.evaluate(()=>{
      const stage=document.querySelector('#stage3d').__stage3d
      if(stage&&document.querySelector('#stage').dataset.renderer==='webgl2') {
        if((stage.woodBodyMat.color.getHex()!==0x6e4e2e)!==stage.paper)
          throw new Error('Board edge does not match theme')
        if([stage.blackMat,stage.whiteMat].some(mat=>mat.vertexColors!==stage.paper))
          throw new Error('Stone shading does not match theme')
        return [stage.boardTop.material!==stage.boardMat,stage.plinthMesh.material!==stage.marbleMat,
          stage.surroundGroup.children.every(mesh=>mesh.material!==stage.metalMat)]
      }
      return ['base','slate','trim'].map(id=>{
        const canvas=document.getElementById(id)
        const x=canvas.width/2+20,y=id==='base'?30:20
        return canvas.getContext('2d').getImageData(x,y,1,1).data[1]>140
      })
    })
    assert.deepEqual(actual,[paper,paper,paper])
  }
  async function check(name) {
    await checkBoard(name==='清雅')
    const bowls=await page.locator('#bowls button').evaluateAll(buttons=>
      buttons.map(button=>getComputedStyle(button,'::after').backgroundImage))
    assert.equal(bowls.length,2)
    assert.equal(bowls[0]!==bowls[1],name==='清雅')
    const surfaces=await page.locator('#hud header,#dock,#controls,#bowls,#message,#panel').evaluateAll(nodes=>
      nodes.map(node=>{
        const style=getComputedStyle(node)
        const [r,g,b]=style.backgroundColor.match(/\d+/g).map(Number)
        return [node.id||'header',Math.min(r,g,b)>220 && style.textShadow==='none']
      }))
    assert.equal(surfaces.length,6)
    for(const [id,light] of surfaces) assert.equal(light,name==='清雅',id)
    if(name==='清雅') {
      await page.waitForFunction(()=>[...document.querySelectorAll('#content .levels')].every(row=>{
        const color=pressed=>getComputedStyle(row.querySelector('[aria-pressed='+pressed+']')).backgroundColor
        return color(true)!==color(false)
      }))
    }
    assert.equal(await page.locator('#room.paper').count(),Number(name==='清雅'))
    assert.deepEqual(await page.locator('#backgroundTheme [aria-pressed=true]').allTextContents(),[name])
  }
  async function choose(name) {
    await page.locator('#backgroundTheme').getByRole('button',{name}).click()
    await check(name)
  }
  async function reload() {
    await page.reload()
    await page.waitForSelector('#camera:enabled')
  }
  await page.click('#mix')
  await check('水墨')
  for(const [name,theme] of [['清雅','paper'],['水墨','ink']]) {
    const before=await read(game)
    await choose(name)
    assert.equal(await read(game),before)
    const stored=JSON.parse(await read(preferences))
    assert.deepEqual(stored,{...stored,...legacy,theme})
    await reload()
    await page.click('#mix')
    await check(name)
    await page.close()
    page=await open()
    await page.click('#mix')
    await check(name)
    await page.click('#close')
    await page.click('#camera')
    await page.waitForFunction(async()=> (await import('/main.js')).diagnostics().view===0)
    await checkBoard(theme==='paper')
    await page.click('#mix')
    await choose(theme==='paper'?'水墨':'清雅')
    await choose(name)
    await page.click('#close')
    await page.click('#camera')
    await page.waitForFunction(async()=> (await import('/main.js')).diagnostics().view===1)
    await checkBoard(theme==='paper')
    await page.click('#mix')
    assert.equal(await read(progress),'4')
    assert.equal(await page.textContent('#move'),'8')
    assert.equal(await page.textContent('#bTaken'),'1')
  }
  await page.evaluate(([key,prefs])=>localStorage.setItem(key,JSON.stringify({...prefs,theme:'unknown'})),[preferences,legacy])
  await reload()
  await page.click('#mix')
  await check('水墨')
  assert.equal(JSON.parse(await read(preferences)).volume,37)
  await page.click('#close')
  await page.click('#pass')
  await page.click('#pass')
  await page.click('#playback')
  await page.click('#next')
  await page.click('#mix')
  const finished=await read(game)
  for(const name of ['清雅','水墨','清雅']) await choose(name)
  await page.click('#close')
  assert.equal(await read(game),finished)
  assert.equal(await page.textContent('#move'),'1')
  await page.click('#next')
  assert.equal(await page.textContent('#move'),'2')
  await page.click('#exitReplay')
  await page.close()

  await context.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Unavailable','SecurityError')}})
  })
  page=await open()
  await page.click('#mix')
  await check('水墨')
  await choose('清雅')
  await page.click('#close')
  await page.click('#mix')
  await check('清雅')
  await page.click('#close')
  await page.click('#demo')
  assert.equal(await page.locator('#room.paper').count(),1)
  await page.click('#demo')
  assert.equal(await page.textContent('#move'),'0')
  await page.click('#pass')
  await page.click('#mix')
  await choose('水墨')
  await page.click('#close')
  await page.waitForFunction(()=>document.querySelector('#move').textContent==='2')
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}
