import {start,play,group,score,coord,N,BLACK,WHITE,KOMI} from './go.js'

const key='neo-zen-tutorial-v1'
const center=(N*N-1)/2
const patch=Array.from({length:25},(_,i)=>center+(Math.floor(i/5)-2)*N+i%5-2)
// Diagrams follow the same top-to-bottom order as the visible intersections.
function diagram(...rows) {
  return board=>patch.forEach((p,i)=>board[p]='.XO'.indexOf(rows[Math.floor(i/5)][i%5]))
}
const pocket=[center,center+1]
const lessons=[
  {
    title:'围出一块地',
    setup(board) {
      for(const p of [center-N,center-1,center+1]) board[p]=BLACK
    },
    instruction:()=> '终局数各自的棋子和围住的空点，白棋再加 '+KOMI+' 目，总分高的赢。点金圈落黑子，围住正中央。',
    target:()=>center+N,
    hint:()=> '让中央空着，在它正下方的交叉点补上第四颗黑子。',
    wrong:()=> '要让中央空着，上下左右都有黑子。再找找还缺哪一边。',
    territory:center,
    success:'围好了！方块标出围住的空点。这里有 4 颗黑子和 1 个空点，共 5 目。下一步学轮流落子。'
  },
  {
    title:'黑先，白后',
    reply:center+1,
    instruction:s=>[
      '黑先白后，每次下一颗。棋子放在横竖线相交的地方。你执黑，这次先点中央金圈。',
      '现在轮到白棋。点「白棋应手」，看对方下一颗。',
      '白棋下在右边，又轮到你执黑。点第一颗黑子正下方的金圈，再下一颗。'
    ][s.move],
    target:s=>s.move===0?center:center+N,
    hint:s=>s.move===0?'找到从上数第三条横线和从左数第三条竖线的交叉点。':'从黑子向下沿竖线走一格，点下一个交叉点。',
    wrong:s=>s.move===0?'这里也是空交叉点。这次请先下在正中央。':'这里是空点。这次请紧挨着第一颗黑子，下在它正下方。',
    success:'你下了两颗黑子，中间白棋应了一手。接下来该白棋了。下一步学数气。'
  },
  {
    title:'数气 · 一颗子',
    count:true,
    setup:diagram('.....','.....','..X..','.....','.....'),
    instruction:()=> '棋子上下左右紧挨的空点叫「气」。斜角不算。逐个点出黑子的气，不用落子。',
    hint:()=> '沿横线或竖线走一格。金圈提示一口还没数的气。',
    success:'青点标出了全部 4 口气。下一步看看几颗棋子怎样一起用气。'
  },
  {
    title:'数气 · 一串子',
    count:true,
    setup:diagram('.....','..X..','..XX.','.....','.....'),
    instruction:()=> '同色棋子横竖相连就成一串，斜着不直接相连。点出整串的气，两颗子共用的空点只数一次。',
    hint:()=> '沿三颗黑子外侧找金圈。拐角内的空点挨着两颗子，也只算一口。',
    success:'共 7 口气！右上方凹进去的空点是共同气口。下一步试着提走白子。'
  },
  {
    title:'提子 · 收紧最后一气',
    setup:diagram('.....','..X..','..OX.','..X..','.....'),
    instruction:()=> '没气的棋子会被拿走，叫「提子」。请落一颗黑子，占住白子最后一口气。',
    accepts:s=>s.removed.includes(center),
    hint:()=> '白子的上、下、右都被堵住了。点左边的金圈。',
    wrong:()=> '这里能下，但白子还留着一口气。找紧挨白子的空点。',
    success:'白子没气，被提走了！虚圈是它原来的位置。下一步轮到你救黑棋。'
  },
  {
    title:'救棋 · 向外伸',
    setup:diagram('.....','.OO..','OXXO.','.O...','.....'),
    instruction:()=> '两颗黑子只剩一口气，白棋再堵就会提走它们。请下一颗黑子，让这串棋至少有两口气。',
    accepts:s=>group(s.board,center).air.size>=2,
    showAir:true,
    hint:()=> '从右边的黑子向下伸一格，连成一串就能用到外面的气。',
    wrong:()=> '这里能下，但原来的黑棋仍只有一口气。试着连上它们。',
    success:'三颗黑子连在一起，青点标出新的 2 口气。白棋一手提不走了。下一步学围空。'
  },
  {
    title:'围空 · 补上缺口',
    setup:diagram('O....','...X.','.X..X','..XX.','.....'),
    pocket,
    instruction:()=> '两个空心方框还通向外面的白棋，暂时不归任何一方。下一颗黑子堵住缺口，把两点都围起来。',
    accepts:s=>{
      const {owner}=score(s.board)
      return pocket.every(p=>!s.board[p]&&owner[p]===BLACK)
    },
    hint:()=> '保留两个空点，堵住左边方框正上方的出口。',
    wrong:(_,p)=>pocket.includes(p)?'这里能下，但会填掉自己的空。把两个方框都留空。':'这里能下，但缺口还在。沿方框向外找出口。',
    success:'缺口封住了！两个实心方块只接触黑棋，都算黑方的空。练习完成，退出教学可回到原局。'
  }
]

const $=id=>document.getElementById(id)
let completed=0
function remember(count) {
  completed=count
  try { localStorage.setItem(key,String(count)) } catch {}
}

