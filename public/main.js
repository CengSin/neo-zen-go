import {showInvitation,showReport} from './share.js'
import {invitationMessage} from './invitation.js'
import {openTutorial} from './tutorial.js'
import {moveEvents,tension} from './events.js'
import {EffectsAudio} from './sound.js'
import {evaluate,practiceAdvice} from './advisor.js'
import {start,play,group,groups,score,settled,moveOptions,trappedStones,verdict,historyZobristHashes,KOMI,N,BLACK,WHITE,PASS,coord} from './go.js'
import {chooseAiMove,TIERS,TIER_IDS,normalizeTier} from './ai.js'
import {Scene} from './scene.js'
import {frame,overheadScale} from './camera.js'
const $=id=>document.getElementById(id)
const paths={
  influence:'M2 15q4-7 9-3t11-4M3 20q4-7 9-3t9-3M4 8q4-6 9-3t7-1',
  quality:'M12 3 2 8l10 5 10-5-10-5ZM2 13l10 5 10-5M2 18l10 5 10-5',
  topDown:'M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18',
  perspective:'M12 2 2 7.5v9L12 22l10-5.5v-9ZM2 7.5 12 13l10-5.5M12 13v9',
  mix:'M3 6h7m4 0h7M3 12h2m4 0h12M3 18h11m4 0h3M14 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M9 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  mute:'M3 9h4l5-5v16l-5-5H3zM16 9q3 3 0 6M19 6q6 6 0 12',
  muted:'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
  pass:'M3 12h17m-6-6 6 6-6 6',
  undo:'M9 4 3 10l6 5M4 10h11a5 5 0 1 1 0 10h-3',
  modes:'M4 3h4a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5q0-2 1-2Zm11 0h4q2 0 2 2v3q0 2-2 2h-4q-2 0-2-2V5q0-2 2-2ZM5 14h3q2 0 2 2v3q0 2-2 2H5q-2 0-2-2v-3q0-2 2-2Zm10 0h4q2 0 2 2v3q0 2-2 2h-4q-2 0-2-2v-3q0-2 2-2Z',
  demo:'M3 5h12q2 0 2 2v10q0 2-2 2H3q-2 0-2-2V7q0-2 2-2ZM17 10l6-4v12l-6-4Z',
  pause:'M7 5v14M17 5v14',
  menu:'M3 6h18M3 12h18M3 18h18',
  view:'M1.5 12q10.5-14 21 0-10.5 14-21 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
}
function icon(id,key=id) {
  const b=$(id)
  b.querySelector('svg')?.remove()
  b.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[key]+'"/></svg>')
}
function setButtonLabel(el,visible,accessible) {
  if(!el) return
  const label=el.querySelector('span')
  if(label) label.textContent=visible
  else {
    const svg=el.querySelector('svg')
    el.textContent=visible
    if(svg) el.prepend(svg)
  }
  el.setAttribute('aria-label',accessible)
  el.title=accessible
}
function setToggleState(el,pressed) {
  if(!el) return
  const on=Boolean(pressed)
  el.classList.toggle('on',on)
  el.setAttribute('aria-pressed',String(on))
}
let aiThinkingTurn=0
function syncTurnBadges(turn) {
  for(const [id,c] of [['black',BLACK],['white',WHITE]]) {
    const el=$(id),active=turn===c,busy=aiThinkingTurn===c
    el.classList.toggle('active',active)
    el.classList.toggle('thinking',busy)
    if(active) el.setAttribute('aria-current','true')
    else el.removeAttribute('aria-current')
    if(busy) el.setAttribute('aria-busy','true')
    else el.removeAttribute('aria-busy')
    const state=el.querySelector('.turn-state')
    if(state) state.textContent=busy?'当前落子，思考中':active?'当前落子':''
  }
}
function setActiveTurn(turn) {
  syncTurnBadges(turn)
}
function setThinking(turn) {
  if(aiThinkingTurn===turn) return
  aiThinkingTurn=turn
  syncTurnBadges(current().turn)
}
function buildToggleGroup(legendText,names,selected,select,onChange=preferencesChanged) {
  const group=document.createElement('fieldset')
  group.className='setting-group'
  const legend=document.createElement('legend')
  legend.textContent=legendText
  const row=document.createElement('div')
  row.className='levels'
  function refresh() {
    Array.from(row.children).forEach((el,i)=>el.setAttribute('aria-pressed',String(Boolean(selected(i)))))
  }
  names.forEach((name,i)=>{
    const el=document.createElement('button')
    el.type='button'
    el.textContent=name
    el.onclick=()=>{select(i);refresh();onChange?.()}
    row.append(el)
  })
  group.append(legend,row)
  refresh()
  return group
}
function buildRangeSlider(name,min,max,step,value,unit,change) {
  const label=document.createElement('label'),input=document.createElement('input')
  Object.assign(input,{type:'range',min,max,step,value})
  input.setAttribute('aria-label',name)
  const format=v=>v+unit
  input.setAttribute('aria-valuetext',format(input.value))
  label.append(name+'　'+format(input.value),input)
  input.oninput=()=>{
    change(+input.value)
    const text=format(input.value)
    input.setAttribute('aria-valuetext',text)
    label.firstChild.nodeValue=name+'　'+text
  }
  return label
}
for(const id in paths) if($(id)) icon(id)
icon('show','view')
for(const b of document.querySelectorAll('button[aria-label]')) b.title=b.ariaLabel
setButtonLabel($('mix'),'设置','设置：背景主题、音效与动效')

