import {adjacent,N} from './go.js'
import {step,wood} from './camera.js'

const gold='#f5cd85', ice='#bfdee1', ink='#182021', red='#ae4935'
const tau=Math.PI*2
const clamp=x=>Math.min(1,Math.max(0,x))
const ease=x=>x*x*(3-2*x)
const dot=(c,x,y,r,color)=>{
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill()
}
function ring(c,x,y,r,s,color,width,offset=0,arc=tau) {
  c.beginPath();c.ellipse(x,y,r,r*s,0,offset,offset+arc)
  c.strokeStyle=color;c.lineWidth=width;c.stroke()
}
// Camera-space cubic. Lift each control point off the board, then perspective
// divide. Each slot holds a sampled path for the streak and all its embers.
const samples=80
function path(buffer,a,x,y,side) {
  const z0=1/a.scale,z1=z0-.24,z2=.69,z3=.9
  const x0=(a.center.x-640)*z0,y0=(a.center.y-360)*z0
  const x3=(x-640)*z3,y3=(y-360)*z3
  const x1=x0+side*36,x2=x3*.72+x0*.28
  const y1=y0-102-17*side,y2=y3-75+side*17
  for(let i=0;i<=samples;i++) {
    const t=i/samples,v=1-t,l=v*v*v,m=3*v*v*t,n=3*v*t*t,r=t*t*t
    const z=l*z0+m*z1+n*z2+r*z3
    buffer[3*i]=640+(l*x0+m*x1+n*x2+r*x3)/z
    buffer[3*i+1]=360+(l*y0+m*y1+n*y2+r*y3)/z
    buffer[3*i+2]=1/z
  }
}
function links(chain) {
  const edges=[]
  for(const p of chain.stones) for(const q of adjacent[p])
    if(p<q&&chain.stones.has(q)) edges.push([p,q])
  return edges
}
function drawDragon(c,pts,d,t,strength,budget) {
  const k=clamp(t/215)*clamp((2350-t)/1100)*strength
  const tone=d.chain.color===1?gold:ice
  const step=Math.max(1,Math.ceil(d.edges.length/budget))
  for(let i=0;i<d.edges.length;i++) {
    const [p,q]=d.edges[i],a=pts[p].center,b=pts[q].center
    const x=(a.x+b.x)/2,y=(a.y+b.y)/2
    c.globalAlpha=k*.14
    c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y)
    c.lineWidth=3;c.strokeStyle=tone;c.stroke()
    c.globalAlpha=k*.69
    c.lineWidth=.95;c.stroke()
    if(i%step===0) {
      const u=(t/930+p*.357)%1
      c.globalAlpha=k*Math.sin(u*Math.PI)
      dot(c,x+4*Math.sin(p+u*4),y-u*25,1.35-u,tone)
    }
  }
}
function seal(c,a,time) {
  c.save();c.translate(a.x,a.y);c.scale(a.scale,a.scale*a.roundness)
  c.globalAlpha=.86+.09*Math.sin(time*2.8)
  dot(c,0,0,14,ink)
  ring(c,0,0,13,1,red,2)
  c.fillStyle='#f0ad85';c.textAlign='center';c.textBaseline='middle'
  c.font='bold 18px "Songti SC",serif'
  c.fillText('禁',0,1)
  c.rotate(time*.64)
  for(let j=0;j<4;j++) {
    ring(c,0,0,15.6,1,'#cbaa68',1,0,1.12)
    dot(c,15.6,0,1.4,gold);c.rotate(Math.PI/2)
  }
  c.restore()
}

