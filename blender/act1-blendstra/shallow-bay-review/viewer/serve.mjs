import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const type = {
  html:'text/html; charset=utf-8', css:'text/css; charset=utf-8',
  mjs:'text/javascript; charset=utf-8', js:'text/javascript; charset=utf-8',
  json:'application/json; charset=utf-8', glb:'model/gltf-binary',
};
const routes = new Map([
  ['/', './index.html'],
  ['/index.html', './index.html'],
  ['/viewer.css', './viewer.css'],
  ['/viewer.mjs', './viewer.mjs'],
  ['/shallow-bay.glb', '../shallow-bay.glb'],
  ['/receipt.json', '../receipt.json'],
  ['/shallow-bay-model.mjs', '../shallow-bay-model.mjs'],
  ...['three.module.min.js','GLTFLoader.js','BufferGeometryUtils.js'].map(name =>
    ['/vendor/' + name, '../../../../dist/vendor/' + name]),
  ['/utils/BufferGeometryUtils.js', '../../../../dist/vendor/BufferGeometryUtils.js'],
]);

const port = Number(process.argv[2] ?? 4176);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new RangeError('Supply a port number from 0 to 65535');

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, {Allow:'GET, HEAD'}).end();
    return;
  }
  const url = new URL(request.url, 'http://127.0.0.1');
  if (url.pathname === '/favicon.ico') {
    response.writeHead(204).end();
    return;
  }
  const route = routes.get(url.pathname);
  if (!route) {
    response.writeHead(404).end();
    return;
  }
  const file = fileURLToPath(new URL(route, import.meta.url));
  try {
    const info = await stat(file);
    const ext = route.split('.').at(-1);
    response.writeHead(200, {
      'Content-Type':type[ext],
      'Content-Length':info.size,
      'Cache-Control':'no-store',
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).pipe(response);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Shallow bay ready at http://127.0.0.1:${server.address().port}/`);
});