const field=$('playfield'),panel=$('panel'),scene=new Scene($('pieces'),field)
const judgement=$('judgement'), room=$('room')
const boardGrid=$('boardGrid'), liveStatus=$('liveStatus'), liveAlert=$('liveAlert')
const cells=[]
let activeCell=84
for(let r=0;r<N;r++) {
  const row=document.createElement('div')
  row.setAttribute('role','row')
  row.setAttribute('aria-rowindex',String(r+1))
  for(let c=0;c<N;c++) {
    const p=r*N+c
    const cell=document.createElement('div')
    cell.setAttribute('role','gridcell')
    cell.setAttribute('aria-colindex',String(c+1))
    cell.dataset.point=String(p)
    cell.tabIndex=p===activeCell?0:-1
    cell.setAttribute('aria-label',coord(p)+'，空位，可落子')
    row.append(cell)
    cells.push(cell)
  }
  boardGrid.append(row)
}
const isBoardFocused=()=>document.activeElement===field||boardGrid.contains(document.activeElement)
function setActiveCell(p,{focus=false}={}) {
  if(!Number.isInteger(p)||p<0||p>=N*N) return
  if(activeCell!==p) {
    cells[activeCell].tabIndex=-1
    activeCell=p
    cells[activeCell].tabIndex=0
  }
  if(focus) cells[activeCell].focus({preventScroll:true})
  if(isBoardFocused()) scene.setBoardFocus(true,activeCell)
}
function announce(el,text) {
  if(!el||!text) return
  if(el.textContent===text) {
    el.textContent=''
    void el.offsetHeight
  }
  el.textContent=text
}
const announceStatus=text=>announce(liveStatus,text)
const announceAlert=text=>announce(liveAlert,text)
function updateGridLabels(s,options,playingBack) {
  const libertyByPoint=new Int16Array(N*N)
  for(const g of groups(s.board)) {
    const libs=g.air.size
    for(const stone of g.stones) libertyByPoint[stone]=libs
  }
  const legalSet=options?new Set(options.legal):null
  const koSet=options?new Set(options.ko):null
  const deadSet=playingBack?null:dead
  for(let p=0;p<N*N;p++) {
    const c=s.board[p]
    let label=coord(p)
    if(c) {
      label+='，'+color(c)+'棋，'+libertyByPoint[p]+' 气'
      if(deadSet?.has(p)) label+='，已标记死子'
      else if(review&&!playingBack) label+='，可标记死子'
    } else {
      label+='，空位'
      if(legalSet) {
        if(legalSet.has(p)) label+='，可落子'
        else if(koSet.has(p)) label+='，禁入，打劫'
        else label+='，禁入'
      }
    }
    if(p===scene.suggestion) label+='，建议落点'
    const cell=cells[p]
    if(cell.getAttribute('aria-label')!==label) cell.setAttribute('aria-label',label)
  }
}
const preferences='neo-zen-settings-v1'
const settings={theme:'ink',tier:2,volume:65,ambient:true,ambientVolume:45,flat:false,mute:false,field:false,quality:'high',shortcuts:true,aiTier:'intermediate',humanColor:BLACK}
const themes=['ink','paper']
const tiers=['关','低','中','高']
const qualities=['high','standard','eco']
const qualityNames={high:'高画质',standard:'标准',eco:'省电'}
try {
  const stored=JSON.parse(localStorage.getItem(preferences))??{}
  for(const key of ['flat','mute','field','shortcuts','ambient']) if(typeof stored[key]==='boolean') settings[key]=stored[key]
  if(stored.fx===false) settings.mute=true
  if(Number.isInteger(stored.tier)&&tiers[stored.tier]) settings.tier=stored.tier
  if(Number.isFinite(stored.volume)) settings.volume=Math.max(0,Math.min(100,stored.volume))
  if(Number.isFinite(stored.ambientVolume)) settings.ambientVolume=Math.max(0,Math.min(100,stored.ambientVolume))
  if(themes.includes(stored.theme)) settings.theme=stored.theme
  if(qualities.includes(stored.quality)) settings.quality=stored.quality
  if(TIER_IDS.includes(stored.aiTier)) settings.aiTier=stored.aiTier
  if(stored.humanColor===BLACK||stored.humanColor===WHITE) settings.humanColor=stored.humanColor
} catch {}
function applyTheme() {
  room.classList.toggle('paper',settings.theme==='paper')
  scene.setTheme(settings.theme)
}
applyTheme()
const audio=new EffectsAudio(settings)
scene.setTier(settings.tier)
scene.setQuality(settings.quality)
let replay=null
let history=[start()],mode='cpu',aiTier=settings.aiTier,humanColor=settings.humanColor,resigned=0,lowWinRateStreak=0
let suggestions=true,practice=false,review=false,finished=false,auto=false,backup,analysis=false
let dead=new Set(),zoom=1.3,flatZoom=1,task,toastTimer,immersed=false
const current=()=>history.at(replay??-1), color=c=>c===BLACK?'黑':'白'
const aiColor=()=>mode==='cpu'?3-humanColor:0
const aiTierName=t=>TIERS[normalizeTier(t).id].name
const modeName=()=>auto?'自动演武':mode==='cpu'?'人机对弈 · '+aiTierName(aiTier)+' · 你执'+color(humanColor):'本地双人'
const clock=n=>[Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':')
const storage='neo-zen-local-v1'
let welcoming=false
function save() {
  if(auto||replay!==null||(welcoming && panel.open)) return
  try { localStorage.setItem(storage,JSON.stringify({history,mode,aiTier,humanColor,practice,suggestions:practice?suggestions:undefined,resigned,lowWinRateStreak,finished,review,explicitDiagram:!!current().diagram,dead:[...dead]})) } catch {}
}
function restore() {
  try {
    const saved=JSON.parse(localStorage.getItem(storage))
    if(saved?.history?.at(-1)?.board?.length===169) {
      // Migrate the old untouched demo without discarding actual games.
      if(saved.history.length===1 && saved.history[0].diagram && !saved.explicitDiagram) return
      history=saved.history;mode=saved.mode;finished=Boolean(saved.finished)
      aiTier=TIER_IDS.includes(saved.aiTier)?saved.aiTier:settings.aiTier
      humanColor=saved.humanColor===WHITE?WHITE:BLACK
      practice=mode==='cpu'&&saved.practice===true
      suggestions=saved.suggestions!==false
      resigned=saved.resigned===BLACK||saved.resigned===WHITE?saved.resigned:0
      lowWinRateStreak=Number.isInteger(saved.lowWinRateStreak)&&saved.lowWinRateStreak>0?saved.lowWinRateStreak:0
      dead=new Set(saved.dead);review=(saved.review||current().passes>=2)&&!finished&&!resigned
    }
  } catch {}
}
const projections=[$('stage'),$('guides')]
let framing
function layout() {
  const w=innerWidth,h=innerHeight,mobile=w/h<=1.25
  if(mobile && zoom>1.3) zoom=1.3
  const ui=Math.min(w/1280,h/720),z=zoom/1.2
  room.style.setProperty('--ui',ui)
  const sx=mobile?Math.min(w/805,h/755)*z:ui*z
  const sy=mobile?Math.min(sx*1.44,h/(immersed?610:710)*z):sx
  const headerRect=document.querySelector('#hud header').getBoundingClientRect()
  const dockRect=$('dock').getBoundingClientRect()
  const navRect=$(replay===null?'controls':'replay').getBoundingClientRect()
  const top=immersed?8:Math.max(headerRect.bottom,dockRect.bottom)+12
  const bottom=immersed?8:Math.max(8,h-(navRect.height?navRect.top:h)+12)
  const shift=(top-bottom)/2
  const available=Math.max(120,h-top-bottom)
  const fit=Math.min(w-12,available)/(2*frame*overheadScale)*flatZoom
  framing={sx,sy,fit,shift}
  compose(scene.view.t)
}
function compose(t) {
  const {sx,sy,fit,shift}=framing
  const scale=sx*(1-t)+fit*t
  // Release the portrait stretch as the viewing angle steepens.
  const height=scale+(sy-sx)*(1-t)**3
  const pose='translate(-50%,calc(-50% + '+(shift*t)+'px)) scale('+scale+','+height+')'
  for(const layer of projections) layer.style.transform=pose
}
function cameraLabel() {
  const button=$('camera')
  room.classList.toggle('flat',settings.flat)
  setButtonLabel(button,settings.flat?'3D':'2D',settings.flat?'3D 斜视切换':'2D 俯视切换')
  icon('camera',settings.flat?'perspective':'topDown')
}
function switchCamera() {
  settings.flat=!settings.flat
  cameraLabel()
  layout()
  scene.setView(settings.flat)
  if(isBoardFocused()) {
    scene.setBoardFocus(true,activeCell)
    hover(activeCell)
  }
  preferencesChanged()
}
function qualityLabel() {
  const button=$('quality')
  if(!button) return
  const name=qualityNames[settings.quality]
  button.textContent=name
  button.ariaLabel=button.title='画面质量：'+name+(scene.autoEconomy?'（已自动省电）':'')+'，点击切换'
  icon('quality')
}
function syncAutoEconomyBadge() {
  const badge=$('autoEconomyBadge')
  if(badge) badge.hidden=!scene.autoEconomy
}
function applyQuality(q,manual=true) {
  settings.quality=q
  scene.setQuality(q,manual)
  qualityLabel()
  syncAutoEconomyBadge()
  preferencesChanged()
}
function cycleQuality() {
  const next=qualities[(qualities.indexOf(settings.quality)+1)%qualities.length]
  applyQuality(next,true)
}
scene.onQualityChange=()=>{qualityLabel();syncAutoEconomyBadge()}
cameraLabel()
qualityLabel()
layout()
addEventListener('resize',()=>{layout();scene.dirty=true;scene.ritual?.resize();if(scene.mist)scene.mist.refresh=true})
function toast(text,ms=1700,{error=false}={}) {
  clearTimeout(toastTimer)
  $('message').classList.toggle('error',error)
  $('message').textContent=text
  $('message').classList.toggle('visible',!!text)
  if(ms) toastTimer=setTimeout(status,ms)
}
function status() {
  if(replay!==null) toast('复盘 · 第 '+current().move+' 手',0)
  else if(review) toast('点棋子校正死子，再确认',0)
  else if(finished) toast('终局 · '+result(),0)
  else if(auto) toast('演武中',0)
  else if(analysis) toast('围空预览',0)
  else toast('',0)
}
function result() {
  if(resigned) return color(3-resigned)+'中盘胜'
  return verdict(score(current().board,dead).total,(!auto&&mode==='cpu')?humanColor:BLACK).result
}
function updateClock() {
  const s=current()
  for(const [id,c] of [['b',BLACK],['w',WHITE]]) {
    $(id+'c').textContent=clock(s.clocks[c])
    $(id+'Taken').textContent=s.taken[c]-scene.ritual.pending(c)
  }
}
let cachedOptions=null
function getMoveOptions() {
  const s=current()
  if(cachedOptions && cachedOptions.state===s && cachedOptions.length===history.length) return cachedOptions.options
  const options=moveOptions(history)
  cachedOptions={state:s,length:history.length,options}
  return options
}
function updateCoach(options,chains) {
  const active=practice && !auto && !finished && !review && replay===null
  const tip=active && suggestions && current().turn===humanColor
    ? practiceAdvice(history,options.legal,chains) : null
  $('coach').hidden=!active
  $('suggestions').setAttribute('aria-pressed',String(suggestions))
  const suggestionLabel=suggestions?'建议开':'建议关'
  setButtonLabel($('suggestions'),suggestionLabel,'下一手'+suggestionLabel)
  $('reason').textContent=tip?(tip.p===PASS?'':'金圈 '+coord(tip.p)+' · ')+tip.text:''
  scene.suggestion=tip?.p??PASS
  scene.dirty=true
}
function draw(impact=false) {
  const s=current(),playingBack=replay!==null
  $('controls').hidden=playingBack
  $('replay').hidden=!playingBack
  if(settings.flat) layout()
  if(playingBack) {
    $('first').disabled=$('prev').disabled=replay===0
    $('last').disabled=$('next').disabled=replay===history.length-1
  }
  $('move').textContent=s.move
  setActiveTurn(s.turn)
  $('matchType').textContent=auto?'自动演武':mode==='cpu'?'人机对弈':'本地双人'
  $('black').querySelector('em').textContent=auto?'黑棋 · 电脑':mode==='cpu'?(humanColor===BLACK?'黑棋 · 你':'黑棋 · 电脑'):'黑棋 · 棋手一'
  $('white').querySelector('em').textContent=auto?'白棋 · 电脑':mode==='cpu'?(humanColor===WHITE?'白棋 · 你':'白棋 · 电脑'):'白棋 · 棋手二'
  setButtonLabel($('pass'),review?'确认':finished?'终局':'停一手',review?'确认计分':finished?'终局：查看结果':'停一手')
  icon('pass')
  if(review) $('pass').querySelector('path').setAttribute('d','M3 12l6 6 12-12')
  setButtonLabel($('demo'),auto?'暂停':'演武',auto?'暂停演武，返回原局':'演武：自动演武')
  setToggleState($('demo'),auto);icon('demo',auto?'pause':'demo')
  const base=evaluate(s)
  const {total}=score(s.board,dead)
  const ending=(review||finished)&&!playingBack
  const options=ending||playingBack?null:getMoveOptions()
  const winnerSign=finished&&!playingBack?(resigned?(resigned===WHITE?1:-1):Math.sign(total[1]-total[2])):0
  scene.update(s,impact,ending||analysis,playingBack?new Set():dead,base,
    winnerSign,options?.legal,review&&!playingBack)
  updateCoach(options,base.chains)
  updateGridLabels(s,options,playingBack)
  if(isBoardFocused()) {
    scene.setBoardFocus(true,activeCell)
    hover(activeCell)
  }
  const heat=options?tension(base.chains,options.ko):0
  scene.ritual.setPosition(options?.ko??[],heat)
  audio.setAtmosphere(heat,ending||playingBack?0:Math.min(1,s.move/120))
  updateField()
  if(impact) scene.ritual.trigger(moveEvents(history,base.chains))
  updateClock()
  status();save();schedule()
}
for(const event of ['pointerdown','keydown','click'])
  document.addEventListener(event,()=>audio.unlock(),{capture:true})
