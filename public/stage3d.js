import {
  ACESFilmicToneMapping,
  AmbientLight,
  BasicShadowMap,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Float32BufferAttribute,
  HemisphereLight,
  InstancedMesh,
  LatheGeometry,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFSoftShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  SRGBColorSpace,
  Scene as ThreeScene,
  Shape,
  Vector2,
  WebGLRenderer,
} from '/vendor/three.module.js'
import {N,points} from './go.js'
import {step,wood,frame,slab} from './camera.js'

const WIDTH=1280, HEIGHT=720
const MAX_STONES=N*N
const KEY_POS=[-220,-340,680]
const SHADOW_LEN=Math.hypot(KEY_POS[0],KEY_POS[1])
const SHADOW_UX=-KEY_POS[0]/SHADOW_LEN
const SHADOW_UY=-KEY_POS[1]/SHADOW_LEN
const SHADOW_ANGLE=Math.atan2(SHADOW_UY,SHADOW_UX)
const SHADOW_PROJ_X=-KEY_POS[0]/KEY_POS[2]
const SHADOW_PROJ_Y=-KEY_POS[1]/KEY_POS[2]

function makeCanvas(w,h) {
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  return canvas
}

// Fast deterministic hash for procedural marble and wood textures.
function hash2(x,y) {
  const n=Math.sin(x*127.1+y*311.7)*43758.5453123
  return n-Math.floor(n)
}
function noise2(x,y) {
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy
  const ux=fx*fx*(3-2*fx),uy=fy*fy*(3-2*fy)
  const a=hash2(ix,iy),b=hash2(ix+1,iy),c=hash2(ix,iy+1),d=hash2(ix+1,iy+1)
  return (a+(b-a)*ux)+(c-a+(a-b-c+d)*ux)*uy
}
function fbm(x,y,oct=4) {
  let v=0,amp=.5,freq=1
  for(let i=0;i<oct;i++) {v+=amp*noise2(x*freq,y*freq);freq*=2.03;amp*=.5}
  return v
}

function drawInlayAndGrid(c,size) {
  const k=size/(wood*2)
  c.save()
  c.setTransform(k,0,0,k,size/2,size/2)
  const edge=wood*2
  // Gentle warm studio sheen preserving board luminance and wood grain.
  const finish=c.createLinearGradient(0,-wood,0,wood)
  for(const [stop,col] of [[0,'#ffe8c412'],[.28,'#ffdba60a'],[.72,'#4a2e1810'],[1,'#1f130a1a']])
    finish.addColorStop(stop,col)
  c.fillStyle=finish;c.fillRect(-wood,-wood,edge,edge)

  // Double metallic perimeter inlay.
  const metal=c.createLinearGradient(-wood,0,wood,0)
  for(const [i,col] of ['#765134','#e9cc92','#725330','#ffe4ac','#806142','#e0bc82','#785331'].entries())
    metal.addColorStop(i/6,col)
  for(const [inset,color,width] of [[1,'#0d0c0be0',5],[3.5,'#f8dfaf58',1.2],[7.5,'#08090ca8',2.6],[7,metal,1.25],[10,'#b89b6778',.8]]) {
    c.strokeStyle=color;c.lineWidth=width
    c.strokeRect(inset-wood,inset-wood,edge-inset*2,edge-inset*2)
  }

  // Crisp 13x13 inlaid gold grid lines with high legibility against warm walnut.
  const gold=c.createLinearGradient(-wood,0,wood,0)
  for(const [i,col] of ['#f2d898','#fff1c2','#fae2a8','#fff8d6','#f8dfa2','#fff2c4','#f0d696'].entries())
    gold.addColorStop(i/6,col)
  const end=6*step
  for(const [d,color,width] of [[.65,'#160c05cc',2.35],[0,gold,2.05],[-.12,'#fffdf0e0',.85]]) {
    c.beginPath()
    for(let v=-end;v<=end;v+=step) {
      c.moveTo(v+d,-end);c.lineTo(v+d,end)
      c.moveTo(-end,v+d);c.lineTo(end,v+d)
    }
    c.strokeStyle=color;c.lineWidth=width;c.stroke()
  }

  // Five star points (hoshi).
  for(const [x,y] of [[0,0],[-3,-3],[-3,3],[3,-3],[3,3]]) {
    c.beginPath();c.arc(x*step,y*step,4.7,0,Math.PI*2)
    c.fillStyle='#efd494';c.fill()
    c.lineWidth=.95;c.strokeStyle='#fff6d2';c.stroke()
  }
  c.restore()
}