function scan(c,view,data,u,level) {
  const pts=view.grid
  const radius=u*10.4
  for(let p=0;p<data.owner.length;p++) {
    const owner=data.owner[p]
    if(!owner) continue
    const a=pts[p],r=Math.hypot(p%N-6,Math.floor(p/N)-6)
    const stone=data.live[p]
    const fade=clamp((radius-r-(stone?1.05:owner===2?.52:0))*2)
    if(!fade) continue
    c.globalAlpha=level*fade
    const tone=owner===1?gold:ice
    if(stone) ring(c,a.center.x,a.center.y,17*a.scale,a.roundness,tone,1.35)
    else {
      dot(c,a.x,a.y,5*a.scale,tone)
      dot(c,a.x,a.y,3.7*a.scale,owner===1?ink:'#f9f8ee')
    }
    for(const q of adjacent[p]) {
      if(data.owner[q]===owner || (data.owner[q] && q<p)) continue
      const b=pts[q],x=(a.worldX+b.worldX)/2,y=(a.worldY+b.worldY)/2
      const dx=(b.worldY-a.worldY)/2,dy=(a.worldX-b.worldX)/2
      const start=view.project(x-dx,y-dy),end=view.project(x+dx,y+dy)
      c.beginPath();c.moveTo(start.x,start.y);c.lineTo(end.x,end.y)
      c.lineWidth=1.55;c.strokeStyle=gold;c.stroke()
    }
  }
  // Project the circular front in grid coordinates and clip at the inlay.
  c.save()
  c.beginPath()
  const border=wood-6
  for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
    const a=view.project(border*x,border*y)
    c.lineTo(a.x,a.y)
  }
  c.closePath();c.clip()
  c.beginPath()
  for(let i=0;i<=96;i++) {
    const theta=i*tau/96,a=view.project(radius*step*Math.cos(theta),radius*step*Math.sin(theta))
    c.lineTo(a.x,a.y)
  }
  c.globalAlpha=level*clamp((9-radius)*.65)
  c.strokeStyle=gold;c.lineWidth=1.6;c.stroke()
  c.globalAlpha*=.19
  c.lineWidth=8;c.stroke()
  c.restore()
}

