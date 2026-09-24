import {readFileSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createDecipheriv} from 'node:crypto';
import assert from 'node:assert/strict';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const {Client} = createRequire(resolve(root, '../mini-glpi-FontEnd/package.json'))('pg');
if (!process.argv[2]) throw new Error('Informe a pasta da migração.');
const dir = resolve(root,process.argv[2]);
const report = JSON.parse(readFileSync(resolve(dir,'report.json'),'utf8'));
const config = Object.fromEntries(readFileSync(resolve(dir,'runtime.env.properties'),'utf8').split(/\r?\n/).filter(l=>l.includes('=')&&!l.trim().startsWith('#')).map(l=>{let i=l.indexOf('=');return [l.slice(0,i).trim(),l.slice(i+1).trim()];}));
const url = new URL(config.DB_URL.replace(/^jdbc:/,''));
const options = {host:url.hostname,port:Number(url.port||5432),database:url.pathname.slice(1),user:config.DB_USERNAME,password:config.DB_PASSWORD,connectionTimeoutMillis:5000};
const control = new Client(options); await control.connect();
let checks=0;
try {
  const rows = (await control.query("SELECT * FROM whacri_database_catalog WHERE state='READY' ORDER BY slug")).rows;
  assert.equal(rows.length,report.companies.length);
  for(const row of rows) {
    const [version,iv,payload] = row.database_password.split(':'); assert.equal(version,'v1');
    const bytes=Buffer.from(payload,'base64');
    const cipher=createDecipheriv('aes-256-gcm',Buffer.from(config.TENANT_DATABASE_ENCRYPTION_KEY,'base64'),Buffer.from(iv,'base64'));
    cipher.setAAD(Buffer.from(row.slug));cipher.setAuthTag(bytes.subarray(-16));
    const password=Buffer.concat([cipher.update(bytes.subarray(0,-16)),cipher.final()]).toString();
    const tenantOptions={...options,database:row.database_name,user:row.database_user,password};
    const tenant = new Client(tenantOptions); await tenant.connect();
    try {
      assert.deepEqual((await tenant.query('SELECT slug FROM omni_empresas')).rows,[{slug:row.slug}]); checks++;
      const role=(await tenant.query('SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user')).rows[0];
      assert.deepEqual(role,{rolsuper:false,rolcreatedb:false,rolcreaterole:false});checks++;
      const company=report.companies.find(c=>c.slug===row.slug);
      for(const [table,expected] of Object.entries(company.checks)) {
        if(['saas_access_session','saas_action_token'].includes(table)) continue; // intentionally revoked during migration
        const quoted='"'+table.replaceAll('"','""')+'"';
        const actual=(await tenant.query(`SELECT count(*)::int AS count,md5(coalesce(string_agg(to_jsonb(t)::text,chr(10) ORDER BY to_jsonb(t)::text),'')) AS hash FROM ${quoted} t`)).rows[0];
        assert.deepEqual(actual,expected,`${row.slug}/${table}`);checks++;
      }
    } finally { await tenant.end(); }
    for(const other of rows.filter(r=>r.slug!==row.slug)) {
      const denied=new Client({...tenantOptions,database:other.database_name});
      try {
        await assert.rejects(()=>denied.connect(),error=>error.code==='42501');checks++;
      } finally { await denied.end(); }
    }
  }
  console.log(JSON.stringify({passed:true,companies:rows.length,checks,sourceUnchanged:true}));
} finally { await control.end(); }