export function openTutorial(openPanel) {
  try {
    const count=Number(localStorage.getItem(key))
    if(Number.isInteger(count)&&count>=0&&count<=lessons.length) completed=count
  } catch {}
  openPanel('新手教学')
  $('content').append($('lessonTemplate').content.cloneNode(true))
  $('leave').onclick=()=>$('panel').close()
  if(!completed) return begin(0)
  const done=completed===lessons.length
  $('lessonProgress').textContent='原局已暂停 · 已完成 '+completed+' / '+lessons.length+' 步'
  $('instruction').textContent=done?'入门练习已完成。':'下一步 · '+lessons[completed].title
  $('practiceBoard').hidden=$('feedback').hidden=$('hint').hidden=true
  $('advance').hidden=done
  $('advance').textContent='继续学习'
  $('advance').onclick=()=>begin(completed)
  $('retry').textContent='从头学习'
  $('retry').onclick=()=>{remember(0);begin(0)}
}

function begin(index) {
  const lesson=lessons[index], history=[start()]
  lesson.setup?.(history[0].board)
  const air=lesson.count?group(history[0].board,center).air:null
  const counted=new Set()
  let suggestion
  const board=$('practiceBoard'), feedback=$('feedback')
  const hint=$('hint'),retry=$('retry'),advance=$('advance')
  $('panelTitle').textContent=lesson.title
  $('lessonProgress').textContent='原局已暂停 · 第 '+(index+1)+' / '+lessons.length+' 步'
  board.hidden=feedback.hidden=hint.hidden=false
  advance.hidden=true
  retry.textContent='重试'
  retry.onclick=()=>begin(index)
  const cells=patch.map(p=>{
    const cell=document.createElement('button')
    cell.onclick=()=>choose(p)
    return cell
  })
  board.replaceChildren(...cells)
  function render(message,done=false) {
    const s=history.at(-1),waiting=s.turn===WHITE&&!done
    $('instruction').textContent=done?'本步完成':lesson.instruction(s)
    feedback.textContent=message
    hint.hidden=waiting||done
    const liberties=done&&lesson.showAir?group(s.board,center).air:counted
    const owner=lesson.pocket&&score(s.board).owner
    cells.forEach((cell,i)=>{
      const p=patch[i],stone=s.board[p]
      let style='',label=''
      if(liberties.has(p)) { style='liberty'; label='黑棋的气' }
      else if(s.removed.includes(p)) { style='captured'; label='白子已提走' }
      else if(!waiting&&!done&&p===(lesson.target?.(s)??suggestion)) {
        style='marked'; label='提示位置'
      } else if((done&&p===lesson.territory)||lesson.pocket?.includes(p)) {
        const enclosed=!owner||owner[p]===BLACK
        style=enclosed?'enclosed':'neutral'
        label=enclosed?'黑棋围住的空点':'未归属'
      }
      cell.className=stone===BLACK?'black':stone===WHITE?'white':style
      cell.setAttribute('aria-label',coord(p)+' '+['空点','黑子','白子'][stone]+(label?' '+label:''))
      cell.disabled=done
    })
  }
  function choose(p) {
    const s=history.at(-1)
    if(air) {
      if(s.board[p]) return render('棋子占着的地方不是气，请点旁边的空点。')
      if(!air.has(p)) return render('这里没有横竖紧挨黑子，斜角或隔一格都不算气。')
      if(counted.has(p)) return render('这个青点已数过，同一个空点只算一口气。')
      counted.add(p)
      if(suggestion===p) suggestion=undefined
      if(counted.size===air.size) return finish()
      return render('已找到 '+counted.size+' 口气，青点不用再点。继续找下一口。')
    }
    if(s.board[p]) return render('这里已有棋子，不能重复落子。'+(s.turn===WHITE?'请先看白棋应手。':'请换个空交叉点。'))
    if(s.turn===WHITE) return render('黑棋不能连下两颗。点「白棋应手」，等白棋下完再试。')
    const next=play(s,p,history)
    if(next.error) return render(next.error+'，请换个空点。')
    const accepted=lesson.accepts ? lesson.accepts(next) : lesson.target(s)===p
    if(!accepted) return render(lesson.wrong(s,p))
    history.push(next)
    if(lesson.reply!==undefined&&next.move===1) {
      render('黑棋已落子，不能接着再下。')
      advance.hidden=false
      advance.textContent='白棋应手'
      advance.onclick=()=>{
        const reply=play(next,lesson.reply,history)
        if(reply.error) return render(reply.error)
        history.push(reply)
        advance.hidden=true
        render('每个交叉点只能放一颗棋子。请选择空点。')
        cells[patch.indexOf(lesson.target(reply))].focus()
      }
      advance.focus()
      return
    }
    finish()
  }
  function finish() {
    remember(index+1)
    render(lesson.success,true)
    if(index+1<lessons.length) {
      advance.hidden=false
      advance.textContent='下一步'
      advance.onclick=()=>begin(index+1)
      advance.focus()
    } else $('leave').focus()
  }
  hint.onclick=()=>{
    const s=history.at(-1)
    if(air) suggestion=[...air].find(p=>!counted.has(p))
    if(lesson.accepts) suggestion=patch.find(p=>{
      const next=play(s,p,history)
      return !next.error&&lesson.accepts(next)
    })
    render(lesson.hint(s))
  }
  render('这是十三路棋盘的中央部分。')
}
