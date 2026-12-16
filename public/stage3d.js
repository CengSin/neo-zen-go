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
  LinearMipmapLinearFilter,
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
import {step,wood,frame,slab,side} from './camera.js'

const WIDTH=1280, HEIGHT=720
const MAX_STONES=N*N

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
  // Subtle lighting vignette matching the dojo atmosphere.
  const finish=c.createLinearGradient(0,-wood,0,wood)
  for(const [stop,col] of [[0,'#0a070678'],[.06,'#febc6a08'],[.48,'#3341520a'],[.86,'#110b0824'],[1,'#03050790']])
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

  // Crisp 13x13 inlaid gold grid lines.
  const gold=c.createLinearGradient(-wood,0,wood,0)
  for(const [i,col] of ['#a58358','#ddbd86','#bb9766','#edcf99','#bd9b6b','#dfc18b','#a58556'].entries())
    gold.addColorStop(i/6,col)
  const end=6*step
  for(const [d,color,width] of [[.65,'#080603c4',2.45],[0,gold,1.55],[-.25,'#fff6d556',.52]]) {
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
    c.fillStyle='#c4a46f';c.fill()
    c.lineWidth=.9;c.strokeStyle='#f0d49a';c.stroke()
  }
  c.restore()
}

// Frame-1 procedural ebony wood + inlaid grid texture (fast, zero image blocking).
function createProceduralBoardTextures(size=1024) {
  const albedo=makeCanvas(size,size), ac=albedo.getContext('2d')
  const rough=makeCanvas(size,size), rc=rough.getContext('2d')

  // Procedural longitudinal ebony grain.
  ac.fillStyle='#242221'
  ac.fillRect(0,0,size,size)
  rc.fillStyle='#8c8c8c'
  rc.fillRect(0,0,size,size)

  const bands=96
  for(let i=0;i<bands;i++) {
    const x=i*size/bands,w=size/bands+1
    const n=fbm(i*.22,1.7,3)
    const lum=Math.round(28+n*22)
    ac.fillStyle=`rgb(${lum+5},${lum+2},${lum})`
    ac.fillRect(x,0,w,size)
    const r=Math.round(126+n*42)
    rc.fillStyle=`rgb(${r},${r},${r})`
    rc.fillRect(x,0,w,size)
  }
  // Fine horizontal & longitudinal grain streaks.
  ac.globalAlpha=.14
  for(let i=0;i<220;i++) {
    const x=hash2(i,3.1)*size
    const w=1+hash2(i,7.7)*3.5
    ac.fillStyle=i%3?'#0f0d0c':'#4a4138'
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
  map.minFilter=LinearMipmapLinearFilter
  const roughnessMap=new CanvasTexture(rough)
  roughnessMap.anisotropy=4
  return {albedo,rough,map,roughnessMap}
}

function upgradeBoardWithEbony(tex,ebony) {
  if(!ebony?.naturalWidth) return
  const size=1024
  const c=tex.albedo.getContext('2d')
  const edge=wood*2, k=size/edge
  c.save()
  c.setTransform(k,0,0,k,size/2,size/2)
  c.fillStyle='#252526'
  c.fillRect(-wood,-wood,edge,edge)
  // Un-foreshorten ebony.webp in 256 horizontal strips (fast, crisp grain).
  const strips=256, dy=edge/strips
  for(let j=0;j<strips;j++) {
    const y=-wood+j*dy, a=side.project(-wood,y), b=side.project(wood,y+dy)
    c.drawImage(ebony,(a.x-295)*2,(a.y-196)*2,(b.x-a.x)*2,Math.max(1,(b.y-a.y)*2),-wood,y,edge,dy+.3)
  }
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

function upgradeMarbleWithAtlas(tex,atlas) {
  if(!atlas?.naturalWidth) return
  const size=tex.albedo.width
  const c=tex.albedo.getContext('2d')
  const k=size/(slab*2), band=slab-frame+28
  c.save()
  c.setTransform(k,0,0,k,size/2,size/2)
  c.globalAlpha=.72
  // Blend the reference marble veins from dojo.jpg onto the four borders.
  for(let i=0;i<4;i++) {
    c.save();c.rotate(i*Math.PI/2)
    c.beginPath()
    c.moveTo(-slab-1,slab);c.lineTo(slab+1,slab)
    c.lineTo(slab-band+1,slab-band);c.lineTo(-slab+band-1,slab-band)
    c.clip()
    const steps=64
    if(i===0) {
      const dy=band/steps
      for(let j=0;j<steps;j++) {
        const y=632-(j/steps)*61, half=485-(632-y)*.35
        c.drawImage(atlas,640-half,y,2*half,1.5,-slab,slab-(j+1)*dy,slab*2,dy+.5)
      }
    } else {
      const dx=(slab*2)/steps
      for(let j=0;j<steps;j++) {
        const f=j/steps
        const y=225+407*(i===3?1-f:f)
        const outer=342+(y-223)*.35
        const inner=y<570?277+(y-198)*.29:378
        const w=outer-inner
        c.save()
        c.translate(j*dx-slab,slab);c.rotate(-Math.PI/2)
        if(i!==3) c.drawImage(atlas,640-outer,y,w,3,0,0,band,dx+.6)
        else {c.scale(-1,1);c.drawImage(atlas,640+inner,y,w,3,-band,0,band,dx+.6)}
        c.restore()
      }
    }
    c.restore()
  }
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

// Soft contact shadow texture under each stone.
function createContactShadowTexture() {
  const size=128, c=makeCanvas(size,size), ctx=c.getContext('2d')
  const g=ctx.createRadialGradient(size/2,size/2,size*.14,size/2,size/2,size*.48)
  g.addColorStop(0,'rgba(0,0,0,0.78)')
  g.addColorStop(.52,'rgba(0,0,0,0.42)')
  g.addColorStop(.78,'rgba(0,0,0,0.12)')
  g.addColorStop(1,'rgba(0,0,0,0)')
  ctx.fillStyle=g;ctx.fillRect(0,0,size,size)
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
  envScene.background=new Color(0x0c1318)

  const addPanel=(w,h,pos,rot,color)=>{
    const m=new Mesh(new PlaneGeometry(w,h),new MeshBasicMaterial({color,side:DoubleSide}))
    m.position.set(...pos)
    m.rotation.set(...rot)
    envScene.add(m)
  }
  // Overhead soft-box skylight (creates the signature crisp highlight on Go stones).
  addPanel(22,16,[0,2,18],[0,0,0],new Color(0xf4f0e4).multiplyScalar(2.4))
  // Warm front-left lantern soft-box.
  addPanel(16,10,[-16,-12,12],[.45,.65,0],new Color(0xffd79b).multiplyScalar(2.1))
  // Cool misty mountain sky panel to the back-right.
  addPanel(24,14,[14,16,10],[-.5,-.55,0],new Color(0x9ac6dc).multiplyScalar(1.6))
  // Subtle warm table bounce from below.
  addPanel(28,28,[0,0,-14],[Math.PI,0,0],new Color(0x2c2218).multiplyScalar(.8))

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
    this.ambient=new AmbientLight(0x3a434c,0.48)
    this.scene.add(this.ambient)

    this.hemi=new HemisphereLight(0xdce8f2,0x2a221a,0.72)
    this.hemi.position.set(0,0,500)
    this.scene.add(this.hemi)

    // Primary warm overhead-front key light casting crisp stone shadows onto the goban.
    this.keyLight=new DirectionalLight(0xfff2dc,2.15)
    this.keyLight.position.set(-220,-340,680)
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

    // Cool mountain-mist rim light from behind-right for specular edge separation.
    this.rimLight=new DirectionalLight(0xa4cce0,1.05)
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
    this.boardTex=createProceduralBoardTextures(1024)
    this.woodBodyMat=new MeshStandardMaterial({color:0x1b1714,roughness:0.65,metalness:0.08})
    const woodBody=new Mesh(new BoxGeometry(wood*2,wood*2,8),this.woodBodyMat)
    woodBody.position.set(0,0,-4.05)
    this.scene.add(woodBody)

    this.boardMat=new MeshPhysicalMaterial({
      map:this.boardTex.map,
      roughnessMap:this.boardTex.roughnessMap,
      roughness:0.46,
      metalness:0.04,
      clearcoat:0.28,
      clearcoatRoughness:0.32,
      envMapIntensity:0.85,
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
      color:0xf0ece0,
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

    // Black stones: satin slate sheen, restrained clearcoat.
    this.blackMat=new MeshPhysicalMaterial({
      color:0x191d22,
      roughness:0.32,
      metalness:0.04,
      clearcoat:0.48,
      clearcoatRoughness:0.24,
      sheen:0.52,
      sheenRoughness:0.52,
      sheenColor:new Color(0x64788c),
      specularColor:new Color(0x9eb2c6),
      envMapIntensity:0.95,
    })

    // Translucent materials for dead stones marked during score review.
    this.deadWhiteMat=new MeshStandardMaterial({
      color:0xe0dcd0,roughness:0.3,metalness:0,transparent:true,opacity:0.28,depthWrite:false,
    })
    this.deadBlackMat=new MeshStandardMaterial({
      color:0x1a1e24,roughness:0.42,metalness:0.04,transparent:true,opacity:0.28,depthWrite:false,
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

    // Soft instanced contact shadow disc under each stone on the wood plane.
    this.shadowMat=new MeshBasicMaterial({
      map:createContactShadowTexture(),
      transparent:true,
      opacity:0.86,
      depthWrite:false,
    })
    this.shadowPool=new InstancedMesh(new PlaneGeometry(54,54),this.shadowMat,MAX_STONES)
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
  upgradeTextures(ebony,atlas) {
    const applyEbony=()=>{
      if(this.disposed||this.contextLost) return
      upgradeBoardWithEbony(this.boardTex,ebony)
      this.render()
    }
    const applyAtlas=()=>{
      if(this.disposed||this.contextLost) return
      upgradeMarbleWithAtlas(this.marbleTex,atlas)
      this.render()
    }
    if(ebony) {
      if(ebony.complete&&ebony.naturalWidth) requestAnimationFrame(applyEbony)
      else ebony.addEventListener('load',()=>requestAnimationFrame(applyEbony),{once:true})
    }
    if(atlas) {
      if(atlas.complete&&atlas.naturalWidth) setTimeout(()=>requestAnimationFrame(applyAtlas),60)
      else atlas.addEventListener('load',()=>setTimeout(()=>requestAnimationFrame(applyAtlas),60),{once:true})
    }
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
    this.whiteMat.clearcoat=1.0*coatScale
    this.blackMat.clearcoat=0.48*coatScale
    this.marbleMat.clearcoat=0.35*coatScale
    this.boardMat.clearcoat=0.28*coatScale
    this.metalMat.clearcoat=0.4*coatScale

    // Enable physical transmission on hardware GPUs at high quality; keep standard/eco/software fast.
    const trans=this.software?0:({eco:0,standard:0,high:0.15}[q])
    if(this.whiteMat.transmission!==trans) {
      this.whiteMat.transmission=trans
      this.whiteMat.needsUpdate=true
    }

    const env={eco:0.5,standard:0.85,high:1.1}[q]
    this.whiteMat.envMapIntensity=env*1.05
    this.blackMat.envMapIntensity=env
    this.marbleMat.envMapIntensity=env*0.9
    this.boardMat.envMapIntensity=env*0.85
    this.metalMat.envMapIntensity=env*1.15

    this.emberEnabled=q!=='eco'
    if(!this.emberEnabled) this.setEmber(0)

    this.render()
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

      // Contact shadow at wood surface (softens and scales slightly when lifted).
      if(!isDead) {
        const s=1+lift*0.012
        dummy.position.set(wx+1.2,wy-1.4,0.08)
        dummy.rotation.set(0,0,0)
        dummy.scale.set(s,s,1)
        dummy.updateMatrix()
        this.shadowPool.setMatrixAt(ns++,dummy.matrix)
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
          col.setRGB(1+v,1+v,1+v*1.2)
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
