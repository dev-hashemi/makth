const TEXT_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.json', '.csv']);
const IGNORED_PREFIXES = ['__macosx/', '.obsidian/', '.git/', '.trash/', '.makth/'];
const IGNORED_BASENAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);

export interface ZipExtractionResult {
  files: File[];
  skippedMediaCount: number;
}

function getExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot).toLowerCase() : '';
}

export function isIgnoredImportPath(rawPath: string): boolean {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const lower = normalized.toLowerCase();
  if (!lower || lower.endsWith('/')) return true;
  if (IGNORED_PREFIXES.some((prefix) => lower.startsWith(prefix) || lower.includes(`/${prefix}`))) {
    return true;
  }
  const slash = lower.lastIndexOf('/');
  const base = slash >= 0 ? lower.slice(slash + 1) : lower;
  return IGNORED_BASENAMES.has(base) || base.startsWith('._');
}

export function isSupportedTextFilename(name: string): boolean {
  return TEXT_EXTENSIONS.has(getExtension(name));
}

function dosToMs(dosTime: number, dosDate: number): number {
  const year = ((dosDate >> 9) & 0x7f) + 1980;
  const month = ((dosDate >> 5) & 0x0f) - 1;
  const day = dosDate & 0x1f;
  const hour = (dosTime >> 11) & 0x1f;
  const minute = (dosTime >> 5) & 0x3f;
  const second = (dosTime & 0x1f) * 2;
  if (year < 2000 || year > 2100) return Date.now();
  const ts = Date.UTC(year, month, day, hour, minute, second);
  return Number.isNaN(ts) ? Date.now() : ts;
}

async function readBlobBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsArrayBuffer(blob);
  });
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser does not support DecompressionStream');
  }
  const ds = new DecompressionStream('deflate-raw');
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(compressed);
      controller.close();
    },
  }).pipeThrough(ds as unknown as TransformStream<Uint8Array, Uint8Array>);

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function findEocdOffset(view: DataView, length: number): number {
  const minOffset = Math.max(0, length - 65557);
  for (let i = length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

/**
 * Unpack text/markdown/json/csv entries from a ZIP archive directly in the browser,
 * skipping binary media payloads before decompression so large exports stay light.
 */
export async function extractTextFilesFromZip(zipFile: File): Promise<ZipExtractionResult> {
  const buffer = await readBlobBuffer(zipFile);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const eocdOffset = findEocdOffset(view, bytes.length);
  if (eocdOffset < 0) {
    throw new Error(`Invalid ZIP archive: ${zipFile.name}`);
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralSize = view.getUint32(eocdOffset + 12, true);
  const centralOffset = view.getUint32(eocdOffset + 16, true);
  if (centralOffset === 0xffffffff || centralSize === 0xffffffff) {
    throw new Error('ZIP64 archives larger than 4 GB are not supported directly in browser.');
  }

  const utf8Decoder = new TextDecoder('utf-8', { fatal: false });
  const files: File[] = [];
  let skippedMediaCount = 0;
  let ptr = centralOffset;
  const endPtr = Math.min(bytes.length, centralOffset + centralSize);

  for (let i = 0; i < totalEntries && ptr + 46 <= endPtr; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;

    const method = view.getUint16(ptr + 10, true);
    const dosTime = view.getUint16(ptr + 12, true);
    const dosDate = view.getUint16(ptr + 14, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
    const entryName = utf8Decoder.decode(nameBytes).replace(/\\/g, '/').replace(/^\/+/, '');
    ptr += 46 + nameLen + extraLen + commentLen;

    if (isIgnoredImportPath(entryName)) {
      continue;
    }

    if (!isSupportedTextFilename(entryName)) {
      skippedMediaCount += 1;
      continue;
    }

    if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      continue;
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) continue;

    const compressedSlice = bytes.subarray(dataStart, dataEnd);
    let plainBytes: Uint8Array;
    if (method === 0) {
      plainBytes = compressedSlice;
    } else if (method === 8) {
      plainBytes = await inflateRawBytes(compressedSlice);
    } else {
      continue;
    }

    const blobPart = new Uint8Array(plainBytes).buffer;
    files.push(
      new File([blobPart], entryName, {
        type: 'text/plain',
        lastModified: dosToMs(dosTime, dosDate),
      })
    );
  }

  return { files, skippedMediaCount };
}
