import {N,BLACK,points,adjacent,coord,group,groups,play,score,KOMI,emptyRegions,PASS} from './go.js'

const sign=c=>c===BLACK?1:-1
const side=c=>c===BLACK?'黑':'白'
const row=i=>Math.floor(i/N)
const edge=i=>Math.min(row(i),12-row(i),i%N,12-i%N)
const distance=(a,b)=>(row(a)-row(b))**2+(a%N-b%N)**2
const influence=points.map(p=>points.map(q=>Math.exp(-distance(p,q)/6.8)))
const stars=new Set([42,48,120,126])
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))

// A local heuristic, deliberately conservative during the opening. Estimate
// control on empty points, discount threatened chains and account for sente.
// This is a score-to-probability mapping, not a calibrated Go engine.
export function evaluate(s) {
  const field=new Float32Array(N*N),chains=groups(s.board)
  let occupied=0, risk=0, clashes=0
  for(const g of chains) {
    const liberty=g.air.size
    const danger=liberty===1?(s.turn===g.color?.42:.94):liberty===2?.18:0
    const weight=sign(g.color)*(1-danger)
    risk+=sign(g.color)*danger*g.stones.size*1.85
    for(const p of g.stones) {
      occupied++
      for(const q of points) field[q]+=influence[p][q]*weight
      if(g.color===BLACK) clashes+=adjacent[p].filter(i=>s.board[i]===2).length
    }
  }
  const phase=Math.min(1,occupied/130)
  let balance=-KOMI-risk
  for(const p of points) {
    if(s.board[p]) balance+=sign(s.board[p])
    else {
      const border=edge(p)
      const surround=border<2?1.12:border<4?1:.67
      // Nearby stones reinforce each other, with diminishing returns.
      balance+=Math.tanh(field[p]*(.64+phase*.25))*surround
    }
  }
  balance+=sign(s.turn)*KOMI*(1-phase)**1.85
  const rate=clamp(100/(1+Math.exp(-balance/(20-12*phase))),.5,99.5)
  return {rate,field,chains,occupied,clashes,phase,balance}
}

function explain(s,next,p,base) {
  const mine=group(next.board,p),libs=mine.air.size
  const friendly=base.chains.filter(g=>g.color===s.turn&&g.air.has(p))
  const saved=friendly.filter(g=>g.air.size===1).reduce((n,g)=>n+g.stones.size,0)
  const attack=base.chains.find(g=>g.color!==s.turn&&g.air.size===2&&g.air.has(p))
  const x=p%N,y=row(p),dx=Math.min(x,12-x),dy=Math.min(y,12-y)
  const dir=(y<6?'上':'下'), flank=x<6?'左':'右'
  const corner=flank+dir+'角'
  const chain=mine.stones.size+' 子相连，剩 '+libs+' 气。'
  if(next.removed.length) return ['提子','提掉对方 '+next.removed.length+' 子。'+(libs===1?'只剩一气，留意反提。':'落子后有 '+libs+' 气。')]
  if(libs===1) return ['紧气','落子后只剩 '+coord([...mine.air][0])+' 一气，对方可能立即提走这 '+mine.stones.size+' 子。']
  if(saved) return ['解围','救出被打吃的 '+saved+' 子，气数增至 '+libs+'。'+(libs===2?'仍需留意对方追击。':'可伺机向外展开。')]
  if(attack) return ['打吃','对方 '+attack.stones.size+' 子只剩 '+coord([...attack.air].find(q=>q!==p))+' 一气。留意对方反打。']
  if(friendly.length>1) return ['连接','接通 '+friendly.length+' 块棋，减少断点。'+chain]
  if(adjacent[p].every(n=>s.board[n]===s.turn)) return ['填空','四周都是己方棋子，注意留眼。']
  if(adjacent[p].some(n=>s.board[n]===next.turn)) return ['接触','贴近对方，压缩其出路。己方有 '+libs+' 气，防对方扳断。']
  if(friendly.length) return ['延伸','沿已有棋形伸出一步。'+chain]
  if(stars.has(p)) return ['星位','占据'+corner+'星位，兼顾'+dir+'边和'+flank+'边。']
  if(p===84) return ['天元','落在棋盘中央，便于呼应四方。']
  if(edge(p)<2) return ['低位','靠边发展受限，可考虑更高一线。']
  if(dx===2&&dy===2) return ['三三','深入'+corner+'，容易在角上扎根，但可能让对手在外围形成厚势。']
  if(dx<=3&&dy<=3) return ['小目','贴近'+corner+'，偏重角地，可再向'+(dx===2?flank:dir)+'边发展。']
  if(edge(p)<4) return ['边线','沿'+(dy<dx?dir:flank)+'边布局，兼顾边上实地和向中央发展的空间。']
  return ['中腹','争取中央影响力。注意呼应己方棋子。']
}

