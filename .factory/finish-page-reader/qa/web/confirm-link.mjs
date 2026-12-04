// QA, browser pass: the confirmation link of the newest sign-up email in the dev outbox (dev stubs keep an encrypted
// copy for exactly this). Prints the link to the file given, never to the terminal.
//   DATABASE_URL=… RADAR_SECRET_KEY=… RADAR_DEV_STUBS=1 node --import tsx .factory/finish-page-reader/qa/web/confirm-link.mjs <out file>
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
const { decrypt } = await import(path.join(process.cwd(), 'src/server/crypto.ts'));
const client = new pg.Client({ connectionString: process.env.DATABASE_URL }); await client.connect();
const { rows } = await client.query('select text from outbox_emails order by created_at desc limit 1'); await client.end();
const text = decrypt(rows[0].text.replace(/^encrypted-auth:/, ''))?.text || '';
const link = /https?:\/\/\S+/.exec(text)?.[0] || '';
fs.writeFileSync(process.argv[2], link);
console.log(link ? 'link written: ' + new URL(link).pathname : 'no link found');
process.exit(0);
