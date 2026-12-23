import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOM_CHAT_PHRASES } from '@avalon/contracts';
import { PlayerPanel } from '../../minigame/src/screens/player-panel';

const friendsPhrases = [
  '菊肆已经很明朗了。',
  '我肯定是好人呐，我是好人体质！',
  '你们要这样的话，我这把就当坏人玩！',
  '你踩我，那你就是坏人！',
  '这把我如果是坏人，我把火机吃了。',
  '你这个发言显然没有逻辑啊！',
  '稳啦！！',
  '车上有坏人，我反对。',
  '你杀我呀，来，你杀我！',
];

test('shared room-chat phrases prepend the friends phrases and retain the existing shortcuts', async () => {
  assert.deepEqual(ROOM_CHAT_PHRASES.slice(0, friendsPhrases.length), friendsPhrases);
  assert.ok(ROOM_CHAT_PHRASES.every(phrase => !/[;；]/.test(phrase)));
  assert.ok(ROOM_CHAT_PHRASES.every(phrase => !/(Dennis|熊叔|陈欣)/.test(phrase)));
  assert.equal(ROOM_CHAT_PHRASES.length, 19);
  assert.equal(new Set(ROOM_CHAT_PHRASES).size, 19);
  assert.equal(ROOM_CHAT_PHRASES[friendsPhrases.length], '我是取经好人');
  assert.equal(ROOM_CHAT_PHRASES.at(-1), '相信我，我带飞');
  const panel = new PlayerPanel({} as any, { id: 'local-user', nickname: '行者' });
  await panel.open('roomchat', { roomId: 'local-fixture' });
  const wechat = panel.model().rows.filter(row => row.id.startsWith('quick:')).map(row => row.text);
  assert.deepEqual(wechat, [...ROOM_CHAT_PHRASES]);
});

test('WeChat sends each new phrase unchanged through the existing room-chat API', async () => {
  const calls: Array<{ roomId: string; text: string }> = [];
  const panel = new PlayerPanel({ roomChat: async (roomId: string, text: string) => { calls.push({ roomId, text }); } } as any,
    { id: 'local-user', nickname: '行者' });
  for (const [i, text] of friendsPhrases.entries()) {
    await panel.open('roomchat', { roomId: 'local-fixture' });
    assert.equal(await panel.handle(`quick:${i}`, async () => undefined), 'back');
    assert.deepEqual(calls.at(-1), { roomId: 'local-fixture', text });
  }
  assert.equal(calls.length, friendsPhrases.length);
});
