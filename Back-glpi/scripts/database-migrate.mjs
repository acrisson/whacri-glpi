import {createRequire} from 'node:module';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes, createHash, createCipheriv} from 'node:crypto';
import {spawnSync} from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(resolve(root, '../mini-glpi-FontEnd/package.json'));
const {Client} = require('pg');
const properties = Object.fromEntries(readFileSync(resolve(root, '.env.properties'), 'utf8').split(/\r?\n/)
  .filter(line => line.trim() && !line.trim().startsWith('#') && line.includes('='))
  .map(line => { const i = line.indexOf('='); return [line.slice(0, i).trim(), line.slice(i + 1).trim()]; }));
const value = (name, fallback) => process.env[name] ?? properties[name] ?? fallback;
const sourceUrl = new URL(value('DB_URL', 'jdbc:postgresql://127.0.0.1:5432/evehx_db').replace(/^jdbc:/, ''));
const sourceConfig = {host: sourceUrl.hostname, port: Number(sourceUrl.port || 5432), database: sourceUrl.pathname.slice(1),
  user: value('DB_USERNAME', 'postgres'), password: value('DB_PASSWORD', ''), connectionTimeoutMillis: 10000};
const connect = async config => { const client = new Client(config); await client.connect(); return client; };
const q = name => '"' + String(name).replaceAll('"', '""') + '"';
const source = await connect(sourceConfig);

