import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Command, RoomView } from '@avalon/contracts';
import { MiniGameRoomConnection } from '../src/net/socket.js';
import type { MiniGameApi } from '../src/net/api.js';
import type { WechatPlatform, WxSocketTask } from '../src/platform/wechat.js';

class FakeSocket implements WxSocketTask {
  sent: string[] = [];
  open = () => {};
  message = (_event: { data: string }) => {};
  closed = (_event: { code: number }) => {};
  error = (_error: unknown) => {};
  send(options: { data: string }) { this.sent.push(options.data); }
  close(options?: { code?: number }) { this.closed({ code: options?.code ?? 1000 }); }
  onOpen(callback: () => void) { this.open = callback; }
  onMessage(callback: (event: { data: string }) => void) { this.message = callback; }
  onClose(callback: (event: { code: number }) => void) { this.closed = callback; }
  onError(callback: (error: unknown) => void) { this.error = callback; }
  emit(data: unknown) { this.message({ data: JSON.stringify(data) }); }
}

const room = (version: number) => ({ id: 'room-1', version, phase: 'waiting' }) as RoomView;
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

test('reconnect replays the same unacknowledged command and ignores stale snapshots', async () => {
  const sockets: FakeSocket[] = [];
  const snapshots: number[] = [];
  const addresses: string[] = [];
  const platform = { socket: (url: string) => { addresses.push(url); const socket = new FakeSocket(); sockets.push(socket); return socket; } } as unknown as WechatPlatform;
  const api = { request: async (path: string) => path.includes('socket-ticket') ? { ticket: 'ticket' } : { room: room(2) } } as unknown as MiniGameApi;
  const connection = new MiniGameRoomConnection({ api, platform, roomId: 'room-1', baseUrl: 'https://game.example/avalon', retryDelay: 0, ackTimeout: 15,
    handlers: { snapshot: value => snapshots.push(value.version) } });
  connection.start();
  await pause(5);
  sockets[0].open();
  const command = { type: 'setReady', commandId: 'id-1', expectedVersion: 2, payload: { ready: true } } as Command;
  assert.equal(connection.send(command), true);
  assert.deepEqual(JSON.parse(sockets[0].sent[0]), command);
  const deadline = Date.now() + 1_000;
  while (sockets.length < 2 && Date.now() < deadline) await pause(5);
  assert.ok(sockets.length >= 2);
  assert.ok(addresses.every(url => url === 'wss://game.example/avalon/api/rooms/room-1/socket?ticket=ticket'));
  sockets[1].open();
  sockets[1].emit({ type: 'snapshot', room: room(1) });
  assert.deepEqual(JSON.parse(sockets[1].sent[0]), command);
  assert.deepEqual(snapshots, [2, 2]);
  assert.equal(snapshots.includes(1), false);
  connection.stop();
});

test('takeover and room closure stop further commands', async () => {
  const sockets: FakeSocket[] = [];
  const ended: string[] = [];
  const platform = { socket: () => { const socket = new FakeSocket(); sockets.push(socket); return socket; } } as unknown as WechatPlatform;
  const api = { request: async (path: string) => path.includes('socket-ticket') ? { ticket: 'ticket' } : { room: room(1) } } as unknown as MiniGameApi;
  const connection = new MiniGameRoomConnection({ api, platform, roomId: 'room-1', baseUrl: 'https://avalon.example:8443',
    handlers: { snapshot: () => {}, ended: reason => ended.push(reason) } });
  connection.start(); await pause(5); sockets[0].open();
  sockets[0].emit({ type: 'takenOver' });
  assert.equal(connection.send({ type: 'startGame', commandId: 'id', expectedVersion: 1, payload: {} } as Command), false);
  sockets[0].emit({ type: 'roomClosed' });
  assert.deepEqual(ended, ['closed']);
});
test('confirmed commands wait for receipt, reject conflict, and reject on shutdown',async()=>{
 const socket=new FakeSocket();const platform={socket:()=>socket} as unknown as WechatPlatform;const api={request:async(path:string)=>path.includes('socket-ticket')?{ticket:'t'}:{room:room(1)}} as unknown as MiniGameApi;
 const c=new MiniGameRoomConnection({platform,api,roomId:'room-1',baseUrl:'https://example.com',handlers:{snapshot:()=>{}}});c.start();await pause(0);socket.open();
 const command={type:'setRolePreferences',payload:{preferences:[]},commandId:'a',expectedVersion:1} as Command;let done=false;const p=c.sendConfirmed(command).then(()=>{done=true;});await pause(0);assert.equal(done,false);socket.emit({type:'commandResult',commandId:'a',ok:true});await p;
 const failed=c.sendConfirmed({...command,commandId:'b'});socket.emit({type:'commandResult',commandId:'b',ok:false,error:'VERSION_CONFLICT'});await assert.rejects(failed,/VERSION_CONFLICT/);const stopped=c.sendConfirmed({...command,commandId:'c'});c.stop();await assert.rejects(stopped,/未确认/);
});

