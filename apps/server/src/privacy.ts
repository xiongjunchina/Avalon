import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { verifySecret } from './access-secrets.js';
import { lockPlayerCodes } from './player-codes.js';
import { redactReplay } from './privacy-replay.js';
import { digest, DomainError, type PostgresStore } from './store.js';
import type { WechatPrivacyEvent } from './wechat-privacy.js';

const confirmations = { account:'注销账号', profile:'删除资料', messages:'删除消息' } as const;
const common = {
  action:z.enum(['account','profile','messages']), expectedUserId:z.string().uuid(), confirm:z.string(),
};
export const selfPrivacy = z.object({
  ...common, passphrase:z.string().min(1).max(64).optional(), code:z.string().trim().min(1).max(512).optional(),
}).strict().refine(v=>v.confirm===confirmations[v.action] && !(v.passphrase && v.code));
export const adminPrivacy = z.object({
  ...common, requestId:z.string().uuid(), verified:z.literal(true), playerCode:z.string().regex(/^[1-9]\d{5}$/),
}).strict().refine(v=>v.confirm===confirmations[v.action]);
export const reviewPrivacy = z.object({
  expectedUserId:z.string().uuid(), verified:z.literal(true),
  action:z.enum(['nickname','avatar','nickname_avatar','messages','no_data']),
  confirm:z.literal('确认已核实范围'),
}).strict();

type Action = keyof typeof confirmations | 'nickname' | 'avatar' | 'nickname_avatar';
type Owner = {
  id:string; player_code:string|null; nickname:string; wechat_openid:string|null; created_at:Date;
  nickname_changed_at:Date|null; avatar_changed_at:Date|null; has_passphrase:boolean;
  must_change_passphrase:boolean; recovery_hash:string|null; avatar_url:string|null; wechat_avatar_url:string|null;
};
type Effect = { userId:string; images:string[] };
type Request = {id:string;user_id:string|null;occurred_at:Date;action:string;revoke_info:string;status:string};
const ownerFields = 'id,player_code,nickname,wechat_openid,created_at,nickname_changed_at,avatar_changed_at,has_passphrase,must_change_passphrase,recovery_hash,avatar_url,wechat_avatar_url';

async function owner(c:PoolClient,id:string,account:boolean) {
  // Use the same lock order as player-code reassignment.
  if (account) await lockPlayerCodes(c);
  const row=(await c.query<Owner>(`SELECT ${ownerFields} FROM users WHERE id=$1 FOR UPDATE`,[id])).rows[0];
  if (!row) throw new DomainError('USER_NOT_FOUND',404);
  return row;
}

async function active(c:PoolClient,id:string) {
  return Boolean((await c.query(`SELECT 1 FROM rooms r WHERE r.phase<>'closed' AND
    (r.host_id=$1 OR EXISTS (SELECT 1 FROM room_members m WHERE m.room_id=r.id AND m.user_id=$1))
    UNION ALL SELECT 1 FROM games g JOIN game_participants p ON p.game_id=g.id WHERE p.user_id=$1
    AND (g.ended_at IS NULL OR COALESCE(g.state->>'phase','') NOT IN ('finished','aborted')) LIMIT 1`,[id])).rowCount);
}

async function rewriteGames(c:PoolClient,id:string,account:boolean,profile:boolean) {
  // Lock in stable order so two participants' requests cannot overwrite one another.
  const games=await c.query<{id:string}>(`SELECT g.id FROM games g JOIN game_participants p ON g.id=p.game_id
    WHERE p.user_id=$1 ORDER BY g.id FOR UPDATE OF g`,[id]);
  for (const game of games.rows) {
    const row=(await c.query(`SELECT state FROM games WHERE id=$1 AND ended_at IS NOT NULL
      AND state->>'phase' IN ('finished','aborted')`,[game.id])).rows[0];
    if (!row) throw new DomainError('USER_IN_ACTIVE_ROOM',409);
    await c.query('UPDATE games SET state=$2 WHERE id=$1',[game.id,redactReplay(row.state,id,account,profile)]);
  }
}

