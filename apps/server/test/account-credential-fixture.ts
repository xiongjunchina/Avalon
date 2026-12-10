import {EventEmitter} from 'node:events';
import {randomUUID} from 'node:crypto';
import type {TestContext} from 'node:test';
import type {Pool} from 'pg';
import {defaultSettings} from '@avalon/contracts';
import {buildApp} from '../src/app.js';
import {ContentSafety} from '../src/content-safety.js';
import {PostgresStore} from '../src/store.js';

type AccountRow={id:string;nickname:string;avatar:string;player_code:string;guest_registration_id:string|null;
  recovery_hash:string|null;avatar_url:null;wechat_avatar_url:null;is_banned:boolean;vip_until:null;has_passphrase:boolean;must_change_passphrase:boolean};
type SessionRow={user_id:string;expires_at:Date;wechat_actor_openid?:string;wechat_actor_verified_at?:Date};
export const credentialHeaders={origin:'http://localhost:5173','x-avalon-request':'1'};

/** Real Fastify routes and PostgresStore credential logic, with isolated in-memory SQL rows.
 * This does not validate PostgreSQL locking, constraints or transaction concurrency.
 * Unknown SQL fails the test rather than silently emulating successful database work.
 */
export async function credentialFixture(t:TestContext){
  const users=new Map<string,AccountRow>(),sessions=new Map<string,SessionRow>();
  const rooms=new Map<string,Record<string,unknown>>(),members=new Map<string,string[]>();
  const result=(rows:unknown[]=[])=>({rows,rowCount:rows.length});
  const query=async(sql:string,values:unknown[]=[])=>{
    const v=values as any[];
    if(['BEGIN','COMMIT','ROLLBACK'].includes(sql))return result();
    if(sql.includes('pg_try_advisory_lock'))return result([{acquired:true}]);
    if(sql.includes('pg_advisory'))return result();
    if(sql.includes('WHERE u.player_code = $1'))return result([...users.values()].filter(u=>u.player_code===v[0]));
    if(sql.includes('WHERE u.guest_registration_id=$1'))return result([...users.values()].filter(u=>u.guest_registration_id===v[0]));
    if(sql.includes('WHERE u.id=$1')||/^SELECT id(?:,\w+)* FROM users WHERE id=\$1/.test(sql))return result(users.has(v[0])?[users.get(v[0])!]:[]);
    if(sql.startsWith('SELECT 1 FROM users WHERE player_code'))return result([...users.values()].filter(u=>u.player_code===v[0]));
    if(sql.startsWith('INSERT INTO users')){
      const columns=sql.slice(sql.indexOf('(')+1,sql.indexOf(')')).split(',').map(s=>s.trim());
      const inserted=Object.fromEntries(columns.map((column,i)=>[column,v[i]]));
      const u={avatar:'leaf',avatar_url:null,wechat_avatar_url:null,is_banned:false,vip_until:null,recovery_hash:null,has_passphrase:false,must_change_passphrase:false,...inserted} as AccountRow;
      users.set(u.id,u);return result();
    }
    if(sql.startsWith('SELECT user_id FROM sessions')||sql.startsWith('UPDATE sessions SET expires_at')){
      const row=sessions.get(v[0]);
      const now=sql.startsWith('UPDATE')?v[2]:v[1];
      if(!row||row.expires_at<=now)return result();
      if(sql.startsWith('UPDATE'))row.expires_at=v[1];
      return result([row]);
    }
    if(sql.startsWith('INSERT INTO sessions')){sessions.set(v[0],{user_id:v[1],expires_at:v[2]});return result();}
    if(sql.startsWith('UPDATE sessions target')){
      const target=sessions.get(v[0]),source=sessions.get(v[1]);
      if(target&&source&&(!v[2]||source.expires_at>v[2])){
        target.wechat_actor_openid=source.wechat_actor_openid;target.wechat_actor_verified_at=source.wechat_actor_verified_at;
      }
      return result();
    }
    if(sql.startsWith('UPDATE users SET recovery_hash=')){
      const user=users.get(v[0])!;user.recovery_hash=v[1];if(sql.includes('guest_registration_id=NULL'))user.guest_registration_id=null;
      if(sql.includes('has_passphrase=true'))user.has_passphrase=true;
      if(sql.includes('has_passphrase=false'))user.has_passphrase=false;
      if(sql.includes('must_change_passphrase=true'))user.must_change_passphrase=true;
      if(sql.includes('must_change_passphrase=false'))user.must_change_passphrase=false;
      return result();
    }
    if(sql.startsWith('INSERT INTO account_security_audit'))return result();
    if(sql.startsWith('DELETE FROM sessions WHERE user_id=')){
      for(const [key,row] of sessions)if(row.user_id===v[0]&&key!==v[1])sessions.delete(key);
      return result();
    }
    if(sql.startsWith('DELETE FROM sessions WHERE token_hash=')){sessions.delete(v[0]);return result();}
    if(sql.startsWith('UPDATE users SET nickname=')){
      const u=users.get(v[0])!;u.nickname=v[1];u.avatar=v[2];return result([u]);
    }
    if(sql.startsWith('SELECT * FROM rooms WHERE id='))return result(rooms.has(v[0])?[rooms.get(v[0])!]:[]);
    if(sql.startsWith('SELECT m.*,u.nickname'))return result((members.get(v[0])??[]).map((id,i)=>({
      ...users.get(id),user_id:id,seat:i+1,ready:false,connection_id:null,
    })));
    if(sql.startsWith('SELECT room_id FROM room_members')){
      const roomId=[...members].find(([,ids])=>ids.includes(v[0]))?.[0];return result(roomId?[{room_id:roomId}]:[]);
    }
    if(sql.includes('JOIN room_members rm'))return result();
    throw new Error('Unexpected credential fixture SQL: '+sql);
  };
  const owner=Object.assign(new EventEmitter(),{query,release:()=>{}});
  const pool={connect:async()=>owner,query} as unknown as Pool;
  const store=new PostgresStore(pool);
  store.recoverPresence=async()=>{};store.maintain=async()=>[];store.pendingDeals=async()=>[];
  // Presence persistence is outside this credential fixture; transport and authentication stay real.
  store.connect=async()=>{};store.disconnect=async()=>{};store.touch=async()=>{};
  const contentSafety=new ContentSafety(pool,{enabled:false,origin:credentialHeaders.origin,basePath:'/'});
  const {app}=await buildApp({store,contentSafety,maintenanceMs:600000});
  t.after(async()=>{
    for(const socket of app.websocketServer.clients)socket.terminate();
    await new Promise(resolve=>setImmediate(resolve));await app.close();
  });await app.ready();
  const seedRoom=(userIds:string[])=>{
    const id=randomUUID();rooms.set(id,{id,code:'555555',invite:'isolated-test-invite',host_id:userIds[0],version:1,
      settings:defaultSettings,accepting_new_members:true,phase:'waiting',current_game_id:null});members.set(id,userIds);return id;
  };
  return {app,store,users,sessions,seedRoom};
}
