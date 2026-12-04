"use strict";
const path = require("node:path");
const fs = require("node:fs/promises");
const exec = require("node:util").promisify(
  require("node:child_process").execFile,
);

exports.coverJpeg = async function (data, dir) {
  const png =
    data.length >= 33 &&
    data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
    data.toString("ascii", 12, 16) === "IHDR";
  const bmp =
    data.length >= 54 &&
    data.toString("ascii", 0, 2) === "BM" &&
    data.readUInt32LE(14) >= 40;
  if (!png && !bmp) return null;
  const width = png ? data.readUInt32BE(16) : data.readInt32LE(18);
  const height = png ? data.readUInt32BE(20) : Math.abs(data.readInt32LE(22));
  if (width <= 0 || height <= 0 || width * height > 4194304) return null;
  const raw = path.join(dir, png ? "cover.png" : "cover.bmp");
  const out = path.join(dir, "thumb.jpg");
  await fs.writeFile(raw, data, { mode: 0o600 });
  await exec(
    "/usr/bin/sips",
    [
      "-s",
      "format",
      "jpeg",
      "-s",
      "formatOptions",
      "75",
      "-Z",
      "480",
      raw,
      "--out",
      out,
    ],
    { timeout: 4000 },
  );
  const image = await fs.readFile(out);
  if (image.length > 262144 || image.readUInt16BE(0) !== 0xffd8)
    throw Error("封面编码失败");
  return image;
};