type ImageSource='custom'|'wechat'|'both';
async function removeImages(c:PoolClient,u:Owner,source:ImageSource) {
  const fields=source==='both'?[u.avatar_url,u.wechat_avatar_url]:[source==='wechat'?u.wechat_avatar_url:u.avatar_url];
  const ids=fields.flatMap(url=>url?.match(/\/api\/avatars\/([a-f0-9]{64})$/)?.[1]??[]);
  const dataHash="encode(sha256(convert_to('data:'||i.mime||';base64,'||replace(encode(i.data,'base64'),chr(10),''),'UTF8')),'hex')";
  // Before upload attribution existed only a full profile erasure can safely include older
  // unassigned attempts. For a scoped notice, match only the current field or its own uploads.
  const legacy=source==='both' ? `OR ${dataHash} IN
    (SELECT content_hash FROM content_safety_checks WHERE user_id=$1 AND kind='image'
     UNION SELECT content_hash FROM content_safety_reviews WHERE user_id=$1 AND kind='image')` : '';
  const candidates=await c.query<{id:string;hash:string}>(`SELECT i.id,${dataHash} AS hash FROM content_safety_images i WHERE
    i.id=ANY($2::text[]) OR i.id IN (SELECT image_id FROM privacy_avatar_uploads WHERE user_id=$1 AND ($3='both' OR source=$3))
    ${legacy} ORDER BY i.id FOR UPDATE`,[u.id,ids,source]);
  await c.query("DELETE FROM privacy_avatar_uploads WHERE user_id=$1 AND ($2='both' OR source=$2)",[u.id,source]);
  if (!candidates.rowCount) return [];
  if (source!=='both') {
    const hashes=candidates.rows.map(r=>r.hash);
    await c.query("DELETE FROM content_safety_reviews WHERE user_id=$1 AND kind='image' AND content_hash=ANY($2::text[])",[u.id,hashes]);
    await c.query("DELETE FROM content_safety_checks WHERE user_id=$1 AND kind='image' AND content_hash=ANY($2::text[])",[u.id,hashes]);
  }
  // Hash-addressed image bytes can belong to several accounts. Delete only after the last reference.
  const deleted=await c.query<{id:string}>(`DELETE FROM content_safety_images i WHERE id=ANY($1::text[])
    AND NOT EXISTS (SELECT 1 FROM privacy_avatar_uploads a WHERE a.image_id=i.id)
    AND NOT EXISTS (SELECT 1 FROM users u WHERE u.avatar_url LIKE '%/api/avatars/'||i.id
      OR u.wechat_avatar_url LIKE '%/api/avatars/'||i.id
      OR 'data:'||i.mime||';base64,'||replace(encode(i.data,'base64'),chr(10),'') IN (u.avatar_url,u.wechat_avatar_url))
    RETURNING i.id`,[candidates.rows.map(r=>r.id)]);
  return deleted.rows.map(row=>row.id);
}