// Frame-1 procedural ebony wood + inlaid grid texture (fast, zero image blocking).
function createProceduralBoardTextures(size=2048) {
  const albedo=makeCanvas(size,size), ac=albedo.getContext('2d')
  const rough=makeCanvas(size,size), rc=rough.getContext('2d')

  // Procedural longitudinal warm roasted walnut grain.
  ac.fillStyle='#6c4a30'
  ac.fillRect(0,0,size,size)
  rc.fillStyle='#909090'
  rc.fillRect(0,0,size,size)

  const bands=96
  for(let i=0;i<bands;i++) {
    const x=i*size/bands,w=size/bands+1
    const n=fbm(i*.22,1.7,3)
    const r=Math.round(96+n*30), g=Math.round(66+n*22), b=Math.round(43+n*15)
    ac.fillStyle=`rgb(${r},${g},${b})`
    ac.fillRect(x,0,w,size)
    const rv=Math.round(126+n*42)
    rc.fillStyle=`rgb(${rv},${rv},${rv})`
    rc.fillRect(x,0,w,size)
  }
  // Fine horizontal & longitudinal grain streaks.
  ac.globalAlpha=.14
  for(let i=0;i<220;i++) {
    const x=hash2(i,3.1)*size
    const w=1+hash2(i,7.7)*3.5
    ac.fillStyle=i%3?'#4b311e':'#9c714c'
    ac.fillRect(x,0,w,size)
  }
  ac.globalAlpha=1

  drawInlayAndGrid(ac,size)

  // Make gold grid lines smoother (lower roughness) so they glint dynamically.
  const k=size/(wood*2)
  rc.save()
  rc.setTransform(k,0,0,k,size/2,size/2)
  rc.strokeStyle='#343434';rc.lineWidth=2.4
  const end=6*step
  rc.beginPath()
  for(let v=-end;v<=end;v+=step) {
    rc.moveTo(v,-end);rc.lineTo(v,end)
    rc.moveTo(-end,v);rc.lineTo(end,v)
  }
  rc.stroke()
  rc.strokeRect(7-wood,7-wood,(wood-7)*2,(wood-7)*2)
  rc.restore()

  const map=new CanvasTexture(albedo)
  map.colorSpace=SRGBColorSpace
  map.anisotropy=8
  map.generateMipmaps=false
  map.minFilter=LinearFilter
  map.magFilter=LinearFilter
  const roughnessMap=new CanvasTexture(rough)
  roughnessMap.anisotropy=4
  return {albedo,rough,map,roughnessMap}
}

function upgradeBoardWithEbony(tex,ebony) {
  if(!ebony?.naturalWidth) return
  const size=tex.albedo.width
  const c=tex.albedo.getContext('2d')
  const edge=wood*2, k=size/edge
  c.save()
  c.setTransform(k,0,0,k,size/2,size/2)
  c.fillStyle='#7a5539'
  c.fillRect(-wood,-wood,edge,edge)
  c.drawImage(ebony,-wood,-wood,edge,edge)
  c.restore()
  drawInlayAndGrid(c,size)
  tex.map.needsUpdate=true
}

// Frame-1 procedural veined dark marble plinth texture.
function createProceduralMarbleTextures(size=512) {
  const albedo=makeCanvas(size,size), ac=albedo.getContext('2d')
  const rough=makeCanvas(size,size), rc=rough.getContext('2d')
  const img=ac.createImageData(size,size)
  const rimg=rc.createImageData(size,size)
  const d=img.data, rd=rimg.data
  for(let y=0;y<size;y++) {
    const ny=y/size
    for(let x=0;x<size;x++) {
      const nx=x/size
      const warp=fbm(nx*3.4+1.2,ny*3.4+2.1,3)
      const veinWave=Math.abs(Math.sin((nx*5.2+ny*3.6+warp*2.8)*Math.PI))
      const vein=Math.pow(1-veinWave,7)
      const fine=Math.pow(1-Math.abs(Math.sin((nx*11-ny*8+warp*4.2)*Math.PI)),10)*.55
      const base=24+warp*18
      const v=vein*78+fine*46
      const idx=(y*size+x)*4
      d[idx]=Math.min(255,base+v*1.04)
      d[idx+1]=Math.min(255,base+2+v*1.02)
      d[idx+2]=Math.min(255,base+6+v*.96)
      d[idx+3]=255
      const rv=Math.max(48,Math.min(220,128-vein*48+warp*34))
      rd[idx]=rd[idx+1]=rd[idx+2]=rv;rd[idx+3]=255
    }
  }
  ac.putImageData(img,0,0)
  rc.putImageData(rimg,0,0)

  // Baked contact shadow under the metallic surround and subtle front light pool.
  const k=size/(slab*2)
  ac.save()
  ac.setTransform(k,0,0,k,size/2,size/2)
  for(let i=0;i<4;i++) {
    const shade=ac.createLinearGradient(0,frame-40,0,frame+26)
    shade.addColorStop(0,'#06050500');shade.addColorStop(.58,'#06050588');shade.addColorStop(1,'#06050500')
    ac.fillStyle=shade
    ac.beginPath();ac.moveTo(-frame+40,frame-40);ac.lineTo(frame-40,frame-40)
    ac.lineTo(frame+26,frame+26);ac.lineTo(-frame-26,frame+26);ac.fill()
    ac.rotate(Math.PI/2)
  }
  ac.save()
  ac.translate(0,frame+8);ac.scale(1,.22)
  const pool=ac.createRadialGradient(0,0,0,0,0,frame)
  pool.addColorStop(0,'#ffd68b2e');pool.addColorStop(.55,'#ffbc621c');pool.addColorStop(1,'#f7ad5700')
  ac.fillStyle=pool;ac.fillRect(-frame,-frame,frame*2,frame*2)
  ac.restore()
  ac.restore()

  const map=new CanvasTexture(albedo)
  map.colorSpace=SRGBColorSpace
  map.anisotropy=8
  const roughnessMap=new CanvasTexture(rough)
  roughnessMap.anisotropy=4
  return {albedo,rough,map,roughnessMap}
}

function upgradeMarbleWithSlate(tex,slateImg) {
  if(!slateImg?.naturalWidth) return
  const size=tex.albedo.width
  const c=tex.albedo.getContext('2d')
  const k=size/(slab*2)
  c.save()
  c.setTransform(k,0,0,k,size/2,size/2)
  c.globalAlpha=.72
  c.drawImage(slateImg,-slab,-slab,slab*2,slab*2)
  c.globalAlpha=1
  c.restore()
  tex.map.needsUpdate=true
}

