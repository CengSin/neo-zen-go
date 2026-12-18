// Seamless fractal noise, reused by the two layers. Uploaded once as a
// repeating WebGL LUMINANCE texture so domain warping runs on the GPU,
// with a lightweight dual-tone Canvas 2D fallback when WebGL is unavailable.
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

let noise, noiseBytes
function ensureNoise() {
  if(!noise) {
    noise=makeNoise()
    noiseBytes=new Uint8Array(512*512)
    for(let i=0;i<noise.length;i++)
      noiseBytes[i]=Math.max(0,Math.min(255,Math.round((noise[i]*.5+.5)*255)))
  }
}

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

const vertex=`
attribute vec2 corner;
varying vec2 vUv;
void main(){
  gl_Position=vec4(corner,0.,1.);
  vUv=vec2(corner.x*.5+.5,.5-corner.y*.5);
}`

const fragment=`
precision highp float;
uniform sampler2D uNoise;
uniform vec2 uViewport;
uniform vec4 uBoard;
uniform vec4 uTime;
uniform vec4 uState;
uniform vec4 uBalance;
varying vec2 vUv;

float nSample(vec2 p){
  return texture2D(uNoise,p*(1./512.)).r*2.-1.;
}

void main(){
  float t=uTime.x;
  float scale=uTime.y;
  float shock=uTime.z;
  float strength=uTime.w;

  float depth=uState.x;
  float surge=uState.y;
  float veil=uState.z;
  float sky=uState.w;

  float blackShare=uBalance.x;
  float viewT=uBalance.y;
  float pass=uBalance.z;
  float clear=uBalance.w;

  vec2 px=vUv*uViewport;
  float dx=(px.x-uBoard.x)/uBoard.z-.5;
  float dy=(px.y-uBoard.y)/uBoard.w-.48;
  float radius=sqrt(10.*dx*dx+13.*dy*dy);

  float distance=radius-(1.-shock)*3.4;
  float wave=0.;
  if(shock>0. && abs(distance)<.24){
    wave=shock*strength*smoothstep(0.,1.,1.-abs(distance)/.24);
  }

  float u=px.x*scale+dx*(surge*115.-wave*86.)-t*5.;
  float v=px.y*scale*1.34+t*6.+surge*46.-dy*wave*86.;

  float a=nSample(vec2(u*.71+t*9.,v*.72-t*4.));
  float b=nSample(vec2(u*.81+287.,v*.85+137.+t*3.));
  vec2 q=vec2(u+a*84.,v+b*78.);
  float roll=nSample(vec2(q.x+t*5.,q.y-t*2.));
  float curls=nSample(vec2(q.x*1.45+b*95.-t*7.,q.y*1.6+a*88.));

  // Two distinct intertwined mist layers: cool ink-black and warm pearl-white.
  float darkCloud=clamp(.48+roll*.70+curls*.44+a*.16,0.,1.);
  float lightCloud=clamp(.50-roll*.48+b*.52-curls*.32,0.,1.);

  // Domain-warped organic boundary whose screen-area share tracks blackShare.
  float axis=vUv.x*.84+vUv.y*.16;
  float warp=a*.17+b*.14+roll*.11+curls*.05;
  float split=mix(.05,.95,blackShare)+(blackShare-.5)*.65*surge;
  float whiteBank=smoothstep(-.14,.14,axis+warp-split);
  float seam=4.*whiteBank*(1.-whiteBank);
  float mixBank=clamp(whiteBank+seam*(curls*.42+roll*.18),0.,1.);

  vec3 inkColor=mix(vec3(.032,.052,.068),vec3(.155,.205,.235),darkCloud)
    +vec3(.02,.035,.045)*max(0.,curls);
  vec3 pearlColor=mix(vec3(.66,.65,.60),vec3(.95,.93,.87),lightCloud)
    +vec3(.04,.035,.02)*max(0.,-curls);
  vec3 rgb=clamp(mix(inkColor,pearlColor,mixBank)+vec3(.24,.28,.30)*wave,0.,1.);

  float cloud=mix(darkCloud,lightCloud,mixBank);
  if(pass<.5){
    float alpha=clamp((sky+wave*.28)*clamp(.48+cloud*.63,0.,1.),0.,1.);
    gl_FragColor=vec4(rgb,alpha);
  }else{
    float interiorMask=smoothstep(.65,1.55,radius);
    float playMask=mix(mix(.08,1.,interiorMask),1.,surge);
    float reach=smoothstep(0.,1.,radius*.83+depth*1.42+cloud*.61-1.02);
    float baseOpacity=veil*(.09+.91*reach)*clamp(.32+cloud*.82,0.,1.)*playMask;
    // Subtle high-frequency drifting wisp filaments across the board (0 when depth==0).
    float wispField=nSample(vec2(q.x*3.6+curls*48.-t*14.,q.y*3.9+roll*52.+t*6.));
    float wispGate=smoothstep(.15,.85,sin(t*.42+vUv.x*3.4-vUv.y*2.1+a*2.2)*.5+.5);
    float wisp=smoothstep(.14,.52,wispField)*wispGate;
    float opacity=baseOpacity+wisp*strength*depth*.042*playMask*(1.-.75*viewT);
    float sweep=smoothstep(0.,1.,surge*1.8+.38*radius+.46*cloud-.8);
    float alpha=opacity+(1.-opacity)*sweep*surge;
    float baseMaxVapor=mix(.137,.055,viewT);
    float maxVapor=mix(baseMaxVapor,1.,surge);
    alpha=clear>.5?0.:clamp(min(alpha,maxVapor),0.,1.);
    gl_FragColor=vec4(rgb,alpha);
  }
}`

