import assert from 'node:assert/strict';
import test from 'node:test';
import { renderWebScreen } from '../src/ui/web-render.js';
import type { WebNode } from '../src/ui/web-layout.js';
import type { Artwork } from '../src/ui/assets.js';

function render(overrides: Partial<WebNode>) {
  const text: {value:string; font:string; ink:string; x:number; y:number}[] = [];
  const images: {x:number; y:number; w:number; h:number}[] = [];
  const fills: string[] = [];
  const ctx = {
    fillStyle: '', font: '', globalAlpha: 1,
    createLinearGradient: () => ({ addColorStop() {} }),
    measureText(value:string) {
      const size = Number(this.font.match(/(\d+(?:\.\d+)?)px/)?.[1] ?? 12);
      return { width: Array.from(value).reduce((w,c)=>w+size*(c.charCodeAt(0)<128?.55:1),0) };
    },
    fillText(value:string,x:number,y:number) { text.push({value,x,y,font:this.font,ink:this.fillStyle}); },
    drawImage(_image:unknown,x:number,y:number,w:number,h:number) { images.push({x,y,w,h}); },
    fill() { fills.push(this.fillStyle); },
    save(){}, restore(){}, beginPath(){}, moveTo(){}, lineTo(){}, arc(){}, fillRect(){}, rect(){},
    stroke(){}, clip(){}, closePath(){}, setLineDash(){},
  };
  const node: WebNode={ id:'player:p1', text:'仙友甲', kind:'seat', skin:'orbit-seat',
    x:20,y:90,width:64,height:96,count:12,avatarSize:38,image:'avatars/wx-1.webp',...overrides };
  const artwork={get:(path:string)=>path===node.image?{width:40,height:40}:undefined} as Artwork;
  renderWebScreen({title:'',rows:[],web:{page:'table'}},{getContext:()=>ctx} as unknown as HTMLCanvasElement,
    {width:393,height:844,top:48,bottom:34},artwork,{nodes:[node],contentTop:48,contentBottom:810,maxScroll:0});
  return {text,images,fills,node};
}

test('captain, expedition and a public ballot each have a readable badge above the portrait',()=>{
  const {text,images,node}=render({badge:'👑 队长',teamStatus:'出征',detail:'反对'});
  const portrait=images[0]!;
  assert.ok(portrait);
  const labels=['队长','出征','反对'].map(value=>{
    const label=text.find(t=>t.value===value);
    assert.ok(label,value);
    assert.match(label.font,/700 12px/);
    assert.ok(label.y+7<=portrait.y && label.y-7>=node.y);
    assert.ok(label.x-12>=node.x && label.x+12<=node.x+node.width);
    return label;
  });
  for(let i=0;i<labels.length;i++)for(const other of labels.slice(i+1))
    assert.ok(Math.abs(labels[i]!.x-other.x)>=26 || Math.abs(labels[i]!.y-other.y)>=15);
  assert.ok(text.some(t=>t.value==='12号'));
  assert.ok(text.some(t=>t.value==='仙友甲' && t.y>=portrait.y+portrait.h));
});

test('pending and anonymous submitted ballots use their own labels',()=>{
  for(const detail of ['待投','已投']){
    const {text}=render({detail});
    assert.ok(text.some(t=>t.value===detail && /700 12px/.test(t.font)));
    assert.ok(!text.some(t=>['赞成','反对','弃权'].includes(t.value)));
  }
});

test('mission cards retain the shared bold action font and solid semantic selected color',()=>{
  for(const [tone,label] of [['green','任务成功'],['red','任务失败']] as const){
    for(const selected of [true,false]){
      const {text,fills}=render({skin:'mission-card',kind:'choice',width:132,height:40,text:label,tone,selected});
      const action=text.find(t=>t.value===label);
      assert.ok(action);
      assert.match(action.font,/700 16px/);
      if(selected){
        assert.equal(action.ink,'#ffffff');
        assert.ok(fills.some(f=>f===(tone==='green'?'#166534':'#991b1b')));
      }
    }
  }
});

test('phase actions, mission choices and submit use the same actual painted typeface',()=>{
 const cases=[
  {id:'direction',skin:'core-action',text:'顺时针发言'},
  {id:'propose',skin:'core-action',text:'进入论道 (3/3)'},
  {id:'startTeamVote',skin:'core-action',text:'锁定并开启投票'},
  {id:'mission-choice:success',skin:'mission-card',text:'任务成功',tone:'green' as const},
  {id:'mission-choice:fail',skin:'mission-card',text:'任务失败',tone:'red' as const},
  {id:'submitMission',skin:'compact-mission-submit',text:'请选择任务牌',disabled:true},
  {id:'vote-choice:approve',skin:'vote-choice',text:'准行',badge:'✓',tone:'green' as const},
  {id:'vote-choice:reject',skin:'vote-choice',text:'封驳',badge:'×',tone:'red' as const},
  {id:'vote-choice:abstain',skin:'vote-choice',text:'旁观',badge:'−',tone:'gold' as const},
  {id:'submitVote',skin:'vote-submit',text:'确认提交表决'},
 ];
 const fonts=cases.map(c=>{const painted=render({...c,kind:c.skin==='mission-card'?'choice':'button',width:164,height:48});const label=painted.text.find(t=>t.value===c.text);assert.ok(label,c.id);assert.match(label.font,/700 16px/);return label.font;});
 assert.equal(new Set(fonts).size,1,'font metadata alone is insufficient; each draw branch must resolve to the same bold face');
});
