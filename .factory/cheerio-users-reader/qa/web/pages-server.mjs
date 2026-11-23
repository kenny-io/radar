// Serves the files of a directory as text/html on 127.0.0.1.   node pages-server.mjs <dir> <port>
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const [dir, port] = process.argv.slice(2);
http.createServer((req, res) => { const f = path.join(dir, path.basename(new URL(req.url, 'http://x').pathname)); if (!fs.existsSync(f)) { res.writeHead(404); res.end('no'); return; } res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); fs.createReadStream(f).pipe(res); }).listen(+port, '127.0.0.1', () => console.log('pages on ' + port));
