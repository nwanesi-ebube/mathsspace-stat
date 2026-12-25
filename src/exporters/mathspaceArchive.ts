import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { StoredPdfAsset } from '../engines/pdf/types.ts';
import { migrateProjectRecord } from '../storage/projectModel.ts';
import { PROJECT_SCHEMA_VERSION, type ProjectRecord, type StoredImageAsset } from '../types/index.ts';

export const MATHSPACE_EXTENSION = '.mathspace';
export const MATHSPACE_MIME = 'application/vnd.mathspace+zip';
export const MATHSPACE_FORMAT_ID = 'mathspace';
export const MATHSPACE_FORMAT_VERSION = 1;

export const MAX_ARCHIVE_COMPRESSED_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_ARCHIVE_UNCOMPRESSED_BYTES = 200 * 1024 * 1024; // 200 MB
export const MAX_ARCHIVE_ENTRIES = 500;

export interface MathspaceManifest {
  format: typeof MATHSPACE_FORMAT_ID;
  formatVersion: number;
  schemaVersion: number;
  appName: string;
  exportedAt: string;
  projectId: string;
  projectTitle: string;
  assetCounts: {
    images: number;
    pdfs: number;
  };
}

export interface PackedArchiveResult {
  bytes: Uint8Array;
  manifest: MathspaceManifest;
}

export interface UnpackedArchiveResult {
  manifest: MathspaceManifest;
  project: ProjectRecord;
  images: StoredImageAsset[];
  pdfs: StoredPdfAsset[];
  migratedFromVersion: number;
}

/**
 * Strictly rejects unsafe ZIP member paths (path traversal, absolute paths,
 * Windows drive prefixes, backslashes, null bytes, or control characters).
 */
export function isSafeArchivePath(entryPath: string): boolean {
  if (!entryPath || typeof entryPath !== 'string') return false;
  if (entryPath.length > 240) return false;
  if (entryPath.includes('\0') || entryPath.includes('\\')) return false;
  if (/[\x00-\x1f]/.test(entryPath)) return false;
  if (entryPath.startsWith('/') || /^[a-zA-Z]:/.test(entryPath)) return false;
  const segments = entryPath.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') return false;
  }
  return true;
}

function sanitiseAssetFileKey(rawId: string): string {
  const safe = rawId.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  return safe || 'asset';
}

/**
 * Pure archive packer: bundles manifest.json, project.json, and binary/image
 * assets into a deterministic .mathspace ZIP archive via fflate.
 */
export function packMathspaceArchive(input: {
  project: ProjectRecord;
  images: StoredImageAsset[];
  pdfs: StoredPdfAsset[];
  appName: string;
  exportedAt?: string;
}): PackedArchiveResult {
  const exportedAt = input.exportedAt ?? new Date().toISOString();
  const projectImages = input.images.filter((img) => img.projectId === input.project.id);
  const projectPdfs = input.pdfs.filter((pdf) => pdf.projectId === input.project.id);

  const manifest: MathspaceManifest = {
    format: MATHSPACE_FORMAT_ID,
    formatVersion: MATHSPACE_FORMAT_VERSION,
    schemaVersion: Math.max(input.project.schemaVersion, PROJECT_SCHEMA_VERSION),
    appName: input.appName,
    exportedAt,
    projectId: input.project.id,
    projectTitle: input.project.title,
    assetCounts: {
      images: projectImages.length,
      pdfs: projectPdfs.length,
    },
  };

  const files: Record<string, Uint8Array> = {
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
    'project.json': strToU8(JSON.stringify(input.project, null, 2)),
  };

  for (const img of projectImages) {
    const key = sanitiseAssetFileKey(img.id);
    files[`assets/images/${key}.json`] = strToU8(JSON.stringify(img));
  }

  for (const pdf of projectPdfs) {
    const key = sanitiseAssetFileKey(pdf.id);
    const meta = {
      id: pdf.id,
      projectId: pdf.projectId,
      name: pdf.name,
      mimeType: pdf.mimeType,
      size: pdf.size,
      addedAt: pdf.addedAt,
    };
    files[`assets/pdfs/${key}.meta.json`] = strToU8(JSON.stringify(meta));
    files[`assets/pdfs/${key}.pdf`] = new Uint8Array(pdf.data);
  }

  const bytes = zipSync(files, { level: 6 });
  return { bytes, manifest };
}

/**
 * Pure archive validator and unpacker. Rejects corrupted archives, unsafe
 * paths, oversized payloads, invalid manifests, or broken project JSON without
 * throwing unhandled exceptions or mutating any existing project.
 */
