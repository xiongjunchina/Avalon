import { roomCodeTaken } from './room-codes.js';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { dedicatedRoomSchema, type DedicatedRoom, type PlayerCodeAvailability, type PlayerCodeReservation, type PlayerCodeHistoryPage } from '@avalon/contracts';
import { DomainError, type PostgresStore } from './store.js';
import { hashSecret } from './access-secrets.js';
import { allocatePlayerCode, lockPlayerCodes } from './player-codes.js';
import { readCursor } from './accounts.js';
import type { PoolClient } from 'pg';

// Reclaimed numbers stay out of the random room allocator. Only a new
// dedicated assignment may reuse them during the ordinary room cooldown.
const pendingRooms = `SELECT code FROM dedicated_rooms GROUP BY code HAVING count(manager_id)=0`;

async function lockCodeOwner(c:PoolClient, userId:string) {
  await lockPlayerCodes(c);
  // Match join/create's non-key lock; start-game roster FKs may take KEY SHARE.
  const user = (await c.query('SELECT player_code FROM users WHERE id=$1 FOR NO KEY UPDATE',[userId])).rows[0];
  if (!user) throw new DomainError('USER_NOT_FOUND',404);
  return user.player_code as string;
}

async function requireIdlePlayer(c:PoolClient,userId:string) {
  const rooms = await c.query('SELECT r.phase FROM room_members m JOIN rooms r ON r.id=m.room_id WHERE m.user_id=$1 FOR UPDATE OF r',[userId]);
  if (rooms.rows.some(row=>row.phase==='playing')) throw new DomainError('USER_IN_ACTIVE_GAME',409);
}

// Take the most recent event first. A randomly generated replacement is
// never an assigned special number, even if its digits have appeared before.
const lastAssignment = `SELECT id,old_code,reservation_note,created_at,is_reclaim,reclaimed_at
  FROM player_code_audit WHERE user_id=holder.user_id AND new_code=holder.code
  ORDER BY created_at DESC,id DESC LIMIT 1`;

