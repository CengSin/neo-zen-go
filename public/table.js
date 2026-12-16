import {wood,frame,slab,step,side} from './camera.js'

function gradient(c,extent,colors) {
  const g=c.createLinearGradient(-extent,0,extent,0)
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}

// Recover the four slate borders from the reference, keeping the warm
// pool of light at the front and the stone veins on either side.
function slate(c,atlas) {
  c.fillStyle='#191a1c'
  c.fillRect(-slab,-slab,slab*2,slab*2)
  const band=slab-frame+28
  for(let i=0;i<4;i++) {
    c.save();c.rotate(i*Math.PI/2)
    c.beginPath()
    c.moveTo(-slab-1,slab);c.lineTo(slab+1,slab)
    c.lineTo(slab-band+1,slab-band);c.lineTo(-slab+band-1,slab-band)
    c.clip()
    if(i===0) {
      for(let j=0;j<band;j++) {
        const y=632-j*61/band,half=485-(632-y)*.35
        c.drawImage(atlas,640-half,y,2*half,1,-slab,slab-1-j,slab*2,1)
      }
    } else {
      for(let j=0;j<slab*2;j++) {
        const y=225+407*(i===3?1-j/(2*slab):j/(2*slab))
        const outer=342+(y-223)*.35
        const inner=y<570?277+(y-198)*.29:378
        const w=outer-inner
        c.save()
        c.translate(j-slab,slab);c.rotate(-Math.PI/2)
        if(i!==3) c.drawImage(atlas,640-outer,y,w,1,0,0,band,1)
        else {c.scale(-1,1);c.drawImage(atlas,640+inner,y,w,1,-band,0,band,1)}
        c.restore()
      }
    }
    c.restore()
  }
  // Bake the contact shadow once instead of blurring each projected edge.
  for(let i=0;i<4;i++) {
    const shade=c.createLinearGradient(0,frame-46,0,frame+22)
    shade.addColorStop(0,'#08060600');shade.addColorStop(.6,'#08060650');shade.addColorStop(1,'#08060600')
    c.fillStyle=shade
    c.beginPath();c.moveTo(-frame+46,frame-46);c.lineTo(frame-46,frame-46)
    c.lineTo(frame+22,frame+22);c.lineTo(-frame-22,frame+22);c.fill()
    c.rotate(Math.PI/2)
  }
  c.strokeStyle='#b7b4b32e';c.lineWidth=2
  c.strokeRect(1-slab,1-slab,2*slab-2,2*slab-2)
  c.save()
  c.translate(0,frame+4);c.scale(1,.18)
  const pool=c.createRadialGradient(0,0,0,0,0,frame)
  pool.addColorStop(0,'#ffd68b36');pool.addColorStop(.57,'#ffbc6224');pool.addColorStop(1,'#f7ad5700')
  c.fillStyle=pool;c.fillRect(-frame,-frame,frame*2,frame*2)
  c.restore()
}

// Independently lit faces meet at mitred corners on the metal surround.
function surround(c) {
  c.fillStyle='#26211c';c.fillRect(-frame,-frame,frame*2,frame*2)
  const profile=['#c2aa86','#93816b','#867561','#867969','#8e846f','#504330','#241c16','#c1b294','#968a73','#736859','#766959','#766956','#80725c','#554736','#3c3125','#161210','#beaf96','#958976','#847663','#756b5d','#827769','#665a49','#3e342a','#2e271f','#1c1916','#151411','#080809']
  for(let i=0;i<4;i++) {
    c.save();c.rotate(i*Math.PI/2)
    c.beginPath();c.moveTo(0,0);c.lineTo(-frame-1,frame);c.lineTo(frame+1,frame);c.clip()
    const bars=c.createLinearGradient(0,frame,0,wood)
    profile.forEach((color,j)=>bars.addColorStop(j/(profile.length-1),color))
    c.fillStyle=bars;c.fillRect(-frame,wood,frame*2,frame-wood)
    c.fillStyle=gradient(c,frame,['#0a0b0ea3','#292a3247','#fff4d51c','#fff6e580','#fff0d53b','#292a323d','#141219a8'])
    c.globalAlpha=i===0?.93:.54
    c.fillRect(-frame,wood,frame*2,frame-wood)
    c.restore()
  }
}