// Brushed antique bronze/champagne-gold metallic texture for the mitered surround.
function createBrushedMetalTextures() {
  const w=512,h=128
  const albedo=makeCanvas(w,h), ac=albedo.getContext('2d')
  const rough=makeCanvas(w,h), rc=rough.getContext('2d')

  const profile=['#c2aa86','#93816b','#867561','#867969','#504330','#241c16','#c1b294','#968a73','#736859','#554736','#161210','#beaf96','#847663','#665a49','#2e271f','#151411']
  const g=ac.createLinearGradient(0,0,0,h)
  profile.forEach((col,i)=>g.addColorStop(i/(profile.length-1),col))
  ac.fillStyle=g;ac.fillRect(0,0,w,h)

  rc.fillStyle='#5c5c5c';rc.fillRect(0,0,w,h)
  for(let y=0;y<h;y+=2) {
    const n=hash2(y,.7)
    ac.fillStyle=n>.5?'rgba(255,244,218,0.06)':'rgba(10,8,6,0.08)'
    ac.fillRect(0,y,w,1)
    const rv=Math.round(64+n*52)
    rc.fillStyle=`rgb(${rv},${rv},${rv})`
    rc.fillRect(0,y,w,2)
  }

  const map=new CanvasTexture(albedo)
  map.colorSpace=SRGBColorSpace
  map.wrapS=RepeatWrapping;map.wrapT=ClampToEdgeWrapping
  const roughnessMap=new CanvasTexture(rough)
  roughnessMap.wrapS=RepeatWrapping;roughnessMap.wrapT=ClampToEdgeWrapping
  return {map,roughnessMap}
}

// Directional elongated penumbra shadow texture aligned along local +X.
// Plane is 82x56 in world units; stone center maps to x=56/160 so lit side stays tight
// and soft penumbra projects smoothly along the keyLight vector (+X, +Y).
function createContactShadowTexture() {
  const w=160, h=112, c=makeCanvas(w,h), ctx=c.getContext('2d')
  const cx=56, cy=h/2
  const drawEllipse=(x,y,rx,ry,stops)=>{
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(rx,ry)
    const g=ctx.createRadialGradient(0,0,0,0,0,1)
    for(const [k,v] of stops) g.addColorStop(k,v)
    ctx.fillStyle=g
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  // Soft elongated penumbra tail projecting along +X.
  drawEllipse(cx+28,cy,60,34,[
    [0,'rgba(12,7,3,0.48)'],
    [.45,'rgba(12,7,3,0.26)'],
    [.78,'rgba(12,7,3,0.07)'],
    [1,'rgba(12,7,3,0)'],
  ])
  // Mid directional shadow core bridging stone equator to penumbra.
  drawEllipse(cx+15,cy,40,26,[
    [0,'rgba(10,6,2,0.70)'],
    [.52,'rgba(10,6,2,0.42)'],
    [.84,'rgba(10,6,2,0.10)'],
    [1,'rgba(10,6,2,0)'],
  ])
  // Tight contact umbra directly beneath the stone base.
  drawEllipse(cx+2,cy,22,20,[
    [0,'rgba(6,4,2,0.82)'],
    [.62,'rgba(6,4,2,0.48)'],
    [.90,'rgba(6,4,2,0.10)'],
    [1,'rgba(6,4,2,0)'],
  ])
  const tex=new CanvasTexture(c)
  tex.minFilter=LinearFilter
  return tex
}

// Warm under-plinth ember glow texture.
function createEmberTexture() {
  const size=256, c=makeCanvas(size,size), ctx=c.getContext('2d')
  const g=ctx.createRadialGradient(size/2,size/2,size*.28,size/2,size/2,size*.5)
  g.addColorStop(0,'rgba(255,180,82,0.0)')
  g.addColorStop(.72,'rgba(255,180,82,0.45)')
  g.addColorStop(.86,'rgba(255,198,110,0.95)')
  g.addColorStop(1,'rgba(255,165,65,0.0)')
  ctx.fillStyle=g;ctx.fillRect(0,0,size,size)
  const tex=new CanvasTexture(c)
  tex.colorSpace=SRGBColorSpace
  return tex
}

// Procedural dojo studio environment for PMREM specular reflections on jade, slate, bronze, marble.
function buildDojoEnvironment(renderer) {
  const pmrem=new PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const envScene=new ThreeScene()
  envScene.background=new Color(0x16120f)

  const addPanel=(w,h,pos,rot,color)=>{
    const m=new Mesh(new PlaneGeometry(w,h),new MeshBasicMaterial({color,side:DoubleSide}))
    m.position.set(...pos)
    m.rotation.set(...rot)
    envScene.add(m)
  }
  // Softer warm overhead skylight panels (crisp warm-neutral stone highlights).
  addPanel(26,18,[0,2,18],[0,0,0],new Color(0xfff3de).multiplyScalar(2.1))
  // Warm front-left lantern soft-box.
  addPanel(18,12,[-16,-12,12],[.45,.65,0],new Color(0xffd99e).multiplyScalar(2.0))
  // Restrained cool misty mountain sky panel to the back-right for subtle rim separation.
  addPanel(22,12,[14,16,10],[-.5,-.55,0],new Color(0x9cc4d8).multiplyScalar(1.0))
  // Stronger warm wood bounce plane below the board for natural underside GI reflections.
  addPanel(34,34,[0,0,-14],[Math.PI,0,0],new Color(0x7a4f2d).multiplyScalar(1.85))

  const rt=pmrem.fromScene(envScene,0.04)
  pmrem.dispose()
  envScene.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()})
  return rt
}

