const isolatedName=/^avalon_test_[a-f0-9]{12,32}$/;

/** A schema is not a database boundary. Require an explicit disposable database
 * before constructing a pool, without falling back to the repository's .env. */
export function requireIsolatedTestDatabase(env:Record<string,string|undefined>):{connectionString:string;database:string}{
  const denied=()=>new Error('An explicit isolated test database URL and AVALON_TEST_DATABASE=1 are required.');
  if(env.AVALON_TEST_DATABASE!=='1'||!env.DATABASE_URL)throw denied();
  let url:URL;
  try{url=new URL(env.DATABASE_URL);}catch{throw denied();}
  let database:string;
  try{database=decodeURIComponent(url.pathname.slice(1));}catch{throw denied();}
  if(!['postgres:','postgresql:'].includes(url.protocol)||!isolatedName.test(database)||url.searchParams.has('options'))throw denied();
  return {connectionString:env.DATABASE_URL,database};
}

export function assertConnectedTestDatabase(expected:string,actual:unknown):void{
  if(!isolatedName.test(expected)||actual!==expected)throw new Error('Connected database does not match the authorized isolated test database.');
}
