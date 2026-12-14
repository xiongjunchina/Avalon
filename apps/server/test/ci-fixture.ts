import { fileURLToPath } from 'node:url';
import { Client, type Pool } from 'pg';
import { assertConnectedTestDatabase, requireIsolatedTestDatabase } from './test-database-guard.js';

/** Only the job's private service hostname and run-specific DB may be used. */
export function jobDatabase(env: NodeJS.ProcessEnv) {
  const target = requireIsolatedTestDatabase(env);
  const url = new URL(target.connectionString);
  const {GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt} = env;
  if (env.GITHUB_ACTIONS !== 'true' || !run || !attempt || !/^\d+$/.test(run) || !/^\d+$/.test(attempt)
    || env.AVALON_TEST_RUN_ID !== `gha-${run}-${attempt}`
    || target.database !== `avalon_test_0000000000${run}${attempt}`
    || url.hostname !== 'postgres' || url.port !== '5432' || url.username !== 'avalon_ci' || url.search || url.hash) {
    throw new Error('Expected this Actions job’s disposable PostgreSQL service.');
  }
  return target;
}

// Capture committed creations, including resources deleted by a test before
// cleanup. All tables, triggers and the ledger live in the fixture schema.
export async function installJobLedger(pool: Pool) {
  await pool.query(`
    CREATE TABLE fixture_resources (kind text, id uuid, PRIMARY KEY(kind, id));
    CREATE FUNCTION record_fixture_resource() RETURNS trigger
      LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
      BEGIN
        INSERT INTO fixture_resources VALUES (TG_TABLE_NAME, NEW.id) ON CONFLICT DO NOTHING;
        RETURN NEW;
      END; $$;
    ${['users','rooms','games','dedicated_rooms'].map(table =>
      `CREATE TRIGGER record_creation AFTER INSERT ON ${table}
         FOR EACH ROW EXECUTE FUNCTION record_fixture_resource();`).join('\n')}
  `);
}

export async function logJobResources(admin: Pool, schema: string) {
  if (!/^avalon_test_[0-9a-f]{16}$/.test(schema)) throw new Error('Invalid fixture schema.');
  const {rows} = await admin.query(`SELECT kind, id FROM "${schema}".fixture_resources ORDER BY kind, id`);
  console.log(JSON.stringify({runId:process.env.AVALON_TEST_RUN_ID, schema, created:rows}));
}

// Before the suite and again after all app and database connections close.
// Report unexpected objects or sessions without deleting anything.
async function assertEmptyJobDatabase() {
  const target = jobDatabase(process.env);
  const client = new Client({connectionString:target.connectionString, connectionTimeoutMillis:3000, statement_timeout:5000});
  await client.connect();
  try {
    const result = await client.query('SELECT current_database() AS database');
    assertConnectedTestDatabase(target.database, result.rows[0].database);
    const leftovers = await client.query(`
      SELECT nspname AS unexpected FROM pg_namespace
       WHERE nspname !~ '^pg_' AND nspname NOT IN ('public', 'information_schema')
      UNION ALL SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace
      UNION ALL SELECT 'active application connection' FROM pg_stat_activity
       WHERE datname = current_database() AND pid <> pg_backend_pid() AND backend_type = 'client backend'
    `);
    console.log(JSON.stringify({runId:process.env.AVALON_TEST_RUN_ID, database:target.database, leftovers:leftovers.rows}));
    if (leftovers.rowCount) throw new Error('Disposable database is not empty. See the job inventory.');
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await assertEmptyJobDatabase();
