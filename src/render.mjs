import { readFile, writeFile } from 'node:fs/promises';
import { SkpFile } from 'openskp';
import { readSketchUpCover } from './sketchup-cover.ts';

function render(scene) {
  const width = 320,
    height = 256;
  const depth = new Float64Array(width * height).fill(-Infinity);
  // 生成自上而下的 24 位 BMP，交给 macOS sips 与内嵌图共用 JPEG 转换路径。
  const headerSize = 54;
  const stride = Math.ceil(width * 3 / 4) * 4;
  const bitmap = Buffer.alloc(headerSize + stride * height);
  bitmap.write('BM');
  bitmap.writeUInt32LE(bitmap.length, 2);
  bitmap.writeUInt32LE(headerSize, 10);
  bitmap.writeUInt32LE(40, 14);
  bitmap.writeInt32LE(width, 18);
  bitmap.writeInt32LE(-height, 22);
  bitmap.writeUInt16LE(1, 26);
  bitmap.writeUInt16LE(24, 28);
  bitmap.fill(248, headerSize);
  const meshes = scene.glbPrimitives.filter((m) => m.indices.length && !m.unpaintedBack);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    triangles = 0;
  const projected = meshes.map((m) => {
    triangles += m.indices.length / 3;
    if (triangles > 500000) throw Error('模型三角面超过封面生成上限');
    const pts = new Float64Array(m.positions.length);
    for (let i = 0; i < pts.length; i += 3) {
      const [x, y, z] = m.positions.subarray(i, i + 3);
      const u = (x - z) * 0.7071,
        v = (x + z) * 0.4082 - y * 0.8165;
      pts[i] = u;
      pts[i + 1] = v;
      pts[i + 2] = (x + y + z) * 0.57735;
      minX = Math.min(minX, u);
      maxX = Math.max(maxX, u);
      minY = Math.min(minY, v);
      maxY = Math.max(maxY, v);
    }
    return pts;
  });
  const scale = Math.min(
    (width - 24) / Math.max(1e-9, maxX - minX),
    (height - 24) / Math.max(1e-9, maxY - minY),
  );
  const ox = (width - (maxX - minX) * scale) / 2,
    oy = (height - (maxY - minY) * scale) / 2;
  let pixels = 0;
  for (const [index, m] of meshes.entries()) {
    const p = projected[index],
      color = scene.gltfMaterials[m.materialIndex]?.pbrMetallicRoughness?.baseColorFactor ?? [
        0.6, 0.69, 0.76,
      ];
    for (let i = 0; i < p.length; i += 3) {
      p[i] = (p[i] - minX) * scale + ox;
      p[i + 1] = (p[i + 1] - minY) * scale + oy;
    }
    for (let i = 0; i < m.indices.length; i += 3) {
      const a = m.indices[i] * 3,
        b = m.indices[i + 1] * 3,
        c = m.indices[i + 2] * 3;
      const ax = p[a],
        ay = p[a + 1],
        bx = p[b],
        by = p[b + 1],
        cx = p[c],
        cy = p[c + 1];
      const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(area) < 1e-8) continue;
      const shade =
        0.58 +
        0.42 *
          Math.abs(
            (m.normals[a] || 0) * 0.26 +
              (m.normals[a + 1] || 0) * 0.9 +
              (m.normals[a + 2] || 0) * 0.34,
          );
      const rgb = color
        .slice(0, 3)
        .map((v) => Math.min(255, Math.round(240 * Math.sqrt(Math.max(0, v)) * shade)));
      for (
        let y = Math.max(0, Math.floor(Math.min(ay, by, cy)));
        y <= Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));
        y++
      )
        for (
          let x = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
          x <= Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
          x++
        ) {
          const u = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / area;
          const v = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / area,
            w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const d = u * p[a + 2] + v * p[b + 2] + w * p[c + 2],
            k = y * width + x;
          if (d <= depth[k]) continue;
          depth[k] = d;
          const offset = headerSize + y * stride + x * 3;
          bitmap[offset] = rgb[2];
          bitmap[offset + 1] = rgb[1];
          bitmap[offset + 2] = rgb[0];
          pixels++;
        }
    }
  }
  if (!pixels) throw Error('没有可绘制的模型表面');
  return bitmap;
}

async function main() {
  const [file, out] = process.argv.slice(2);
  const embedded = await readSketchUpCover(file);
  if (embedded) {
    await writeFile(out, embedded);
    return;
  }
  const bytes = await readFile(file);
  const model = SkpFile.fromBuffer(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  );
  await writeFile(out, render(model.buildScene()));
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