export function unpackMathspaceArchive(
  zipBytes: Uint8Array,
  options?: { maxCompressedBytes?: number; maxUncompressedBytes?: number },
): UnpackedArchiveResult {
  const maxCompressed = options?.maxCompressedBytes ?? MAX_ARCHIVE_COMPRESSED_BYTES;
  const maxUncompressed = options?.maxUncompressedBytes ?? MAX_ARCHIVE_UNCOMPRESSED_BYTES;

  if (!(zipBytes instanceof Uint8Array) || zipBytes.byteLength === 0) {
    throw new Error('The selected file is empty.');
  }
  if (zipBytes.byteLength > maxCompressed) {
    throw new Error(
      `This file is too large (${Math.round(zipBytes.byteLength / (1024 * 1024))} MB). Maximum allowed is ${Math.round(maxCompressed / (1024 * 1024))} MB.`,
    );
  }

  let totalBytes = 0;
  let entryCount = 0;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zipBytes, {
      filter(file) {
        entryCount += 1;
        if (entryCount > MAX_ARCHIVE_ENTRIES) {
          throw new Error('Archive contains too many files and was rejected for safety.');
        }
        if (!isSafeArchivePath(file.name)) {
          throw new Error(`Archive contains an unsafe file path: "${file.name}".`);
        }
        totalBytes += file.originalSize || 0;
        if (totalBytes > maxUncompressed) {
          throw new Error('Archive expands beyond the safe size limit.');
        }
        return true;
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Archive ')) {
      throw err;
    }
    throw new Error('This file is not a valid .mathspace archive or appears damaged.');
  }

  // Re-verify actual decoded byte lengths and paths.
  let verifiedBytes = 0;
  for (const [name, data] of Object.entries(entries)) {
    if (!isSafeArchivePath(name)) {
      throw new Error(`Archive contains an unsafe file path: "${name}".`);
    }
    verifiedBytes += data.byteLength;
    if (verifiedBytes > maxUncompressed) {
      throw new Error('Archive expands beyond the safe size limit.');
    }
  }

  const manifestRaw = entries['manifest.json'];
  if (!manifestRaw) {
    throw new Error('Missing manifest.json inside this .mathspace file.');
  }
  const projectRaw = entries['project.json'];
  if (!projectRaw) {
    throw new Error('Missing project.json inside this .mathspace file.');
  }

  let manifestParsed: unknown;
  try {
    manifestParsed = JSON.parse(strFromU8(manifestRaw));
  } catch {
    throw new Error('manifest.json could not be parsed as valid JSON.');
  }
  if (!manifestParsed || typeof manifestParsed !== 'object') {
    throw new Error('manifest.json is invalid.');
  }
  const m = manifestParsed as Record<string, unknown>;
  if (m.format !== MATHSPACE_FORMAT_ID) {
    throw new Error('This archive is not a MathSpace project file.');
  }
  if (typeof m.schemaVersion !== 'number' || !Number.isFinite(m.schemaVersion)) {
    throw new Error('manifest.json is missing a valid schemaVersion.');
  }

  let projectParsed: unknown;
  try {
    projectParsed = JSON.parse(strFromU8(projectRaw));
  } catch {
    throw new Error('project.json could not be parsed as valid JSON.');
  }
  if (!projectParsed || typeof projectParsed !== 'object') {
    throw new Error('project.json is invalid.');
  }

  const rawSchema =
    typeof (projectParsed as Record<string, unknown>).schemaVersion === 'number'
      ? ((projectParsed as Record<string, unknown>).schemaVersion as number)
      : m.schemaVersion;

  const project = migrateProjectRecord(projectParsed);

  const images: StoredImageAsset[] = [];
  const pdfMetas = new Map<string, Omit<StoredPdfAsset, 'data'>>();
  const pdfBinaries = new Map<string, Uint8Array>();

  for (const [entryPath, data] of Object.entries(entries)) {
    if (entryPath.startsWith('assets/images/') && entryPath.endsWith('.json')) {
      try {
        const parsed = JSON.parse(strFromU8(data)) as StoredImageAsset;
        if (parsed && typeof parsed.id === 'string' && typeof parsed.dataUrl === 'string') {
          images.push({
            ...parsed,
            projectId: parsed.projectId || project.id,
          });
        }
      } catch {
        throw new Error(`Image asset "${entryPath}" could not be read.`);
      }
    } else if (entryPath.startsWith('assets/pdfs/') && entryPath.endsWith('.meta.json')) {
      const key = entryPath.slice('assets/pdfs/'.length, -'.meta.json'.length);
      try {
        const parsed = JSON.parse(strFromU8(data)) as Omit<StoredPdfAsset, 'data'>;
        if (parsed && typeof parsed.id === 'string') {
          pdfMetas.set(key, {
            ...parsed,
            projectId: parsed.projectId || project.id,
          });
        }
      } catch {
        throw new Error(`PDF metadata "${entryPath}" could not be read.`);
      }
    } else if (entryPath.startsWith('assets/pdfs/') && entryPath.endsWith('.pdf')) {
      const key = entryPath.slice('assets/pdfs/'.length, -'.pdf'.length);
      pdfBinaries.set(key, data);
    } else if (entryPath !== 'manifest.json' && entryPath !== 'project.json') {
      throw new Error(`Unexpected file inside archive: "${entryPath}".`);
    }
  }

  const pdfs: StoredPdfAsset[] = [];
  for (const [key, meta] of pdfMetas.entries()) {
    const bin = pdfBinaries.get(key);
    if (!bin) {
      throw new Error(`PDF binary missing for "${meta.name}".`);
    }
    const copy = new ArrayBuffer(bin.byteLength);
    new Uint8Array(copy).set(bin);
    pdfs.push({
      ...meta,
      size: bin.byteLength,
      data: copy,
    });
  }

  const manifest: MathspaceManifest = {
    format: MATHSPACE_FORMAT_ID,
    formatVersion: typeof m.formatVersion === 'number' ? m.formatVersion : MATHSPACE_FORMAT_VERSION,
    schemaVersion: m.schemaVersion,
    appName: typeof m.appName === 'string' ? m.appName : 'MathSpace Studio',
    exportedAt: typeof m.exportedAt === 'string' ? m.exportedAt : new Date().toISOString(),
    projectId: project.id,
    projectTitle: project.title,
    assetCounts: {
      images: images.length,
      pdfs: pdfs.length,
    },
  };

  return {
    manifest,
    project,
    images,
    pdfs,
    migratedFromVersion: rawSchema,
  };
}