async function erase(c:PoolClient,u:Owner,action:Action,source:ImageSource='both'):Promise<Effect> {
  const id=u.id, account=action==='account', profile=account||action==='profile';
  const nickname=profile||action==='nickname'||action==='nickname_avatar';
  const avatar=profile||action==='avatar'||action==='nickname_avatar';
  const messages=account||action==='messages';
  if (await active(c,id)) throw new DomainError('USER_IN_ACTIVE_ROOM',409);
  if (account && (await c.query('SELECT 1 FROM dedicated_rooms WHERE manager_id=$1',[id])).rowCount)
    throw new DomainError('MANAGES_DEDICATED_ROOMS',409);
  if (nickname) {
    await rewriteGames(c,id,account,profile);
    await c.query("UPDATE users SET nickname='匿名仙友',nickname_changed_at=now() WHERE id=$1",[id]);
  }
  if (profile) {
    await c.query('DELETE FROM setting_presets WHERE user_id=$1',[id]);
    await c.query("UPDATE room_members SET role_preferences='[]' WHERE user_id=$1",[id]);
  }
  if (messages) await c.query('DELETE FROM direct_messages WHERE sender_id=$1',[id]);
  if (avatar) await c.query(`UPDATE users SET avatar=CASE WHEN $2='both' THEN 'leaf' ELSE avatar END,
    avatar_url=CASE WHEN $2='wechat' THEN avatar_url ELSE NULL END,
    wechat_avatar_url=CASE WHEN $2='custom' THEN wechat_avatar_url ELSE NULL END,
    avatar_changed_at=now() WHERE id=$1`,[id,source]);
  const images=avatar ? await removeImages(c,u,source) : [];
  const kinds=[...(nickname?['profile']:[]),...(messages?['chat']:[]),...(avatar&&source==='both'?['image']:[])];
  // A positive moderation result may also be serving a different player through the
  // shared hash cache. Keep that approval only while the same content is in use.
  await c.query(`UPDATE content_safety_checks x SET user_id=NULL,trace_id=NULL
    WHERE x.user_id=$1 AND x.kind=ANY($2::text[]) AND x.decision='pass' AND (
      (x.kind='profile' AND x.content_hash IN (
        SELECT encode(sha256(convert_to(nickname,'UTF8')),'hex') FROM users WHERE id<>$1
        UNION ALL SELECT encode(sha256(convert_to(name,'UTF8')),'hex') FROM setting_presets
        UNION ALL SELECT encode(sha256(convert_to(name,'UTF8')),'hex') FROM dedicated_rooms))
      OR (x.kind='chat' AND x.content_hash IN (
        SELECT encode(sha256(convert_to(message,'UTF8')),'hex') FROM direct_messages
        WHERE sender_id<>$1 AND (NOT $3::boolean OR receiver_id<>$1))))`,[id,kinds,account]);
  await c.query('DELETE FROM content_safety_reviews WHERE user_id=$1 AND kind=ANY($2::text[])',[id,kinds]);
  await c.query('DELETE FROM content_safety_checks WHERE user_id=$1 AND kind=ANY($2::text[])',[id,kinds]);
  await c.query('DELETE FROM sessions WHERE user_id=$1',[id]);
  if (account) {
    await c.query('UPDATE sessions SET wechat_actor_openid=NULL,wechat_actor_verified_at=NULL WHERE wechat_actor_openid=$1',[u.wechat_openid]);
    await c.query('DELETE FROM favorites WHERE user_id=$1',[id]);
    await c.query('DELETE FROM game_participants WHERE user_id=$1',[id]);
    await c.query('DELETE FROM command_receipts WHERE user_id=$1',[id]);
    await c.query('DELETE FROM room_members WHERE user_id=$1',[id]);
    await c.query("UPDATE rooms SET host_id=NULL,password_hash=NULL WHERE host_id=$1 AND phase='closed'",[id]);
    await c.query('DELETE FROM player_code_audit WHERE user_id=$1',[id]);
    await c.query("UPDATE player_code_reservations SET user_id=NULL,note='' WHERE user_id=$1",[id]);
    if (u.player_code && /^[1-9]\d{5}$/.test(u.player_code)) await c.query("INSERT INTO player_code_reservations(code,state) VALUES($1,'retired')",[u.player_code]);
    await c.query("UPDATE privacy_requests SET user_id=NULL,status='superseded',outcome='account',resolved_at=now() WHERE user_id=$1",[id]);
    // Foreign keys cascade to friends (both directions), incoming DMs, membership and security records.
    await c.query('DELETE FROM users WHERE id=$1',[id]);
  }
  return {userId:id,images};
}

async function complete(c:PoolClient,id:string,outcome:string,status='done') {
  await c.query('UPDATE privacy_requests SET user_id=NULL,status=$2,outcome=$3,resolved_at=now() WHERE id=$1',[id,status,outcome]);
}

/** The server holds the schema's exclusive application lease. Serialize moderation + publication
 * and erasure for a player, including the wait for an external content provider. */
