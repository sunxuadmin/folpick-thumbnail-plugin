import { Readable } from 'node:stream';
import { open } from 'node:fs/promises';
import { crc32 } from 'node:zlib';
import * as yauzl from 'yauzl';

const maxCoverBytes = 16 * 1024 * 1024;
const signature = Buffer.from([137,80,78,71,13,10,26,10]);

/** Read only SketchUp's named preview or its legacy CDib class record. */
export async function readSketchUpCover(file: string): Promise<Buffer | null> {
  const handle = await open(file, 'r');
  try {
    const size = (await handle.stat()).size;
    const head = Buffer.alloc(Math.min(size, 64 * 1024));
    const {bytesRead} = await handle.read(head,0,head.length,0);
    if (bytesRead !== head.length || bytesRead < 32 || head.readUInt32LE(0) !== 0x0efffeff ||
        head.toString('utf16le',4,32) !== 'SketchUp Model') throw new Error('Invalid SketchUp header');
    const start = head.subarray(32,512).indexOf(Buffer.from([80,75,3,4]));
    if (start < 0) {
      const marker = Buffer.from([4,0,67,68,105,98]);
      for (let i = head.indexOf(marker); i >= 0; i = head.indexOf(marker,i+1)) {
        if (i < 4 || head.readUInt16LE(i-4) !== 65535 || i+14 > head.length) continue;
        const length = head.readUInt32LE(i+10), offset = i+14;
        if (length < 8 || length > maxCoverBytes || offset+length > size) continue;
        const png = Buffer.alloc(length);
        if ((await handle.read(png,0,length,offset)).bytesRead === length && png.subarray(0,8).equals(signature)) return png;
      }
      return null;
    }
    const base = start + 32;
    class ZipRange extends yauzl.RandomAccessReader {
      override _readStreamForRange(start: number, end: number) {
        return Readable.from((async function* () {
          for (let at = start; at < end;) {
            const bytes = Buffer.alloc(Math.min(65536,end-at));
            const read = await handle.read(bytes,0,bytes.length,base+at);
            if (!read.bytesRead) throw new Error('Truncated SketchUp archive');
            at += read.bytesRead;
            yield bytes.subarray(0,read.bytesRead);
          }
        })());
      }
    }
    const zip = await yauzl.fromRandomAccessReaderPromise(new ZipRange(),size-base,{autoClose:false,lazyEntries:true});
    try {
      let chosen: yauzl.Entry | undefined;
      for await (const entry of zip.eachEntry()) {
        if (entry.fileName === 'meta/model_thumbnail.png') { chosen = entry; break; }
        if (entry.fileName === 'meta/preview_thumbnail.png') chosen = entry;
      }
      if (!chosen) return null;
      if (chosen.uncompressedSize > maxCoverBytes || chosen.isEncrypted()) throw new Error('Unsupported SKP cover');
      const chunks: Buffer[] = [];
      let length = 0;
      const stream = await zip.openReadStreamPromise(chosen);
      for await (const bytes of stream) {
        length += bytes.length;
        if (length > maxCoverBytes) throw new Error('Oversized SKP cover');
        chunks.push(bytes);
      }
      const png = Buffer.concat(chunks);
      if (length !== chosen.uncompressedSize || crc32(png) !== chosen.crc32 || !png.subarray(0,8).equals(signature)) throw new Error('Invalid SKP cover');
      return png;
    } finally { zip.close(); }
  } finally { await handle.close(); }
}