/**
 * Creates an independent copy of an unpacked archive with fresh project and
 * asset IDs so importing never overwrites an existing project in IndexedDB.
 */
export function rekeyUnpackedArchive(
  unpacked: UnpackedArchiveResult,
  newProjectId: string,
  newTitle?: string,
  nowIso = new Date().toISOString(),
): UnpackedArchiveResult {
  const imageIdMap = new Map<string, string>();
  const images = unpacked.images.map((img, idx) => {
    const nextId = `img-${newProjectId}-${idx}-${Date.now().toString(36)}`;
    imageIdMap.set(img.id, nextId);
    return {
      ...img,
      id: nextId,
      projectId: newProjectId,
    };
  });

  const pdfIdMap = new Map<string, string>();
  const pdfs = unpacked.pdfs.map((pdf, idx) => {
    const nextId = `pdf-${newProjectId}-${idx}-${Date.now().toString(36)}`;
    pdfIdMap.set(pdf.id, nextId);
    return {
      ...pdf,
      id: nextId,
      projectId: newProjectId,
    };
  });

  const remapObjects = (pages: ProjectRecord['canvasPages']) =>
    pages.map((page) => ({
      ...page,
      objects: page.objects.map((obj) =>
        obj.kind === 'image' && imageIdMap.has(obj.imageId)
          ? { ...obj, imageId: imageIdMap.get(obj.imageId) ?? obj.imageId }
          : obj,
      ),
    }));

  const referenceFiles = unpacked.project.referenceFiles.map((ref) => ({
    ...ref,
    id: pdfIdMap.get(ref.id) ?? ref.id,
  }));

  const activeReferenceFileId = unpacked.project.activeReferenceFileId
    ? (pdfIdMap.get(unpacked.project.activeReferenceFileId) ?? unpacked.project.activeReferenceFileId)
    : null;

  const project: ProjectRecord = {
    ...unpacked.project,
    id: newProjectId,
    title: newTitle ?? unpacked.project.title,
    updatedAt: nowIso,
    lastOpenedAt: nowIso,
    deletedAt: null,
    canvasPages: remapObjects(unpacked.project.canvasPages),
    graphPages: unpacked.project.graphPages ? remapObjects(unpacked.project.graphPages) : undefined,
    referenceFiles,
    activeReferenceFileId,
  };

  return {
    ...unpacked,
    project,
    images,
    pdfs,
  };
}