function initProgram(gl) {
  const prog=gl.createProgram()
  for(const [kind,text] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const s=gl.createShader(kind)
    gl.shaderSource(s,text);gl.compileShader(s)
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(prog,s);gl.deleteShader(s)
  }
  gl.linkProgram(prog)
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog))
  gl.useProgram(prog)
  gl.disable(gl.BLEND)
  gl.disable(gl.DEPTH_TEST)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW)
  const a=gl.getAttribLocation(prog,'corner')
  gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0)

  const tex=gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D,tex)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,512,512,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,noiseBytes)
  gl.uniform1i(gl.getUniformLocation(prog,'uNoise'),0)

  return {
    uViewport:gl.getUniformLocation(prog,'uViewport'),
    uBoard:gl.getUniformLocation(prog,'uBoard'),
    uTime:gl.getUniformLocation(prog,'uTime'),
    uState:gl.getUniformLocation(prog,'uState'),
    uBalance:gl.getUniformLocation(prog,'uBalance')
  }
}

export class Mist {
  constructor(opts={}) {
    ensureNoise()
    this.sky=layer('back')
    this.front=layer('vapor')
    this.board=document.getElementById('stage')
    this.prev=0
    this.quality=['high','standard','eco'].includes(opts.quality)?opts.quality:'high'
    this.adaptive=false
    this.locked=Boolean(opts.locked)
    this.onAutoEconomy=opts.onAutoEconomy??null
    this.onRestore=opts.onRestore??null
    this.slow=0
    this.travel=0
    this.goal=0
    this.shareGoal=.5
    this.target=0
    this.speed=1
    this.contextLost=false

    this.glCanvas=document.createElement('canvas')
    this.gl=this.glCanvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:false,depth:false})
    if(this.gl) {
      try {this.uniforms=initProgram(this.gl)} catch {this.gl=null}
    }
    if(this.gl) {
      this.glCanvas.addEventListener('webglcontextlost',e=>{
        e.preventDefault()
        this.contextLost=true
      })
      this.glCanvas.addEventListener('webglcontextrestored',()=>{
        try {
          this.uniforms=initProgram(this.gl)
          this.contextLost=false
          this.refresh=true
          this.onRestore?.()
        } catch {
          this.gl=null
          this.contextLost=false
          this.refresh=true
          this.onRestore?.()
        }
      })
    }
    const renderer=this.gl?'webgl':'canvas'
    this.sky.canvas.dataset.renderer=renderer
    this.front.canvas.dataset.renderer=renderer
  }

  setQuality(quality,manual=false) {
    this.quality=['high','standard','eco'].includes(quality)?quality:'high'
    this.slow=0
    if(manual) {
      this.adaptive=false
      if(this.quality==='high'||this.quality==='standard') this.locked=true
    } else if(this.quality==='eco') {
      this.adaptive=false
    }
    this.refresh=true
  }

  update(base,winner,density) {
    const rate=base?.rate??50
    const balance=base?.balance??0
    const occupied=base?.occupied??0
    const clashes=base?.clashes??0
    this.goal=winner||Math.tanh(balance/24)*clamp(occupied/22)
    this.shareGoal=winner>0?1:winner<0?0:clamp(rate/100)
    this.target=density
    this.speed=1+.36*clamp(clashes/32)
    this.refresh=true
  }

  renderGL(w,h,r,scale,t,phase,strength,surge,depth,veil,sky,clear,shock,viewT) {
    const gl=this.gl,u=this.uniforms
    if(this.glCanvas.width!==w||this.glCanvas.height!==h) {
      this.glCanvas.width=w;this.glCanvas.height=h
    }
    gl.viewport(0,0,w,h)
    gl.uniform2f(u.uViewport,innerWidth,innerHeight)
    gl.uniform4f(u.uBoard,r.left,r.top,Math.max(1,r.width),Math.max(1,r.height))
    gl.uniform4f(u.uTime,t,scale,shock,strength)
    gl.uniform4f(u.uState,depth,surge,veil,sky)

    // Pass 0: #back
    gl.uniform4f(u.uBalance,this.blackShare,viewT,0,0)
    gl.drawArrays(gl.TRIANGLES,0,3)
    this.sky.c.clearRect(0,0,w,h)
    this.sky.c.drawImage(this.glCanvas,0,0,w,h)

    // Pass 1: #vapor
    this.front.c.clearRect(0,0,w,h)
    if(!clear) {
      gl.uniform4f(u.uBalance,this.blackShare,viewT,1,0)
      gl.drawArrays(gl.TRIANGLES,0,3)
      this.front.c.drawImage(this.glCanvas,0,0,w,h)
    }
  }

  render2D(w,h,r,scale,t,strength,surge,depth,veil,sky,clear,shock,viewT) {
    if(this.sky.image?.width!==w||this.sky.image.height!==h) for(const l of [this.sky,this.front]) {
      l.image=l.c.createImageData(w,h)
    }
    const sx=innerWidth/w,sy=innerHeight/h
    const rw=Math.max(1,r.width),rh=Math.max(1,r.height)
    const split=.05+.9*this.blackShare+(this.blackShare-.5)*.65*surge
    const baseMaxVapor=.137+(.055-.137)*viewT
    const maxVapor=baseMaxVapor+(1-baseMaxVapor)*surge
    const back=this.sky.image.data,front=this.front.image.data
    for(let y=0,j=0;y<h;y++) {
      const py=(y+.5)*sy,vy=(y+.5)/h
      const dy=(py-r.top)/rh-.48
      const row=py*scale*1.34+t*6+surge*46
      for(let x=0;x<w;x++,j+=4) {
        const px=(x+.5)*sx,vx=(x+.5)/w
        const dx=(px-r.left)/rw-.5
        const radius=Math.sqrt(10*dx*dx+13*dy*dy)
        const distance=radius-(1-shock)*3.4
        const wave=shock&&Math.abs(distance)<.24?shock*strength*smooth(1-Math.abs(distance)/.24):0
        const u=px*scale+dx*(surge*115-wave*86)-t*5
        const v=row-dy*wave*86
        const a=sample(u*.71+t*9,v*.72-t*4)
        const b=sample(u*.81+287,v*.85+137+t*3)
        const q=u+a*84,z=v+b*78
        const roll=sample(q+t*5,z-t*2)
        const darkCloud=clamp(.48+roll*.72+a*.26)
        const lightCloud=clamp(.50-roll*.56+b*.42)
        const axis=vx*.84+vy*.16
        const warp=a*.17+b*.14+roll*.11
        const mixBank=smooth((axis+warp-split+.14)/.28)
        const inkR=.032+.123*darkCloud,inkG=.052+.153*darkCloud,inkB=.068+.167*darkCloud
        const pearlR=.66+.29*lightCloud,pearlG=.65+.28*lightCloud,pearlB=.60+.27*lightCloud
        const cr=clamp(inkR+(pearlR-inkR)*mixBank+wave*.24)*255
        const cg=clamp(inkG+(pearlG-inkG)*mixBank+wave*.28)*255
        const cb=clamp(inkB+(pearlB-inkB)*mixBank+wave*.30)*255
        const cloud=darkCloud+(lightCloud-darkCloud)*mixBank
        back[j]=front[j]=cr
        back[j+1]=front[j+1]=cg
        back[j+2]=front[j+2]=cb
        back[j+3]=255*clamp((sky+wave*.28)*clamp(.48+cloud*.63))
        if(clear) {
          front[j+3]=0
        } else {
          const interiorMask=smooth((radius-.65)/.90)
          const playMask=(.08+.92*interiorMask)*(1-surge)+surge
          const reach=smooth(radius*.83+depth*1.42+cloud*.61-1.02)
          const wispGate=smooth((Math.sin(t*.42+vx*3.4-vy*2.1+a*2.2)*.5+.5-.15)/.7)
          const wisp=smooth((sample(q*3.6-t*14,z*3.9+t*6)-.14)/.38)*wispGate
          const opacity=veil*(.09+.91*reach)*clamp(.32+cloud*.82)*playMask+wisp*strength*depth*.042*playMask*(1-.75*viewT)
          const sweep=smooth(surge*1.8+.38*radius+.46*cloud-.8)
          const alpha=Math.min(maxVapor,opacity+(1-opacity)*sweep*surge)
          front[j+3]=255*clamp(alpha)
        }
      }
    }
    this.sky.c.putImageData(this.sky.image,0,0)
    if(clear) this.front.c.clearRect(0,0,w,h)
    else this.front.c.putImageData(this.front.image,0,0)
  }

  render(now,intensity,motion,clear,cover,tension,shock,viewT=0) {
    const useGL=Boolean(this.gl&&!this.contextLost)
    const effective=this.adaptive?'eco':this.quality
    const minInterval=useGL
      ?({high:58,standard:82,eco:115}[effective])
      :({high:62,standard:90,eco:125}[effective])
    const vt=clamp(viewT)
    if(!this.refresh && this.level===intensity && this.cover===cover && Math.abs((this.viewT??0)-vt)<.005 &&
       (!motion||!intensity||now-this.prev<minInterval)) return
    const costStart=performance.now()
    const width=useGL
      ?({high:432,standard:304,eco:224}[effective])
      :({high:256,standard:208,eco:160}[effective])
    const height=innerHeight>innerWidth?width:Math.round(width*246/432)
    if(this.sky.canvas.width!==width||this.sky.canvas.height!==height) {
      for(const l of [this.sky,this.front]) {
        l.canvas.width=width;l.canvas.height=height
      }
    }
    const elapsed=Math.min(180,now-this.prev)
    const step=motion&&this.prev?1-Math.exp(-elapsed/700):1
    this.prev=now;this.level=intensity;this.refresh=false;this.cover=cover;this.viewT=vt
    this.balance=(this.balance??this.goal)*(1-step)+this.goal*step
    this.blackShare=(this.blackShare??this.shareGoal)*(1-step)+this.shareGoal*step
    this.density=(this.density??this.target)*(1-step)+this.target*step
    if(motion) this.travel+=elapsed*.001*this.speed*(1+tension*.45)
    if(!intensity) {
      for(const l of [this.sky,this.front]) l.c.clearRect(0,0,width,height)
      return true
    }
    const r=this.board.getBoundingClientRect()
    const scale=640/Math.min(innerWidth*1.4,innerHeight*1.7)
    const t=this.travel,phase=this.density,strength=Math.sqrt(intensity)
    const surge=smooth(cover)
    const depth=phase+(1-phase)*surge
    const veil=strength*depth*(.14+.86*surge)
    const sky=strength*(.16+.34*depth+.36*surge)

    if(useGL) this.renderGL(width,height,r,scale,t,phase,strength,surge,depth,veil,sky,clear,shock,vt)
    else this.render2D(width,height,r,scale,t,strength,surge,depth,veil,sky,clear,shock,vt)

    if(!this.adaptive && !this.locked && this.quality!=='eco' && motion) {
      this.slow=Math.max(0,this.slow+(performance.now()-costStart>28?1:-1))
      if(this.slow>=4) {
        this.adaptive=true
        this.refresh=true
        this.onAutoEconomy?.(true)
      }
    }
    return true
  }
}