export class SpecialManagement {
  constructor(private store: PostgresStore) {}
  async pendingRoomCodes():Promise<string[]> {
    return this.store.tx(async c=>(await c.query(pendingRooms+' ORDER BY code')).rows.map(r=>r.code));
  }
  async reclaimRoom(id:string,code:string,managerId:string) {
    await this.store.tx(async c=>{
      await c.query("SELECT pg_advisory_xact_lock(hashtext('avalon:room-codes'))");
      if ((await c.query("SELECT 1 FROM rooms WHERE dedicated_room_id=$1 AND phase<>'closed'",[id])).rowCount)
        throw new DomainError('DEDICATED_ROOM_ACTIVE',409);
      const changed=await c.query(`UPDATE dedicated_rooms SET manager_id=NULL,password_hash=NULL,
          updated_at=now(),reclaimed_at=now() WHERE id=$1 AND code=$2 AND manager_id=$3`,[id,code,managerId]);
      if (!changed.rowCount) throw new DomainError('DEDICATED_ROOM_CHANGED',409);
    });
  }
  async rooms(managerId?: string): Promise<DedicatedRoom[]> {
    return this.store.tx(async c => {
      const { rows } = await c.query(`SELECT d.id,d.code,d.name,d.manager_id,d.settings,(d.password_hash IS NOT NULL) AS protected,
        u.nickname,u.player_code,r.id AS active_id,r.phase AS active_phase FROM dedicated_rooms d JOIN users u ON u.id=d.manager_id
        LEFT JOIN rooms r ON r.dedicated_room_id=d.id AND r.phase<>'closed'
        WHERE ($1::uuid IS NULL OR d.manager_id=$1) ORDER BY d.code`,[managerId ?? null]);
      return rows.map(r => ({ id:r.id,code:r.code,name:r.name,managerId:r.manager_id,managerName:r.nickname,managerCode:r.player_code,
        settings:r.settings,hasPassword:r.protected,...(r.active_id?{activeRoomId:r.active_id,activePhase:r.active_phase}:{}) }));
    });
  }
  async saveRoom(input: z.infer<typeof dedicatedRoomSchema>, id?: string): Promise<void> {
    const passwordHash = input.password ? await hashSecret(input.password) : null;
    await this.store.tx(async c => {
      await c.query("SELECT pg_advisory_xact_lock(hashtext('avalon:room-codes'))");
      if (!(await c.query('SELECT 1 FROM users WHERE id=$1',[input.managerId])).rowCount) throw new DomainError('USER_NOT_FOUND',404);
      const old = id ? (await c.query('SELECT * FROM dedicated_rooms WHERE id=$1 AND manager_id IS NOT NULL',[id])).rows[0] : undefined;
      if (id && !old) throw new DomainError('ROOM_NOT_FOUND',404);
      if (old && old.code!==input.code) throw new DomainError('DEDICATED_ROOM_CHANGED',409);
      const active = id ? (await c.query("SELECT * FROM rooms WHERE dedicated_room_id=$1 AND phase<>'closed' FOR UPDATE",[id])).rows[0] : undefined;
      if (active) throw new DomainError('DEDICATED_ROOM_ACTIVE',409);
      if (!old && await roomCodeTaken(c,new Date(this.store.now()),input.code)) {
        const reusable=await c.query(`SELECT 1 FROM (${pendingRooms}) p WHERE p.code=$1
          AND NOT EXISTS (SELECT 1 FROM rooms WHERE code=$1 AND phase<>'closed')`,[input.code]);
        if (!reusable.rowCount) throw new DomainError('ROOM_CODE_TAKEN',409);
      }
      if (old) await c.query('UPDATE dedicated_rooms SET code=$2,name=$3,manager_id=$4,settings=$5,password_hash=$6,updated_at=$7 WHERE id=$1',
        [id,input.code,input.name,input.managerId,input.settings,input.password===undefined?old.password_hash:passwordHash,new Date(this.store.now())]);
      else await c.query('INSERT INTO dedicated_rooms(id,code,name,manager_id,settings,password_hash) VALUES($1,$2,$3,$4,$5,$6)',
        [randomUUID(),input.code,input.name,input.managerId,input.settings,passwordHash]);
    });
  }
  async availability(code: string, userId?: string): Promise<PlayerCodeAvailability> {
    return this.store.tx(async c => {
      const owner = (await c.query('SELECT id,nickname FROM users WHERE player_code=$1',[code])).rows[0];
      if (owner) return {code,status:owner.id===userId?'current':'occupied',nickname:owner.nickname};
      const reserved = (await c.query('SELECT state,user_id FROM player_code_reservations WHERE code=$1',[code])).rows[0];
      return {code,status:reserved?.state==='retired' && reserved.user_id===userId?'reserved':reserved?.state ?? 'available'};
    });
  }
  async reservations(): Promise<PlayerCodeReservation[]> {
    return this.store.tx(async c => (await c.query(`SELECT holder.code,holder.state,holder.user_id AS "userId",
        coalesce(holder.note,a.reservation_note) AS note,u.nickname,a.old_code AS "oldCode",
        a.created_at AS "assignedAt",a.id AS "assignmentId"
      FROM (
        SELECT code,state,user_id,note FROM player_code_reservations
        UNION ALL SELECT player_code,'assigned',id,NULL FROM users WHERE player_code IS NOT NULL
      ) holder LEFT JOIN users u ON u.id=holder.user_id
      LEFT JOIN LATERAL (${lastAssignment}) a ON NOT a.is_reclaim AND a.reclaimed_at IS NULL
      WHERE holder.state<>'assigned' OR a.id IS NOT NULL ORDER BY holder.code`))
      .rows.map(r=>({...r,assignedAt:r.assignedAt?.toISOString()??null})));
  }
  async allocationHistory(cursorValue?:string,limit=20,direction:'asc'|'desc'='desc'):Promise<PlayerCodeHistoryPage> {
    const cursor=readCursor(cursorValue);
    const asc=direction==='asc';
    return this.store.tx(async c=>{
      const rows=(await c.query(`SELECT a.id,a.user_id,a.old_code,a.new_code,a.retained,a.reservation_note,a.created_at,a.reclaimed_at,a.is_reclaim,u.nickname,
        to_char(a.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at
        FROM player_code_audit a LEFT JOIN users u ON u.id=a.user_id
        WHERE ($1::timestamptz IS NULL OR (a.created_at,a.id)${asc?'>':'<'}($1::timestamptz,$2::uuid))
        ORDER BY ${asc?'a.created_at ASC,a.id ASC':'a.created_at DESC,a.id DESC'} LIMIT $3`,[cursor?.at??null,cursor?.id??null,limit+1])).rows;
      const page=rows.slice(0,limit),last=page.at(-1);
      return {history:page.map(r=>({id:r.id,userId:r.user_id,nickname:r.nickname,oldCode:r.old_code,newCode:r.new_code,
        retained:r.retained,note:r.reservation_note,createdAt:r.created_at.toISOString(),
        isReclaim:r.is_reclaim,reclaimedAt:r.reclaimed_at?.toISOString()??null})),
        nextCursor:rows.length>limit&&last?Buffer.from(JSON.stringify({at:last.cursor_at,id:last.id})).toString('base64url'):null};
    });
  }
  async reserveCode(code: string, note: string) {
    await this.store.tx(async c => {
      await lockPlayerCodes(c);
      if ((await c.query('SELECT 1 FROM users WHERE player_code=$1 UNION ALL SELECT 1 FROM player_code_reservations WHERE code=$1',[code])).rowCount) throw new DomainError('PLAYER_CODE_TAKEN',409);
      await c.query("INSERT INTO player_code_reservations(code,state,note) VALUES($1,'reserved',$2)",[code,note]);
    });
  }
  async releaseReservation(code: string) {
    await this.store.tx(async c => {
      await lockPlayerCodes(c);
      const row = (await c.query('SELECT state FROM player_code_reservations WHERE code=$1',[code])).rows[0];
      if (row?.state==='retired') throw new DomainError('PLAYER_CODE_RETIRED',409);
      await c.query("DELETE FROM player_code_reservations WHERE code=$1 AND state='reserved'",[code]);
    });
  }
  async reclaimCode(userId:string, code:string, assignmentId:string, state:'assigned'|'retired') {
    return this.store.tx(async c=>{
      const current=await lockCodeOwner(c,userId);
      // Bind confirmation to this exact grant, not just the public digits.
      const grant=await c.query(`SELECT a.reservation_note FROM (SELECT $1::uuid AS user_id,$2::text AS code) holder
        JOIN LATERAL (${lastAssignment}) a ON a.id=$3 AND NOT a.is_reclaim AND a.reclaimed_at IS NULL`,
        [userId,code,assignmentId]);
      if (!grant.rowCount || (current===code)!==(state==='assigned'))
        throw new DomainError('PLAYER_CODE_CHANGED',409);
      const note=grant.rows[0].reservation_note;
      let newCode:string|null=null;
      if (state==='assigned') {
        await requireIdlePlayer(c,userId);
        // Allocate while the old number is still occupied. The code lock also
        // serializes guest registration, reservation, and reassignment.
        newCode=await allocatePlayerCode(c);
        await c.query('UPDATE users SET player_code=$2 WHERE id=$1',[userId,newCode]);
        await c.query("INSERT INTO player_code_reservations(code,state,note) VALUES($1,'reserved',$2)",[code,note]);
        await c.query(`INSERT INTO player_code_audit(id,user_id,old_code,new_code,retained,is_reclaim)
          VALUES($1,$2,$3,$4,true,true)`,[randomUUID(),userId,code,newCode]);
      } else {
        // A former holder already has another code. Only release their actual
        // historical grant, never a privacy tombstone or an ordinary old code.
        const changed=await c.query(`UPDATE player_code_reservations SET state='reserved',user_id=NULL,note=$3,created_at=now()
          WHERE code=$1 AND user_id=$2 AND state='retired'`,[code,userId,note]);
        if (!changed.rowCount) throw new DomainError('PLAYER_CODE_CHANGED',409);
      }
      await c.query('UPDATE player_code_audit SET reclaimed_at=now() WHERE id=$1',[assignmentId]);
      return {oldCode:code,newCode};
    });
  }
  async assignCode(userId: string, code: string, expectedCode: string) {
    return this.store.tx(async c => {
      const oldCode=await lockCodeOwner(c,userId);
      if (oldCode !== expectedCode) throw new DomainError('PLAYER_CODE_CHANGED',409);
      if (oldCode===code) return {oldCode:code,newCode:code,retained:false};
      if ((await c.query('SELECT 1 FROM users WHERE player_code=$1',[code])).rowCount) throw new DomainError('PLAYER_CODE_TAKEN',409);
      const reserved = (await c.query('SELECT * FROM player_code_reservations WHERE code=$1',[code])).rows[0];
      if (reserved?.state==='retired' && reserved.user_id!==userId) throw new DomainError('PLAYER_CODE_RETIRED',409);
      await requireIdlePlayer(c,userId);
      const retained = Boolean((await c.query('SELECT 1 FROM game_participants WHERE user_id=$1 LIMIT 1',[userId])).rowCount);
      await c.query('DELETE FROM player_code_reservations WHERE code=$1',[code]);
      await c.query('UPDATE users SET player_code=$2 WHERE id=$1',[userId,code]);
      if (retained) await c.query("INSERT INTO player_code_reservations(code,state,user_id,note) VALUES($1,'retired',$2,'已有开局记录，旧号保留')",[oldCode,userId]);
      await c.query('INSERT INTO player_code_audit(id,user_id,old_code,new_code,retained,reservation_note) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),userId,oldCode,code,retained,reserved?.state==='reserved'?reserved.note:'']);
      return {oldCode,newCode:code,retained};
    });
  }
  async audit(userId: string) {
    return this.store.tx(async c => (await c.query('SELECT old_code AS "oldCode",new_code AS "newCode",retained,is_reclaim AS "isReclaim",reclaimed_at AS "reclaimedAt",created_at AS "createdAt" FROM player_code_audit WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30',[userId])).rows);
  }
}
