import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBrawlSettings, defaultSettings } from '@avalon/contracts';
import { PracticeSession } from '../src/screens/practice.js';
import { gameAction, gameScreen, type GameUiState } from '../src/screens/game.js';
import { layoutDocument, setDocumentTextMeasurer } from '../src/ui/web-document-layout.js';
import { renderWebScreen, setWebFonts } from '../src/ui/web-render.js';
import type { WebNode } from '../src/ui/web-layout.js';

function practiceVote(brawl=false) {
  const session=new PracticeSession({...brawl?defaultBrawlSettings:defaultSettings,playerCount:12},'微信中的长昵称玩家');
  const ui:GameUiState={privateRoleVisible:false,ballotVisible:false,overlay:'vote',voteChoice:true};
  for(let step=0;step<12&&session.view().game!.phase!=='team_vote';step++){
    const room=session.view(),game=room.game!;
    ui.selectedIds=game.players.slice(0,game.missionSizes[game.mission-1]).map(p=>p.id);
    const action=['confirmRole','propose','startTeamVote'].map(id=>gameAction(room,session.user,id,ui)).find(Boolean);
    if(action)session.act(action);else session.stepBot();
  }
  assert.equal(session.view().game!.phase,'team_vote','reach voting through real practice commands');
  assert.equal(session.view().members.filter(p=>p.avatarUrl).length,12,'use the real practice profile images');
  return {session,ui};
}

function paintedLabels(nodes:WebNode[],width:number) {
  const values:string[]=[];
  const gradient=()=>({addColorStop(){}});
  const context={
    font:'12px sans-serif',fillStyle:'',strokeStyle:'',
    save(){},restore(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},arc(){},rect(){},clip(){},
    quadraticCurveTo(){},setLineDash(){},fill(){},fillRect(){},stroke(){},drawImage(){},translate(){},scale(){},
    createLinearGradient:gradient,createRadialGradient:gradient,
    measureText(value:string){const size=Number(/([\d.]+)px/.exec(this.font)?.[1]??12);return {width:Array.from(value).reduce((sum,c)=>sum+(/[\u0020-\u007e]/.test(c)?size*.55:size),0)};},
    fillText(value:string){values.push(value);},
  };
  const top=Math.min(...nodes.map(n=>n.y)),translated=nodes.map(n=>({...n,y:n.y-top+20,clipTop:0,clipBottom:844}));
  setWebFonts({sans:'Vote-Regression-Sans'});
  try{
    renderWebScreen({title:'',rows:[],web:{page:'sheet'}},{getContext:()=>context} as unknown as HTMLCanvasElement,
      {width,height:844,top:0,bottom:0},undefined,{nodes:translated,maxScroll:0,contentTop:0,contentBottom:844});
  }finally{setDocumentTextMeasurer(undefined);}
  return values;
}

test('real practice voting keeps readable horizontal roster names and first-screen actions for two to seven members',()=>{
  for(const brawl of [false,true]){
    const {session,ui}=practiceVote(brawl);
    for(const [width,height] of [[320,568],[393,844]] as const)for(let size=2;size<=7;size++){
      const room=session.view(),players=room.game!.players;
      room.game!.rounds.at(-1)!.team=[0,11,1,10,2,9,3].slice(0,size).map(index=>players[index]!.id);
      const layout=layoutDocument(gameScreen(room,session.user,ui),{width,height,top:88,bottom:34});
      const names=layout.nodes.filter(n=>n.id.startsWith('party:')),submit=layout.nodes.find(n=>n.id==='submitVote')!;
      assert.equal(names.length,size);
      for(const name of names){
        assert.match(name.text,/^\d+号 /,'keep the seat with its player name');
        assert.equal(name.lines?.length??1,1,'each player name must remain horizontal');
        assert.ok(name.width>=80,`${width}px / ${size} players: seat and nickname need an explicit readable budget, got ${name.width}`);
        assert.ok((name.fontSize??0)>=12,'do not shrink names to micro text');
        assert.ok(name.y>=layout.contentTop&&name.y+name.height<=submit.y);
      }
      const avatars=layout.nodes.filter(n=>n.id.startsWith('vote-party-avatar:'));
      assert.equal(avatars.length,size);
      assert.ok(avatars.every(n=>n.width===n.height&&n.width>=24&&n.width<=36&&!!n.image));
      for(const avatar of avatars){const name=names.find(n=>n.id==='party:'+avatar.id.slice('vote-party-avatar:'.length))!;assert.ok(avatar.x+avatar.width+6<=name.x,'avatar cannot consume the name budget');}
      assert.ok(submit.y+submit.height<=layout.contentBottom,`${width}px / ${size} players: choices and submit stay on the first screen`);
      assert.ok(layout.nodes.find(n=>n.id==='vote-progress')!.y>submit.y+submit.height);
    }
  }
});

test('real practice vote progress paints complete horizontal seat labels and status words at 320 and 393 pixels',()=>{
  const {session,ui}=practiceVote();
  for(const width of [320,393]){
    const layout=layoutDocument(gameScreen(session.view(),session.user,ui),{width,height:844,top:88,bottom:34});
    const progress=layout.nodes.find(n=>n.id==='vote-progress')!;
    const nodes=layout.nodes.filter(n=>n.y>=progress.y&&n.y+n.height<=progress.y+progress.height);
    const labels=paintedLabels(nodes,width);
    assert.ok(labels.includes('待落印'),`${width}px: pending status must not split into a vertical word`);
    assert.ok(labels.includes('已落印'),`${width}px: completed status must not split into a vertical word`);
    assert.ok(labels.some(value=>value==='1号'||value.startsWith('1号 ')),`${width}px: seat labels stay intact`);
    assert.ok(labels.some(value=>value==='11号'||value.startsWith('11号 ')),`${width}px: double-digit seats stay intact`);
    assert.ok(!labels.includes('号'));
    assert.ok(!labels.some(value=>/准行|封驳|旁观/.test(value)),'anonymous progress must not expose individual ballots');
  }
});
