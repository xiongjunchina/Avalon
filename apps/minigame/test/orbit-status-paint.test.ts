import assert from 'node:assert/strict';
import test from 'node:test';
import { renderWebScreen } from '../src/ui/web-render.js';
import type { WebNode } from '../src/ui/web-layout.js';
import type { Artwork } from '../src/ui/assets.js';

function render(overrides: Partial<WebNode>) {
  const text: {value:string; font:string; ink:string; x:number; y:number}[] = [];
  const images: {x:number; y:number; w:number; h:number}[] = [];
  const fills: string[] = [];
  const circles: {x:number;y:number;r:number}[] = [];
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
    save(){}, restore(){}, beginPath(){}, moveTo(){}, lineTo(){}, arc(x:number,y:number,r:number){circles.push({x,y,r});}, fillRect(){}, rect(){},
    stroke(){}, clip(){}, closePath(){}, setLineDash(){},
  };
  const node: WebNode={ id:'player:p1', text:'仙友甲', kind:'seat', skin:'orbit-seat',
    x:20,y:90,width:64,height:96,count:12,avatarSize:38,image:'avatars/wx-1.webp',...overrides };
  const artwork={get:(path:string)=>path===node.image?{width:40,height:40}:undefined} as Artwork;
  renderWebScreen({title:'',rows:[],web:{page:'table'}},{getContext:()=>ctx} as unknown as HTMLCanvasElement,
    {width:393,height:844,top:48,bottom:34},artwork,{nodes:[node],contentTop:48,contentBottom:810,maxScroll:0});
  return {text,images,fills,node,circles};
}

test('captain and public ballot use original B edge anchors without repeating selected or ballot words',()=>{
  const {text,images,node,circles}=render({avatarSize:44,badge:'👑 队长',teamStatus:'出征',detail:'反对',selected:true});
  assert.ok(images[0]);
  assert.ok(!text.some(t=>['队长','出征','已选','反对','准行','封驳'].includes(t.value)));
  assert.ok(text.some(t=>t.value==='×'));
  const avatarX=node.x+(node.width-44)/2;
  for(const x of [avatarX+8.5,avatarX+28+8.5])assert.ok(circles.some(c=>Math.abs(c.x-x)<.01&&Math.abs(c.y-(node.y-2+8.5))<.01&&c.r===8.5));
  assert.ok(text.some(t=>t.value==='12号'));
  assert.ok(text.some(t=>t.value==='仙友甲' && t.y>=node.y+44));
});

test('pending, anonymous votes and mission submission never reveal an individual ballot',()=>{
  for(const detail of ['待投','已投','已出牌']){
    const {text}=render({detail});
    assert.equal(text.some(t=>t.value==='▣'),detail!=='待投');
    assert.ok(!text.some(t=>['✓','×','赞成','反对','弃权','待投','已投'].includes(t.value)));
  }
});

test('operative auxiliary states share the unchanged footer without hiding different restrictions',()=>{
  for(const [criticalStatuses,auxiliaryStatuses,expected] of [
    [['镇压'],['×2'],['禁选','禁投']],
    [['结茧'],['×2'],['禁选','×2']],
    [['禁选'],['护法'],['禁选','护法']],
  ] as const){
    const {text,node}=render({width:56,avatarSize:44,criticalStatuses:[...criticalStatuses],auxiliaryStatuses:[...auxiliaryStatuses]});
    const footer=text.filter(t=>t.y>node.y+44+20);
    assert.deepEqual(footer.map(t=>t.value),[...expected]);
    assert.ok(footer.every(t=>/700 10px/.test(t.font)));
    for(const label of footer){const half=Array.from(label.value).reduce((sum,c)=>sum+(c.charCodeAt(0)<128?2.75:5),0);assert.ok(label.x-half>=node.x&&label.x+half<=node.x+node.width);}
  }
});

test('native footer directly shows distinct restrictions at 10px without plus-count or captain pages',()=>{
  const {text,node}=render({avatarSize:44,badge:'👑 队长',criticalStatuses:['避嫌','镇压','结茧','禁投'],metadataPage:3,metadataPinned:'避嫌 +3'});
  for(const value of ['避嫌','禁投']){
    const label=text.find(t=>t.value===value);assert.ok(label,value);assert.match(label.font,/700 10px/);assert.ok(label.y>node.y+44+20);
  }
  assert.ok(!text.some(t=>/\+\d|队长|镇压|结茧/.test(t.value)));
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

test('compact inline mission choices and confirmation paint their full labels at 14px bold',()=>{
  for(const [skin,label] of [['mission-inline-card','任务成功'],['mission-inline-card','任务失败'],['mission-inline-submit','确认提交']] as const){
    const painted=render({skin,kind:skin==='mission-inline-card'?'choice':'button',text:label,width:85,height:48,tone:label==='任务成功'?'green':'red',selected:true});
    const text=painted.text.find(t=>t.value===label);assert.ok(text,label);assert.match(text.font,/700 14px/);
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