export class PrivacyService {
  constructor(private store:PostgresStore,
    private serial:<T>(key:string,operation:()=>Promise<T>)=>Promise<T>,
    private invalidate:(effect:Effect)=>void) {}

  write<T>(id:string,work:()=>Promise<T>) { return this.serial('privacy:'+id,work); }

  private process(id:string,work:(c:PoolClient)=>Promise<Effect|undefined>) {
    return this.write(id,async()=>{
      const effect=await this.store.tx(work);
      if (effect) this.invalidate(effect);
    });
  }

  async self(id:string,token:string,input:z.infer<typeof selfPrivacy>,verifiedOpenid?:string) {
    if (input.expectedUserId!==id) throw new DomainError('SESSION_IDENTITY_CHANGED',409);
    await this.process(id,async c=>{
      const u=await owner(c,id,input.action==='account');
      const session=await c.query('SELECT 1 FROM sessions WHERE user_id=$1 AND token_hash=$2 AND expires_at>$3 FOR UPDATE',
        [id,digest(token),new Date(this.store.now())]);
      if (!session.rowCount) throw new DomainError('UNAUTHENTICATED',401);
      if (u.must_change_passphrase) throw new DomainError('PASSPHRASE_CHANGE_REQUIRED',403);
      if (u.has_passphrase ? !input.passphrase : !verifiedOpenid || !u.wechat_openid)
        throw new DomainError('PRIVACY_VERIFICATION_REQUIRED',403);
      if (u.has_passphrase ? !await verifySecret(input.passphrase!,u.recovery_hash) : verifiedOpenid!==u.wechat_openid)
        throw new DomainError('INVALID_CREDENTIALS',403);
      const effect=await erase(c,u,input.action);
      await c.query(`INSERT INTO privacy_requests(id,source,action,occurred_at,status,resolved_at)
        VALUES($1,'self',$2,now(),'done',now())`,[randomUUID(),input.action]);
      return effect;
    });
  }

  async verifiedRequest(input:z.infer<typeof adminPrivacy>) {
    await this.process(input.expectedUserId,async c=>{
      const created=await c.query(`INSERT INTO privacy_requests(id,source,action,occurred_at,status,resolved_at)
        VALUES($1,'admin',$2,now(),'done',now()) ON CONFLICT DO NOTHING`,[input.requestId,input.action]);
      if (!created.rowCount) throw new DomainError('REQUEST_ALREADY_PROCESSED',409);
      const u=await owner(c,input.expectedUserId,input.action==='account');
      if (u.player_code!==input.playerCode) throw new DomainError('SESSION_IDENTITY_CHANGED',409);
      return erase(c,u,input.action);
    });
  }

  private async applyNotice(c:PoolClient,row:Request,u:Owner,action:Action) {
    // Events have second precision. Never apply a delayed delivery to a later edit.
    const newer=(time:Date|null)=>time && time.getTime()>row.occurred_at.getTime();
    if ((action!=='avatar'&&newer(u.nickname_changed_at)) || (action!=='nickname'&&newer(u.avatar_changed_at))) {
      await c.query("UPDATE privacy_requests SET status='review',outcome='newer_profile' WHERE id=$1",[row.id]);
      return;
    }
    if (await active(c,u.id)) {
      await c.query("UPDATE privacy_requests SET status='deferred',outcome='active_room' WHERE id=$1",[row.id]);
      return;
    }
    // A malformed legacy roster cannot be partially redacted. Retain just the review
    // ticket if this deterministic error recurs, instead of losing a signed notice.
    await c.query('SAVEPOINT privacy_effect');
    try {
      const effect=await erase(c,u,action,row.revoke_info==='14'?'custom':'wechat');
      await complete(c,row.id,action);
      return effect;
    } catch(error) {
      if (!(error instanceof Error) || error.message!=='INVALID_REPLAY_IDENTITY') throw error;
      await c.query('ROLLBACK TO SAVEPOINT privacy_effect');
      await c.query("UPDATE privacy_requests SET status='review',outcome='invalid_replay' WHERE id=$1",[row.id]);
    }
  }

