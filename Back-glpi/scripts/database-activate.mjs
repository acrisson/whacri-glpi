import {readFileSync, writeFileSync, renameSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const {Client} = createRequire(resolve(root, '../mini-glpi-FontEnd/package.json'))('pg');
const folder = process.argv[2];
if (!folder) throw new Error('Informe a pasta privada da migração: node scripts/database-activate.mjs .private/database-migration-AAAAMMDDHHMMSS');
const directory = resolve(root, folder);
const report = JSON.parse(readFileSync(resolve(directory, 'report.json'), 'utf8'));
if (!report.verified) throw new Error('Migração sem verificação concluída.');
const configFile = resolve(root, '.env.properties');
const parse = text => Object.fromEntries(text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l=>l.includes('=')&&!l.trim().startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).trim(),l.slice(i+1).trim()];}));
const original = readFileSync(configFile, 'utf8');
const config = parse(original), runtime = readFileSync(resolve(directory, 'runtime.env.properties'), 'utf8');
const next = parse(runtime);
const url = new URL(config.DB_URL.replace(/^jdbc:/, ''));
if (url.pathname.slice(1) !== report.source || config.DATABASE_PER_COMPANY === 'true') throw new Error('Configuração atual não corresponde à origem desta migração.');
// Environment overrides would silently bypass the file switched below.
for (const key of ['DB_URL','SPRING_DATASOURCE_URL','DATABASE_PER_COMPANY','TENANT_DATABASE_ENCRYPTION_KEY'])
  if (process.env[key]) throw new Error(`Remova a variável de ambiente ${key} antes da ativação.`);
const options = {host:url.hostname,port:Number(url.port||5432),database:report.source,user:config.DB_USERNAME,password:config.DB_PASSWORD,connectionTimeoutMillis:5000};
const source = new Client(options);
const quote = name => '"'+name.replaceAll('"','""')+'"';
await source.connect();
try {
  const sessions = (await source.query("SELECT count(*)::int n FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend'")).rows[0].n;
  if (sessions) throw new Error('Pare o backend e feche conexões do editor SQL antes de ativar.');
  const verification = spawnSync(process.execPath,[resolve(root,'scripts/database-verify.mjs'),directory],{encoding:'utf8',windowsHide:true});
  if (verification.status !== 0) throw new Error('A verificação dos bancos de destino falhou. Execute database-verify.mjs para diagnosticar.');
  await source.query('BEGIN');
  await source.query("SET LOCAL lock_timeout='5s'");
  const tables=(await source.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(r=>r.tablename);
  if (JSON.stringify(tables)!==JSON.stringify(Object.keys(report.sourceChecks).sort())) throw new Error('O esquema da origem mudou. Gere outra migração.');
  for (const table of Object.keys(report.sourceChecks)) await source.query(`LOCK TABLE ${quote(table)} IN SHARE MODE`);
  for (const [table, expected] of Object.entries(report.sourceChecks)) {
    const actual = (await source.query(`SELECT count(*)::int AS count,md5(coalesce(string_agg(to_jsonb(t)::text,chr(10) ORDER BY to_jsonb(t)::text),'')) AS hash FROM ${quote(table)} t`)).rows[0];
    if (actual.count!==expected.count || actual.hash!==expected.hash)
      throw new Error(`A origem mudou em ${table}. Gere outra cópia com --prepare, mantendo o backend parado.`);
  }
  const target = new Client({...options,database:report.control}); await target.connect();
  try {
    const rows = (await target.query("SELECT slug,database_name FROM whacri_database_catalog WHERE state='READY' ORDER BY slug")).rows;
    if (rows.length!==report.companies.length || report.companies.some(c=>!rows.some(r=>r.slug===c.slug&&r.database_name===c.database))) throw new Error('Catálogo não corresponde ao relatório.');
  } finally { await target.end(); }
  // Preserve recent mail/port settings. Switch only the database configuration.
  const updated = original.split(/\r?\n/).filter(l=>!/^\s*(DB_URL|DATABASE_PER_COMPANY|TENANT_DATABASE_ENCRYPTION_KEY)=/.test(l)).join('\n')
    + `\nDB_URL=${next.DB_URL}\nDATABASE_PER_COMPANY=true\nTENANT_DATABASE_ENCRYPTION_KEY=${next.TENANT_DATABASE_ENCRYPTION_KEY}\n`;
  const backup = resolve(directory, 'before-activation.env.properties');
  writeFileSync(backup, original, {flag:'wx',mode:0o600});
  writeFileSync(configFile+'.pending',updated,{flag:'wx',mode:0o600});
  renameSync(configFile+'.pending',configFile);
  await source.query('COMMIT');
  console.log(JSON.stringify({activated:true,control:report.control,companies:report.companies.length,restartRequired:true}));
} catch (error) { await source.query('ROLLBACK').catch(()=>{}); throw error; }
finally { await source.end(); }
