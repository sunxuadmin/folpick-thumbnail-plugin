"use strict";
const path = require("node:path");
const fs = require("node:fs/promises");
const exec = require("node:util").promisify(
  require("node:child_process").execFile,
);
const { readAsset, withTemp } = require("./asset.cjs");

const { coverJpeg } = require("./cover-jpeg.cjs");

const names = {
  cdr: [
    "previews/thumbnail.png",
    "metadata/thumbnails/thumbnail.bmp",
    "previews/page1.png",
  ],
  kra: ["preview.png"],
  ora: ["Thumbnails/thumbnail.png"],
};
const coverLimit = 4 * 1024 * 1024;

async function extract(asset, api) {
  const ext = asset.extension.replace(/^\./, "").toLowerCase();
  const candidates = names[ext];
  if (!candidates) throw Error("不支持的设计格式");
  const { bytes, revision } = await readAsset(api, asset, 16 * 1024 * 1024);
  if (bytes.readUInt32LE(0) !== 0x04034b50)
    throw Error("本版仅支持含内嵌封面的 ZIP 设计文件");
  return withTemp(async (dir) => {
    const archive = path.join(dir, "source.zip");
    await fs.writeFile(archive, bytes, { mode: 0o600 });
    for (const name of candidates) {
      let data;
      try {
        ({ stdout: data } = await exec(
          "/usr/bin/unzip",
          ["-pC", archive, name],
          {
            encoding: "buffer",
            maxBuffer: coverLimit,
            timeout: 4000,
          },
        ));
      } catch (error) {
        if (error.code === 11) continue; // 归档没有指定的封面。
        throw error;
      }
      const image = await coverJpeg(data, dir);
      if (!image) continue;
      if (
        (await api.readContent(asset.assetId, { maxBytes: 1 })).revisionId !==
        revision
      )
        throw Error("素材已改变");
      return image;
    }
    throw Error("没有可用的内嵌封面");
  });
}

exports.createComputer = (serpent) => {
  async function compute(batch) {
    const results = [];
    for (const asset of batch) {
      const bytes = await extract(asset, serpent.assets).catch(error => {
        serpent.console.log("设计封面失败", String(error.message).slice(0, 300));
        throw error;
      });
      results.push({
        assetId: asset.assetId,
        media: {
          mimeType: "image/jpeg",
          bytesBase64: bytes.toString("base64"),
        },
      });
    }
    return results;
  }
  return compute;
};
