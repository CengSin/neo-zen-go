import {wood,frame,slab,step} from './camera.js'

function gradient(c,extent,colors) {
  const g=c.createLinearGradient(-extent,0,extent,0)
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}

// Paint the orthographic warm-stone borders, contact shadows, soft edge falloff, and warm front light pool.
export function slate(c,slateImg,paper=false) {
  c.save()
  c.fillStyle=paper?'#e1e1d4':'#70675c'
  c.fillRect(-slab,-slab,slab*2,slab*2)
  if(slateImg?.naturalWidth>0) {
    c.save()
    c.globalAlpha=paper?.28:.16
    c.drawImage(slateImg,-slab,-slab,slab*2,slab*2)
    c.restore()
  }
  if(paper) {
    c.fillStyle=gradient(c,slab,['#485c5840','#fffbe338','#68776e22','#fff8e318','#45575038'])
    c.fillRect(-slab,-slab,slab*2,slab*2)
    c.globalAlpha=.78
  }
  // Bake the contact shadow and soft outer edge falloff once instead of blurring each projected edge.
  for(let i=0;i<4;i++) {
    const shade=c.createLinearGradient(0,frame-46,0,frame+22)
    shade.addColorStop(0,'#0e0a0700');shade.addColorStop(.6,'#0e0a074a');shade.addColorStop(1,'#0e0a0700')
    c.fillStyle=shade
    c.beginPath();c.moveTo(-frame+46,frame-46);c.lineTo(frame-46,frame-46)
    c.lineTo(frame+22,frame+22);c.lineTo(-frame-22,frame+22);c.fill()
    const edgeFade=c.createLinearGradient(0,slab-54,0,slab)
    edgeFade.addColorStop(0,'#17141100');edgeFade.addColorStop(.68,'#17141136');edgeFade.addColorStop(1,paper?'#12100d43':'#12100d72')
    c.fillStyle=edgeFade
    c.beginPath();c.moveTo(-slab+54,slab-54);c.lineTo(slab-54,slab-54)
    c.lineTo(slab,slab);c.lineTo(-slab,slab);c.fill()
    if(paper) {
      const contact=c.createLinearGradient(0,frame,0,frame+15)
      contact.addColorStop(0,'#301d11b0')
      contact.addColorStop(.32,'#45281552')
      contact.addColorStop(1,'#45281500')
      c.fillStyle=contact
      c.beginPath()
      c.moveTo(-frame,frame)
      c.lineTo(frame,frame)
      c.lineTo(frame+15,frame+15)
      c.lineTo(-frame-15,frame+15)
      c.fill()
    }
    c.rotate(Math.PI/2)
  }
  c.strokeStyle='#d4c7b428';c.lineWidth=2
  c.strokeRect(1-slab,1-slab,2*slab-2,2*slab-2)
  c.save()
  c.translate(0,frame+4);c.scale(1,.18)
  const pool=c.createRadialGradient(0,0,0,0,0,frame)
  pool.addColorStop(0,'#ffd99632');pool.addColorStop(.57,'#f7be6d20');pool.addColorStop(1,'#f7ad5700')
  c.fillStyle=pool;c.fillRect(-frame,-frame,frame*2,frame*2)
  c.restore()
  c.restore()
}

// Independently lit faces meet at mitred corners on the metal surround.
function surround(c,paper) {
  c.fillStyle='#26211c';c.fillRect(-frame,-frame,frame*2,frame*2)
  for(let i=0;i<4;i++) {
    c.save();c.rotate(i*Math.PI/2)
    c.beginPath();c.moveTo(0,0);c.lineTo(-frame-1,frame);c.lineTo(frame+1,frame);c.clip()
    rail(c,paper,i)
    c.restore()
  }
}

