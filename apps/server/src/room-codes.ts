import { randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';

// Both allocators hold the same transaction advisory lock. A dedicated manager
// can reopen their own number immediately, but it never enters the public pool.
const unavailable = `
  SELECT code FROM rooms WHERE phase <> 'closed'
  UNION ALL SELECT code FROM dedicated_rooms
  UNION ALL SELECT code FROM room_code_cooldowns WHERE reuse_at > $1`;

export async function roomCodeTaken(c:PoolClient, now:Date, code:string) {
  return (await c.query(`SELECT 1 FROM (${unavailable}) used WHERE code=$2 LIMIT 1`,[now,code])).rowCount !== 0;
}

export async function allocateRoomCode(c:PoolClient, now:Date) {
  for (let attempt=0;attempt<8;attempt++) {
    const code=String(randomInt(100000,1000000));
    if (!await roomCodeTaken(c,now,code)) return code;
  }
  // Bound the work even when most of the six-digit space is occupied.
  const result=await c.query<{code:string}>(`
    SELECT n::text AS code FROM generate_series(100000,999999) n
    WHERE NOT EXISTS (SELECT 1 FROM (${unavailable}) used WHERE used.code=n::text)
    LIMIT 1`,[now]);
  return result.rows[0]?.code;
}
