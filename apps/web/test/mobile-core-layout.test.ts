import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultSettings, type RoomView } from '@avalon/contracts';
import { createGame, projectGame } from '@avalon/game-core';
import { roundTableSeatPositions, ROUND_TABLE_ASPECT_RATIO } from '../src/round-table-layout.js';
import { GamePanel } from '../src/GamePanel.js';

test('five to twelve seats retain readable horizontal cards within a phone arena', () => {
  for (let count = 5; count <= 12; count++) {
    for (const width of [280, 353, 390]) {
      const cardW = width < 300 ? 52 : 64, cardH = 58, height = 330;
      const seats = roundTableSeatPositions(count,{width,height,cardWidth:cardW,cardHeight:cardH,gap:1});
      assert.equal(seats.length,count,'the real card footprint must fit before rendering it');
      const boxes = seats.map(p => ({ x: p.left / 100 * width - cardW / 2, y: p.top / 100 * height - cardH / 2 }));
      for (let i = 0; i < boxes.length; i++) {
        const a = boxes[i]!;
        assert.ok(a.x >= -.0001 && a.x + cardW <= width+.0001, `${count} people, width ${width}: seat ${i + 1} crosses horizontal edge`);
        assert.ok(a.y >= -.0001 && a.y + cardH <= height+.0001, `${count} people: seat ${i + 1} crosses vertical edge`);
        for (let j = i + 1; j < boxes.length; j++) {
          const b = boxes[j]!;
          assert.ok(Math.abs(a.x - b.x) >= cardW || Math.abs(a.y - b.y) >= cardH,
            `${count} people, width ${width}: seats ${i + 1}/${j + 1} overlap`);
        }
      }
    }
  }
});

test('short phone live seats keep the same bounded geometry with 44px touch height', () => {
  for (let count=5;count<=12;count++) for(const width of [280,353,390]) {
    const cardW=width<300?52:64,cardH=42,height=270,seats=roundTableSeatPositions(count,{width,height,cardWidth:cardW,cardHeight:cardH,gap:1});
    assert.equal(seats.length,count);
    for(let i=0;i<seats.length;i++) for(let j=i+1;j<seats.length;j++) {
      const a=seats[i]!,b=seats[j]!;
      assert.ok(Math.abs(a.left-b.left)/100*width>=cardW || Math.abs(a.top-b.top)/100*height>=cardH,
        `${count} seats on ${width}x270: ${i+1}/${j+1} collide`);
    }
  }
});

test('dense positions are points on one ellipse rather than poles joined by straight side columns',()=>{
 for(let count=5;count<=12;count++){
  const seats=roundTableSeatPositions(count);assert.equal(seats.length,count);
  for(const s of seats)assert.ok(Math.abs(((s.left-50)/36)**2+((s.top-50)/(36/ROUND_TABLE_ASPECT_RATIO))**2-1)<.00001);
 }
 assert.deepEqual(roundTableSeatPositions(12,{width:280,height:200,cardWidth:64,cardHeight:58}),[],'an impossible footprint must request more space instead of rendering overlapping cards');
});

const renderGame = (ended: boolean, brawl = false, reverseRoster = false) => {
  const players = Array.from({length:12}, (_,i)=>({id:'p'+i,seat:i+1,nickname:'测试长昵称'+(i+1)}));
  const g = createGame('mobile-core',players,{...defaultSettings,playerCount:12,brawlModeEnabled:brawl},a=>a);
  g.phase = ended ? 'finished' : 'proposing';
  if (ended) g.result={winner:'blue',reason:'merlin_survived'};
  const game=projectGame(g,players[0]!.id);
  if(reverseRoster)game.players.reverse();
  const room: RoomView = {id:'r',code:'123456',hostId:players[0]!.id,version:1,phase:ended?'finished':'playing',settings:g.settings,acceptingNewMembers:false,members:players.map(p=>({...p,ready:true,online:true})),game};
  return renderToStaticMarkup(createElement(GamePanel,{room,userId:players[0]!.id,disabled:false,connected:true,send:()=>{},onOpenGuide:()=>{},onOpenChat:()=>{},onOpenReplay:()=>{}}));
};

test('utility controls carry semantic color identities independent of neighboring controls', () => {
  const html=renderGame(false);
  assert.match(html,/dock-utility-btn history-trigger-btn/);
  assert.doesNotMatch(html,/dock-utility-btn chat-trigger-btn/); // Chat stays in the shared room toolbar.
  assert.match(html,/dock-utility-btn guide-trigger-btn/);
});

test('terminal page puts all players before restart actions and replay', () => {
  const html=renderGame(true);
  const players=html.indexOf('aria-label="对局座位表"'),actions=html.indexOf('class="ended-result-actions-bar"');
  assert.ok(players>0 && actions>players, 'restart belongs after the public player roster');
  assert.ok(html.includes('测试长昵称12'));
  assert.doesNotMatch(html,/class="dock-utility-row/, 'terminal actions belong with the public roster, not after the replay');
});

test('brawl retains five core menu entries and its own rejection rule', () => {
  const html=renderGame(false,true);
  const menu=html.slice(html.indexOf('class="dock-utility-row'),html.indexOf('class="dragon-plinth-decor'));
  assert.equal((menu.match(/dock-utility-btn/g)??[]).length,5);
  assert.match(html,/<strong>0\/2<\/strong>/);
});

test('seat numbers follow the clockwise geometry rather than roster transport order',()=>{
  const html=renderGame(false,false,true);
  const physicalSeats=[...html.matchAll(/class="flank-seat-num">(\d+)号<\/span>/g)].map(match=>Number(match[1]));
  assert.deepEqual(physicalSeats,Array.from({length:12},(_,index)=>index+1));
});
