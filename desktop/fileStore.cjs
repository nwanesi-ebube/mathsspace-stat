'use strict';

/**
 * Pure Node filesystem & path-validation helpers shared by the Electron main
 * process and automated unit tests (zero Electron runtime dependency).
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const MAX_DESKTOP_FILE_BYTES = 100 * 1024 * 1024; // 100 MB safety ceiling
const MAX_RECENT_FILES = 10;

const ALLOWED_EXTENSIONS = new Set([
  '.mathspace',
  '.zip',
  '.pdf',
  '.csv',
  '.tsv',
  '.xls',
  '.xlsx',
  '.xlsm',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.svg',
  '.json',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.pdf': 'application/pdf',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.mathspace': 'application/vnd.mathspace+zip',
  '.zip': 'application/zip',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

function getMimeType(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function normaliseExtension(ext) {
  const raw = String(ext || '').trim().toLowerCase();
  if (!raw) return '';
  return raw.startsWith('.') ? raw : `.${raw}`;
}

function isAllowedExtension(filePath) {
  return ALLOWED_EXTENSIONS.has(path.extname(String(filePath || '')).toLowerCase());
}

function sanitiseFilters(filters) {
  if (!Array.isArray(filters) || filters.length === 0) {
    return [
      {
        name: 'MathSpace Studio Project',
        extensions: ['mathspace'],
      },
      {
        name: 'Supported Files',
        extensions: ['mathspace', 'zip', 'pdf', 'csv', 'xls', 'xlsx', 'png', 'jpg', 'jpeg', 'webp'],
      },
    ];
  }
  const safe = [];
  for (const item of filters.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name || 'Files').trim().slice(0, 60) || 'Files';
    const exts = Array.isArray(item.extensions)
      ? item.extensions
          .map((e) => normaliseExtension(e))
          .filter((e) => ALLOWED_EXTENSIONS.has(e))
          .map((e) => e.slice(1))
      : [];
    if (exts.length > 0) {
      safe.push({ name, extensions: [...new Set(exts)] });
    }
  }
  return safe.length > 0
    ? safe
    : [{ name: 'MathSpace Studio Project', extensions: ['mathspace'] }];
}

function sanitiseFilename(raw, fallback = 'project.mathspace') {
  const base = path.basename(String(raw || '').replace(/\\/g, '/'));
  const cleaned = base
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 120);
  if (!cleaned) return fallback;
  const ext = path.extname(cleaned).toLowerCase();
  if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
    return `${cleaned}.mathspace`;
  }
  return cleaned;
}

/**
 * Resolves a request pathname from `app://studio/...` strictly inside `distDir`.
 * Returns `null` if the path tries to escape `distDir`.
 */
function resolveBundledAssetPath(distDir, requestPathname) {
  const baseDir = path.resolve(distDir);
  let decoded;
  try {
    decoded = decodeURIComponent(String(requestPathname || '/'));
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) {
    return null;
  }
  const stripped = decoded.replace(/^\/+/, '');
  const relative = stripped === '' ? 'index.html' : stripped;
  const resolved = path.resolve(baseDir, relative);
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

/**
 * Writes bytes safely via a sibling temporary file, fsyncs, and atomically
 * renames over the target path so a crash or power cut cannot corrupt an
 * existing file.
 */
async function writeFileAtomically(targetPath, data) {
  const resolved = path.resolve(String(targetPath || ''));
  if (!resolved || !isAllowedExtension(resolved)) {
    throw new Error('File type is not allowed for saving.');
  }
  const buffer = Buffer.isBuffer(data)
    ? data
    : data instanceof Uint8Array
      ? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
      : data instanceof ArrayBuffer
        ? Buffer.from(data)
        : null;

  if (!buffer) {
    throw new Error('Invalid file data.');
  }
  if (buffer.byteLength > MAX_DESKTOP_FILE_BYTES) {
    throw new Error('File exceeds the 100 MB safety limit.');
  }

  const dir = path.dirname(resolved);
  await fs.promises.mkdir(dir, { recursive: true });
  const base = path.basename(resolved);
  const tmpName = `.${base}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);

  // Confirm temp path remains strictly inside target directory.
  if (!tmpPath.startsWith(path.resolve(dir) + path.sep)) {
    throw new Error('Invalid temporary file path.');
  }

  let handle = null;
  try {
    handle = await fs.promises.open(tmpPath, 'wx', 0o600);
    await handle.writeFile(buffer);
    await handle.sync();
    await handle.close();
    handle = null;
    await fs.promises.rename(tmpPath, resolved);
  } catch (err) {
    if (handle) {
      await handle.close().catch(() => undefined);
    }
    await fs.promises.unlink(tmpPath).catch(() => undefined);
    throw err;
  }

  return { path: resolved, size: buffer.byteLength };
}

function sanitiseRecentList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.path !== 'string' || !item.path.trim()) continue;
    const resolved = path.resolve(item.path);
    if (!isAllowedExtension(resolved) || seen.has(resolved)) continue;
    seen.add(resolved);
    out.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
      path: resolved,
      name: path.basename(resolved),
      updatedAt:
        typeof item.updatedAt === 'string' && item.updatedAt.trim()
          ? item.updatedAt
          : new Date().toISOString(),
    });
    if (out.length >= MAX_RECENT_FILES) break;
  }
  return out;
}

function loadRecentFiles(storePath) {
  try {
    if (!fs.existsSync(storePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    return sanitiseRecentList(parsed);
  } catch {
    return [];
  }
}

async function saveRecentFiles(storePath, entries) {
  const safe = sanitiseRecentList(entries);
  const dir = path.dirname(path.resolve(storePath));
  await fs.promises.mkdir(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.recent.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`,
  );
  const handle = await fs.promises.open(tmpPath, 'wx', 0o600);
  try {
    await handle.writeFile(JSON.stringify(safe, null, 2), 'utf8');
    await handle.sync();
  } finally {
    await handle.close().catch(() => undefined);
  }
  await fs.promises.rename(tmpPath, storePath);
  return safe;
}

function upsertRecentEntry(entries, filePath) {
  const resolved = path.resolve(filePath);
  if (!isAllowedExtension(resolved)) return sanitiseRecentList(entries);
  const existing = sanitiseRecentList(entries).filter((item) => item.path !== resolved);
  const next = [
    {
      id: crypto.randomUUID(),
      path: resolved,
      name: path.basename(resolved),
      updatedAt: new Date().toISOString(),
    },
    ...existing,
  ];
  return next.slice(0, MAX_RECENT_FILES);
}

/**
 * Strips absolute OS paths before returning recent files to the renderer.
 */
function toPublicRecentFiles(entries) {
  return sanitiseRecentList(entries).map(({ id, name, updatedAt }) => ({
    id,
    name,
    updatedAt,
  }));
}

module.exports = {
  ALLOWED_EXTENSIONS,
  MAX_DESKTOP_FILE_BYTES,
  MAX_RECENT_FILES,
  getMimeType,
  isAllowedExtension,
  loadRecentFiles,
  resolveBundledAssetPath,
  sanitiseFilename,
  sanitiseFilters,
  sanitiseRecentList,
  saveRecentFiles,
  toPublicRecentFiles,
  upsertRecentEntry,
  writeFileAtomically,
};
