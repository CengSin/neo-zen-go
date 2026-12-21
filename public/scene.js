import {N,points,group,score} from './go.js'

import {Ritual} from './ritual.js'
import {Influence} from './field.js'
import {Mist,pressure} from './mist.js'

import {camera,side,overhead} from './camera.js'
import {Table} from './table.js'
import {Stage3D} from './stage3d.js'

export const positions=side.grid,flatPositions=overhead.grid
const tau=2*Math.PI
const jade='#9bdabc'
const atlas=new Image()
atlas.decoding='async'
atlas.src='dojo.jpg'
const ebony=new Image()
ebony.decoding='async'
ebony.src='ebony.webp'
const slateImg=new Image()
slateImg.decoding='async'
slateImg.src='slate.webp'
for(const img of [atlas,ebony,slateImg]) img.addEventListener('error',()=>{},{once:true})
function surface(w,h,k=1) {
  const canvas=document.createElement('canvas')
  canvas.width=w*k;canvas.height=h*k
  const ctx=canvas.getContext('2d')
  ctx.scale(k,k)
  return ctx
}
function oval(c,x,y,a,b,fill,stroke,width=1) {
  c.beginPath(); c.ellipse(x,y,a,b,0,0,tau)
  if(fill) {c.fillStyle=fill;c.fill()}
  if(stroke) {c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
}
function glow(c,x,y,w,h,color,alpha) {
  c.save();c.globalAlpha*=alpha;c.translate(x,y);c.scale(w,h)
  const g=c.createRadialGradient(0,0,0,0,0,1)
  g.addColorStop(0,color);g.addColorStop(.42,color+'77');g.addColorStop(1,color+'00')
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
}
// Ellipsoidal material samples retain the reflected soft boxes in the source.
const materials=[null,[[505,356.4,18.5,12],[591.6,432,19.7,13.1],[422,309.5,17.6,11.2],[787,458.3,20,13.5]],
 [[772.9,332.8,18.3,11.45],[547.8,380.3,19.3,12.9],[682.3,288.9,17.3,11.1],[541,459.3,20.1,13.9],[430.6,267.6,17.1,10.7]]]
// Keep the soft-box reflections in material space. Project the upper and
// lower parts of each stone separately so the lip recedes as the eye rises.
const caps=[null,[],[]],paperCaps=[null,[],[]],lips=[]
function cap(color,i,paper) {
  const cache=(paper?paperCaps:caps)[color]
  if(cache[i]) return cache[i]
  const [u,v,w,b]=materials[color][i]
  const c=surface(42,42,3)
  c.translate(21,21)
  oval(c,0,0,20,20,color===1?'#08080a':'#bbb8b0')
  c.clip()
  const hasAtlas=atlas.complete&&atlas.naturalWidth>0
  if(hasAtlas&&color===2) {
    c.drawImage(atlas,u-w,v-b,w*2,b*2,-20,-20,40,40)
    const jadeLift=c.createRadialGradient(-4,-5,2,0,0,20)
    jadeLift.addColorStop(0,'rgba(255,253,246,0.44)')
    jadeLift.addColorStop(.65,'rgba(248,244,234,0.28)')
    jadeLift.addColorStop(1,'rgba(232,226,214,0.12)')
    c.fillStyle=jadeLift;c.fillRect(-20,-20,40,40)
  } else {
    const base=c.createRadialGradient(-5,-7,1,0,0,20)
    if(color===1) {base.addColorStop(0,'#141312');base.addColorStop(.30,'#050507');base.addColorStop(1,'#010102')}
    else {base.addColorStop(0,'#fffdf8');base.addColorStop(.65,'#ece8dc');base.addColorStop(1,'#c6c0b2')}
    c.fillStyle=base;c.fillRect(-20,-20,40,40)
  }
  const rim=c.createLinearGradient(0,-20,0,20)
  rim.addColorStop(0,color===1?'#fff4e408':'#fffdf62e')
  rim.addColorStop(.24,color===1?'#ffe8cc02':'#fff8ec08')
  rim.addColorStop(.85,'#18090000')
  rim.addColorStop(1,color===1?'#2a1a0c28':'#25170644')
  c.fillStyle=rim;c.fillRect(-20,-20,40,40)
  c.scale(20,20)
  const sheen=c.createRadialGradient(-.16,-.26,.08,0,0,1)
  sheen.addColorStop(0,color===1?'#d8cfc208':'#fffdf548')
  sheen.addColorStop(.74,color===1?'#02020466':'#e6dccb18')
  sheen.addColorStop(.94,color===1?'#01010299':'#5c524236')
  sheen.addColorStop(1,color===1?'#4a423828':'#f4e6c63a')
  c.fillStyle=sheen;c.fillRect(-1,-1,2,2)
  if(paper) {
    const light=c.createRadialGradient(-.26,.30,.02,0,0,1)
    light.addColorStop(0,color===1?'#85928e88':'#fffef6b0')
    light.addColorStop(.64,color===1?'#3642465c':'#fffbf331')
    light.addColorStop(.88,color===1?'#10171b80':'#63554130')
    light.addColorStop(1,color===1?'#50555970':'#45362685')
    c.fillStyle=light;c.fillRect(-1,-1,2,2)
  }
  if(hasAtlas||color===1) cache[i]=c.canvas
  return c.canvas
}
function lip(color) {
  if(lips[color]) return lips[color]
  const c=surface(42,42,2),g=c.createLinearGradient(1,0,41,0)
  const colors=color===1?['#1f1c19','#050506','#121110','#040405','#2c251d']:['#9f9383','#d4cbbb','#a79a83','#dcd4c1','#a49480']
  colors.forEach((v,i)=>g.addColorStop(i/4,v))
  oval(c,21,21,20,20,g,'#08090983',.65)
  return lips[color]=c.canvas
}
function stone(c,view,p,color,lift=0,specular=true,paper=false) {
  const a=view.grid[p]
  const center=lift?view.project(a.worldX,a.worldY,5+lift):a.center
  const {x,y,scale}=center
  const i=(p+Math.floor(p/N)*3)%materials[color].length
  const r=19.8*scale*(1+lift*.003),h=r*a.roundness
  const rim=3.1*scale*view.cos
  c.drawImage(lip(color),x-r,y-h+rim,2*r,2*h)
  c.drawImage(cap(color,i,paper),x-r,y-h,2*r,2*h)
  if(specular) {
    c.globalAlpha*=color===1?.12*(1-.25*view.t):.24*(1-.28*view.t)
    const w=r*(color===1?.24:.52),b=h*(color===1?.17+.08*view.t:.34+.16*view.t)
    c.drawImage(reflection,x-w-r*(.30*view.t+.12+a.worldX/1200),y-b-h*(.44-.08*view.t),2*w,2*b)
  }
}
function highlight() {
  const c=surface(32,32,2)
  glow(c,16,16,16,16,'#fff6ea',1)
  return c.canvas
}
const reflection=highlight()
// Directional penumbra shadow aligned with 3D keyLight (-220,-340,680) -> (+X, +Y) world = (+screenX, -screenY) in 2D.
const SHADOW_ANGLE_2D=Math.atan2(-340,220)
const SHADOW_COS_2D=Math.cos(SHADOW_ANGLE_2D)
const SHADOW_SIN_2D=Math.sin(SHADOW_ANGLE_2D)
function contact() {
  const c=surface(104,104,2)
  c.save()
  c.translate(52,52)
  c.rotate?.(SHADOW_ANGLE_2D)
  // Soft elongated penumbra tail projecting toward upper-right.
  glow(c,18,0,34,21,'#0c0703',.46)
  // Mid directional shadow core.
  glow(c,9,0,25,18,'#0a0602',.68)
  // Tight contact umbra directly beneath stone base.
  glow(c,2,0,19,17,'#060402',.86)
  c.restore()
  return c.canvas
}
const shade=contact()
function shadow(c,a,cluster=0,t=0) {
  const {x,y,scale:s,slope}=a,h=s*slope
  const shift=5.0*t*s
  const sx=x+shift*SHADOW_COS_2D, sy=y+shift*SHADOW_SIN_2D*slope
  c.drawImage(shade,sx-52*s,sy-52*h,104*s,104*h)
  if(cluster>0) {
    const prev=c.globalAlpha
    c.globalAlpha*=Math.min(.26,.11+cluster*.05)
    c.drawImage(shade,sx-44*s,sy-44*h,88*s,88*h)
    c.globalAlpha=prev
  }
}
function inspect(c,state,p,positions,paper) {
  const {stones,air}=group(state.board,p)
  for(const s of stones) {
    const {center:{x,y,scale},roundness}=positions[s]
    oval(c,x,y,20*scale,20*scale*roundness,null,paper?(state.board[s]===1?'#b1f4db':'#12635b'):'#d5e6d285',paper?2:1)
  }
  for(const a of air) {
    const {x,y,slope}=positions[a]
    const r=paper?6.5:5.5
    if(paper) oval(c,x,y,8,8*slope,'#fff7dc')
    oval(c,x,y,r,r*slope,air.size===1?'#ffb285':jade,'#0e231d',2)
  }
}

// One short, low-contrast ripple on landing.
function impact(c,state,u,level,positions) {
  const {last,board,removed}=state
  const a=positions[last],s=a.scale, white=board[last]===2
  const shade=white?'#e3edea':'#0b1118'
  const r=s*(18+Math.sqrt(u)*(removed.length>=4?98:48))
  c.save()
  c.globalAlpha=Math.sqrt(level)*(1-u)**2
  const h=r*a.slope
  oval(c,a.x,a.y,r,h,null,shade,1.6)
  oval(c,a.x,a.y,r+3,h+3*a.slope,null,'#e0dbc35e',.85)
  c.restore()
}
// A soft amber pinprick at each playable intersection.
function spark() {
  const c=surface(36,28,2)
  glow(c,18,14,12,8,'#ffc676',.48)
  oval(c,18,14,2.5,1.7,'#fff1c2')
  return c.canvas
}

export class Scene {
  constructor(stones,fx) {
    this.pieces=stones
    this.playfield=fx
    this.view=side
    this.phase=0
    this.quality='high'
    this.qualityScale=1
    this.autoEconomy=false
    this.autoEconomyLocked=false
    this.onQualityChange=null
    this.drawStone=(c,p,color,lift)=>{
      const alpha=c.globalAlpha
      stone(c,this.view,p,color,lift,this.quality!=='eco',this.theme==='paper')
      c.globalAlpha=alpha
    }
    this.hover=-1;this.intensity=.8;this.review=false
    this.boardFocused=false;this.focusPoint=-1
    this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
    this.impact=null
    this.ghost=surface(64,56,2)
    this.spark=spark()
    this.cover=0
    this.rafId=0
    this._dirty=false
    this._loop=null
  }
  get dirty() {return this._dirty}
  set dirty(value) {
    this._dirty=Boolean(value)
    if(this._dirty) this.wake()
  }
  wake() {
    if(!this._loop||this.rafId||document.hidden) return
    this.rafId=requestAnimationFrame(this._loop)
  }
  shouldContinue(now) {
    if(this.state&&(this.dirty||this.aura?.dirty)) return true
    if(this.ritual?.dirty) return true
    if(this.phase!==this.target) return true
    if(this.impact!==null) return true
    const ritual=this.ritual
    if(ritual&&(ritual.moves.length>0||Boolean(ritual.counting)||
      (ritual.animated&&(ritual.ko.length>0||now-ritual.shock<2000)))) return true
    if(this.state&&this.motion&&this.intensity>0&&this.cover<1&&this.state.passes<2) return true
    return false
  }
  _syncEconomyClass() {
    const room=document.getElementById('room')
    room?.classList.toggle('economy',this.quality==='eco'||this.autoEconomy)
  }
  _apply2DCanvasScales() {
    const q=this.qualityScale
    if(this.stones) {
      this.stones.canvas.width=Math.round(1600*q)
      this.stones.canvas.height=Math.round(1200*q)
      this.stones.setTransform(2*q,0,0,2*q,-480*q,-120*q)
    }
    if(this.lights) {
      this.lights.canvas.width=Math.round(1600*q)
      this.lights.canvas.height=Math.round(1200*q)
      this.lights.setTransform(2*q,0,0,2*q,-480*q,-120*q)
      this.lit=false
    }
    if(this.fx) {
      this.fx.canvas.width=Math.round(1920*q)
      this.fx.canvas.height=Math.round(1080*q)
      this.fx.setTransform(1.5*q,0,0,1.5*q,0,0)
      this.hasGuides=false
    }
  }
  setQuality(quality,manual=false) {
    const q=['high','standard','eco'].includes(quality)?quality:'high'
    this.quality=q
    this.qualityScale={high:1,standard:.75,eco:.5}[q]
    if(manual) {
      this.autoEconomy=false
      if(q==='high'||q==='standard') this.autoEconomyLocked=true
    } else if(q==='eco') {
      this.autoEconomy=false
    }
    this._syncEconomyClass()
    this._apply2DCanvasScales()
    if(this.stage3d&&this.use3D) this.stage3d.setQuality(q)
    if(this.aura) {
      this.aura.setQuality(q)
      if(this.use3D&&this.stage3d) this.stage3d.setEmber(this.aura.emberOpacity??0)
    }
    if(this.ritual) this.ritual.resize()
    if(this.mist) this.mist.setQuality(q,manual)
    this.dirty=true
    if(this.state) {
      this.paint()
      if(this.fx) this.frame(performance.now())
    }
    this.onQualityChange?.(this.quality,this.autoEconomy)
  }
  setTier(tier) {
    this.tier=tier
    this.intensity=[0,.42,.8,1][tier]
    this.dirty=true
    if(!tier&&this.impact!==null) {
      this.impact=null;this.paint()
    }
    if(this.aura) this.aura.dirty=true
    if(this.ritual) this.ritual.dirty=true
  }
  get motion() {return !this.reducedMotion.matches}
  get positions() {return this.view.grid}
  setTheme(theme) {
    this.theme=theme
    if(!this.table) return
    this.syncTheme()
    if(this.state) this.paint()
    this.dirty=true
  }
  syncTheme() {
    const paper=this.theme==='paper'
    if(this.use3D) this.stage3d.setPaper(paper)
    else this.table.setPaper(paper)
  }
  setView(flat) {
    this.target=Number(flat)
    this.hover=-1
    this.tick=performance.now()
    if(!this.ritual.animated) this.advance(this.tick)
    this.wake()
  }
  advance(now) {
    const elapsed=Math.max(0,now-this.tick)
    this.tick=now
    const dir=this.target?1:-1
    // Reversing mid-flight retraces the same arc without resetting the pose.
    this.phase=this.ritual.animated?Math.min(1,Math.max(0,this.phase+dir*elapsed/1450)):this.target
    const t=(1-Math.cos(Math.PI*this.phase))/2
    const moving=this.phase!==this.target
    this.view=t===1?overhead:t===0?side:camera(t)
    this.syncTheme()
    if(!this.use3D) this.table.position(this.view)
    this.layout(t)
    this.ritual.setView(this.positions)
    if(this.use3D) {
      this.stage3d.setMoving(moving)
      this.stage3d.syncCamera(this.view)
      this.stage3d.render()
    } else if(this.state) this.paint()
    if(this.mist) this.mist.refresh=true
    this.dirty=true
  }
  _init2DStones() {
    if(this.stones||!this.pieces) return
    this.stones=this.pieces.getContext('2d')
    this._apply2DCanvasScales()
  }
  _syncStageInfluence() {
    if(!this.use3D||!this.stage3d||!this.aura) return false
    const visible=Boolean(this.aura.visible)
    const opacity=visible?0.42+this.intensity*0.51:0
    return Boolean(this.stage3d.setInfluence?.(this.aura.base,this.aura.texels,visible,opacity))
  }
  _enterFallback() {
    this.use3D=false
    this.stageEl?.classList.remove('webgl3d')
    if(this.stageEl) this.stageEl.dataset.renderer='canvas'
    if(this.theme) this.syncTheme()
    this.table?.paintSurfaces(slateImg,ebony)
    this.table?.position(this.view)
    this._init2DStones()
    if(this.aura?.visible) {
      if(this.base&&this.aura.base!==this.base) this.aura.update?.(this.base,true)
      else this.aura.upload?.()
      this.aura.dirty=true
    }
    if(this.state) this.paint()
    this.dirty=true
  }
  _exitFallback() {
    if(!this.stage3d) return
    this.use3D=true
    this.stageEl?.classList.add('webgl3d')
    if(this.stageEl) this.stageEl.dataset.renderer='webgl2'
    if(this.theme) this.syncTheme()
    this.stage3d.setQuality(this.quality)
    this.stage3d.syncCamera(this.view)
    this._syncStageInfluence()
    if(this.state) this.paint()
    else this.stage3d.render()
    this.dirty=true
  }
  async init(cue,flat,layout) {
    this.layout=layout
    this.mist=null
    this.stageEl=document.getElementById('stage')
    this.ritual=new Ritual(this,positions,this.drawStone,cue)
    this.aura=new Influence(document.getElementById('aura'),()=>{this.dirty=true})
    this.aura.setQuality(this.quality)

    // Attempt unified Three.js WebGL2 PBR stage; fall back cleanly to Canvas 2D if unavailable.
    this.use3D=false
    this.stage3d=null
    const stage3dCanvas=document.getElementById('stage3d')
    if(stage3dCanvas) {
      try {
        this.stage3d=new Stage3D(stage3dCanvas,{
          quality:this.quality,
          onContextLost:()=>this._enterFallback(),
          onContextRestored:()=>this._exitFallback(),
        })
        this.use3D=true
        this.stageEl.classList.add('webgl3d')
        this.stageEl.dataset.renderer='webgl2'
        this.stage3d.upgradeTextures(ebony,slateImg)
      } catch {
        this.stage3d=null
        this.use3D=false
      }
    }

    if(!this.use3D) {
      this.stageEl.classList.remove('webgl3d')
      this.stageEl.dataset.renderer='canvas'
      this.table=new Table(slateImg,ebony,false)
      this._init2DStones()
    } else {
      // Lazy table keeps geometry/aura plane transforms synced without allocating 2D canvases.
      this.table=new Table(slateImg,ebony,true)
    }

    if(!atlas.complete) {
      atlas.addEventListener('load',()=>{
        if(!atlas.naturalWidth) return
        const refresh=()=>{
          for(const cache of [caps,paperCaps]) cache[1].length=cache[2].length=0
          if(!this.use3D&&this.state) this.paint()
        }
        if(atlas.decode) atlas.decode().then(refresh,()=>{})
        else refresh()
      },{once:true})
    }

    // Limit the frequently repainted lights layer to the footprint of the grid.
    this.lights=document.getElementById('lights').getContext('2d')
    this.fx=this.playfield.getContext('2d')
    this._apply2DCanvasScales()
    this._syncEconomyClass()
    this.phase=this.target=Number(flat)
    this.tick=performance.now()
    this.advance(this.tick)
    this._loop=now=>{
      this.rafId=0
      const moving=this.phase!==this.target
      if(moving) this.advance(now)
      this.ritual.frame(now)
      if(this.state && (this.dirty || this.aura.dirty || this.impact!==null || this.motion && this.cover<1 && this.state.passes<2 && this.intensity) && (!this.prev || now-this.prev>22 || this.dirty || this.aura.dirty || this.impact!==null)) {
        const surge=this.motion?Math.max(0,1-(now-this.ritual.shock)/2000):0
        const tension=Math.max(this.ritual.tension,surge)
        const refreshed=this.mist?.render(now,this.intensity,this.motion,this.clearMist&&!this.cover,this.cover,tension,surge,this.view.t,this.view)
        if(refreshed||this.aura.dirty) {
          this.aura.render(now,this.intensity,tension,this.motion,this.use3D)
          if(this.use3D) {
            const emberChanged=this.stage3d.setEmber(this.aura.emberOpacity??0)
            const fieldChanged=this._syncStageInfluence()
            if((emberChanged||fieldChanged)&&!moving) this.stage3d.render()
          }
        }
        if(this.mist&&(refreshed||moving)) this.paintLights(this.motion?now/1000:0)
        if(this.dirty||this.impact!==null) this.frame(now)
        this.prev=now;this.dirty=false
      }
      // Camera motion can already have queued a frame via the dirty setter.
      if(this.shouldContinue(now)) this.wake()
    }
    this.reducedMotion.addEventListener?.('change',()=>{
      if(!this.motion&&this.impact!==null) {
        this.impact=null
        if(this.state) this.paint()
      }
      if(this.aura) this.aura.dirty=true
      if(this.ritual) this.ritual.dirty=true
      this.dirty=true
    })
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden && this.shouldContinue(performance.now())) this.wake()
    })
    if(this.shouldContinue(this.tick)) this.wake()
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      this.mist=new Mist({
        quality:this.quality,
        locked:this.autoEconomyLocked,
        onAutoEconomy:active=>{
          this.autoEconomy=active
          this._syncEconomyClass()
          this.dirty=true
          this.onQualityChange?.(this.quality,this.autoEconomy)
        },
        onRestore:()=>{this.dirty=true},
      })
      this.mist.update(this.base,this.winner,this.density)
      this.dirty=true
      this.wake()
    }))
  }
  hit(clientX,clientY) {
    const rect=this.playfield.getBoundingClientRect()
    const x=(clientX-rect.left)*1280/rect.width,y=(clientY-rect.top)*720/rect.height
    return this.view.hit(x,y)
  }
  update(state,impact,territory,dead,base,winner,legal,review=false) {
    this.lights.clearRect(0,0,1280,720)
    this.lights.canvas.style.opacity=0
    this.lit=false
    this.clearMist=territory||!legal
    this.legal=legal??[]
    this.density=pressure(base,state.move,legal?.length??points.length-base.occupied)
    this.state=state;this.territory=territory;this.dead=dead;this.review=Boolean(review)
    this.landed=false
    this.impact=impact&&state.last>=0&&this.ritual.animated?performance.now():null
    this.hover=-1;this.dirty=true
    this.base=base;this.winner=winner
    this.mist?.update(base,winner,this.density)
    this.paint()
  }
  setBoardFocus(focused,point=-1) {
    this.boardFocused=Boolean(focused)
    this.focusPoint=this.boardFocused?point:-1
    this.dirty=true
  }
  setCover(value) {
    this.cover=value
    this.dirty=true
  }
  // Keep the last playable position visible until the fog has closed.
  async envelop(winner) {
    this.hover=-1
    this.legal=[]
    this.mist?.update(this.base,winner,this.density)
    if(!this.motion||!this.intensity) return
    const start=performance.now()
    await new Promise(resolve=>{
      const advance=now=>{
        this.setCover(Math.max(0,Math.min(1,(now-start)/1400)))
        // Leave at least one fully opaque frame before showing the imprint.
        if(now-start<1540) requestAnimationFrame(advance)
        else requestAnimationFrame(resolve)
      }
      requestAnimationFrame(advance)
    })
  }
  paintLights(t) {
    const c=this.lights
    const density=Math.min(this.density,this.mist.density)
    if(this.clearMist || !this.intensity || this.cover || density<=.49 || !this.legal.length) {
      if(this.lit) {
        c.clearRect(0,0,1280,720)
        c.canvas.style.opacity=0
      }
      this.lit=false
      return
    }
    if(!this.lit) c.canvas.style.opacity=1
    this.lit=true
    c.clearRect(0,0,1280,720)
    const strength=Math.min(1,(density-.49)*4.2)*Math.sqrt(this.intensity)
    for(const p of this.legal) {
      const {x,y,scale,slope}=this.positions[p]
      const pulse=this.motion?(.5+.5*Math.sin(t*(1.65+p%9*.085)+p*2.37))**2:.5
      const s=scale*(.9+.18*pulse)
      c.globalAlpha=strength*(.28+.29*pulse)
      c.drawImage(this.spark,x-18*s,y-21*s*slope,36*s,42*s*slope)
    }
    c.globalAlpha=1
  }
  _territoryOwner() {
    if(!this.territory) return null
    const {board}=this.state
    if(this.state.passes<2 && (!board.includes(1)||!board.includes(2))) return null
    return score(board,this.dead).owner
  }
  paint(landing=null) {
    const {board,last}=this.state
    if(this.use3D) {
      const drop=landing??(this.impact!==null&&!this.landed?{p:last,lift:37}:null)
      this._syncStageInfluence()
      this.stage3d.syncBoard(board,this.dead,drop,this._territoryOwner())
      this.stage3d.render()
      return
    }
    const c=this.stones
    c.clearRect(0,0,1280,720)
    c.globalAlpha=this.table.paper?.86:1
    for(const p of points) if(board[p]&&!this.dead.has(p)) {
      const col=p%N, row=Math.floor(p/N)
      let cluster=0
      if(col>0&&board[p-1]&&!this.dead.has(p-1)) cluster++
      if(col<N-1&&board[p+1]&&!this.dead.has(p+1)) cluster++
      if(row>0&&board[p-N]&&!this.dead.has(p-N)) cluster++
      if(row<N-1&&board[p+N]&&!this.dead.has(p+N)) cluster++
      shadow(c,this.positions[p],cluster,this.view.t)
    }
    c.globalAlpha=1
    for(const p of points) if(board[p] && (this.impact===null||p!==last||this.landed)) {
      c.globalAlpha=this.dead.has(p)?.28:1
      this.drawStone(c,p,board[p]);c.globalAlpha=1
    }
    const owner=this._territoryOwner()
    if(owner) {
      for(const p of points) if(owner[p] && (!board[p]||this.dead.has(p))) {
        const {x,y,slope}=this.positions[p],r=this.table.paper?5:4,h=slope*r
        c.fillStyle=owner[p]===1?'#06090c':'#f5efe0'
        c.strokeStyle=this.table.paper?'#65482e':'#cab791';c.lineWidth=this.table.paper?1.5:.8
        c.fillRect(x-r,y-h,2*r,2*h);c.strokeRect(x-r,y-h,2*r,2*h)
      }
    }
  }
  frame(now) {
    const c=this.fx, {board,last}=this.state
    const paper=this.theme==='paper'
    const marker=!this.cover && last!==null && last!==-1
    const reticlePoint=this.boardFocused&&!this.cover?(this.hover!==-1?this.hover:this.focusPoint):-1
    if(this.hasGuides) c.clearRect(0,0,1280,720)
    const suggested=this.suggestion>=0&&!this.cover
    const marked=this.review&&this.dead.size>0&&!this.cover
    this.hasGuides=marked||suggested||marker||this.impact!==null||this.hover!==-1||this.boardFocused
    this.playfield.style.opacity=this.hasGuides?1:0
    if(!this.hasGuides) return
    const intensity=this.territory?0:this.intensity
    if(this.impact!==null) {
      const ms=now-this.impact
      if(ms<135) {
        this.landed=false
        const lift=37*(1-(ms/135)**2)
        if(this.use3D) this.paint({p:last,lift})
        else this.drawStone(c,last,board[last],lift)
      } else {
        if(!this.landed) {this.landed=true;this.paint()}
        const u=(ms-135)/950
        if(u>1) this.impact=null
        else if(intensity) impact(c,this.state,u,intensity,this.positions)
      }
    }
    if(marker && !(paper&&marked&&this.dead.has(last)) && (this.impact===null||this.landed)) {
      const {center:{x,y},roundness}=this.positions[last]
      const radius=paper?6.5:5.5
      oval(c,x,y,radius,radius*roundness,null,board[last]===1?'#fff0b9':'#59351c',paper?3.2:2.4)
    }
    if(marked) for(const point of this.dead) {
      const {center:{x,y,scale},roundness}=this.positions[point]
      const r=10*scale
      c.save()
      c.translate(x,y)
      c.scale(1,roundness)
      c.beginPath()
      c.moveTo(-r,-r);c.lineTo(r,r)
      c.moveTo(-r,r);c.lineTo(r,-r)
      c.strokeStyle='#fff0cc';c.lineWidth=6;c.stroke()
      c.strokeStyle=paper?'#862b20':'#952e1d';c.lineWidth=paper?4:3.5;c.stroke()
      c.restore()
    }
    if(suggested) {
      const {center:{x,y,scale},roundness}=this.positions[this.suggestion]
      const r=16*scale
      oval(c,x,y,r,r*roundness,paper?'#ffcc5480':'#f7ce6844','#3d280c',paper?8:6)
      oval(c,x,y,r,r*roundness,null,paper?'#fff3a8':'#ffe394',paper?4:3.5)
    }
    const p=this.hover
    if(p!==-1 && this.review) {
      if(board[p]) {
        for(const s of group(board,p).stones) {
          const {center:{x,y,scale},roundness}=this.positions[s]
          oval(c,x,y,20.5*scale,20.5*scale*roundness,null,'#090e12',3.2)
          oval(c,x,y,20.5*scale,20.5*scale*roundness,null,'#ffe39c',1.7)
        }
        const {center:{x,y,scale},roundness}=this.positions[p]
        oval(c,x,y,23*scale,23*scale*roundness,null,'#090e12',4)
        oval(c,x,y,23*scale,23*scale*roundness,null,jade,2.2)
      } else {
        const {x,y,scale,slope}=this.positions[p]
        oval(c,x,y,21*scale,21*slope*scale,null,'#090e12',3.6)
        oval(c,x,y,21*scale,21*slope*scale,null,'#efcf97',2)
      }
    } else if(p!==-1 && !this.territory) {
      if(board[p]) inspect(c,this.state,p,this.positions,paper)
      else {
        const {x,y,scale,slope}=this.positions[p]
        if(!this.illegal) {
          const g=this.ghost
          g.clearRect(0,0,64,56)
          g.save();g.translate(32-x,28-y);this.drawStone(g,p,this.state.turn);g.restore()
          c.save();c.globalAlpha=paper?.65:.51;c.drawImage(g.canvas,x-32,y-28,64,56);c.restore()
        }
        if(paper&&this.illegal) {
          oval(c,x,y,20*scale,20*slope*scale,'#fff4d65c','#fff4d6',7)
          oval(c,x,y,20*scale,20*slope*scale,null,'#922e1b',4)
          const d=14*scale
          c.beginPath();c.moveTo(x-d,y+d*slope);c.lineTo(x+d,y-d*slope)
          c.strokeStyle='#fff4d6';c.lineWidth=6;c.stroke()
          c.strokeStyle='#922e1b';c.lineWidth=3.6;c.stroke()
        } else {
          oval(c,x,y,21*scale,21*slope*scale,null,'#101b1b',paper?6:4.5)
          oval(c,x,y,21*scale,21*slope*scale,null,this.illegal?'#ff986f':jade,paper?2.9:2.4)
        }
      }
    } else if(p!==-1 && this.territory && board[p]) {
      inspect(c,this.state,p,this.positions,paper)
    }
    if(reticlePoint!==-1) {
      const a=this.positions[reticlePoint]
      const occupied=Boolean(board[reticlePoint])
      const x=occupied?a.center.x:a.x
      const y=occupied?a.center.y:a.y
      const scale=occupied?a.center.scale:a.scale
      const ratio=occupied?a.roundness:a.slope
      const rx=22.5*scale,ry=rx*ratio
      const ringColor=!occupied&&this.illegal&&!this.territory?'#ff9d78':'#efcf97'
      oval(c,x,y,rx,ry,null,'#090e12',4.6)
      oval(c,x,y,rx,ry,null,ringColor,2.2)
      const tick=7*scale,tickY=tick*ratio
      const drawTicks=(stroke,width)=>{
        c.beginPath()
        c.moveTo(x-rx-tick,y);c.lineTo(x-rx+2*scale,y)
        c.moveTo(x+rx-2*scale,y);c.lineTo(x+rx+tick,y)
        c.moveTo(x,y-ry-tickY);c.lineTo(x,y-ry+2*scale*ratio)
        c.moveTo(x,y+ry-2*scale*ratio);c.lineTo(x,y+ry+tickY)
        c.strokeStyle=stroke;c.lineWidth=width;c.lineCap='round';c.stroke()
      }
      drawTicks('#090e12',4.4)
      drawTicks(ringColor,2)
    }
  }
}