export function advise(history,p,base,ending=false,dead=new Set()) {
  const s=history.at(-1),turn=side(s.turn)
  const result={rate:base.rate,title:'当前局面',label:'轮到'+turn+'棋',text:'悬停试算，点棋子看气。'}
  if(ending) {
    const {total}=score(s.board,dead)
    return {...result,rate:total[1]===total[2]?50:total[1]>total[2]?100:0,title:'终局计分',label:'子空合计',text:'黑棋 '+total[1]+' 目，白棋 '+total[2]+' 目（含贴目）。'}
  }
  if(p<0) {
    if(s.last===-1) result.text=side(3-s.turn)+'棋停一手。再停一手将自动结算。'
    else if(s.last!==null) {
      const g=group(s.board,s.last)
      result.text=side(3-s.turn)+'棋落在 '+coord(s.last)+(s.removed.length?'，提 '+s.removed.length+' 子':'')+'。该组'+(g.air.size===1?'仅剩一气，留意打吃。':'有 '+g.air.size+' 气。')
    }
    return result
  }
  if(s.board[p]) {
    const {stones,air}=group(s.board,p)
    return {...result,title:'棋串分析',label:coord(p)+' · '+side(s.board[p])+'棋',air,
      text:'这组有 '+stones.size+' 子、'+air.size+' 气。'+(air.size===1?'正被打吃，最后一气在 '+coord([...air][0])+'。':'小点为气口。')}
  }
  const next=play(s,p,history)
  if(next.error) return {...result,title:'不可落子',label:coord(p),text:next.error+'。',illegal:true}
  const [kind,text]=explain(s,next,p,base)
  const {rate}=evaluate(next)
  return {rate,title:'落点分析',label:coord(p)+' · '+kind,text,delta:(rate-base.rate)*sign(s.turn)}
}

// Rank only the legal points already computed for this turn. A large open
// board may have just one boundary colour after the first few moves.
export function practiceAdvice(history,legal,chains) {
  const s=history.at(-1),{board,turn}=s
  const open=new Set()
  const regions=[...emptyRegions(board)]
  const divided=regions.some(r=>r.color===1)&&regions.some(r=>r.color===2)
  for(const {area,color} of regions)
    if(!color||(!divided && area.size>32)) for(const p of area) open.add(p)

  const occupied=points.filter(p=>board[p])
  const urgent=new Set(chains.filter(g=>g.air.size===1).map(g=>[...g.air][0]))
  let best=null,rank=-Infinity
  function consider(p,value,text) {
    if(value>rank) {
      rank=value
      best={p,text}
    }
  }
  for(const p of legal) {
    const friends=adjacent[p].filter(q=>board[q]===turn).length
    const gap=friends>=2 || (friends && edge(p)===0)
    if(urgent.has(p)||gap||adjacent[p].filter(q=>!board[q]).length<2) {
      const next=play(s,p,history)
      if(next.error) continue
      const air=group(next.board,p).air.size
      if(next.removed.length) {
        consider(p,500+next.removed.length,'堵住最后一气，提掉对方 '+next.removed.length+' 子')
        continue
      }
      if(air<2) continue
      if(urgent.has(p)) {
        consider(p,300+air,'救出只剩一气的棋，增至 '+air+' 气')
        continue
      }
      if(gap && open.has(p)) {
        // Closing a gap must actually leave a small pocket beside the move.
        for(const {area,color} of emptyRegions(next.board))
          if(color===turn && area.size<=16 && adjacent[p].some(q=>area.has(q)))
            consider(p,100+area.size,'封住缺口，围出 '+area.size+' 个空点')
      }
    }
    if(!open.has(p)) continue
    const space=Math.min(16,...occupied.map(q=>distance(p,q)))
    consider(p,space+(stars.has(p)?4:0)-Math.abs(edge(p)-3),
      stars.has(p)?'占住角上的星位，向两边展开':'争取这片还没围住的空间')
  }
  return best??{p:PASS,text:s.passes
    ? '对方已停，你也停一手就计分'
    : '可停一手，双方连续停手就计分'}
}
