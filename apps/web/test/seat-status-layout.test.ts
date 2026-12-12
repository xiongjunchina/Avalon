import assert from 'node:assert/strict';
import test from 'node:test';
import {compactSeatRestrictions,seatCornerBadgeLayout} from '../src/seat-status-layout';

test('approved B badges stay attached to the edge of a 44px avatar, not inset over its face',()=>{
  const layout=seatCornerBadgeLayout(44);
  assert.equal(layout.size,17);
  assert.deepEqual(layout.captain,{x:0,y:-2});
  assert.deepEqual(layout.vote,{x:28,y:-2});
});

test('a desktop avatar keeps the approved left, right and top badge anchors',()=>{
  const layout=seatCornerBadgeLayout(52);
  assert.deepEqual(layout.captain,{x:0,y:-2});
  assert.equal(layout.vote.x+layout.size,53);
  assert.equal(layout.vote.y,-2);
});

test('different operational restrictions remain simultaneously visible without a hidden count',()=>{
  assert.deepEqual(compactSeatRestrictions(['避嫌','镇压','结茧','禁投']),['避嫌','禁投']);
  assert.deepEqual(compactSeatRestrictions(['镇压']),['禁选','禁投']);
});

test('multiple sources of the same selection ban use one readable label and do not mutate sources',()=>{
  const sources=['流沙','禁选','吞天','结茧','罚禁'];
  assert.deepEqual(compactSeatRestrictions(sources),['禁选']);
  assert.deepEqual(sources,['流沙','禁选','吞天','结茧','罚禁']);
  assert.deepEqual(compactSeatRestrictions([]),[]);
});

test('assassination exclusions and other distinct labels are not discarded as selection bans',()=>{
  assert.deepEqual(compactSeatRestrictions(['排除','排除']),['排除']);
});
