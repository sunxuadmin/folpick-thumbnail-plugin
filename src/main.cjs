'use strict';
exports.setup = async (serpent) => {
  const design = require('./design.cjs').createComputer(serpent);
  const cad = require('./cad.cjs').createComputer(serpent);
  const skp = require('./skp.cjs').createComputer(serpent);
  const handlers = new Map(Object.entries({cdr:design, kra:design, ora:design, dwg:cad, dxf:cad, skp}));
  async function compute(batch) {
    const results = [];
    for (const asset of batch) {
      const handler = handlers.get(asset.extension.replace(/^\./, '').toLowerCase());
      if (!handler) throw Error('不支持的格式');
      results.push(...await handler([asset]));
    }
    return results;
  }
  for (const kind of ['thumbnail','preview'])
    serpent.providers.register(kind,{id:'design-thumbnails-'+kind,compute});
};
