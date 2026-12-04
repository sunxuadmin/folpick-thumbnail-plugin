import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtemp, mkdir, cp, readFile, writeFile, rm, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { rolldown } from 'rolldown';
const root = fileURLToPath(new URL('.', import.meta.url));
const stage = await mkdtemp(path.join(tmpdir(), 'thumbnail-package-'));
try {
  await mkdir(path.join(stage, 'entry'));
  for (const f of ['README.md','LICENSE','serpent-plugin.json']) await cp(path.join(root,f), path.join(stage,f));
  for (const f of ['main','asset','cover-jpeg','cad','design','skp'])
    await cp(path.join(root,'src',f+'.cjs'),path.join(stage,'entry',f+'.cjs'));
  const bundle=await rolldown({input:path.join(root,'src/render.mjs'),platform:'node',external:[/^node:/,'fs','path','zlib','util','stream','events','buffer','assert']});
  try {await bundle.write({file:path.join(stage,'entry/render.cjs'),format:'cjs',codeSplitting:false});} finally {await bundle.close();}
  const notices=[];
  for (const name of ['openskp','earcut','fflate','flatbuffers','yauzl','pend']) {
    const dir=path.join(root,'node_modules',name);
    notices.push(name+' '+JSON.parse(await readFile(path.join(dir,'package.json'))).version+'\n'+await readFile(path.join(dir,'LICENSE'),'utf8'));
  }
  await writeFile(path.join(stage,'THIRD-PARTY-NOTICES.txt'),notices.join('\n\n'));
  const version=JSON.parse(await readFile(path.join(root,'serpent-plugin.json'))).version;
  const name='Folpick-Thumbnails-'+version+'.zip';
  execFileSync('/usr/bin/zip',['-q','-X','-r',name,'LICENSE','README.md','THIRD-PARTY-NOTICES.txt','serpent-plugin.json','entry'],{cwd:stage});
  await mkdir(path.join(root,'dist'),{recursive:true});
  await copyFile(path.join(stage,name),path.join(root,'dist',name));
} finally {await rm(stage,{recursive:true,force:true});}