try {
  const companies = (await source.query('SELECT id, slug FROM omni_empresas ORDER BY id')).rows;
  const tables = (await source.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(row => row.tablename);
  if (!process.argv.includes('--prepare')) {
    const counts = {};
    for (const table of tables) counts[table] = (await source.query(`SELECT count(*)::int AS n FROM ${q(table)}`)).rows[0].n;
    console.log(JSON.stringify({database: sourceConfig.database, companies, counts,
      sessions: (await source.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend'")).rows[0].n}, null, 2));
  } else {
    await prepare(companies, tables);
  }
} finally { await source.end(); }

async function prepare(companies, tables) {
  if (value('DATABASE_PER_COMPANY', 'false') === 'true') throw new Error('A origem já utiliza bancos por empresa. Não execute esta migração novamente.');
  for (const company of companies) if (!/^\d+$/.test(company.id)) throw new Error('ID de empresa inválido.');
  const encryptionKey = value('TENANT_DATABASE_ENCRYPTION_KEY', '') || randomBytes(32).toString('base64');
  const keyBytes = Buffer.from(encryptionKey, 'base64');
  if (keyBytes.length !== 32) throw new Error('TENANT_DATABASE_ENCRYPTION_KEY deve conter 32 bytes em Base64.');
  const encrypt = (slug, password) => {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', keyBytes, iv);
    cipher.setAAD(Buffer.from(slug));
    const content = Buffer.concat([cipher.update(password, 'utf8'), cipher.final(), cipher.getAuthTag()]);
    return `v1:${iv.toString('base64')}:${content.toString('base64')}`;
  };
  const run = new Date().toISOString().replace(/[^0-9]/g, '').slice(0,14);
  const out = resolve(root, '.private', 'database-migration-' + run);
  mkdirSync(out, {recursive:true});
  const bin = process.env.PG_BIN || 'C:/Program Files/PostgreSQL/18/bin';
  const env = {...process.env, PGHOST:sourceConfig.host, PGPORT:String(sourceConfig.port), PGUSER:sourceConfig.user,
    PGPASSWORD:sourceConfig.password, PGDATABASE:sourceConfig.database};
  const runPg = (program, args, database=sourceConfig.database) => {
    const result = spawnSync(resolve(bin, program + (process.platform==='win32'?'.exe':'')), args,
      {env:{...env,PGDATABASE:database},encoding:'utf8',windowsHide:true,maxBuffer:32*1024*1024});
    if (result.status!==0) throw new Error(`${program} falhou: ${result.stderr?.slice(-2000) || result.error?.message}`);
  };
  await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const snapshot = (await source.query('SELECT pg_export_snapshot() AS snapshot')).rows[0].snapshot;
  runPg('pg_dump', ['--snapshot='+snapshot,'--format=custom','--file='+resolve(out,'source-backup.dump')]);
  runPg('pg_dump', ['--snapshot='+snapshot,'--schema-only','--section=pre-data','--no-owner','--no-privileges','--file='+resolve(out,'pre.sql')]);
  runPg('pg_dump', ['--snapshot='+snapshot,'--schema-only','--section=post-data','--no-owner','--no-privileges','--file='+resolve(out,'post.sql')]);
  const columns = (await source.query("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public'")).rows;
  const fks = (await source.query(`SELECT cl.relname AS child, af.attname AS col, p.relname AS parent, ap.attname AS parent_col
    FROM pg_constraint c JOIN pg_class cl ON cl.oid=c.conrelid JOIN pg_class p ON p.oid=c.confrelid
    JOIN pg_attribute af ON af.attrelid=cl.oid AND af.attnum=c.conkey[1]
    JOIN pg_attribute ap ON ap.attrelid=p.oid AND ap.attnum=c.confkey[1]
    WHERE c.contype='f' AND cardinality(c.conkey)=1 AND cl.relnamespace='public'::regnamespace`)).rows;
  const has = (table, col) => columns.some(c=>c.table_name===table && c.column_name===col);
  const ownAccounts = id => `SELECT account_id FROM saas_membership WHERE usuario_id IN (SELECT id FROM usuario WHERE empresa_id=${id})
    UNION SELECT account_id FROM saas_action_token WHERE pending_tenant_id IN (SELECT id FROM saas_tenant_profile WHERE empresa_id=${id})`;
  function predicate(table, id, visited=[]) {
    if (visited.includes(table)) return null;
    if (table==='omni_empresas') return `id=${id}`;
    if (table==='saas_account') return `id IN (${ownAccounts(id)}) AND NOT platform_admin`;
    if (table==='saas_membership') return `usuario_id IN (SELECT id FROM usuario WHERE empresa_id=${id})`;
    if (table==='saas_access_session') return `membership_id IN (SELECT id FROM saas_membership WHERE usuario_id IN (SELECT id FROM usuario WHERE empresa_id=${id}))`;
    if (table==='saas_action_token') return `account_id IN (${ownAccounts(id)}) AND (pending_tenant_id IS NULL OR pending_tenant_id IN (SELECT id FROM saas_tenant_profile WHERE empresa_id=${id}))`;
    if (table==='workflow_store') {
      if (companies.length===1) return 'TRUE';
      return null; // Legacy global JSON has no trustworthy tenant key: stop instead of copying across companies.
    }
    if (has(table,'empresa_id')) return `empresa_id=${id}`;
    for (const fk of fks.filter(f=>f.child===table)) {
      const parent = predicate(fk.parent,id,[...visited,table]);
      if (parent) return `${q(fk.col)} IN (SELECT ${q(fk.parent_col)} FROM ${q(fk.parent)} WHERE ${parent})`;
    }
    return null;
  }
  for (const table of tables) {
    if (companies.some(c=>predicate(table,c.id)===null) && (await source.query(`SELECT count(*)::int n FROM ${q(table)}`)).rows[0].n)
      throw new Error(`Tabela sem regra segura de separação: ${table}. Nenhum banco foi ativado.`);
  }
  const admin = await connect({...sourceConfig,database:'postgres'});
  const report = {source:sourceConfig.database,snapshot,createdAt:new Date().toISOString(),control:'whacri_control_'+run,companies:[],sourceChecks:{},verified:false};
  const checksum = async (client, table, where='TRUE') => (await client.query(`SELECT count(*)::int AS count, md5(coalesce(string_agg(to_jsonb(t)::text,chr(10) ORDER BY to_jsonb(t)::text),'')) AS hash FROM ${q(table)} t WHERE ${where}`)).rows[0];
  async function createDatabase(name, owner=sourceConfig.user) {
    await admin.query(`CREATE DATABASE ${q(name)} OWNER ${q(owner)} TEMPLATE template0`);
    await admin.query(`REVOKE ALL ON DATABASE ${q(name)} FROM PUBLIC`);
    runPg('psql',['--no-psqlrc','--set=ON_ERROR_STOP=1','--file='+resolve(out,'pre.sql')],name);
  }
  async function copyTable(target, table, where) {
    const rows = (await source.query(`SELECT row_to_json(t)::text AS payload FROM ${q(table)} t WHERE ${where}`)).rows;
    if (rows.length) {
      const names = columns.filter(c=>c.table_name===table).map(c=>q(c.column_name)).join(',');
      await target.query(`INSERT INTO ${q(table)} (${names}) OVERRIDING SYSTEM VALUE SELECT ${names} FROM json_populate_recordset(NULL::${q(table)},$1::json)`, ['['+rows.map(r=>r.payload).join(',')+']']);
    }
    const expected = await checksum(source,table,where), actual = await checksum(target,table);
    if (expected.count!==actual.count || expected.hash!==actual.hash) throw new Error(`Divergência na cópia de ${table}.`);
    return actual;
  }
  async function finalize(target,name,owner) {
    runPg('psql',['--no-psqlrc','--set=ON_ERROR_STOP=1','--file='+resolve(out,'post.sql')],name);
    for (const table of tables) if (has(table,'id')) {
      const sequence = (await target.query('SELECT pg_get_serial_sequence($1,$2) AS seq',[table,'id'])).rows[0].seq;
      if (sequence) await target.query(`SELECT setval($1::regclass,coalesce((SELECT max(id) FROM ${q(table)}),1),EXISTS(SELECT 1 FROM ${q(table)}))`,[sequence]);
    }
    // Old sessions/recovery links are invalidated; users retain their passwords and sign in again.
    await target.query('UPDATE saas_access_session SET revoked=true');
    await target.query('UPDATE saas_action_token SET used_at=coalesce(used_at,now())');
    for (const table of tables) await target.query(`ALTER TABLE ${q(table)} OWNER TO ${q(owner)}`);
    for (const row of (await target.query("SELECT sequencename FROM pg_sequences WHERE schemaname='public'")).rows)
      await target.query(`ALTER SEQUENCE ${q(row.sequencename)} OWNER TO ${q(owner)}`);
    await target.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  }
  try {
    for (const table of tables) report.sourceChecks[table] = await checksum(source,table);
    await createDatabase(report.control);
    const control = await connect({...sourceConfig,database:report.control});
    try {
      await copyTable(control,'saas_account',`platform_admin=true OR id NOT IN (${companies.map(c=>ownAccounts(c.id)).join(' UNION ') || 'SELECT account_id FROM saas_membership WHERE false'})`);
      await copyTable(control,'security_audit','empresa_id IS NULL');
      await finalize(control,report.control,sourceConfig.user);
      await control.query(`CREATE TABLE whacri_database_catalog(slug varchar(100) PRIMARY KEY,database_name varchar(63) UNIQUE NOT NULL,database_user varchar(63) UNIQUE NOT NULL,database_password text NOT NULL,state varchar(20) NOT NULL,created_at timestamptz NOT NULL DEFAULT now())`);
      for (const company of companies) {
        if (!/^\d+$/.test(company.id)) throw new Error('ID inválido.');
        const name = 'whacri_' + company.slug.replaceAll('-','_').slice(0,24) + '_' + run;
        const password = randomBytes(32).toString('hex');
        await admin.query(`CREATE ROLE ${q(name)} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE`);
        await createDatabase(name,name);
        const target = await connect({...sourceConfig,database:name});
        const checks = {};
        try {
          for (const table of tables) checks[table] = await copyTable(target,table,predicate(table,company.id)||'FALSE');
          await finalize(target,name,name);
          if ((await target.query('SELECT count(*)::int n FROM omni_empresas')).rows[0].n!==1) throw new Error('Banco contém empresas indevidas.');
        } finally { await target.end(); }
        await control.query("INSERT INTO whacri_database_catalog(slug,database_name,database_user,database_password,state) VALUES ($1,$2,$2,$3,'READY')",[company.slug,name,encrypt(company.slug,password)]);
        report.companies.push({slug:company.slug,database:name,checks});
      }
      report.verified = true;
    } finally { await control.end(); }
    await source.query('COMMIT');
    const original = readFileSync(resolve(root,'.env.properties'),'utf8');
    const runtime = original.split(/\r?\n/).filter(l=>!/^\s*(DB_URL|DATABASE_PER_COMPANY|TENANT_DATABASE_ENCRYPTION_KEY)=/.test(l)).join('\n')+
      `\nDB_URL=jdbc:postgresql://${sourceConfig.host}:${sourceConfig.port}/${report.control}${sourceUrl.search}\nDATABASE_PER_COMPANY=true\nTENANT_DATABASE_ENCRYPTION_KEY=${encryptionKey}\n`;
    writeFileSync(resolve(out,'runtime.env.properties'),runtime,{mode:0o600});
    writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2),{mode:0o600});
    console.log(JSON.stringify({prepared:true,report:resolve(out,'report.json'),control:report.control,companies:report.companies.map(c=>({slug:c.slug,database:c.database})),activated:false},null,2));
  } finally { await admin.end(); }
}