function cue(name,e={}) {
  if(name==='bowl') {
    updateClock()
    if(scene.ritual.animated) {
      const bowl=$(e.color===BLACK?'blackBowl':'whiteBowl')
      bowl.classList.remove('arrival')
      void bowl.offsetWidth
      bowl.classList.add('arrival')
      $(e.color===BLACK?'bTaken':'wTaken').animate([
        {transform:'scale(1)'},{transform:'translateY(-2px) scale('+(1+.3*scene.intensity)+')',color:'#ffda8c'},
        {transform:'scale(1)'}],360)
    }
  }
  const played=audio.cue(name,e)
  document.dispatchEvent(new CustomEvent('zen:cue',{detail:{name,played,color:e.color,count:e.removed?.length}}))
}
function cancelEffects() {
  scene.ritual.clear()
  audio.reset()
  for(const el of document.querySelectorAll('.arrival')) el.classList.remove('arrival')
}
export function diagnostics() {
  return {tier:scene.tier,quality:scene.quality,autoEconomy:Boolean(scene.autoEconomy),
    tension:scene.ritual.tension,flat:settings.flat,view:scene.view.t,
    paths:scene.ritual.free.length,audio:audio.ctx?.state??'locked',active:audio.active,
    pool:audio.pool.length,field:scene.aura.visible,hover:scene.hover,
    ambient:settings.ambient,ambientVolume:settings.ambientVolume,
    ambientActive:Boolean(audio.ambientActive),ambientCutoff:audio.ambientCutoff,
    lastPan:audio.lastPan,lastTapIndex:audio.lastTapIndex,tapPoolSize:audio.taps?.[1]?.length??0,
    aiWorker:Boolean(aiWorker),aiRequestId:activeRequestId,aiThinking:aiThinkingTurn,
    aiTier,humanColor,resigned}
}
const AI_DELAY_CPU=790, AI_DELAY_DEMO=1540
let aiWorker=null, workerFailed=false
let activeRequestId=0, pendingRequest=null, commitTimer=null
function isAiTurn() {
  return !panel.open && !judgement.open && !review && !finished && replay===null &&
    (auto || (mode==='cpu' && current().turn===aiColor()))
}
function ensureAiWorker() {
  if(aiWorker || workerFailed || typeof Worker!=='function') return aiWorker
  try {
    const w=new Worker(new URL('./ai-worker.js',import.meta.url),{type:'module'})
    w.onmessage=handleAiWorkerMessage
    w.onerror=handleAiWorkerError
    aiWorker=w
  } catch {
    workerFailed=true
  }
  return aiWorker
}
function cancelAi() {
  const prevId=activeRequestId
  activeRequestId++
  pendingRequest=null
  clearTimeout(task)
  task=null
  clearTimeout(commitTimer)
  commitTimer=null
  if(aiWorker && prevId) {
    try { aiWorker.postMessage({type:'cancel',requestId:prevId}) } catch {}
  }
  setThinking(0)
}
function runAiSync(s) {
  return chooseAiMove({
    board:Uint8Array.from(s.board),
    turn:s.turn,
    move:s.move,
    passes:s.passes,
    last:s.last??PASS,
    historyHashes:historyZobristHashes(history),
    tier:auto?'intermediate':aiTier,
    lowWinRateStreak,
  })
}
function finishResign(resignedColor) {
  resigned=resignedColor
  finished=true
  cancelAi()
  clearTimeout(toastTimer)
  save()
  scene.hover=-1;scene.legal=[];scene.dirty=true
  scene.aura.update(scene.base,false)
  scene.ritual.setPosition([],0)
  audio.setAtmosphere(0,0)
  announceStatus(color(resigned)+'棋认输，'+color(3-resigned)+'中盘胜')
  draw()
  tally()
}
function commitAiMove(requestId,reply,expectedMove,expectedTurn) {
  commitTimer=null
  if(requestId!==activeRequestId) return
  if(!isAiTurn()) { setThinking(0); return }
  const s=current()
  if(s.move!==expectedMove || s.turn!==expectedTurn) { setThinking(0); return }
  if(document.hidden) { schedule(); return }
  pendingRequest=null
  setThinking(0)
  lowWinRateStreak=Number.isInteger(reply?.lowWinRateStreak)?reply.lowWinRateStreak:0
  if(reply?.resign) {
    finishResign(expectedTurn)
    return
  }
  makeMove(reply.move,true)
}
function handleAiWorkerMessage(event) {
  const data=event.data
  if(!data || typeof data!=='object') return
  if(data.requestId!==activeRequestId || !pendingRequest || pendingRequest.requestId!==data.requestId) return
  if(!isAiTurn()) { cancelAi(); return }
  const req=pendingRequest
  const s=current()
  if(s.move!==req.move || s.turn!==req.turn) { cancelAi(); return }
  if(data.type==='error') {
    workerFailed=true
    try { aiWorker?.terminate() } catch {}
    aiWorker=null
    const reply=runAiSync(s)
    const remaining=Math.max(0,req.minDelay-(performance.now()-req.startedAt))
    if(remaining>0) commitTimer=setTimeout(()=>commitAiMove(req.requestId,reply,req.move,req.turn),remaining)
    else commitAiMove(req.requestId,reply,req.move,req.turn)
    return
  }
  if(data.type!=='move') return
  const remaining=Math.max(0,req.minDelay-(performance.now()-req.startedAt))
  if(remaining>0) commitTimer=setTimeout(()=>commitAiMove(req.requestId,data,req.move,req.turn),remaining)
  else commitAiMove(req.requestId,data,req.move,req.turn)
}
function handleAiWorkerError() {
  workerFailed=true
  try { aiWorker?.terminate() } catch {}
  aiWorker=null
  if(pendingRequest && pendingRequest.requestId===activeRequestId && isAiTurn()) {
    const req=pendingRequest
    const remaining=Math.max(0,req.minDelay-(performance.now()-req.startedAt))
    task=setTimeout(()=>{
      if(req.requestId!==activeRequestId || !isAiTurn()) return
      if(document.hidden) { schedule(); return }
      const s=current()
      if(s.move!==req.move || s.turn!==req.turn) { setThinking(0); return }
      commitAiMove(req.requestId,runAiSync(s),req.move,req.turn)
    },remaining)
  }
}
function schedule() {
  cancelAi()
  if(!isAiTurn()) return
  const s=current()
  const requestId=++activeRequestId
  const minDelay=auto?AI_DELAY_DEMO:AI_DELAY_CPU
  const startedAt=performance.now()
  pendingRequest={requestId,startedAt,minDelay,move:s.move,turn:s.turn}
  setThinking(s.turn)
  const worker=ensureAiWorker()
  if(worker) {
    const board=Uint8Array.from(s.board)
    const historyHashes=historyZobristHashes(history)
    worker.postMessage(
      {type:'search',requestId,board,turn:s.turn,move:s.move,passes:s.passes,last:s.last??PASS,historyHashes,tier:auto?'intermediate':aiTier,lowWinRateStreak},
      [board.buffer,historyHashes.buffer]
    )
  } else {
    task=setTimeout(()=>{
      if(requestId!==activeRequestId || !isAiTurn()) return
      if(document.hidden) { schedule(); return }
      commitAiMove(requestId,runAiSync(current()),s.move,s.turn)
    },minDelay)
  }
}
function makeMove(p,computer=false) {
  if(finished||review) return
  const s=current()
  if(!computer && (auto||mode==='cpu'&&s.turn!==humanColor)) {
    const msg=auto?'请先暂停演武':color(s.turn)+'棋思考中'
    announceAlert(msg)
    return toast(msg)
  }
  const next=play(s,p,history)
  if(next.error) {
    if(next.ko) cue('forbidden')
    announceAlert(coord(p)+' '+next.error)
    return toast(next.error,undefined,{error:true})
  }
  analysis=false
  history.push(next)
  if(next.passes===2) {
    dead=trappedStones(history)
    announceStatus(color(s.turn)+'棋停一手，双方连续停手，进入终局数子')
    return finish()
  }
  draw(p!==PASS)
  if(p!==PASS && settled(next.board)) {
    announceStatus(color(s.turn)+'棋落子 '+coord(p)+'，棋局已定，进入终局数子')
    return finish()
  }
  if(p===PASS) {
    toast(color(s.turn)+'棋停一手')
    announceStatus(color(s.turn)+'棋停一手，轮到'+color(next.turn)+'棋')
  } else {
    const captureText=next.removed.length?'，提 '+next.removed.length+' 子':''
    if(next.removed.length) toast(color(s.turn)+'棋提 '+next.removed.length+' 子',1050)
    announceStatus(color(s.turn)+'棋落子 '+coord(p)+captureText+'，轮到'+color(next.turn)+'棋')
  }
}
async function finish() {
  finished=true
  updateCoach()
  cancelAi()
  clearTimeout(toastTimer)
  save()
  const {owner,total}=score(current().board,dead)
  room.inert=true
  $('move').textContent=current().move
  scene.hover=-1;scene.legal=[];scene.dirty=true
  scene.aura.update(scene.base,false)
  scene.ritual.setPosition([],0)
  audio.setAtmosphere(0,0)
  toast('终局 · 数子',0)
  await scene.ritual.count(owner,current().board.map((c,i)=>c&&!dead.has(i)))
  room.classList.add('covering')
  await scene.envelop(Math.sign(total[1]-total[2]))
  room.inert=false
  room.classList.remove('covering')
  draw()
  tally()
}
function undo() {
  if(auto) return toggleDemo()
  if(history.length===1) {
    announceAlert('已到起始局面')
    return toast('已到起始局面')
  }
  cancelAi()
  cancelEffects()
  do {history.pop()} while(mode==='cpu'&&current().turn!==humanColor&&history.length>1)
  resigned=0;lowWinRateStreak=0
  analysis=finished=review=false;dead.clear()
  draw()
  announceStatus('已悔棋，第 '+current().move+' 手，轮到'+color(current().turn)+'棋')
}
function reset(diagram,kind,config=settings) {
  cancelAi()
  cancelEffects()
  auto=false;backup=null;mode=kind
  practice=config.practice===true
  suggestions=true
  aiTier=normalizeTier(config.aiTier).id
  humanColor=config.humanColor===WHITE?WHITE:BLACK
  resigned=0;lowWinRateStreak=0
  analysis=finished=review=false;dead.clear();history=[start(diagram)]
  draw();toast(modeName())
}
function toggleDemo() {
  cancelAi()
  cancelEffects()
  if(!auto) {
    backup={history,mode,aiTier,humanColor,practice,resigned,lowWinRateStreak,review,finished,dead,analysis}
    practice=false;history=[start(true)];dead=new Set();resigned=0;lowWinRateStreak=0;review=finished=analysis=false;auto=true
  } else {
    ;({history,mode,aiTier,humanColor,practice,resigned,lowWinRateStreak,review,finished,dead,analysis}=backup)
    auto=false;backup=null
  }
  draw()
}
function openPanel(title,desc,items=[]) {
  cancelAi()
  panel.querySelector('h2').textContent=title
  const content=$('content')
  content.replaceChildren()
  if(desc) {const p=document.createElement('p');p.innerHTML=desc;content.append(p)}
  for (const [label,note,fn,primary] of items) {
    const button=document.createElement('button')
    button.textContent=label
    if(note) {const b=document.createElement('span');b.textContent=note;button.append(b)}
    if(primary) button.className='primary'
    button.onclick=()=>{panel.close();fn()}
    content.append(button)
  }
  if(!panel.open) panel.showModal()
}
function startPractice() {
  const begin=()=>reset(false,'cpu',{practice:true,aiTier:'novice',humanColor:BLACK})
  const saved=backup?.history||history
  if(saved.length>1||saved[0].diagram||(backup?.finished??finished)) {
    openPanel('开始练习','你将执黑先行，与入门电脑从十三路空盘开始。确认后，练习会替换原对局存档，原进度将无法恢复。',[
      ['取消，返回原局','',()=>{}],
      ['确认开始练习','',begin,true]
    ])
    $('content').querySelector('button').focus()
    return
  }
  panel.close()
  begin()
}
function newGame(diagram,kind) {
  const begin=()=>reset(diagram,kind)
  if(!(backup?.finished??finished) && (backup?.history||history).length>1)
    openPanel('开始新局','当前对局的进度会被替换。',[['继续原局','',()=>{}],['开始新局','',begin,true]])
  else begin()
}
function modes() {
  openPanel('新局','')
  const content=$('content')
  let cpuNoteEl=null
  const updateNotes=()=>{
    if(cpuNoteEl) cpuNoteEl.textContent='空盘 · '+(settings.humanColor===BLACK?'执黑先行':'执白后行')
  }
  content.append(
    buildToggleGroup('AI 棋力',TIER_IDS.map(id=>TIERS[id].name),i=>settings.aiTier===TIER_IDS[i],i=>{settings.aiTier=TIER_IDS[i];updateNotes()}),
    buildToggleGroup('执子选择',['执黑先行','执白后行'],i=>(i===0?BLACK:WHITE)===settings.humanColor,i=>{settings.humanColor=i===0?BLACK:WHITE;updateNotes()})
  )
  const items=[
    ['人机对弈','空盘 · '+(settings.humanColor===BLACK?'执黑先行':'执白后行'),()=>newGame(false,'cpu'),true],
    ['本地双人','空盘 · 黑白轮流',()=>newGame(false,'local')],
    ['人机续弈','第 84 手',()=>newGame(true,'cpu')],
    ['双人续弈','第 84 手',()=>newGame(true,'local')]]
  items.forEach(([label,note,fn,primary],idx)=>{
    const button=document.createElement('button')
    button.textContent=label
    if(note) {
      const b=document.createElement('span')
      b.textContent=note
      button.append(b)
      if(idx===0) cpuNoteEl=b
    }
    if(primary) button.className='primary'
    button.onclick=()=>{panel.close();fn()}
    content.append(button)
  })
}
function tally() {
  const {total}=score(current().board,dead)
  const detail='黑棋 '+total[1]+'　白棋 '+total[2]+'（含贴目）'
  if(review) {
    openPanel('校正计分',detail+'<br>已标记 '+dead.size+' 枚死子。',[
      ['继续标记','点击整组标记',()=>{setActiveCell(activeCell,{focus:true});hover(activeCell)}],
      ['确认结果',result(),()=>{finished=true;review=false;draw();tally()},true],
      ['继续对局',current().passes?'撤回停着':'撤回落子',undo]])
    return
  }
  const perspective=(!auto&&mode==='cpu')?humanColor:BLACK
  let glyph,outcome,rulingDetail
  if(resigned) {
    const winner=3-resigned
    glyph=winner===perspective?'赢':'输'
    outcome=color(winner)+'中盘胜'
    rulingDetail=color(resigned)+'棋认输 · 第 '+current().move+' 手'
  } else {
    ;({glyph,result:outcome}=verdict(total,perspective))
    rulingDetail=detail
  }
  judgement.dataset.glyph=glyph
  $('glyph').textContent=glyph
  $('outcome').textContent=outcome
  $('perspective').textContent=auto?'演武 · 黑方':mode==='cpu'?'你执'+color(humanColor):'棋手一 · 黑方'
  $('detail').textContent=rulingDetail
  $('correct').textContent='校正死子'+(dead.size?'（'+dead.size+'）':'')
  $('correct').hidden=auto||Boolean(resigned)
  const report=$('report')
  report.hidden=auto||!finished||replay!==null||!['cpu','local'].includes(mode)
  report.onclick=report.hidden?null:()=>{
    if(!judgement.open) return
    const kind=mode==='local'?'本地双人':practice?'新手人机练习':'人机对弈'
    const player=mode==='cpu'?'我执'+color(humanColor):''
    showReport(openPanel,{
      board:current().board.slice(),dead:new Set(dead),kind,player,outcome,
      detail:resigned?rulingDetail:'黑 '+total[BLACK]+' 目　白 '+total[WHITE]+' 目（含贴 '+KOMI+' 目）'
    })
  }
  $('again').textContent=auto?'返回原局':'再来一局'
  if(scene.intensity) {
    scene.setCover(1)
    room.classList.add('covered')
  }
  if(!judgement.open) judgement.showModal()
}
function uncover() {
  room.classList.remove('covered')
  scene.setCover(0)
}
judgement.addEventListener('cancel',uncover)
function showReplay(index) {
  cancelAi()
  replay=index===null?null:Math.max(0,Math.min(history.length-1,index))
  if(immersed) toggleView()
  draw()
  if(replay===null) tally()
}
for(const [id,fn] of Object.entries({
  again:()=>auto?toggleDemo():reset(current().diagram,mode,practice?settings:{aiTier,humanColor}),
  playback:()=>showReplay(0),
  correct:()=>{review=true;finished=false;draw();setActiveCell(activeCell,{focus:true});hover(activeCell)},
  inspect:()=>{}
})) $(id).onclick=()=>{judgement.close();uncover();fn()}
$('first').onclick=()=>showReplay(0)
$('prev').onclick=()=>showReplay(replay-1)
$('next').onclick=()=>showReplay(replay+1)
$('last').onclick=()=>showReplay(history.length-1)
$('exitReplay').onclick=()=>showReplay(null)
function info() {
  const s=current()
  openPanel('对局信息',modeName()+'　·　第 '+s.move+' 手<br>黑棋用时 '+clock(s.clocks[1])+'　提 '+s.taken[1]+' 子<br>白棋用时 '+clock(s.clocks[2])+'　提 '+s.taken[2]+' 子<br>白贴 6.5 目　·　'+(finished?result():review?'计分中':'轮到'+color(s.turn)+'棋')+
    (s.diagram?'<br>从第 84 手开始。':''))
}
function help() {
  openPanel('玩法','点击落子，悬停或长按预览。点棋子查看气口。「禁」表示当前不能回提。<br>势场用墨色和冰青显示黑白影响范围，金线勾勒边缘。右上角可切换 2D 俯视与 3D 斜视，设置里可调音量与动效。<br>禁自杀与全局同形。微光提示可落子的空位。“更多”里可切换围空预览。<br>双方连续停手，或全盘只剩一两点的小眼且各组均有两眼时，自动结算。可校正死子。子空合计，白贴 6.5 目。<br>聚焦棋盘时，空格停一手、U 悔棋（可在设置中关闭快捷键），Esc 返回。')
}
function menu() {
  const items=[
    ['邀请朋友','朋友圈海报',()=>showInvitation(openPanel)],
    ['缩放与特效',qualityNames[settings.quality]+' · '+(settings.flat?flatZoom:zoom).toFixed(1)+'× · '+tiers[settings.tier],effects],
    ['沉浸模式','',toggleView],
    ['对局信息','',info],
    ['玩法','',help]]
  if(!finished&&!review) items.unshift([analysis?'收起围空':'围空预览','',()=>{analysis=!analysis;draw()}])
  openPanel('更多','',items)
}
function toggleView() {
  immersed=!immersed;room.classList.toggle('immersed',immersed);$('show').hidden=!immersed
  layout()
}
function updateField() {
  const enabled=!scene.territory
  $('influence').disabled=!enabled
  $('influence').setAttribute('aria-pressed',enabled&&settings.field)
  scene.aura.update(scene.base,enabled&&settings.field)
  scene.dirty=true
}
function preferencesChanged() {
  audio.apply()
  $('mute').setAttribute('aria-pressed',settings.mute)
  icon('mute',settings.mute||!settings.volume?'muted':'mute')
  savePreferences()
}
function savePreferences() {
  try {localStorage.setItem(preferences,JSON.stringify(settings))} catch {}
}
function effects() {
  openPanel('画面与音效','')
  const content=$('content')
  const theme=buildToggleGroup('背景主题',['水墨','清雅'],
    i=>settings.theme===themes[i],
    i=>{settings.theme=themes[i];applyTheme()},savePreferences)
  theme.id='backgroundTheme'
  content.append(
    theme,
    buildToggleGroup('音效开关',['音效开启','静音'],i=>Boolean(i)===settings.mute,i=>{settings.mute=Boolean(i)}),
    buildRangeSlider('总音量',0,100,1,settings.volume,'%',v=>{settings.volume=v;preferencesChanged()}),
    buildToggleGroup('环境音',['环境开启','环境关闭'],i=>(i===0)===settings.ambient,i=>{settings.ambient=i===0}),
    buildRangeSlider('环境音量',0,100,1,settings.ambientVolume,'%',v=>{settings.ambientVolume=v;preferencesChanged()}),
    buildToggleGroup('画面质量',qualities.map(q=>qualityNames[q]),i=>settings.quality===qualities[i],i=>{applyQuality(qualities[i],true)})
  )
  const note=document.createElement('div')
  note.className='quality-note'
  note.textContent='默认开启细腻材质与毛玻璃，低配设备可切换省电'
  content.append(note)
  const badge=document.createElement('div')
  badge.id='autoEconomyBadge'
  badge.className='auto-economy-badge'
  badge.textContent='检测到帧率偏低，已自动进入省电模式；选择高画质或标准可恢复'
  badge.hidden=!scene.autoEconomy
  content.append(badge)
  content.append(
    buildToggleGroup('动效强度',tiers,i=>scene.tier===i,i=>{settings.tier=i;scene.setTier(i)}),
    buildToggleGroup('快捷键',['开启','关闭'],i=>(i===0)===settings.shortcuts,i=>{settings.shortcuts=i===0}),
    settings.flat
      ? buildRangeSlider('视角缩放',.75,1,.05,flatZoom,'×',v=>{flatZoom=v;layout()})
      : buildRangeSlider('视角缩放',1,innerWidth/innerHeight<=1.25?1.3:1.65,.05,zoom,'×',v=>{zoom=v;layout()})
  )
}
function learn() {
  openTutorial(openPanel,startPractice)
  $('lessonSettings').onclick=()=>{
    const lesson=$('lesson'),title=$('panelTitle').textContent
    effects()
    // Keep the live lesson and its event handlers while settings occupy the panel.
    lesson.hidden=true
    const back=document.createElement('button')
    back.id='returnToLesson'
    back.textContent='返回教学'
    back.onclick=()=>{
      openPanel(title)
      lesson.hidden=false
      $('content').append(lesson)
      $('lessonSettings').focus()
    }
    $('content').append(back,lesson)
    panel.scrollTop=0
    $('backgroundTheme').querySelector('[aria-pressed=true]').focus()
  }
}
const actions={learn,camera:switchCamera,quality:cycleQuality,menu,modes,undo,blackBowl:info,whiteBowl:info,show:toggleView,
  influence:()=>{
    settings.field=!settings.field
    updateField();preferencesChanged()
    if(settings.field) cue('field')
  },
  suggestions:()=>{
    suggestions=!suggestions
    const options=getMoveOptions()
    updateCoach(options,scene.base.chains)
    updateGridLabels(current(),options,false)
    save()
  },
  mix:effects,mute:()=>{settings.mute=!settings.mute;preferencesChanged()},
  demo:toggleDemo,close:dismissPanel,
  pass:()=>review||finished?tally():makeMove(PASS),
}
for(const [id,fn] of Object.entries(actions)) $(id).onclick=fn
function dismissPanel() {
  const back=$('returnToLesson')
  if(back) back.click()
  else panel.close()
}
panel.addEventListener('cancel',e=>{
  if($('returnToLesson')) {
    e.preventDefault()
    dismissPanel()
  }
})
panel.addEventListener('close',schedule)
panel.addEventListener('click',e=>{const r=panel.getBoundingClientRect()
  if(e.target===panel && (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom))dismissPanel()})
