import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const WEB_DIR = path.join(__dirname, 'dist');
const RENDERS_DIR = path.join(WEB_DIR, 'renders');
const VIDEOS_DIR = path.join(WEB_DIR, 'videos');
const EVIDENCE_DIR = path.join(WEB_DIR, 'evidence');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4174);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range, Content-Type',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendError(res, status, message) {
  res.writeHead(status, {
    ...CORS_HEADERS,
    'Content-Type': 'text/plain; charset=utf-8',
  });
  res.end(`${status} ${message}`);
}

async function listDirFiles(dirPath, urlPrefix, allowedExts) {
  try {
    const entries = await fsp.readdir(dirPath, { withFileTypes: true });
    const items = [];
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (allowedExts && !allowedExts.has(ext)) continue;
      const full = path.join(dirPath, entry.name);
      const stat = await fsp.stat(full);
      items.push({
        name: entry.name,
        ext,
        size: stat.size,
        mtime: stat.mtime.toISOString(),
        url: `${urlPrefix}/${encodeURIComponent(entry.name)}`,
      });
    }
    items.sort((a, b) => a.name.localeCompare(b.name));
    return items;
  } catch {
    return [];
  }
}

function resolveSafeFile(baseDir, relPath) {
  const cleanRel = relPath.replace(/^\/+/, '');
  const resolved = path.resolve(baseDir, cleanRel);
  const relToBase = path.relative(baseDir, resolved);
  if (relToBase.startsWith('..') || path.isAbsolute(relToBase)) {
    return null;
  }
  return resolved;
}

async function serveFile(req, res, filePath) {
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return sendError(res, 404, 'Not Found');
  }
  if (!stat.isFile()) {
    return sendError(res, 404, 'Not Found');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const totalSize = stat.size;
  const rangeHeader = req.headers.range;

  const baseHeaders = {
    ...CORS_HEADERS,
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
  };

  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      res.writeHead(416, { ...CORS_HEADERS, 'Content-Range': `bytes */${totalSize}` });
      return res.end();
    }
    let start = match[1] ? Number(match[1]) : 0;
    let end = match[2] ? Number(match[2]) : totalSize - 1;
    if (!match[1] && match[2]) {
      start = Math.max(0, totalSize - Number(match[2]));
      end = totalSize - 1;
    }
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= totalSize) {
      res.writeHead(416, { ...CORS_HEADERS, 'Content-Range': `bytes */${totalSize}` });
      return res.end();
    }

    const chunkSize = end - start + 1;
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${totalSize}`,
      'Content-Length': chunkSize,
    });
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => res.destroy());
    return stream.pipe(res);
  }

  res.writeHead(200, {
    ...baseHeaders,
    'Content-Length': totalSize,
  });
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => res.destroy());
  return stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  if (!req.url) return sendError(res, 400, 'Bad Request');

  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS);
    return res.end();
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendError(res, 405, 'Method Not Allowed');
  }

  let pathname;
  try {
    const parsed = new URL(req.url, `http://${HOST}:${PORT}`);
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return sendError(res, 400, 'Invalid URL');
  }

  if (pathname === '/api/manifest') {
    const [evidence, renders, videos] = await Promise.all([
      listDirFiles(EVIDENCE_DIR, '/evidence', new Set(['.json', '.md', '.txt'])),
      listDirFiles(RENDERS_DIR, '/renders', new Set(['.png', '.jpg', '.jpeg', '.webp'])),
      listDirFiles(VIDEOS_DIR, '/videos', new Set(['.mp4', '.webm'])),
    ]);
    return sendJson(res, 200, {
      generatedAt: new Date().toISOString(),
      evidence,
      renders,
      videos,
    });
  }

  if (pathname === '/favicon.ico') {
    res.writeHead(204, CORS_HEADERS);
    return res.end();
  }

  if (pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, host: HOST, port: PORT });
  }

  // Fallback alias for Three.js GLTFLoader relative import '../utils/BufferGeometryUtils.js'
  if (pathname === '/utils/BufferGeometryUtils.js') {
    return serveFile(req, res, path.join(WEB_DIR, 'vendor', 'BufferGeometryUtils.js'));
  }

  if (pathname.startsWith('/renders/')) {
    const target = resolveSafeFile(RENDERS_DIR, pathname.slice('/renders/'.length));
    if (!target) return sendError(res, 403, 'Forbidden');
    return serveFile(req, res, target);
  }

  if (pathname.startsWith('/videos/')) {
    const target = resolveSafeFile(VIDEOS_DIR, pathname.slice('/videos/'.length));
    if (!target) return sendError(res, 403, 'Forbidden');
    return serveFile(req, res, target);
  }

  if (pathname.startsWith('/evidence/')) {
    const target = resolveSafeFile(EVIDENCE_DIR, pathname.slice('/evidence/'.length));
    if (!target) return sendError(res, 403, 'Forbidden');
    return serveFile(req, res, target);
  }

  if (pathname === '/boat-landing' || pathname === '/boat-landing/') {
    res.writeHead(302,{Location:'/'});
    return res.end();
  }
  const webRel = pathname === '/' || pathname === '/room.html' ? 'index.html' : pathname.slice(1);
  const target = resolveSafeFile(WEB_DIR, webRel);
  if (!target) return sendError(res, 403, 'Forbidden');
  return serveFile(req, res, target);
});

server.listen(PORT, HOST, () => {
  console.log(`ANT-021 R0.8 Complete Room listening at http://${HOST}:${PORT}`);
});