const lifetime=2485
export class Ritual {
  constructor(scene,positions,stone,cue) {
    this.scene=scene;this.pts=positions;this.stone=stone;this.cue=cue
    this.canvas=document.getElementById('ritual')
    this.c=this.canvas.getContext('2d')
    this.board=document.getElementById('stage')
    this.bowls=[null,document.getElementById('blackBowl'),document.getElementById('whiteBowl')]
    this.free=Array.from({length:64},()=>new Float32Array(3*(samples+1)))
    this.moves=[]
    this.ko=[]
    this.tension=0
    this.last=0
    this.shock=-Infinity
    this.resize()
  }
  setView(positions) {
    this.pts=positions
    for(const m of this.moves) m.x=undefined
    if(this.ko.length||this.moves.length||this.counting) this.dirty=true
  }
  resize() {
    const q=this.scene.qualityScale??1
    const k=this.ratio=Math.min(devicePixelRatio,1.6,1800/innerWidth)*q
    this.canvas.width=Math.max(1,Math.round(innerWidth*k))
    this.canvas.height=Math.max(1,Math.round(innerHeight*k))
    this.dirty=true
    this.scene.wake()
  }
  get animated() {return this.scene.motion&&this.scene.intensity>0}
  get level() {return this.scene.intensity}
  pending(color) {
    let n=0
    for(const m of this.moves) if(!m.arrived&&m.e.color===color) n+=m.e.removed.length
    return n
  }
  setPosition(ko,tension) {
    for(const m of this.moves) for(const d of m.e.dragons) {
      if(!d.changed) for(const p of d.chain.stones)
        if(this.scene.state.board[p]!==d.chain.color) {d.changed=true;break}
    }
    this.ko=ko
    this.tension=tension
    this.dirty=true
    this.canvas.dataset.ko=ko.join(',')
    this.canvas.dataset.tension=tension
    this.scene.wake()
  }
  release(m) {
    while(m.paths.length) this.free.push(m.paths.pop())
  }
  clear() {
    for(const m of this.moves) this.release(m)
    this.moves.length=0
    this.counting=null
    this.shock=-Infinity
    this.dirty=true
    this.board.style.translate=''
    this.canvas.dataset.flights=0
    document.getElementById('room').classList.remove('capturing')
    this.scene.wake()
  }
  trigger(e) {
    const now=performance.now()
    const m={e,state:this.scene.state,start:this.scene.impact??now,landed:false,arrived:!e.removed.length,paths:[]}
    if(!this.animated) {
      this.land(m)
      if(!m.arrived) this.arrive(m)
      return
    }
    if(e.removed.length) {
      document.getElementById('room').classList.add('capturing')
      const count=Math.min(this.free.length,e.removed.length,[0,4,10,18][this.scene.tier])
      for(let i=0;i<count;i++) m.paths.push(this.free.pop())
    }
    for(const d of e.dragons) d.edges=links(d.chain)
    m.duration=e.dragons.some(d=>d.kind!=='capture')?lifetime:e.eyes.length?1335:e.thread?955:e.removed.length?890:135
    this.moves.push(m)
    this.canvas.dataset.flights=this.moves.filter(v=>!v.arrived).length
    this.scene.wake()
  }
  land(m) {
    m.landed=true
    const e=m.e
    this.cue('land',e)
    if(e.removed.length) this.cue('dissolve',e)
    if(e.eyes.length) this.cue('eyes',e)
    if(e.thread) this.cue('thread',e)
    if(e.atari||e.dragons.some(d=>d.kind==='tight')) this.cue('tight',e)
    else if(e.dragons.some(d=>d.kind==='form'||d.kind==='join')) this.cue('form',e)
    if(e.big||e.battle) this.cue('battle',e)
    if(e.big&&this.animated) this.shock=performance.now()
  }
  arrive(m) {
    m.arrived=true
    this.release(m)
    this.cue('bowl',m.e)
    this.canvas.dataset.flights=this.moves.filter(v=>!v.arrived).length
    if(!this.moves.some(v=>!v.arrived)) document.getElementById('room').classList.remove('capturing')
  }
  async count(owner,live) {
    if(!this.animated) {
      this.cue('scan');this.cue('resolve')
      return
    }
    if(this.moves.some(m=>!m.arrived||!m.landed)) {
      await new Promise(resolve=>{
        const wait=()=>this.moves.some(m=>!m.arrived||!m.landed)?requestAnimationFrame(wait):resolve()
        wait()
      })
    }
    this.clear()
    this.setPosition([],0)
    this.shock=performance.now()
    this.cue('scan')
    await new Promise(resolve=>{
      this.counting={owner,live,start:this.shock,resolve}
      this.scene.wake()
    })
    this.cue('resolve')
  }
  flight(m,ms,rect,level) {
    const c=this.c,e=m.e
    if(ms<345) {
      const u=clamp((ms-135)/210)
      for(const p of e.removed) {
        if(this.scene.state.board[p]) continue
        const a=this.pts[p]
        c.save()
        if(ms>=135) c.translate(Math.sin(ms*.12+p)*1.6*level,Math.cos(ms*.11+p)*level)
        c.globalAlpha=1-u*u
        this.stone(c,p,3-e.color,4*u)
        c.restore()
        if(u>0) for(let i=0;i<4+this.scene.tier*2;i++) {
          c.globalAlpha=Math.sin(u*Math.PI)*level
          dot(c,a.x+Math.sin(i*12+p)*u*20,a.y-5-u*(8+i*2),1.9-u,i%3?gold:ink)
        }
      }
    }
    if(ms<290) return
    const target=this.bowls[e.color].getBoundingClientRect()
    const x=((target.left+target.width/2)-rect.left)*1280/rect.width
    const y=((target.top+target.height/2)-rect.top)*720/rect.height
    if(m.x!==x||m.y!==y) {
      m.x=x;m.y=y
      m.paths.forEach((buf,i)=>path(buf,this.pts[e.removed[Math.floor(i*e.removed.length/m.paths.length)]],x,y,i%5-2))
    }
    const t=clamp((ms-290)/600)
    const head=Math.floor(samples*(.4*t+.6*ease(t)))
    for(let i=0;i<m.paths.length;i++) {
      const buf=m.paths[i],n=(e.big?10:6)*this.scene.tier
      const len=e.big?22:16
      for(let j=head;j>Math.max(0,head-len);j--) {
        const k=j*3
        c.globalAlpha=level*(1-(head-j)/len)*.86
        c.lineWidth=buf[k+2]*(1.7-(head-j)/len)
        c.strokeStyle=gold;c.beginPath()
        c.moveTo(buf[k-3],buf[k-2]);c.lineTo(buf[k],buf[k+1]);c.stroke()
      }
      for(let j=0;j<n;j++) {
        const f=(j*.617+t*2)%1, k=Math.max(0,head-Math.floor(len*f))*3
        c.globalAlpha=level*(1-f)
        dot(c,buf[k]+Math.cos(j)*f*10,buf[k+1]+Math.sin(j*4)*f*13,buf[k+2]*(1.75-f),j%4?gold:ice)
      }
      c.globalAlpha=.96
      dot(c,buf[head*3],buf[head*3+1],2.5,gold)
    }
  }
  effects(m,ms,level) {
    const c=this.c,e=m.e,t=ms-135
    if(t<0||this.counting) return
    for(const d of e.dragons) {
      if(d.kind==='capture'&&t>260) continue
      if(d.kind!=='capture' && m.state!==this.scene.state && d.changed) continue
      drawDragon(c,this.pts,d,t,level,6*this.scene.tier)
    }
    if(t<1200) for(const {pair,chain} of e.eyes) {
      if(m.state!==this.scene.state&&pair.some(p=>this.scene.state.board[p])) continue
      const u=t/1200
      c.globalAlpha=level*Math.sin(u*Math.PI)*.38
      for(const p of chain.stones) {
        const a=this.pts[p]
        ring(c,a.center.x,a.center.y,18*a.scale,a.roundness,gold,1.7)
      }
      for(const p of pair) {
        const a=this.pts[p]
        c.globalAlpha=level*(1-u)
        ring(c,a.x,a.y,4+29*Math.sqrt(u),a.slope,gold,1.5)
        ring(c,a.x,a.y,2+22*Math.sqrt(u),a.slope,gold,.9,u*3,4.8)
        dot(c,a.x,a.y,2.8,gold)
      }
    }
    if(e.thread&&t<820) {
      const a=this.pts[e.thread.from],b=this.pts[e.thread.to],u=t/820
      c.globalAlpha=level*Math.sin(Math.PI*u)
      c.lineWidth=1.1;c.strokeStyle=ice;c.beginPath()
      c.moveTo(a.x,a.y);c.quadraticCurveTo((a.x+b.x)/2,(a.y+b.y)/2-14*Math.sin(u*tau*2)*(1-u),b.x,b.y);c.stroke()
      dot(c,a.x+(b.x-a.x)*u,a.y+(b.y-a.y)*u,2,gold)
    }
  }
  frame(now) {
    const active=this.moves.length||this.counting||this.ko.length
    if(!this.dirty&&!active) return
    if(!this.dirty && !this.moves.length && !this.counting && (!this.animated||now-this.last<40)) return
    this.last=now
    this.canvas.style.opacity=active?1:0
    const c=this.c,r=this.board.getBoundingClientRect(),k=this.ratio
    c.setTransform(1,0,0,1,0,0)
    c.clearRect(0,0,this.canvas.width,this.canvas.height)
    c.setTransform(k*r.width/1280,0,0,k*r.height/720,k*r.left,k*r.top)
    this.dirty=false
    const strength=this.level
    for(const p of this.ko) seal(c,this.pts[p],this.animated?now*.001*strength:0)
    const shake=this.counting?1:clamp((now-this.shock)/310)
    this.board.style.translate=shake===1||!this.animated?'':(Math.sin(shake*35)*3*(1-shake)*strength)+'px '+(Math.cos(shake*28)*2*(1-shake)*strength)+'px'
    for(let i=this.moves.length-1;i>=0;i--) {
      const m=this.moves[i],ms=this.animated?now-m.start:lifetime
      if(ms>=135&&!m.landed) this.land(m)
      if(ms>=890&&!m.arrived) this.arrive(m)
      if(ms>=m.duration) {this.moves.splice(i,1);continue}
      if(!m.arrived) this.flight(m,ms,r,strength)
      this.effects(m,ms,strength)
    }
    if(this.counting) {
      const data=this.counting,ms=now-data.start
      if(ms>=1520&&data.resolve) {data.resolve();data.resolve=null}
      const fade=clamp((2010-ms)/490)
      if(fade) scan(c,this.scene.view,data,clamp(ms/1520),fade*(.54+.46*strength))
      else this.counting=null
    }
    c.globalAlpha=1
  }
}