function board(c,ebony) {
  const edge=wood*2
  c.fillStyle='#252526';c.fillRect(-wood,-wood,edge,edge)
  if(ebony.naturalWidth) {
    // Undo the source grain's original foreshortening just once.
    for(let j=0;j<edge*2;j++) {
      const y=j/2-wood,a=side.project(-wood,y),b=side.project(wood,y+.5)
      c.drawImage(ebony,(a.x-295)*2,(a.y-196)*2,(b.x-a.x)*2,(b.y-a.y)*2,-wood,y,edge,.5)
    }
  }
  const finish=c.createLinearGradient(0,-wood,0,wood)
  for(const [k,v] of [[0,'#0a070696'],[.055,'#febc6a06'],[.47,'#33415209'],[.86,'#110b0829'],[1,'#030507ac']]) finish.addColorStop(k,v)
  c.fillStyle=finish;c.fillRect(-wood,-wood,edge,edge)
  const glint=c.createRadialGradient(-36,-208,0,-36,-208,256)
  glint.addColorStop(0,'#fff4df1c');glint.addColorStop(1,'#fff4df00')
  c.fillStyle=glint;c.fillRect(-wood,-wood,edge,edge)
  const metal=gradient(c,wood,['#765134','#e9cc92','#725330','#ffe4ac','#806142','#e0bc82','#785331'])
  for(const [inset,color,width] of [[1,'#0d0c0be0',5],[3.5,'#f8dfaf52',1.1],[7.5,'#08090ca8',2.6],[7,metal,1.05],[10,'#b89b676e',.7]]) {
    c.strokeStyle=color;c.lineWidth=width
    c.strokeRect(inset-wood,inset-wood,edge-inset*2,edge-inset*2)
  }
  const gold=gradient(c,wood,['#a58358','#ddbd86','#bb9766','#edcf99','#bd9b6b','#dfc18b','#a58556'])
  const end=6*step,fine=innerWidth<970 && devicePixelRatio<1.6
  for(const [d,color,width] of [[.65,'#080603c4',fine?2.9:2.35],[0,gold,fine?1.85:1.38],[-.25,'#fff6d54e',.48]]) {
    c.beginPath()
    for(let v=-end;v<=end;v+=step) {
      c.moveTo(v+d,-end);c.lineTo(v+d,end)
      c.moveTo(-end,v+d);c.lineTo(end,v+d)
    }
    c.strokeStyle=color;c.lineWidth=width;c.stroke()
  }
  for(const [x,y] of [[0,0],[-3,-3],[-3,3],[3,-3],[3,3]]) {
    c.beginPath();c.arc(x*step,y*step,4.65,0,Math.PI*2)
    c.fillStyle='#b79967';c.fill()
    c.lineWidth=.85;c.strokeStyle='#ebcd91';c.stroke()
  }
}

export class Table {
  constructor(atlas,ebony,lazy=false) {
    this.planes=[]
    this.painted=false
    const plane=(id,half,z,depth)=>{
      const el=document.getElementById(id)
      const height=depth??half*2
      el.style.width=half*2+'px';el.style.height=height+'px'
      el.style.left=640-half+'px';el.style.top=(depth?360:360-half)+'px'
      this.planes.push({el,z,front:depth?half:undefined})
      return el
    }
    this._surface=(id,half,draw)=>{
      const el=document.getElementById(id)
      el.width=el.height=half*4
      const c=el.getContext('2d')
      c.setTransform(2,0,0,2,half*2,half*2)
      draw(c)
      return c
    }
    plane('foot',slab,-47,96)
    plane('slate',slab,-48)
    plane('ember',frame,-46)
    plane('fascia',frame,-6,22)
    plane('trim',frame,-7)
    plane('edge',wood,0,8)
    plane('base',wood,0)
    plane('aura',wood,0)
    if(!lazy) this.paintSurfaces(atlas,ebony)
  }
  paintSurfaces(atlas,ebony) {
    if(this.painted) return
    this.painted=true
    const drawSlate=()=>{
      this._surface('slate',slab,c=>slate(c,atlas))
    }
    if(atlas.complete&&atlas.naturalWidth) drawSlate()
    else {
      this._surface('slate',slab,c=>{c.fillStyle='#191a1c';c.fillRect(-slab,-slab,slab*2,slab*2)})
      atlas.addEventListener('load',drawSlate,{once:true})
    }
    this._surface('trim',frame,surround)
    const face=this._surface('base',wood,c=>board(c,ebony))
    if(!ebony.complete) ebony.addEventListener('load',()=>board(face,ebony),{once:true})
  }
  position(view) {
    for(const {el,z,front} of this.planes) el.style.transform=view.matrix(z,front)
  }
}