// Biconvex Go stone (Yunzi / Clamshell lens profile) with radius 19.8, resting on Z=0.
function createStoneGeometry() {
  const R=19.8, H=14.2, eq=5.2
  const pts=[]
  const steps=9
  for(let i=0;i<=steps;i++) {
    const a=(i/steps)*Math.PI // 0 = bottom pole, PI = top pole
    const s=Math.sin(a), c=Math.cos(a)
    // Slightly fuller equator and gentle biconvex lens curve.
    const r=R*Math.pow(Math.max(0,s),0.82)
    const z=c>=0 ? eq*(1-Math.pow(c,0.92)) : eq+(H-eq)*Math.pow(-c,0.88)
    pts.push(new Vector2(Math.max(0.001,r),z))
  }
  pts[0].set(0,0)
  pts[pts.length-1].set(0,H)
  const geo=new LatheGeometry(pts,20)
  // Rotate so the axis of revolution is +Z (standing on Z=0).
  geo.rotateX(Math.PI/2)
  geo.computeVertexNormals()
  return geo
}

// Build beveled marble plinth geometry (ExtrudeGeometry normalized to planar UVs).
function createPlinthGeometry() {
  const bevel=8, inner=slab-bevel
  const shape=new Shape()
  shape.moveTo(-inner,-inner)
  shape.lineTo(inner,-inner)
  shape.lineTo(inner,inner)
  shape.lineTo(-inner,inner)
  shape.closePath()
  const geo=new ExtrudeGeometry(shape,{
    depth:82,
    bevelEnabled:true,
    bevelThickness:7,
    bevelSize:bevel,
    bevelSegments:3,
    curveSegments:1,
  })
  // Position so top surface sits exactly at Z = -48 (extrusion spans -7..89 -> shift by -137).
  geo.translate(0,0,-137)
  // Normalize UVs to [0,1] across [-slab, +slab] so top veins align with world coords.
  const pos=geo.attributes.position, uv=geo.attributes.uv
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i)
    uv.setXY(i,(x+slab)/(2*slab),1-(y+slab)/(2*slab))
  }
  uv.needsUpdate=true
  geo.computeVertexNormals()
  return geo
}

