import { describe, it, expect } from 'vitest';
import { extractTextFilesFromZip } from '../zipReader';

async function deflateRawBrowser(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    },
  }).pipeThrough(cs as unknown as TransformStream<Uint8Array, Uint8Array>);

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

async function buildZipBuffer(
  entries: { name: string; content: Uint8Array; compressed?: boolean }[],
): Promise<ArrayBuffer> {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = entry.compressed ? await deflateRawBrowser(entry.content) : entry.content;
    const method = entry.compressed ? 8 : 0;

    const local = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, method, true);
    localView.setUint16(12, 0x5421, true);
    localView.setUint32(18, dataBytes.length, true);
    localView.setUint32(22, entry.content.length, true);
    localView.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    localParts.push(local, dataBytes);

    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, method, true);
    centralView.setUint16(14, 0x5421, true);
    centralView.setUint32(20, dataBytes.length, true);
    centralView.setUint32(24, entry.content.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, offset, true);

  const totalSize = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    result.set(part, pos);
    pos += part.length;
  }
  return result.buffer;
}

describe('zipReader', () => {
  it('extracts stored and deflated text files while skipping binary media and system clutter', async () => {
    const encoder = new TextEncoder();
    const zipBuffer = await buildZipBuffer([
      { name: 'Export/Note 1.md', content: encoder.encode('# Hello\n\nStored text'), compressed: false },
      { name: 'Takeout/Keep/Note 2.json', content: encoder.encode('{"title":"Deflated"}'), compressed: true },
      { name: 'Export/photo.png', content: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), compressed: false },
      { name: '__MACOSX/._Note 1.md', content: encoder.encode('junk'), compressed: false },
      { name: '.obsidian/app.json', content: encoder.encode('{}'), compressed: false },
    ]);

    const zipFile = new File([zipBuffer], 'archive.zip', { type: 'application/zip' });
    const result = await extractTextFilesFromZip(zipFile);

    expect(result.skippedMediaCount).toBe(1);
    expect(result.files.map((f) => f.name)).toEqual([
      'Export/Note 1.md',
      'Takeout/Keep/Note 2.json',
    ]);
    expect(await result.files[0].text()).toBe('# Hello\n\nStored text');
    expect(await result.files[1].text()).toBe('{"title":"Deflated"}');
  });
});
