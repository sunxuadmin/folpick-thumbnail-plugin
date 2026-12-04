'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const { readAsset, withTemp } = require('./asset.cjs');

exports.createComputer = function (serpent) {
  const active = new Map();
  async function image(asset) {
    if (!asset.revisionId) throw Error('素材没有修订号');
    const key = createHash('sha256')
      .update(JSON.stringify([asset.assetId, asset.revisionId]))
      .digest('hex');
    const { path: folder } = await serpent.data.getDirectory({ scope: 'user' });
    const cached = path.join(folder, key + '.jpg');
    try {
      return await fs.readFile(cached);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    return withTemp(async (dir) => {
      const { bytes } = await readAsset(serpent.assets, asset, 64 * 1024 * 1024);
      const source = path.join(dir, 'model.skp'),
        raw = path.join(dir, 'cover'),
        out = path.join(dir, 'cover.jpg');
      await fs.writeFile(source, bytes, { mode: 0o600 });
      await exec(
        process.execPath,
        ['--max-old-space-size=384', path.join(__dirname, 'render.cjs'), source, raw],
        {
          env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
          timeout: 18000,
          killSignal: 'SIGKILL',
          maxBuffer: 65536,
        },
      );
      await exec(
        '/usr/bin/sips',
        ['-s', 'format', 'jpeg', '-s', 'formatOptions', '75', '-Z', '480', raw, '--out', out],
        { timeout: 4000 },
      );
      const data = await fs.readFile(out);
      if (!data.length || data.length > 256 * 1024 || data.readUInt16BE(0) !== 0xffd8)
        throw Error('封面超过宿主限制或解码失败');
      const check = await serpent.assets.readContent(asset.assetId, { maxBytes: 1 });
      if (check.revisionId !== asset.revisionId) throw Error('模型已改变');
      const tmp = cached + '.' + require('node:crypto').randomUUID() + '.tmp';
      try {
        await fs.writeFile(tmp, data, { mode: 0o600, flag: 'wx' });
        await fs.rename(tmp, cached);
      } finally {
        await fs.rm(tmp, { force: true });
      }
      return data;
    });
  }
  async function compute(batch) {
    const result = [];
    for (const asset of batch) {
      const key = asset.assetId + '/' + asset.revisionId;
      if (!active.has(key))
        active.set(
          key,
          image(asset)
            .catch((error) => {
              serpent.console.log('SKP 封面失败', String(error.message).slice(0, 500));
              throw error;
            })
            .finally(() => active.delete(key)),
        );
      const bytes = await active.get(key);
      result.push({
        assetId: asset.assetId,
        media: { mimeType: 'image/jpeg', bytesBase64: bytes.toString('base64') },
      });
    }
    return result;
  }
  return compute;
};
