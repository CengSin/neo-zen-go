// Seamless fractal noise, reused by the two layers. Only the displacement
// and opacity are animated, so the cost per frame is bounded by canvas size.
function makeNoise() {
  const noise=new Float32Array(512*512)
  let seed=764
  const smooth=x=>x*x*(3-2*x)
  for(let n=4;n<=256;n*=2) {
    const values=Float32Array.from({length:n*n},()=>{
      seed=Math.imul(seed,1664525)+1013904223>>>0
      return seed/4294967296-.5
    })
    const scale=(4/n)**.72
    for(let j=0;j<512;j++) {
      const v=j*n/512,y=Math.floor(v),f=smooth(v-y),u=(y+1)%n
      for(let i=0;i<512;i++) {
        const h=i*n/512,x=Math.floor(h),k=smooth(h-x),r=(x+1)%n
        noise[j*512+i]+=scale*((values[y*n+x]*(1-k)+values[y*n+r]*k)*(1-f)
          +(values[u*n+x]*(1-k)+values[u*n+r]*k)*f)
      }
    }
  }
  return noise
}
let noise
function sample(x,y) {
  const i=Math.floor(x), j=Math.floor(y), fx=x-i,fy=y-j
  const a=(j&511)<<9,b=((j+1)&511)<<9,p=i&511,q=(i+1)&511
  return (noise[a+p]*(1-fx)+noise[a+q]*fx)*(1-fy)+(noise[b+p]*(1-fx)+noise[b+q]*fx)*fy
}
const clamp=x=>Math.min(1,Math.max(0,x))

const smooth=x=>clamp(x)**2*(3-2*clamp(x))

// Keep a clear opening and reserve the densest mist for the last moves.
// A decisive lead brings the banks in sooner, even after large captures.
export function pressure(base,move,available) {
  const stage=clamp((.65*Math.min(move,180)+.35*base.occupied-8)/132)
  const lead=smooth((Math.abs(base.rate-50)-10)/35)
  const scarce=smooth((100-available)/80)
  return clamp(stage+stage*(1-stage)*lead*.85+.09*scarce)
}

function layer(id) {
  const canvas=document.getElementById(id),c=canvas.getContext('2d')
  return {canvas,c}
}

export class Mist {
  constructor() {
    noise??=makeNoise()
    this.sky=layer('back')
    this.front=layer('vapor')
    this.board=document.getElementById('stage')
    this.prev=0
    this.adaptive=false
    this.slow=0
    this.travel=0
  }
  update(base,winner,density) {
    this.goal=winner||Math.tanh(base.balance/24)*clamp(base.occupied/22)
    this.target=density
    this.speed=1+.36*clamp(base.clashes/32)
    this.refresh=true
  }
  render(now,intensity,motion,clear,cover,tension,shock) {
    if(!this.refresh && this.level===intensity && this.cover===cover &&
       (!motion||!intensity||now-this.prev<(this.adaptive?115:intensity<.5?95:62))) return
    const costStart=performance.now()
    const width=this.adaptive||intensity<.5?224:intensity<1?304:432
    const height=innerHeight>innerWidth?width:Math.round(width*246/432)
    if(this.sky.image?.width!==width||this.sky.image.height!==height) for(const l of [this.sky,this.front]) {
      l.canvas.width=width;l.canvas.height=height
      l.image=l.c.createImageData(width,l.canvas.height)
    }
    const elapsed=Math.min(180,now-this.prev)
    const step=motion&&this.prev?1-Math.exp(-elapsed/700):1
    this.prev=now;this.level=intensity;this.refresh=false;this.cover=cover
    this.balance=(this.balance??this.goal)*(1-step)+this.goal*step
    this.density=(this.density??this.target)*(1-step)+this.target*step
    if(motion) this.travel+=elapsed*.001*this.speed*(1+tension*.45)
    const {width:w,height:h}=this.sky.image
    if(!intensity) {
      for(const layer of [this.sky,this.front]) layer.c.clearRect(0,0,w,h)
      return true
    }
    // Both layers sample the same rolling clouds. Their depth depends on
    // distance from the centre of the table, never on individual stones.
    const r=this.board.getBoundingClientRect()
    const sx=innerWidth/w,sy=innerHeight/h
    const scale=640/Math.min(innerWidth*1.4,innerHeight*1.7)
    const t=this.travel, phase=this.density, strength=Math.sqrt(intensity)
    const surge=smooth(cover)
    const depth=phase+(1-phase)*surge
    // Keep the grid readable throughout play. Only the verdict can
    // lift the opacity limit and cover the stones completely.
    const veil=strength*depth*(.14+.86*surge)
    const sky=strength*(.16+.34*depth+.36*surge)
    const lead=this.balance*(.09+.12*depth)
    const back=this.sky.image.data,front=this.front.image.data
    for(let y=0,j=0;y<h;y++) {
      const dy=((y+.5)*sy-r.top)/r.height-.48
      const row=y*sy*scale*1.34+t*6+surge*46
      for(let x=0;x<w;x++,j+=4) {
        const dx=((x+.5)*sx-r.left)/r.width-.5
        const radius=Math.sqrt(10*dx*dx+13*dy*dy)
        // Two scales of distortion curl the thin wisps around slower billows.
        const distance=radius-(1-shock)*3.4
        const wave=shock && Math.abs(distance)<.24?shock*strength*smooth(1-Math.abs(distance)/.24):0
        const u=x*sx*scale+dx*(surge*115-wave*86)-t*5
        const v=row-dy*wave*86
        const a=sample(u*.71+t*9,v*.72-t*4)
        const b=sample(u*.81+287,v*.85+137+t*3)
        const q=u+a*84, z=v+b*78
        const roll=sample(q+t*5,z-t*2)
        const curls=sample(q*1.45+b*95-t*7,z*1.6+a*88)
        const silk=sample(q*2.6+curls*66-t*8,z*2.7+roll*82)
        const cloud=.48+roll*.7+curls*.43+silk*.25
        const bank=smooth(.47+1.78*dx+.38*dy-lead+a*.57+b*.48+roll*.45)
        const shade=clamp(-.04+bank*.55+cloud*(.31+bank*.22)+silk*.12)
        const luminance=shade*230+wave*69
        front[j]=back[j]=luminance+2
        front[j+1]=back[j+1]=luminance+8
        front[j+2]=back[j+2]=luminance+10
        back[j+3]=255*(sky+wave*.28)*clamp(.48+cloud*.63)
        // At first only the distant slopes are veiled. The uneven leading
        // edge crosses the rim and stones, then closes over the centre.
        const reach=smooth(radius*.83+depth*1.42+cloud*.61-1.02)
        const opacity=veil*(.09+.91*reach)*clamp(.32+cloud*.82)
        const sweep=smooth(surge*1.8+.38*radius+.46*clamp(cloud)-.8)
        front[j+3]=clear?0:255*(opacity+(1-opacity)*sweep*surge)
      }
    }
    this.sky.c.putImageData(this.sky.image,0,0)
    this.front.c.putImageData(this.front.image,0,0)
    // Leave time for input and flights on software renderers. Keep the
    // user's chosen brightness and particle budget when reducing mist cost.
    if(!this.adaptive && motion) {
      this.slow=Math.max(0,this.slow+(performance.now()-costStart>8?1:-1))
      if(this.slow>=4) {
        this.adaptive=true
        this.board.parentNode.classList.add('economy')
      }
    }
    return true
  }
}