// Build one mitered trapezoidal rail along the south edge (Y from -frame to -wood),
// then rotate 0, 90, 180, 270 deg around Z for all four mitered surround sides.
function createMiteredRailGeometry() {
  const o=frame, n=wood
  const zTop=-5.5, zInner=-7.5, zBot=-48
  const zStep=-26
  // Vertices for outer-top, inner-top, outer-mid, outer-bot, inner-bot (clean mitered prism).
  const positions=[], uvs=[], indices=[]
  const addQuad=(a,b,c,d,u0=0,u1=1,v0=0,v1=1)=>{
    const base=positions.length/3
    positions.push(...a,...b,...c,...d)
    uvs.push(u0,v0, u1,v0, u1,v1, u0,v1)
    indices.push(base,base+1,base+2, base,base+2,base+3)
  }
  // Top sloped bezel (from outer edge up to inner recess lip).
  addQuad([-o,-o,zTop],[o,-o,zTop],[n,-n,zInner],[-n,-n,zInner], 0,1, 0,1)
  // Outer upper metallic fascia.
  addQuad([-o,-o,zStep],[o,-o,zStep],[o,-o,zTop],[-o,-o,zTop], 0,1, .15,.85)
  // Outer lower skirt meeting the marble plinth.
  addQuad([-o,-o,zBot],[o,-o,zBot],[o,-o,zStep],[-o,-o,zStep], 0,1, .75,1)
  // Inner recessed step down to wood edge.
  addQuad([-n,-n,zInner],[n,-n,zInner],[n,-n,0],[-n,-n,0], 0,1, 0,.3)

  const geo=new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new Float32BufferAttribute(uvs,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export class Stage3D {
  constructor(canvas,opts={}) {
    this.canvas=canvas
    this.onContextLost=opts.onContextLost
    this.onContextRestored=opts.onContextRestored
    this.disposed=false
    this.contextLost=false
    this.quality=['high','standard','eco'].includes(opts.quality)?opts.quality:'high'
    this.viewT=0
    this.emberEnabled=true
    this.emberLevel=0

    // Explicitly require WebGL2; fall back cleanly to Canvas 2D if unavailable.
    const gl=canvas.getContext('webgl2',{
      alpha:true,
      antialias:true,
      depth:true,
      stencil:false,
      powerPreference:'high-performance',
      premultipliedAlpha:true,
    })
    if(!gl) throw new Error('WebGL2 unavailable')

    // Detect software WebGL rasterizers so we keep 60fps by skipping multi-pass transmission.
    this.software=false
    try {
      const dbg=gl.getExtension('WEBGL_debug_renderer_info')
      if(dbg) {
        const name=String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)||'')
        this.software=/swiftshader|llvmpipe|software|mesa offscreen/i.test(name)
      }
    } catch {}

    this.renderer=new WebGLRenderer({canvas,context:gl,alpha:true,antialias:!this.software,powerPreference:'high-performance'})
    this.renderer.setClearColor(0x000000,0)
    this.renderer.outputColorSpace=SRGBColorSpace
    this.renderer.toneMapping=ACESFilmicToneMapping
    this.renderer.toneMappingExposure=1.08
    this.renderer.shadowMap.enabled=!this.software
    this.renderer.shadowMap.autoUpdate=false
    this.renderer.shadowMap.type=PCFSoftShadowMap
    this.renderer.setSize(WIDTH,HEIGHT,false)

    this.scene=new ThreeScene()
    this.camera=new PerspectiveCamera(35,WIDTH/HEIGHT,10,25000)
    this.camera.matrixAutoUpdate=false
    this.camera.matrixWorldAutoUpdate=false

    this._projM=new Matrix4()
    this._dummy=new Object3D()
    this._color=new Color()

    this._buildLights()
    this._buildBoard()
    this._buildStones()
    this._buildTerritoryMarkers()

    this.setQuality(this.quality)

    this._handleLost=e=>{
      e.preventDefault()
      this.contextLost=true
      this.onContextLost?.()
    }
    this._handleRestored=()=>{
      this.contextLost=false
      this._buildEnvAsync()
      this.render()
      this.onContextRestored?.()
    }
    canvas.addEventListener('webglcontextlost',this._handleLost)
    canvas.addEventListener('webglcontextrestored',this._handleRestored)

    // Progressive Stage A: bake studio environment map asynchronously after first frame.
    this._buildEnvAsync()
  }

  _buildLights() {
    // Single-pass warm GI fill: restrained warm ambient + warm sky/warm wood bounce hemisphere.
    this.ambient=new AmbientLight(0x4a3b2c,0.26)
    this.scene.add(this.ambient)

    this.hemi=new HemisphereLight(0xffeed8,0x8a5c38,1.15)
    this.hemi.position.set(0,0,500)
    this.scene.add(this.hemi)

    // Primary warm overhead-front key light casting crisp stone shadows toward (+X, +Y).
    this.keyLight=new DirectionalLight(0xfff0d4,2.35)
    this.keyLight.position.set(KEY_POS[0],KEY_POS[1],KEY_POS[2])
    this.keyLight.castShadow=true
    this.keyLight.shadow.mapSize.set(1024,1024)
    this.keyLight.shadow.camera.left=-420
    this.keyLight.shadow.camera.right=420
    this.keyLight.shadow.camera.top=420
    this.keyLight.shadow.camera.bottom=-420
    this.keyLight.shadow.camera.near=150
    this.keyLight.shadow.camera.far=1400
    this.keyLight.shadow.bias=-0.0005
    this.keyLight.shadow.normalBias=0.6
    this.scene.add(this.keyLight)

    // Subtle cool mountain-mist rim accent from behind-right for edge separation.
    this.rimLight=new DirectionalLight(0xa8cde0,0.55)
    this.rimLight.position.set(360,420,420)
    this.scene.add(this.rimLight)

    // Subtle warm under-plinth ember accent light.
    this.emberLight=new PointLight(0xffb452,0,520,1.6)
    this.emberLight.position.set(0,-frame*.82,-34)
    this.emberLight.visible=false
    this.scene.add(this.emberLight)
  }

  _buildBoard() {
    // 1. Beveled marble-veined plinth (slab = 406).
    this.marbleTex=createProceduralMarbleTextures(512)
    this.marbleMat=new MeshPhysicalMaterial({
      map:this.marbleTex.map,
      roughnessMap:this.marbleTex.roughnessMap,
      roughness:0.42,
      metalness:0.06,
      clearcoat:0.35,
      clearcoatRoughness:0.28,
      envMapIntensity:0.9,
    })
    this.plinthMesh=new Mesh(createPlinthGeometry(),this.marbleMat)
    this.plinthMesh.receiveShadow=true
    this.scene.add(this.plinthMesh)

    // 2. Under-plinth ember glow rim.
    this.emberMat=new MeshBasicMaterial({
      map:createEmberTexture(),
      transparent:true,
      opacity:0,
      depthWrite:false,
    })
    this.emberMesh=new Mesh(new PlaneGeometry((frame+26)*2,(frame+26)*2),this.emberMat)
    this.emberMesh.position.set(0,0,-47.1)
    this.emberMesh.visible=false
    this.scene.add(this.emberMesh)

    // 3. Mitered metallic surround (frame = 322, inner wood = 295).
    this.metalTex=createBrushedMetalTextures()
    this.metalMat=new MeshPhysicalMaterial({
      map:this.metalTex.map,
      roughnessMap:this.metalTex.roughnessMap,
      metalness:0.82,
      roughness:0.30,
      clearcoat:0.4,
      clearcoatRoughness:0.22,
      envMapIntensity:1.1,
    })
    const railGeo=createMiteredRailGeometry()
    this.surroundGroup=new Object3D()
    for(let i=0;i<4;i++) {
      const rail=new Mesh(railGeo,this.metalMat)
      rail.rotation.z=i*Math.PI/2
      rail.receiveShadow=true
      this.surroundGroup.add(rail)
    }
    this.scene.add(this.surroundGroup)

    // 4. Recessed wood-grain goban (wood = 295, top at Z = 0).
    this.boardTex=createProceduralBoardTextures(2048)
    this.woodBodyMat=new MeshStandardMaterial({color:0x3a281b,roughness:0.65,metalness:0.06})
    const woodBody=new Mesh(new BoxGeometry(wood*2,wood*2,8),this.woodBodyMat)
    woodBody.position.set(0,0,-4.05)
    this.scene.add(woodBody)

    this.boardMat=new MeshPhysicalMaterial({
      map:this.boardTex.map,
      roughnessMap:this.boardTex.roughnessMap,
      roughness:0.48,
      metalness:0.04,
      clearcoat:0.24,
      clearcoatRoughness:0.36,
      envMapIntensity:0.78,
    })
    this.boardTop=new Mesh(new PlaneGeometry(wood*2,wood*2),this.boardMat)
    this.boardTop.position.set(0,0,0)
    this.boardTop.receiveShadow=true
    this.scene.add(this.boardTop)
  }

  _buildStones() {
    this.stoneGeo=createStoneGeometry()

    // White stones: clearcoat, jade sheen, subsurface jade tint.
    this.whiteMat=new MeshPhysicalMaterial({
      color:0xf8f5ee,
      roughness:0.16,
      metalness:0.0,
      clearcoat:1.0,
      clearcoatRoughness:0.08,
      sheen:0.45,
      sheenRoughness:0.35,
      sheenColor:new Color(0x9bdabc),
      specularColor:new Color(0xe4f7ee),
      attenuationColor:new Color(0x88d4b4),
      attenuationDistance:28,
      thickness:14,
      transmission:0,
      ior:1.54,
      envMapIntensity:1.0,
    })

    // Black stones: deep satin-ink black with crisp warm-neutral highlights.
    this.blackMat=new MeshPhysicalMaterial({
      color:0x0b0b0d,
      roughness:0.28,
      metalness:0.02,
      clearcoat:0.52,
      clearcoatRoughness:0.20,
      sheen:0.28,
      sheenRoughness:0.46,
      sheenColor:new Color(0x3a3530),
      specularColor:new Color(0xd8d0c4),
      envMapIntensity:0.80,
    })

    // Translucent materials for dead stones marked during score review.
    this.deadWhiteMat=new MeshStandardMaterial({
      color:0xe0dcd0,roughness:0.3,metalness:0,transparent:true,opacity:0.28,depthWrite:false,
    })
    this.deadBlackMat=new MeshStandardMaterial({
      color:0x111113,roughness:0.42,metalness:0.02,transparent:true,opacity:0.28,depthWrite:false,
    })

    const makePool=(mat,cast)=>{
      const mesh=new InstancedMesh(this.stoneGeo,mat,MAX_STONES)
      mesh.count=0
      mesh.frustumCulled=false
      mesh.castShadow=cast
      mesh.receiveShadow=cast
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      this.scene.add(mesh)
      return mesh
    }
    this.blackPool=makePool(this.blackMat,true)
    this.whitePool=makePool(this.whiteMat,true)
    this.deadBlackPool=makePool(this.deadBlackMat,false)
    this.deadWhitePool=makePool(this.deadWhiteMat,false)

    // Key-light-aligned directional penumbra + cluster occlusion pool (single draw call).
    this.shadowMat=new MeshBasicMaterial({
      map:createContactShadowTexture(),
      transparent:true,
      opacity:0.86,
      depthWrite:false,
    })
    this.shadowPool=new InstancedMesh(new PlaneGeometry(82,56),this.shadowMat,MAX_STONES*2)
    this.shadowPool.count=0
    this.shadowPool.frustumCulled=false
    this.shadowPool.instanceMatrix.setUsage(DynamicDrawUsage)
    this.scene.add(this.shadowPool)
  }

  _buildTerritoryMarkers() {
    const geo=new BoxGeometry(8.5,8.5,1.4)
    const makeMarkerPool=color=>{
      const mat=new MeshStandardMaterial({
        color,
        roughness:0.35,
        metalness:0.15,
        emissive:color===0x0a0f14?0x111820:0x4a4638,
        emissiveIntensity:0.25,
      })
      const mesh=new InstancedMesh(geo,mat,MAX_STONES)
      mesh.count=0
      mesh.frustumCulled=false
      this.scene.add(mesh)
      return mesh
    }
    this.blackTerrPool=makeMarkerPool(0x0a0f14)
    this.whiteTerrPool=makeMarkerPool(0xf5efe0)
  }

  _buildEnvAsync() {
    if(this.software) return
    requestAnimationFrame(()=>{
      if(this.disposed||this.contextLost) return
      try {
        if(this.envRT) this.envRT.dispose()
        this.envRT=buildDojoEnvironment(this.renderer)
        this.scene.environment=this.envRT.texture
        this.render()
      } catch {}
    })
  }

  // Progressive async texture upgrades (never blocks scene.init()).
  upgradeTextures(ebony,slateImg) {
    let pendingEbony=false,pendingSlate=false,raf=0
    const flush=()=>{
      raf=0
      if(this.disposed||this.contextLost) return
      let updated=false
      if(pendingEbony) {
        pendingEbony=false
        if(ebony?.naturalWidth) {upgradeBoardWithEbony(this.boardTex,ebony);updated=true}
      }
      if(pendingSlate) {
        pendingSlate=false
        if(slateImg?.naturalWidth) {upgradeMarbleWithSlate(this.marbleTex,slateImg);updated=true}
      }
      if(updated) this.render()
    }
    const queue=which=>{
      if(which==='ebony') pendingEbony=true
      else pendingSlate=true
      if(!raf) raf=requestAnimationFrame(flush)
    }
    const watch=(img,which)=>{
      if(!img) return
      if(img.complete&&img.naturalWidth) queue(which)
      else if(!img.complete) {
        img.addEventListener('load',()=>{
          if(!img.naturalWidth) return
          if(img.decode) img.decode().then(()=>queue(which),()=>{})
          else queue(which)
        },{once:true})
        img.addEventListener('error',()=>{},{once:true})
      }
    }
    watch(ebony,'ebony')
    watch(slateImg,'slate')
  }

  _pixelRatioFor(quality) {
    const dpr=typeof devicePixelRatio==='number'?devicePixelRatio:1
    if(quality==='eco') return Math.min(dpr*0.5,this.software?0.5:1.0)
    if(quality==='standard') return Math.min(dpr*0.75,this.software?0.75:1.5)
    return Math.min(dpr,this.software?1.0:2.0)
  }

  setMoving(moving) {
    if(!this.software||this._moving===moving) return
    this._moving=moving
    const base=this._pixelRatioFor(this.quality)
    this.renderer.setPixelRatio(moving?Math.min(base,0.4):base)
    this.renderer.setSize(WIDTH,HEIGHT,false)
  }

  // Independent 3-preset graphics quality control: scales pixel ratio, shadow map, clearcoat, envMap, transmission, ember.
  setQuality(quality) {
    const q=['high','standard','eco'].includes(quality)?quality:'high'
    this.quality=q
    this.canvas.dataset.quality=q
    const baseRatio=this._pixelRatioFor(q)
    this.renderer.setPixelRatio(this._moving&&this.software?Math.min(baseRatio,0.4):baseRatio)
    this.renderer.setSize(WIDTH,HEIGHT,false)

    const shadowSizes={eco:0,standard:1024,high:2048}
    const shadowRes=this.software?0:shadowSizes[q]
    const shadowsOn=shadowRes>0
    this.renderer.shadowMap.enabled=shadowsOn
    this.keyLight.castShadow=shadowsOn
    if(shadowsOn) {
      this.renderer.shadowMap.type=q==='high'?PCFSoftShadowMap:BasicShadowMap
      if(this.keyLight.shadow.mapSize.width!==shadowRes) {
        this.keyLight.shadow.mapSize.set(shadowRes,shadowRes)
        if(this.keyLight.shadow.map) {
          this.keyLight.shadow.map.dispose()
          this.keyLight.shadow.map=null
        }
      }
      this.renderer.shadowMap.needsUpdate=true
    }

    const coatScale={eco:0,standard:0.6,high:1.0}[q]
    this._coatScale=coatScale
    this._shadowsOn=shadowsOn
    this.blackMat.clearcoat=0.52*coatScale
    this.marbleMat.clearcoat=0.35*coatScale
    this.metalMat.clearcoat=0.4*coatScale

    // Enable physical transmission on hardware GPUs at high quality; keep standard/eco/software fast.
    const trans=this.software?0:({eco:0,standard:0,high:0.15}[q])
    if(this.whiteMat.transmission!==trans) {
      this.whiteMat.transmission=trans
      this.whiteMat.needsUpdate=true
    }

    const env={eco:0.5,standard:0.85,high:1.1}[q]
    this._envScale=env
    this.blackMat.envMapIntensity=env*0.80
    this.marbleMat.envMapIntensity=env*0.9
    this.metalMat.envMapIntensity=env*1.15

    this._applyViewTuning(this.viewT)

    this.emberEnabled=q!=='eco'
    if(!this.emberEnabled) this.setEmber(0)

    this.render()
  }

  // Smoothly scale board reflection, fill lights, key elevation, white stone specular,
  // and contact shadow offset by camera elevation t with zero discontinuity at t = 1.
  _applyViewTuning(t) {
    const clamped=Math.min(1,Math.max(0,t||0))
    const e=clamped*clamped*(3-2*clamped)
    const coatScale=this._coatScale??1.0
    const env=this._envScale??1.1

    // Suppress overhead skylight reflection glare on the horizontal wood plane.
    this.boardMat.clearcoat=0.24*coatScale*(1-0.90*e)
    this.boardMat.roughness=0.48+0.32*e
    this.boardMat.clearcoatRoughness=0.36+0.44*e
    this.boardMat.envMapIntensity=env*(0.78-0.58*e)

    // Attenuate unshadowed ambient/hemi fill overhead while preserving warm directional key.
    this.ambient.intensity=0.26*(1-0.68*e)
    this.hemi.intensity=1.15*(1-0.62*e)
    this.rimLight.intensity=0.55*(1-0.45*e)
    this.keyLight.intensity=2.35+1.15*e
    const targetZ=KEY_POS[2]-320*e
    if(Math.abs(this.keyLight.position.z-targetZ)>0.01) {
      this.keyLight.position.set(KEY_POS[0],KEY_POS[1],targetZ)
      if(this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate=true
    }

    // Keep overhead white stones dimensional instead of clipping flat under skylight glare.
    this.whiteMat.clearcoat=1.0*coatScale*(1-0.42*e)
    this.whiteMat.clearcoatRoughness=0.08+0.12*e
    this.whiteMat.roughness=0.16+0.10*e
    this.whiteMat.sheen=0.45*(1-0.55*e)
    this.whiteMat.envMapIntensity=env*(1.05-0.55*e)

    // Project directional contact shadows further along keyLight vector overhead.
    const extraShift=5.5*e
    this.shadowPool.position.set(SHADOW_UX*extraShift,SHADOW_UY*extraShift,0)
    const baseOpacity=this._shadowsOn?0.76:0.92
    this.shadowMat.opacity=Math.min(0.98,baseOpacity+0.08*e)
  }

  setEmber(opacity) {
    if(!this.emberEnabled) opacity=0
    if(Math.abs(opacity-this.emberLevel)<0.005) return
    this.emberLevel=opacity
    const active=opacity>0.005
    this.emberMat.opacity=opacity*0.95
    this.emberMesh.visible=active
    this.emberLight.visible=active
    this.emberLight.intensity=opacity*180
  }

  // Exact analytical camera projection synced to camera(t) in public/camera.js.
  syncCamera(view) {
    const {t,sin,cos,scale}=view
    const invD=0.00063*cos
    const cy=337+23*t
    const offset=(360-cy)/360

    // Exact 4x4 clip-space matrix mapping Three.js world (X=x, Y=-y, Z=z) to WebGL NDC.
    this._projM.set(
      scale/640, 0, 0, 0,
      0, (scale/360)*sin+offset*invD*cos, (scale/360)*cos-offset*invD*sin, offset,
      0, cos/1200, -sin/1200, 0,
      0, invD*cos, -invD*sin, 1
    )

    // Rigid orthonormal camera pose in world space for physically accurate PBR lighting.
    const D=t>0.999?3000:Math.min(18000,1/Math.max(invD,1e-6))
    this.camera.position.set(0,-D*cos,D*sin)
    this.camera.matrixWorld.set(
      1, 0, 0, 0,
      0, sin, -cos, -D*cos,
      0, cos, sin, D*sin,
      0, 0, 0, 1
    )
    this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert()
    // projectionMatrix * matrixWorldInverse === _projM identically.
    this.camera.projectionMatrix.copy(this._projM).multiply(this.camera.matrixWorld)
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert()
    this.camera.isOrthographicCamera=t>0.999
    this.camera.isPerspectiveCamera=t<=0.999
    this.viewT=t
    this._applyViewTuning(t)
  }

  // Update all instanced board stones, landing stone height, and territory markers.
  syncBoard(board,dead,landing=null,territoryOwner=null) {
    let nb=0,nw=0,ndb=0,ndw=0,ns=0
    const dummy=this._dummy, col=this._color

    for(const p of points) {
      const stone=board[p]
      if(!stone) continue
      const isLanding=landing&&landing.p===p
      if(isLanding&&landing.hide) continue
      const lift=isLanding?landing.lift:0
      const wx=(p%N-6)*step
      const wy=-(Math.floor(p/N)-6)*step
      const isDead=dead?.has(p)

      // Directional penumbra shadow aligned along keyLight projection (+X, +Y).
      if(!isDead) {
        const baseShift=13.5
        const ox=SHADOW_UX*baseShift+SHADOW_PROJ_X*lift*0.75
        const oy=SHADOW_UY*baseShift+SHADOW_PROJ_Y*lift*0.75
        const sx=1+lift*0.015
        const sy=1+lift*0.012
        dummy.position.set(wx+ox,wy+oy,0.09)
        dummy.rotation.set(0,0,SHADOW_ANGLE)
        dummy.scale.set(sx,sy,1)
        dummy.updateMatrix()
        this.shadowPool.setMatrixAt(ns++,dummy.matrix)

        // Deepen contact occlusion slightly for stones with adjacent live neighbors.
        if(lift===0) {
          const colIdx=p%N, rowIdx=Math.floor(p/N)
          let weight=0, nx=0, ny=0
          const checkNeighbor=(dc,dr,w)=>{
            const nc=colIdx+dc, nr=rowIdx+dr
            if(nc<0||nc>=N||nr<0||nr>=N) return
            const np=nr*N+nc
            if(board[np]&&!dead?.has(np)) {weight+=w;nx+=dc*w;ny-=dr*w}
          }
          checkNeighbor(-1,0,1);checkNeighbor(1,0,1);checkNeighbor(0,-1,1);checkNeighbor(0,1,1)
          checkNeighbor(-1,-1,.45);checkNeighbor(1,-1,.45);checkNeighbor(-1,1,.45);checkNeighbor(1,1,.45)
          if(weight>0) {
            const clamped=Math.min(weight,3)
            const pull=4.2/weight
            dummy.position.set(wx+SHADOW_UX*6+nx*pull,wy+SHADOW_UY*6+ny*pull,0.06)
            dummy.rotation.set(0,0,SHADOW_ANGLE)
            dummy.scale.set(0.56+clamped*0.06,0.62+clamped*0.06,1)
            dummy.updateMatrix()
            this.shadowPool.setMatrixAt(ns++,dummy.matrix)
          }
        }
      }

      dummy.position.set(wx,wy,lift)
      dummy.rotation.set(0,0,((p*73)%360)*Math.PI/180)
      dummy.scale.set(1,1,1)
      dummy.updateMatrix()

      // Subtle per-stone natural tint variation.
      const v=((p*17+Math.floor(p/N)*31)%7-3)*0.012
      if(stone===1) {
        if(isDead) this.deadBlackPool.setMatrixAt(ndb++,dummy.matrix)
        else {
          this.blackPool.setMatrixAt(nb,dummy.matrix)
          col.setRGB(1+v,1+v,1+v)
          this.blackPool.setColorAt(nb,col)
          nb++
        }
      } else {
        if(isDead) this.deadWhitePool.setMatrixAt(ndw++,dummy.matrix)
        else {
          this.whitePool.setMatrixAt(nw,dummy.matrix)
          col.setRGB(1+v,1+v*0.8,1-v*0.6)
          this.whitePool.setColorAt(nw,col)
          nw++
        }
      }
    }

    this.blackPool.count=nb
    this.whitePool.count=nw
    this.deadBlackPool.count=ndb
    this.deadWhitePool.count=ndw
    this.shadowPool.count=ns

    for(const pool of [this.blackPool,this.whitePool,this.deadBlackPool,this.deadWhitePool,this.shadowPool]) {
      pool.instanceMatrix.needsUpdate=true
      if(pool.instanceColor) pool.instanceColor.needsUpdate=true
    }

    // Territory markers when scoring or territory preview is active.
    let tb=0,tw=0
    if(territoryOwner) {
      for(const p of points) {
        const own=territoryOwner[p]
        if(own && (!board[p]||dead?.has(p))) {
          const wx=(p%N-6)*step, wy=-(Math.floor(p/N)-6)*step
          dummy.position.set(wx,wy,0.75)
          dummy.rotation.set(0,0,0)
          dummy.scale.set(1,1,1)
          dummy.updateMatrix()
          if(own===1) this.blackTerrPool.setMatrixAt(tb++,dummy.matrix)
          else this.whiteTerrPool.setMatrixAt(tw++,dummy.matrix)
        }
      }
    }
    this.blackTerrPool.count=tb
    this.whiteTerrPool.count=tw
    this.blackTerrPool.instanceMatrix.needsUpdate=true
    this.whiteTerrPool.instanceMatrix.needsUpdate=true
    if(this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate=true
  }

  render() {
    if(this.disposed||this.contextLost) return
    this.renderer.render(this.scene,this.camera)
  }

  dispose() {
    this.disposed=true
    this.canvas.removeEventListener('webglcontextlost',this._handleLost)
    this.canvas.removeEventListener('webglcontextrestored',this._handleRestored)
    if(this.envRT) this.envRT.dispose()
    this.renderer.dispose()
  }
}
