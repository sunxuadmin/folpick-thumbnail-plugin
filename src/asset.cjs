'use strict';
const { mkdtemp, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

async function readAsset(assets, asset, limit) {
  // Serpent 0.3.9 接受 offsetBytes，但网关不会将它传递给读取器。
  const head = await assets.readContent(asset.assetId, { maxBytes: 1 });
  const size = head.byteSize;
  if (!Number.isSafeInteger(size) || size <= 0 || size > limit)
    throw Error('文件为空或超过处理上限');
  if (!head.revisionId || (asset.revisionId && head.revisionId !== asset.revisionId))
    throw Error('素材修订已改变，请重试');
  const content = await assets.readContent(asset.assetId, { maxBytes: size });
  if (content.byteSize !== size || content.revisionId !== head.revisionId)
    throw Error('读取过程中素材修订已改变');
  const bytes = Buffer.from(content.dataBase64, 'base64');
  if (content.truncated || bytes.length !== size) throw Error('宿主未返回完整素材');
  return { bytes, revision: content.revisionId };
}

async function withTemp(work) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'folpick-plugin-'));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
module.exports = { readAsset, withTemp };