export function rail(c,paper,i=0) {
  const profile=paper?['#664127','#ffe4af','#bd8855','#d4a46d','#e2bc8a','#ba925f','#ebc38c','#d1a577','#cca06e','#e1ba86','#ffdfae','#8e6039','#543019']:['#c2aa86','#93816b','#867561','#867969','#8e846f','#504330','#241c16','#c1b294','#968a73','#736859','#766959','#766956','#80725c','#554736','#3c3125','#161210','#beaf96','#958976','#847663','#756b5d','#827769','#665a49','#3e342a','#2e271f','#1c1916','#151411','#080809']
  const bars=c.createLinearGradient(0,frame,0,wood)
  profile.forEach((color,j)=>bars.addColorStop(j/(profile.length-1),color))
  c.fillStyle=bars;c.fillRect(-frame,wood,frame*2,frame-wood)
  if(paper) {
    c.save()
    c.translate(0,wood)
    fibers(c,frame,frame-wood,163)
    c.restore()
  }
  c.fillStyle=gradient(c,frame,['#0a0b0ea3','#292a3247','#fff4d51c','#fff6e580','#fff0d53b','#292a323d','#141219a8'])
  c.globalAlpha=paper?.28:i===0?.93:.54
  c.fillRect(-frame,wood,frame*2,frame-wood)
}

function board(c,ebony) {
  const edge=wood*2
  c.fillStyle='#6e4f27';c.fillRect(-wood,-wood,edge,edge)
  if(ebony?.naturalWidth>0) c.drawImage(ebony,-wood,-wood,edge,edge)
  const finish=c.createLinearGradient(0,-wood,0,wood)
  for(const [k,v] of [[0,'#fff3db10'],[.32,'#ffe6bd06'],[.76,'#4a301808'],[1,'#2a1a0c12']]) finish.addColorStop(k,v)
  c.fillStyle=finish;c.fillRect(-wood,-wood,edge,edge)
  const metal=gradient(c,wood,['#4d331d','#a8834f','#49311c','#bfa06b','#543922','#9f7b49','#4d331d'])
  for(const [inset,color,width] of [[1,'#24160bd8',4.8],[3.5,'#e9cf9f48',1.1],[7.5,'#1c110896',2.5],[7,metal,1.05],[10,'#6e4f2d68',.7]]) {
    c.strokeStyle=color;c.lineWidth=width
    c.strokeRect(inset-wood,inset-wood,edge-inset*2,edge-inset*2)
  }
  const ink=gradient(c,wood,['#180e07','#21140a','#150c06','#1f1309','#170e07','#20130a','#160d06'])
  grid(c,ink,false)
}

// Long, irregular growth rings with a common drift and finer fibres between them.
// A fixed seed keeps grain registered across repaints and renderer switches.
function fibers(c,half,height,seed) {
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  c.beginPath()
  c.rect(-half,0,half*2,height)
  c.clip()
  const scale=height<100?.24:1
  for(let y=-12;y<height+12;) {
    const band=random()<.085
    const width=band?2+random()*6:.26+random()*.75
    const phase=random()*6
    const start=random()<.56?-half:random()*2*half-half
    const end=Math.min(half,start+60+random()*half*3)
    c.beginPath()
    for(let x=start;x<=end+6;x+=6) {
      const bend=5*Math.sin(x*.011+y*.032)+2*Math.sin(x*.021-y*.057)+.65*Math.sin(x*.037+y*.103)
      c.lineTo(x,y+scale*(bend+.35*Math.sin(phase+x*.074))+.18*random())
    }
    c.lineWidth=width
    c.globalAlpha=(band?.035:.048)+random()*(band?.05:.16)
    c.strokeStyle=random()<.64?'#863e13':'#fffbe1'
    c.stroke()
    y+=.18+random()*(.62+.31*Math.sin(y*.17))
  }
}

export function maple(c) {
  const edge=wood*2
  c.fillStyle=gradient(c,wood,['#d5a36e','#eec28b','#e4b47d','#f2ce99','#eabd85','#f1cb95','#e1b079','#eec58e','#d9a775'])
  c.fillRect(-wood,-wood,edge,edge)
  c.save()
  c.rotate(Math.PI/2)
  c.translate(0,-wood)
  fibers(c,wood,edge,61)
  c.restore()
  const light=c.createLinearGradient(0,-wood,0,wood)
  light.addColorStop(0,'#fff7da32');light.addColorStop(.6,'#fff7da00');light.addColorStop(1,'#87401718')
  c.fillStyle=light;c.fillRect(-wood,-wood,edge,edge)
  for(const [inset,color,width] of [[1,'#704b30',3],[3,'#ffebbe',1.8],[5,'#986136',1.3],[7,'#fff2cd88',1]]) {
    c.strokeStyle=color;c.lineWidth=width
    c.strokeRect(inset-wood,inset-wood,edge-inset*2,edge-inset*2)
  }
  grid(c,'#291a0e',true)
}