  async receive(event:WechatPrivacyEvent) {
    // Never resolve a WeChat event through a switched session, nickname or public player number.
    const id=(await this.store.pool.query('SELECT id FROM users WHERE wechat_openid=$1',[event.openid])).rows[0]?.id;
    await this.process(id??event.eventId,async c=>{
      const inserted=await c.query<Request>(`INSERT INTO privacy_requests
        (id,source,action,revoke_info,occurred_at,status) VALUES($1,'wechat',$2,$3,$4,'review')
        ON CONFLICT DO NOTHING RETURNING *`,[event.eventId,event.event,event.revokeInfo,new Date(event.createdAt*1000)]);
      if (!inserted.rowCount) return;
      const u=(await c.query<Owner>(`SELECT ${ownerFields} FROM users WHERE id=$1 AND wechat_openid=$2 FOR UPDATE`,[id??null,event.openid])).rows[0];
      if (!u || Math.floor(u.created_at.getTime()/1000)>event.createdAt) {
        await complete(c,event.eventId,'no_matching_account','no_match');return;
      }
      await c.query('UPDATE privacy_requests SET user_id=$2 WHERE id=$1',[event.eventId,u.id]);
      if (event.manualReview || event.event!=='user_authorization_revoke') return;
      const action=event.scopes.join('_');
      if (action!=='nickname' && action!=='avatar' && action!=='nickname_avatar') return;
      return this.applyNotice(c,inserted.rows[0],u,action);
    });
  }

  async retryDeferred() {
    const pending=await this.store.pool.query<Request>(`SELECT * FROM privacy_requests p WHERE status='deferred'
      AND NOT EXISTS (SELECT 1 FROM room_members WHERE user_id=p.user_id)
      ORDER BY received_at LIMIT 10`);
    for (const row of pending.rows) {
      if (!row.user_id) continue;
      const id=row.user_id;
      await this.process(id,async c=>{
        const u=(await c.query<Owner>(`SELECT ${ownerFields} FROM users WHERE id=$1 FOR UPDATE`,[id])).rows[0];
        const current=(await c.query<Request>("SELECT * FROM privacy_requests WHERE id=$1 AND user_id=$2 AND status='deferred' FOR UPDATE",[row.id,id])).rows[0];
        if (!u || !current) return;
        if (!['6','14','19','20'].includes(current.revoke_info)) {
          await c.query("UPDATE privacy_requests SET status='review',outcome='unknown_scope' WHERE id=$1",[row.id]);
          return;
        }
        const action=current.revoke_info==='6'?'nickname_avatar':current.revoke_info==='19'?'nickname':'avatar';
        return this.applyNotice(c,current,u,action);
      });
    }
  }

  async openRequests() {
    return (await this.store.pool.query(`SELECT p.id,p.action,p.revoke_info AS "revokeInfo",p.occurred_at AS "occurredAt",
      p.received_at AS "receivedAt",p.user_id AS "userId",p.status,p.outcome AS reason FROM privacy_requests p
      WHERE status IN ('review','deferred') ORDER BY received_at LIMIT 100`)).rows;
  }

  async review(requestId:string,input:z.infer<typeof reviewPrivacy>) {
    await this.process(input.expectedUserId,async c=>{
      const u=await owner(c,input.expectedUserId,false);
      const row=await c.query<Request>(`SELECT * FROM privacy_requests WHERE source='wechat'
        AND id=$1 AND status='review' AND user_id=$2 FOR UPDATE`,[requestId,u.id]);
      if (!row.rowCount) throw new DomainError('PRIVACY_REQUEST_NOT_FOUND',404);
      const code=row.rows[0].revoke_info;
      const source=code==='14'?'custom':code==='6'||code==='20'?'wechat':'both';
      const effect=input.action==='no_data'?undefined:await erase(c,u,input.action,source);
      await complete(c,requestId,input.action);
      return effect;
    });
  }
}
