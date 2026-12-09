// Only the fresh, explicitly disposable smoke instance may use this reset path.
// Never use it to clean a shared friends instance or a production database.
import { compose, sql, validateInstance } from './lib.mjs';
import { matchingEndpoint } from './tunnel-runtime.mjs';

export const smokeDataTables=['users','sessions','rooms','room_members','games','game_participants','favorites','setting_presets','command_receipts','friends','direct_messages','user_memberships','redemption_codes','dedicated_rooms','player_code_reservations','player_code_audit','content_safety_checks','content_safety_reviews','content_safety_images','content_safety_media_tickets'];
const retainedTables=['schema_migrations','system_settings'];
const allTables=[...smokeDataTables,...retainedTables];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertDisposableSmoke(context) {
  validateInstance(context.name,context.env);
  if(!/^smoke-[a-z0-9][a-z0-9-]{0,18}$/.test(context.name)||context.env.EXPOSURE!=='ngrok'||context.env.TEST_DATA_DISPOSABLE!=='true')
    throw new Error('Write smoke requires a NEW empty smoke-<run> ngrok instance with TEST_DATA_DISPOSABLE=true. Existing friends/ECS data is protected.');
}

export function assertOwnedSmokeInventory(value,createdIds,{empty=false}={}) {
  if(!Array.isArray(value?.tables)||!Array.isArray(value.users)||!Array.isArray(value.rooms)||!Array.isArray(value.games)||!value.counts)
    throw new Error('Cannot verify disposable database inventory.');
  if(value.tables.some(t=>!allTables.includes(t))||allTables.some(t=>!value.tables.includes(t)))
    throw new Error('Unknown or missing database tables; preserved for inspection.');
  const ids=new Set(createdIds);
  if([...ids,...value.users,...value.rooms,...value.games].some(id=>typeof id!=='string'||!uuid.test(id)))throw new Error('Invalid test UUID; database preserved.');
  if(value.users.some(id=>!ids.has(id)))throw new Error('Database contains an account outside this run; all data preserved.');
  for(const table of smokeDataTables) {
    const count=value.counts[table];
    if(!Number.isSafeInteger(count)||count<0)throw new Error('Invalid database count; preserved.');
    if(empty&&count!==0)throw new Error('Disposable smoke database is not empty; existing data preserved.');
  }
  if(['users','rooms','games'].some(t=>value.counts[t]!==value[t].length))throw new Error('Inconsistent database inventory; preserved.');
  return value;
}

const inventoryQuery=`SELECT jsonb_build_object(
  'tables',(SELECT jsonb_agg(tablename ORDER BY tablename) FROM pg_tables WHERE schemaname='public'),
  'users',(SELECT coalesce(jsonb_agg(id::text ORDER BY id),'[]'::jsonb) FROM users),
  'rooms',(SELECT coalesce(jsonb_agg(id::text ORDER BY id),'[]'::jsonb) FROM rooms),
  'games',(SELECT coalesce(jsonb_agg(id::text ORDER BY id),'[]'::jsonb) FROM games),
  'counts',jsonb_build_object(${smokeDataTables.map(t=>`'${t}',(SELECT count(*) FROM public.${t})`).join(',')}))`;
export const inspectSmokeDatabase=context=>sql(context,inventoryQuery).then(JSON.parse);

export async function inspectSmokeEndpoint(context) {
  assertDisposableSmoke(context);
  const response=await fetch('http://127.0.0.1:4040/api/endpoints',{signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('Cannot verify the local isolated ngrok endpoint; no public write smoke allowed.');
  const expected=[`avalon-${context.name}`,context.env.APP_ORIGIN,`http://127.0.0.1:${context.env.GATEWAY_PORT}`];
  const found=matchingEndpoint((await response.json()).endpoints,...expected);
  if(!found)throw new Error('The dedicated smoke endpoint is not running; no public write smoke allowed.');
  return found;
}

async function stopSmokeEndpoint(context) {
  const listed=await fetch('http://127.0.0.1:4040/api/endpoints',{signal:AbortSignal.timeout(10000)});
  if(!listed.ok)throw new Error('Cannot inspect this smoke endpoint; database not reset.');
  const expected=[`avalon-${context.name}`,context.env.APP_ORIGIN,`http://127.0.0.1:${context.env.GATEWAY_PORT}`];
  if(!matchingEndpoint((await listed.json()).endpoints,...expected))return;
  const response=await fetch(`http://127.0.0.1:4040/api/endpoints/avalon-${context.name}`,{method:'DELETE',signal:AbortSignal.timeout(10000)});
  if(response.status!==204)throw new Error('Failed to stop this smoke endpoint; database not reset.');
}

async function stopSmokeServices(context) {
  await compose(context,['stop','-t','15','gateway','server']);
  const running=(await compose(context,['ps','--status','running','--services'])).toString().trim().split(/\s+/);
  if(running.includes('gateway')||running.includes('server'))throw new Error('Smoke app is still running; database not reset.');
}

async function resetSmokeDatabase(context,ids) {
  // All identifiers below are fixed, and user UUIDs are validated before interpolation.
  // Recheck ownership under database locks after the application has stopped.
  assertDisposableSmoke(context);
  if(ids.some(id=>!uuid.test(id)))throw new Error('Invalid test UUID.');
  const allowed=ids.map(id=>`'${id}'`).join(',');
  await sql(context,`BEGIN; SET LOCAL lock_timeout='5s';
    LOCK TABLE ${allTables.map(t=>`public.${t}`).join(',')} IN ACCESS EXCLUSIVE MODE;
    DO $smoke$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename NOT IN (${allTables.map(t=>`'${t}'`).join(',')}))
        THEN RAISE EXCEPTION 'Unknown table; smoke reset refused'; END IF;
      IF EXISTS (SELECT 1 FROM users WHERE NOT (id::text=ANY(ARRAY[${allowed}]::text[])))
        THEN RAISE EXCEPTION 'Foreign account; smoke reset refused'; END IF;
      TRUNCATE TABLE ${smokeDataTables.map(t=>`public.${t}`).join(',')};
    END $smoke$; COMMIT;`);
}

export async function cleanupDisposableSmoke(context,createdIds,operations={}) {
  assertDisposableSmoke(context);
  const ids=[...new Set(createdIds)].sort();
  const inspect=operations.inspect??(()=>inspectSmokeDatabase(context));
  const before=assertOwnedSmokeInventory(await inspect(),ids);
  await (operations.stopEndpoint??(()=>stopSmokeEndpoint(context)))();
  await (operations.stopServices??(()=>stopSmokeServices(context)))();
  await (operations.reset??(ids=>resetSmokeDatabase(context,ids)))(ids);
  const after=assertOwnedSmokeInventory(await inspect(),[],{empty:true});
  return {cleaned:true,createdUserIds:ids,before,after,servicesStopped:true};
}