function grid(c,ink,paper) {
  c.save()
  if(paper) c.lineCap='square'
  const end=6*step,fine=innerWidth<970 && devicePixelRatio<1.6
  for(const [d,color,width] of paper?[[.28,'#6c391536',3.25],[0,ink,fine?2.8:2.55],[0,'#170e08',1.45]]:[[.3,'#3b26134a',fine?3.2:3.0],[0,ink,fine?2.75:2.55],[0,'#0d0703f2',1.65]]) {
    c.beginPath()
    for(let v=-end;v<=end;v+=step) {
      c.moveTo(v+d,-end);c.lineTo(v+d,end)
      c.moveTo(-end,v+d);c.lineTo(end,v+d)
    }
    c.strokeStyle=color;c.lineWidth=width;c.stroke()
  }
  for(const [x,y] of [[0,0],[-3,-3],[-3,3],[3,-3],[3,3]]) {
    c.beginPath();c.arc(x*step,y*step,4.8,0,Math.PI*2)
    c.fillStyle=paper?ink:'#140c06';c.fill()
    c.lineWidth=.95;c.strokeStyle=paper?ink:'#342112';c.stroke()
  }
  c.restore()
}

export class Table {
  constructor(slateImg,ebony,lazy=false) {
    this.planes=[]
    this.painted=false
    this.paper=false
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
    this.fascia=plane('fascia',frame,-6,22)
    plane('trim',frame,-7)
    plane('edge',wood,0,8)
    plane('base',wood,0)
    plane('aura',wood,0)
    if(!lazy) this.paintSurfaces(slateImg,ebony)
  }
  paintSurfaces(slateImg,ebony) {
    if(this.painted) return
    this.painted=true
    const whenReady=(img,repaint)=>{
      if(!img||img.complete) return
      img.addEventListener('load',()=>{
        if(!img.naturalWidth) return
        if(img.decode) img.decode().then(repaint,()=>{})
        else repaint()
      },{once:true})
      img.addEventListener('error',()=>{},{once:true})
    }
    const paintSlate=c=>slate(c,slateImg,this.paper)
    const paintBoard=c=>this.paper?maple(c):board(c,ebony)
    const slateCtx=this._surface('slate',slab,paintSlate)
    whenReady(slateImg,()=>paintSlate(slateCtx))
    const trim=this._surface('trim',frame,c=>surround(c,this.paper))
    const face=this._surface('base',wood,paintBoard)
    whenReady(ebony,()=>paintBoard(face))
    this.repaint=()=>{
      paintSlate(slateCtx)
      surround(trim,this.paper)
      paintBoard(face)
    }
  }
  setPaper(paper) {
    if(this.paper===paper) return
    this.paper=paper
    this.fascia.style.height=paper?'42px':'22px'
    this.repaint?.()
  }
  position(view) {
    for(const {el,z,front} of this.planes) el.style.transform=view.matrix(z,front)
  }
}

// Side elevation of the stone base, including the bevels at both edges.
export function stoneFace(c,img) {
  const finish=c.createLinearGradient(0,0,0,96)
  for(const [at,color] of [[0,'#eee7ce'],[.07,'#b2b09e'],[.1,'#888879'],[.14,'#aba996'],
    [.65,'#929483'],[.82,'#828372'],[.85,'#c1bca4'],[.88,'#68695c'],[1,'#56564b']])
    finish.addColorStop(at,color)
  c.fillStyle=finish
  c.fillRect(-slab,0,slab*2,96)
  if(img?.naturalWidth) {
    c.globalAlpha=.2
    c.drawImage(img,-slab,-240,slab*2,slab*2)
    c.globalAlpha=1
  }
  c.fillStyle=gradient(c,slab,['#32392d66','#fff3cb22','#fff3cb40','#fff3cb08','#38352960'])
  c.fillRect(-slab,0,slab*2,96)
}
