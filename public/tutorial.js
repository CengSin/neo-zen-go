import {showTutorialShare} from './share.js'
import {start,play,group,score,coord,N,BLACK,WHITE,KOMI,PASS,points,trappedStones,verdict} from './go.js'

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
    success:'缺口封住了！两个实心方块只接触黑棋，都算黑方的空。下一步看看哪些点不能下。'
  },
  {
    title:'禁入 · 四面被堵',
    setup:diagram('.....','..O..','.O.O.','..O..','.....'),
    target:()=>center,
    instruction:()=> '试着在金圈下黑棋。四周的白棋还有别的气，能提走它们吗？',
    hint:()=> '点正中央。先看白棋会不会被提走，再看黑棋有没有气。',
    wrong:()=> '这里能下。请试试被四颗白子围住的中央。',
    expectSuicide:true,
    success:'落子被拒绝。白棋都还有气，黑棋却一口气也没有，这叫禁入。下一步换个局面再试。'
  },
  {
    title:'禁入吗 · 先看能否提子',
    setup:diagram('..X..','.XOX.','.O.O.','..O..','.....'),
    target:()=>center,
    instruction:()=> '上方白子只剩最后一口气。再点中央金圈，看看这次能不能下。',
    hint:()=> '中央是上方白子唯一的气。提走它，原位就空出来了。',
    wrong:()=> '这里没有堵住上方白子的最后一口气。请点中央。',
    success:'可以下！先提走上方白子，虚圈就成了新黑子的气。下一步试试打劫。'
  },
  {
    title:'打劫 · 不能重复全盘',
    setup:diagram('.....','..OX.','.OX.X','..OX.','.....'),
    opening:center+1,
    reply:patch[1],
    instruction:(s,blocked)=>s.move===1
      ? blocked?'先在左上角金圈落黑子，换个地方走。':'白棋刚提走中央黑子。点中央金圈，试着马上提回右边的白子。'
      : s.turn===WHITE?'点「白棋应手」，看白棋也在别处下一手。':'左上多了两颗子。点中央金圈，再试着提回白子。',
    target:(s,blocked)=>blocked&&s.move===1?patch[0]:center,
    hint:(s,blocked)=>blocked&&s.move===1?'点左上角，先让全盘发生变化。':'右边那颗白子只剩中央这一口气。点中央试提。',
    wrong:()=> '这手没有走在本次练习的位置。请按金圈再试。',
    success:'回提成功！局部形状相同，但全盘没有重复任何旧局面。下一步学停一手。'
  },
  {
    title:'停一手 · 终局数子',
    ending:true,
    setup(board) {
      // Two connected walls with four enclosed spaces on each side.
      for(const p of points) {
        const x=p%N,y=Math.floor(p/N)
        if(y%3===0||x===0||x===N-1||x===5||x===6||x===7)
          board[p]=x<(y<=6?7:6)?BLACK:WHITE
      }
    },
    instruction:s=>s.passes?'黑棋停了一手，棋局还没结束。点「白棋也停」看结算。':'地界已定，没有值得抢的地方，也不用救棋时，可以选择不落子。请点「停一手」。',
    hint:()=> '不用填自己的空。点下方「停一手」把回合交给对方。'
  }
]

const $=id=>document.getElementById(id)
let completed=0
function remember(count) {
  completed=count
  try { localStorage.setItem(key,String(count)) } catch {}
}

export function openTutorial(openPanel,startPractice) {
  try {
    const count=Number(localStorage.getItem(key))
    if(Number.isInteger(count)&&count>=0&&count<=lessons.length) completed=count
  } catch {}
  openPanel('新手教学')
  $('content').append($('lessonTemplate').content.cloneNode(true))
  $('leave').onclick=()=>$('panel').close()
  $('practice').onclick=startPractice
  $('shareTutorial').onclick=()=>{
    if(completed!==lessons.length) return
    const lesson=$('lesson')
    showTutorialShare(openPanel,()=>{
      openPanel('新手教学')
      $('content').append(lesson)
      $('shareTutorial').focus()
    })
  }
  if(!completed) return begin(0)
  const done=completed===lessons.length
  $('lessonProgress').textContent='原局已暂停 · 已完成 '+completed+' / '+lessons.length+' 步'
  $('practiceBoard').hidden=$('feedback').hidden=$('hint').hidden=true
  if(done) return graduation()
  $('instruction').textContent='下一步 · '+lessons[completed].title
  $('advance').hidden=false
  $('advance').textContent='继续学习'
  $('advance').onclick=()=>begin(completed)
  $('retry').textContent='从头学习'
  $('retry').onclick=()=>{remember(0);begin(0)}
}

function graduation() {
  $('panelTitle').textContent='新手教学'
  $('practiceBoard').hidden=$('feedback').hidden=true
  $('retry').textContent='从头学习'
  $('retry').onclick=()=>{remember(0);begin(0)}
  $('instruction').textContent='入门完成！你已学会数气、提子、救棋、围空，也知道禁入、劫和停手计分了。可执黑先行，和入门电脑下一盘十三路棋。'
  $('advance').hidden=true
  $('shareTutorial').hidden=false
  $('practice').hidden=false
  $('leave').textContent='返回原局'
  $('leave').focus()
}