test('a pending command is reported separately from an unavailable socket', async t => {
 const socket = new FakeSocket();
 const platform = { socket: () => socket } as unknown as WechatPlatform;
 const api = { request: async (path:string) => path.includes('socket-ticket') ? {ticket:'t'} : {room:room(1)} } as unknown as MiniGameApi;
 const errors:string[] = [];
 const c = new MiniGameRoomConnection({ platform, api, roomId:'room-1', baseUrl:'https://example.com', handlers:{snapshot:()=>{},error:code=>errors.push(code)} });
 t.after(() => c.stop());
 c.start(); await pause(0); socket.open();
 const command = {type:'updateTeamDraft',payload:{playerIds:[],direction:'clockwise'},commandId:'draft-1',expectedVersion:1} as Command;
 assert.equal(c.send(command), true);
 await assert.rejects(c.sendConfirmed({...command,commandId:'draft-2'}), {message:'COMMAND_PENDING'});
 socket.emit({type:'commandResult',commandId:'draft-1',ok:false,error:'PLAYER_BANNED_BY_HUMAN_BAG'});
 assert.deepEqual(errors,['PLAYER_BANNED_BY_HUMAN_BAG']);
 assert.equal(c.send({...command,commandId:'draft-3'}),true,'a rule rejection keeps the open socket usable');
 c.stop();
});

test('a closed socket reports network loss even while its unacknowledged draft is retained', async t => {
 const socket = new FakeSocket();
 const platform = { socket: () => socket } as unknown as WechatPlatform;
 const api = { request: async (path:string) => path.includes('socket-ticket') ? {ticket:'t'} : {room:room(1)} } as unknown as MiniGameApi;
 const c = new MiniGameRoomConnection({ platform, api, roomId:'room-1', baseUrl:'https://example.com', retryDelay:100_000, handlers:{snapshot:()=>{}} });
 t.after(() => c.stop());
 c.start(); await pause(0); socket.open();
 const command = {type:'updateTeamDraft',payload:{playerIds:[],direction:'clockwise'},commandId:'draft-offline',expectedVersion:1} as Command;
 assert.equal(c.send(command),true);
 socket.close({code:1006});
 assert.equal(c.send({...command,commandId:'draft-next'}),false);
 await assert.rejects(c.sendConfirmed({...command,commandId:'draft-confirmed'}),{message:'NETWORK'});
});

test('authenticated mini socket rejects missing or mismatched private viewers before ticket creation', async () => {
 for (const viewerId of [undefined,'other']) {
  const paths:string[]=[],snapshots:RoomView[]=[],errors:string[]=[],sockets:FakeSocket[]=[];
  const api={request:async(path:string)=>{paths.push(path);return{room:{...room(1),viewerId}};}} as unknown as MiniGameApi;
  const platform={socket:()=>{const s=new FakeSocket();sockets.push(s);return s;}} as unknown as WechatPlatform;
  const c=new MiniGameRoomConnection({api,platform,userId:'self',roomId:'room-1',baseUrl:'https://example.com',handlers:{snapshot:s=>snapshots.push(s),error:e=>errors.push(e)}});
  c.start();await pause(0);c.stop();assert.deepEqual(snapshots,[]);assert.deepEqual(errors,['ACCOUNT_IDENTITY_CHANGED']);assert.equal(paths.length,1);assert.equal(sockets.length,0);
 }
});

test('authenticated mini socket binds tickets to its viewer and stops on later projection change',async()=>{
 const urls:string[]=[],snapshots:RoomView[]=[],errors:string[]=[],socket=new FakeSocket();
 const api={request:async(path:string)=>path.includes('socket-ticket')?{ticket:'t'}:{room:{...room(1),viewerId:'self'}}} as unknown as MiniGameApi;
 const platform={socket:(url:string)=>{urls.push(url);return socket;}} as unknown as WechatPlatform;
 const c=new MiniGameRoomConnection({api,platform,userId:'self',roomId:'room-1',baseUrl:'https://example.com',handlers:{snapshot:s=>snapshots.push(s),error:e=>errors.push(e)}});
 c.start();await pause(0);socket.open();assert.equal(new URL(urls[0]).searchParams.get('expectedUserId'),'self');
 socket.emit({type:'snapshot',room:{...room(2),viewerId:'other'}});assert.equal(snapshots.length,1);assert.deepEqual(errors,['ACCOUNT_IDENTITY_CHANGED']);assert.equal(c.sendBlockedReason,'CONNECTION_STOPPED');c.stop();
});

test('takeover close code clears ordinary pending actions and blocks automatic recovery',async()=>{
 const sockets:FakeSocket[]=[],statuses:string[]=[];
 const api={request:async(path:string)=>path.includes('socket-ticket')?{ticket:'t'}:{room:room(1)}} as unknown as MiniGameApi;
 const platform={socket:()=>{const socket=new FakeSocket();sockets.push(socket);return socket;}} as unknown as WechatPlatform;
 const c=new MiniGameRoomConnection({api,platform,roomId:'room-1',baseUrl:'https://example.com',retryDelay:0,handlers:{snapshot:()=>{},status:s=>statuses.push(s)}});
 c.start();await pause(0);sockets[0].open();c.send({type:'setReady',payload:{ready:true},commandId:'stale',expectedVersion:1} as Command);sockets[0].close({code:4001});c.resume();await pause(5);assert.equal(sockets.length,1);assert.equal(c.sendBlockedReason,'CONNECTION_REPLACED');assert.equal(statuses.at(-1),'其他设备已接管');c.stop();
});