function select(p) {
  if(p<0||replay!==null) return
  const s=current()
  if(finished) return tally()
  if(review) {
    if(!s.board[p]) return tally()
    const chain=group(s.board,p).stones
    const markDead=!dead.has(p)
    for(const i of chain) markDead?dead.add(i):dead.delete(i)
    draw()
    setActiveCell(p)
    hover(p)
    const msg=coord(p)+' '+color(s.board[p])+'棋（'+chain.size+'子）'+(markDead?'已标记为死子':'已恢复活子')+'，共 '+dead.size+' 枚死子'
    toast(msg)
    announceStatus(msg)
    return
  }
  if(s.board[p]) {
    hover(p)
    const msg=coord(p)+'　'+color(s.board[p])+'棋 · '+group(s.board,p).air.size+' 气'
    toast(msg)
    announceStatus(msg)
  } else makeMove(p)
}
function hover(p) {
  if(!scene.state) return
  if(finished||auto||(!review&&mode==='cpu'&&current().turn!==humanColor)) p=-1
  if(scene.hover===p) return
  scene.hover=p;scene.dirty=true
  scene.illegal=p>=0&&!review&&!current().board[p]&&!scene.legal.includes(p)
  field.style.cursor=p<0?'default':'pointer'
}
boardGrid.addEventListener('focusin',e=>{
  const p=Number(e.target?.dataset?.point)
  if(Number.isInteger(p)&&p>=0&&p<N*N) setActiveCell(p)
  scene.setBoardFocus(true,activeCell)
  hover(activeCell)
})
boardGrid.addEventListener('focusout',e=>{
  if(boardGrid.contains(e.relatedTarget)) return
  scene.setBoardFocus(false)
  hover(-1)
})
function bindBoard(el,hit) {
  let press=null,skipClick=false
  el.oncontextmenu=e=>e.preventDefault()
  el.onpointerdown=e=>{
    if(!e.isPrimary)return
    skipClick=false
    const p=hit(e)
    if(p>=0) setActiveCell(p)
    hover(p)
    if(e.pointerType==='touch') press={at:performance.now(),p}
  }
  el.onpointermove=e=>{
    if(e.pointerType==='touch'&&!press)return
    const p=hit(e)
    if(press&&p!==press.p)skipClick=true
    hover(p)
  }
  el.onpointerup=e=>{
    if(press && performance.now()-press.at>350)skipClick=true
    press=null
  }
  el.onpointercancel=()=>{press=null;skipClick=true;hover(isBoardFocused()?activeCell:-1)}
  el.onpointerleave=e=>{if(e.pointerType!=='touch')hover(isBoardFocused()?activeCell:-1)}
  el.onclick=e=>{
    if(!skipClick) {
      const p=hit(e)
      if(p>=0) setActiveCell(p)
      select(p)
    }
  }
}
bindBoard(field,e=>scene.hit(e.clientX,e.clientY))
document.addEventListener('keydown',e=>{
  if(room.inert||panel.open||judgement.open) return
  if(replay!==null) {
    if(e.key==='Escape') showReplay(null)
    if(e.key==='ArrowLeft') showReplay(replay-1)
    if(e.key==='ArrowRight') showReplay(replay+1)
    return
  }
  if(e.key==='Escape') {if(immersed)toggleView();else if(auto)toggleDemo();else menu();return}
  const inControl=e.target instanceof Element &&
    Boolean(e.target.closest('button,input,select,textarea,a,[contenteditable="true"]'))
  if(inControl) return
  if(e.ctrlKey||e.metaKey||e.altKey) return
  if(isBoardFocused()) {
    if(settings.shortcuts&&(e.key==='u'||e.key==='U')) {undo();return}
    if(settings.shortcuts&&e.key===' ') {e.preventDefault();if(!e.repeat)actions.pass();return}
    if(e.key==='Enter') {e.preventDefault();select(activeCell);return}
  }
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) {
    e.preventDefault()
    const base=isBoardFocused()?activeCell:scene.hover
    let next=activeCell
    if(base>=0) {
      let row=Math.floor(base/N),col=base%N
      if(e.key==='ArrowUp') row=Math.max(0,row-1)
      else if(e.key==='ArrowDown') row=Math.min(N-1,row+1)
      else if(e.key==='ArrowLeft') col=Math.max(0,col-1)
      else if(e.key==='ArrowRight') col=Math.min(N-1,col+1)
      next=row*N+col
    }
    setActiveCell(next,{focus:true})
    hover(next)
    return
  }
})
await scene.init(cue,settings.flat,compose)
$('camera').disabled=false
preferencesChanged()
restore()
const invitation=invitationMessage(location.search)
if(invitation) {
  welcoming=true
  openPanel('欢迎来到云墨道场',invitation+'无需注册，随时可以开始。',[
    ['新手教学','按自己的进度学习',actions.learn,true],
    ['人机开局','十三路 · 执黑先行 · 入门电脑',startPractice]
  ])
  // A choice can immediately reopen the panel for lessons or confirmation.
  function resume() {
    if(panel.open) return
    panel.removeEventListener('close',resume)
    welcoming=false
    if(finished) tally()
  }
  panel.addEventListener('close',resume)
  const url=new URL(location.href)
  url.searchParams.delete('src')
  try { window.history.replaceState(window.history.state,'',url) } catch {}
}
draw()
if(finished && !welcoming) tally()
setInterval(()=>{
  if(!panel.open&&!document.hidden&&!finished&&!review) {
    const s=current();s.clocks[s.turn]++;updateClock()
    if(s.clocks[s.turn]%15===0 && history.length>1) save()
  }
},1000)
window.addEventListener('pagehide',()=>{
  try {
    const stored=JSON.parse(localStorage.getItem(storage))
    if(history.length>1 && stored?.history?.length===history.length &&
      stored.history.every((s,i)=>s.last===history[i].last && s.diagram===history[i].diagram)) save()
  } catch {}
})