function begin(index) {
  const lesson=lessons[index], history=[start()]
  lesson.setup?.(history[0].board)
  if(lesson.opening!==undefined) {
    history[0].turn=WHITE
    history.push(play(history[0],lesson.opening,history))
  }
  const firstBlackMove=history.at(-1).move+1
  let blocked=false
  $('shareTutorial').hidden=true
  $('practice').hidden=true
  $('leave').textContent='退出教学'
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
  board.classList.toggle('full',!!lesson.ending)
  board.setAttribute('aria-label',lesson.ending?'十三路终局示例，左黑右白':'棋盘中央局部')
  if(lesson.ending) return teachEnding(lesson,history,index)
  const cells=patch.map(p=>{
    const cell=document.createElement('button')
    cell.onclick=()=>choose(p)
    return cell
  })
  board.replaceChildren(...cells)
  function render(message,done=false) {
    const s=history.at(-1),waiting=s.turn===WHITE&&!done
    $('instruction').textContent=done?'本步完成':lesson.instruction(s,blocked)
    feedback.textContent=message
    hint.hidden=waiting||done
    const liberties=done&&lesson.showAir?group(s.board,center).air:counted
    const owner=lesson.pocket&&score(s.board).owner
    cells.forEach((cell,i)=>{
      const p=patch[i],stone=s.board[p]
      let style='',label=''
      if(liberties.has(p)) { style='liberty'; label='黑棋的气' }
      else if(!waiting&&!done&&p===(lesson.target?.(s,blocked)??suggestion)) {
        style='marked'; label='提示位置'
      } else if(s.removed.includes(p)) {
        style='captured'; label=s.turn===BLACK?'黑子已提走':'白子已提走'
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
    if(next.ko) {
      blocked=true
      return render('立即回提会让全盘回到之前的样子，规则禁止重复任何旧局面。请先在别处交换。')
    }
    if(lesson.expectSuicide&&p===center&&next.error) return finish()
    if(next.error) return render(next.error+'，请换个空点。')
    const accepted=lesson.accepts ? lesson.accepts(next) : lesson.target(s,blocked)===p
    if(!accepted) return render(lesson.wrong(s,p))
    history.push(next)
    if(lesson.reply!==undefined&&next.move===firstBlackMove) {
      render('黑棋已落子，不能接着再下。')
      advance.hidden=false
      advance.textContent='白棋应手'
      advance.onclick=()=>{
        const reply=play(next,lesson.reply,history)
        if(reply.error) return render(reply.error)
        history.push(reply)
        advance.hidden=true
        render(blocked?'白棋已在左上应手，轮到黑棋。':'每个交叉点只能放一颗棋子。请选择空点。')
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
    render(lesson.hint(s,blocked))
  }
  render('这是十三路棋盘的中央部分。')
}

function teachEnding(lesson,history,index) {
  const board=$('practiceBoard'),feedback=$('feedback')
  const hint=$('hint'),advance=$('advance')
  const initial=history[0]
  const squares=points.map(p=>{
    const cell=document.createElement('div')
    cell.className=['','black','white'][initial.board[p]]
    return cell
  })
  board.replaceChildren(...squares)
  const describe=message=>{
    $('instruction').textContent=lesson.instruction(history.at(-1))
    feedback.textContent=message
  }
  describe('左黑右白。正式对局中，若落子后只剩各方围住的一两点小空，每串棋都有两块独立的眼（整块都是它的气），系统会自动收官。')
  hint.onclick=()=>describe(lesson.hint())
  advance.hidden=false
  advance.textContent='停一手'
  advance.focus()
  advance.onclick=()=>{
    const next=play(history.at(-1),PASS,history)
    history.push(next)
    hint.hidden=true
    if(next.passes===1) {
      advance.textContent='白棋也停'
      return describe('白棋仍能落子。只要有人落子，连续停手就从零重新算。')
    }
    const dead=trappedStones(history)
    const {owner,total}=score(next.board,dead)
    const line=color=>{
      const stones=points.filter(p=>next.board[p]===color&&!dead.has(p)).length
      const komi=color===WHITE?KOMI:0
      return stones+' 子 + '+(total[color]-komi-stones)+' 空'+(komi?' + 贴 '+komi:'')+' = '+total[color]+' 目'
    }
    squares.forEach((cell,p)=>{
      if(!next.board[p]) cell.className=owner[p]===BLACK?'enclosed':'whiteSpace'
    })
    feedback.textContent='双方连续停手。黑 '+line(BLACK)+'。白 '+line(WHITE)+'。'+verdict(total).result+'。'
    $('instruction').textContent='方块是各自围住的空。系统先移除能安全提走、只剩一气且无法直接脱困的死子，再数子和空。本例无死子。复杂局面可用「校正死子」调整归属。'
    remember(index+1)
    advance.textContent='完成教学'
    advance.onclick=graduation
  }
}
