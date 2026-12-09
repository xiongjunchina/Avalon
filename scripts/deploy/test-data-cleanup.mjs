// Offline maintenance tool; never exposes a public deletion API.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { chmodSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { planTestDataCleanup } from './test-data-cleanup-plan.mjs';

export const TABLES = ['users','sessions','rooms','room_members','games','game_participants','favorites','command_receipts','setting_presets','friends','direct_messages','user_memberships','redemption_codes','dedicated_rooms','player_code_reservations','player_code_audit','content_safety_checks','content_safety_reviews'];
const edges = [
  ['sessions','user_id','users'],['rooms','host_id','users'],['rooms','current_game_id','games'],['rooms','dedicated_room_id','dedicated_rooms'],
  ['room_members','room_id','rooms'],['room_members','user_id','users'],['games','room_id','rooms'],
  ['game_participants','game_id','games'],['game_participants','user_id','users'],['favorites','game_id,user_id','game_participants'],
  ['command_receipts','room_id','rooms'],['command_receipts','user_id','users'],['setting_presets','user_id','users'],
  ['friends','user_id','users'],['friends','friend_id','users'],['direct_messages','sender_id','users'],['direct_messages','receiver_id','users'],
  ['user_memberships','user_id','users'],['redemption_codes','redeemed_by','users'],['dedicated_rooms','manager_id','users'],
  ['player_code_reservations','user_id','users'],['player_code_audit','user_id','users'],['content_safety_checks','user_id','users'],['content_safety_reviews','user_id','users'],
];
export function checkForeignKeys(fks) {
  for (const fk of fks) {
    if (fk.table_schema!=='public' || fk.target_schema!=='public' || !Array.isArray(fk.columns) || !edges.some(([table,columns,target]) => table===fk.table && columns===fk.columns.join(',') && target===fk.target))
      throw new Error(`Unknown foreign key: ${fk.table} -> ${fk.target}`);
  }
}
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value==='object') return `{${Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')}}`;
  return JSON.stringify(value);
}
function hash(value) { return createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:canonical(value)).digest('hex'); }
function rowDigest(rows) { return hash(rows.map(canonical).sort()); }
export function expectedAfterCleanup(snapshot, plan) {
  const users=new Set(plan.userIds), games=new Set(plan.gameIds), rooms=new Set(plan.roomIds);
  return Object.fromEntries(Object.entries(snapshot).map(([table,rows])=>[table,rows.filter(row=>{
    if (table==='users') return !users.has(row.id);
    if (table==='games') return !games.has(row.id);
    if (table==='rooms') return !rooms.has(row.id);
    if (['sessions','setting_presets','user_memberships'].includes(table)) return !users.has(row.user_id);
    if (['game_participants','favorites'].includes(table)) return !users.has(row.user_id)&&!games.has(row.game_id);
    if (['room_members','command_receipts'].includes(table)) return !users.has(row.user_id)&&!rooms.has(row.room_id);
    if (table==='friends') return !users.has(row.user_id)&&!users.has(row.friend_id);
    if (table==='direct_messages') return !users.has(row.sender_id)&&!users.has(row.receiver_id);
    return true;
  })]));
}
export function verifyPreserved(expected, actual) {
  for (const [table,rows] of Object.entries(expected)) {
    if (!Array.isArray(actual[table]) || rowDigest(rows)!==rowDigest(actual[table])) throw new Error(`Preservation check failed: ${table}`);
  }
}
async function snapshot(client) {
  const result={};
  for (const table of TABLES) result[table]=(await client.query(`SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) AS rows FROM public.${table} t`)).rows[0].rows;
  return result;
}
async function foreignKeys(client) {
  return (await client.query(`SELECT rel.relname AS "table",ref.relname AS target,src.nspname AS table_schema,ns.nspname AS target_schema,
    ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(n,i) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.n ORDER BY k.i) AS columns,
    pg_get_constraintdef(c.oid) AS definition
    FROM pg_constraint c JOIN pg_class rel ON rel.oid=c.conrelid JOIN pg_class ref ON ref.oid=c.confrelid
    JOIN pg_namespace src ON src.oid=rel.relnamespace
    JOIN pg_namespace ns ON ns.oid=ref.relnamespace
    WHERE c.contype='f' AND ns.nspname='public' AND ref.relname=ANY($1::text[]) ORDER BY rel.relname,c.conname`,[TABLES])).rows;
}
function save(path, data) { writeFileSync(path,JSON.stringify(data,null,2)+'\n',{mode:0o600,flag:'wx'}); }
function readJson(path) { return JSON.parse(readFileSync(path,'utf8')); }
function summary(plan) { return {users:plan.userIds.length,games:plan.gameIds.length,rooms:plan.roomIds.length,excluded:plan.excluded}; }
function touched(snapshot, plan) {
  const after=expectedAfterCleanup(snapshot,plan);
  return Object.fromEntries(TABLES.map(t=>[t,snapshot[t].filter(r=>!after[t].includes(r))]));
}
export async function main(argv=process.argv.slice(2)) {
  const [mode,file,directory,...flags]=argv;
  if (!['audit','apply'].includes(mode)||!file||!directory||flags.some(f=>f!=='--commit'))
    throw new Error('Usage: test-data-cleanup.mjs audit evidence.json private-dir | apply private-dir/audit.json private-dir [--commit]');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required; credentials are never printed.');
  mkdirSync(directory,{recursive:true,mode:0o700}); chmodSync(directory,0o700);
  const {Client}=createRequire(resolve(process.cwd(),'package.json'))('pg');
  const client=new Client({connectionString:process.env.DATABASE_URL,application_name:'avalon-verified-test-cleanup'});
  await client.connect();
  let commitAttempted=false, commitSucceeded=false;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='20s';");
    if (mode==='audit') await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    else await client.query(`LOCK TABLE ${TABLES.map(t=>'public.'+t).join(',')} IN SHARE ROW EXCLUSIVE MODE`);
    const fks=await foreignKeys(client); checkForeignKeys(fks);
    const before=await snapshot(client);
    const database=(await client.query('SELECT current_database() AS name')).rows[0].name;
    const backupPath=resolve(directory,'backup.dump'), backupMeta=readJson(resolve(directory,'backup.json'));
    if (backupMeta.database!==database || statSync(backupPath).size!==backupMeta.bytes || hash(readFileSync(backupPath))!==backupMeta.sha256) throw new Error('Backup identity or checksum mismatch');
    if (mode==='audit') {
      const evidence=readJson(file), plan=planTestDataCleanup(before,evidence);
      if (!plan.userIds.length) throw new Error('No verified disposable users; nothing will be deleted.');
      save(resolve(directory,'snapshot.json'),before);
      save(resolve(directory,'audit.json'),{format:1,createdAt:new Date().toISOString(),database,backup:backupMeta,evidence,plan,fks,touchedDigest:hash(touched(before,plan)),snapshotSha256:hash(before)});
      await client.query('ROLLBACK');
      console.log(JSON.stringify({mode:'audited',...summary(plan),userIds:plan.userIds,gameIds:plan.gameIds,roomIds:plan.roomIds}));
      return;
    }
    const audit=readJson(file);
    if (audit.format!==1) throw new Error('Unsupported audit format');
    if (audit.database!==database || canonical(audit.backup)!==canonical(backupMeta) || canonical(audit.fks)!==canonical(fks)) throw new Error('Database, backup or schema changed since audit');
    const plan=planTestDataCleanup(before,audit.evidence);
    if (canonical(plan)!==canonical(audit.plan) || hash(touched(before,plan))!==audit.touchedDigest) throw new Error('Deletion manifest changed since audit; re-audit required');
    const expected=expectedAfterCleanup(before,plan), counts={};
    const del=async(table,where,params)=>{counts[table]=(await client.query(`DELETE FROM public.${table} WHERE ${where}`,params)).rowCount;};
    await client.query('UPDATE public.rooms SET current_game_id=NULL WHERE id=ANY($1::uuid[])',[plan.roomIds]);
    await del('favorites','user_id=ANY($1::uuid[]) OR game_id=ANY($2::uuid[])',[plan.userIds,plan.gameIds]);
    await del('game_participants','game_id=ANY($1::uuid[])',[plan.gameIds]);
    await del('games','id=ANY($1::uuid[])',[plan.gameIds]);
    await del('command_receipts','user_id=ANY($1::uuid[]) OR room_id=ANY($2::uuid[])',[plan.userIds,plan.roomIds]);
    await del('room_members','user_id=ANY($1::uuid[]) OR room_id=ANY($2::uuid[])',[plan.userIds,plan.roomIds]);
    await del('setting_presets','user_id=ANY($1::uuid[])',[plan.userIds]);
    await del('sessions','user_id=ANY($1::uuid[])',[plan.userIds]);
    await del('rooms','id=ANY($1::uuid[])',[plan.roomIds]);
    await del('users','id=ANY($1::uuid[])',[plan.userIds]);
    verifyPreserved(expected,await snapshot(client));
    const committed=flags.includes('--commit');
    const report={mode:committed?'committed':'rolled-back-rehearsal',...summary(plan),deleted:counts,preserved:Object.fromEntries(TABLES.map(t=>[t,{rows:expected[t].length,sha256:rowDigest(expected[t])}])),backupSha256:backupMeta.sha256};
    // A durable report is prepared before COMMIT; status is only set after query succeeds.
    const reportPath=resolve(directory,committed?'result.json':'rehearsal.json');
    save(reportPath,{...report,mode:'prepared'});
    commitAttempted=committed;
    await client.query(committed?'COMMIT':'ROLLBACK');
    commitSucceeded=committed;
    writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n',{mode:0o600});
    console.log(JSON.stringify(report));
  } catch (error) {
    if (commitSucceeded) throw new Error('Cleanup COMMITTED but final report could not be saved. Verify current IDs before any retry.');
    if (commitAttempted) throw new Error('COMMIT outcome is uncertain. Verify current IDs and saved prepared report before any retry.');
    await client.query('ROLLBACK').catch(()=>{});
    // SQL messages may include row data or authentication details; suppress them.
    if (error.code) throw new Error(`Database operation refused (SQLSTATE ${error.code}); transaction rolled back.`);
    throw error;
  } finally {await client.end();}
}
if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
  main().catch(error=>{ console.error(error.message); process.exitCode=1; });
