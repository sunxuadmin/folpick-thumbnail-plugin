"use strict";
const { readAsset, withTemp } = require("./asset.cjs");
const { coverJpeg } = require("./cover-jpeg.cjs");

const limit = 4 * 1024 * 1024;
const previewSentinel = Buffer.from("1f256d07d43628289d57ca3f9d44102b", "hex");

// DIB 缺少 BMP 的文件头。像素偏移包含调色板，仅处理已知的非压缩结构。
function bitmap(data) {
  if (
    data.length < 40 ||
    data.readUInt32LE(0) !== 40 ||
    data.readUInt16LE(12) !== 1 ||
    data.readUInt32LE(16) !== 0
  )
    return null;
  const depth = data.readUInt16LE(14);
  if (![1, 4, 8, 24, 32].includes(depth)) return null;
  const colors = data.readUInt32LE(32) || (depth <= 8 ? 2 ** depth : 0);
  const offset = 40 + colors * 4;
  const w = data.readInt32LE(4),
    h = Math.abs(data.readInt32LE(8));
  if (
    w <= 0 ||
    !h ||
    w * h > 4194304 ||
    offset + Math.ceil((w * depth) / 32) * 4 * h > data.length
  )
    return null;
  const header = Buffer.alloc(14);
  header.write("BM");
  header.writeUInt32LE(14 + data.length, 2);
  header.writeUInt32LE(14 + offset, 10);
  return Buffer.concat([header, data]);
}

function dwg(bytes) {
  if (bytes.length < 32 || !/^AC10\d{2}$/.test(bytes.toString("ascii", 0, 6)))
    return null;
  const start = bytes.readUInt32LE(13);
  if (
    start < 17 ||
    start + 21 > bytes.length ||
    !bytes.subarray(start, start + 16).equals(previewSentinel)
  )
    return null;
  const count = bytes[start + 20],
    directoryEnd = start + 21 + 9 * count;
  const sectionEnd = start + 20 + bytes.readUInt32LE(start + 16);
  if (!count || directoryEnd > sectionEnd || sectionEnd > bytes.length)
    return null;
  for (let p = start + 21; p < directoryEnd; p += 9) {
    const offset = bytes.readUInt32LE(p + 1),
      size = bytes.readUInt32LE(p + 5);
    if (
      !size ||
      size > limit ||
      offset < directoryEnd ||
      offset + size > sectionEnd
    )
      continue;
    const data = bytes.subarray(offset, offset + size);
    if (
      bytes[p] === 6 &&
      data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
    )
      return data;
    if (bytes[p] === 2) {
      const bmp = bitmap(data);
      if (bmp) return bmp;
    }
  }
  return null;
}

function dxf(bytes) {
  // 按组码、值逐对读取，只接受整图的 THUMBNAILIMAGE 段，不读取块和外部引用。
  const source = bytes.toString("latin1");
  const lines = /([^\r\n]*)(?:\r\n|\r|\n|$)/gy;
  let section = false,
    nextSection = false,
    image = null,
    used = 0;
  while (lines.lastIndex < source.length) {
    const group = lines.exec(source)[1].trim();
    if (lines.lastIndex >= source.length) break;
    const value = lines.exec(source)[1].trim();
    if (nextSection) {
      section = group === "2" && value === "THUMBNAILIMAGE";
      nextSection = false;
      continue;
    }
    if (group === "0") {
      if (section && value === "ENDSEC" && image && used === image.length)
        return bitmap(image) || image;
      section = false;
      nextSection = value === "SECTION";
      continue;
    }
    if (!section) continue;
    if (group === "90") {
      const size = Number(value);
      if (image || !Number.isSafeInteger(size) || size < 1 || size > limit)
        return null;
      image = Buffer.alloc(size);
    } else if (group === "310") {
      if (
        !image ||
        !/^(?:[a-f\d]{2}){1,128}$/i.test(value) ||
        used + value.length / 2 > image.length
      )
        return null;
      used += image.write(value, used, "hex");
    }
  }
  return null;
}

exports.createComputer = (serpent) => {
  async function compute(batch) {
    const results = [];
    for (const asset of batch) {
      const { bytes, revision } = await readAsset(
        serpent.assets,
        asset,
        16 * 1024 * 1024,
      );
      const data =
        asset.extension.replace(/^\./, "").toLowerCase() === "dwg"
          ? dwg(bytes)
          : dxf(bytes);
      if (!data) throw Error("未找到可用的图纸封面");
      const image = await withTemp((dir) => coverJpeg(data, dir));
      if (!image) throw Error("不支持的图纸封面编码");
      if (
        (await serpent.assets.readContent(asset.assetId, { maxBytes: 1 }))
          .revisionId !== revision
      )
        throw Error("读取期间图纸已改变");
      results.push({
        assetId: asset.assetId,
        media: {
          mimeType: "image/jpeg",
          bytesBase64: image.toString("base64"),
        },
      });
    }
    return results;
  }
  return compute;
};
