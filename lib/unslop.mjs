import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, delimiter, resolve } from 'node:path';
import { safe, paths, invariant, run } from './common.mjs';

export function bundledFFmpeg(root){
  const manifest=safe(root,`${paths.tools}/package.json`);
  try{
    const binary=createRequire(manifest)(resolve(dirname(manifest),'node_modules/ffmpeg-static'));
    return typeof binary==='string'&&existsSync(binary)?binary:null;
  }catch{return null;}
}

// Upstream scripts resolve Playwright with createRequire(process.cwd()/package.json).
// NODE_PATH exposes the isolated toolbox without injecting a second version into the app.
export function unslop(root,sub,o){
  invariant(['snapshot','story'].includes(sub),'Choose unslop snapshot or story');
  const script=safe(root,`.agents/skills/unslop/scripts/${sub}.mjs`);invariant(existsSync(script),'Unslop skill is not installed');
  const out=safe(root,o.out);invariant(!existsSync(out),'Output already exists; choose a fresh path');
  const modules=safe(root,`${paths.tools}/node_modules`);
  invariant(existsSync(modules),'Install the WebCraft toolbox first');
  const env={NODE_PATH:[modules,process.env.NODE_PATH].filter(Boolean).join(delimiter)};
  if(sub==='story'){
    const input=safe(root,o.input);invariant(existsSync(input),'Story HTML is missing');
    invariant(o.out.endsWith('.mp4'),'Story output must be .mp4');
    const ffmpeg=bundledFFmpeg(root);
    if(ffmpeg)env.PATH=[dirname(ffmpeg),process.env.PATH??''].join(delimiter);
    return run(process.execPath,[script,input,out],{cwd:root,env}).code;
  }
  invariant(typeof o.input==='string'&&o.input.length,'--input URL or relative local HTML required');
  let input;if(/^https?:\/\//i.test(o.input)){const u=new URL(o.input);invariant(!u.username&&!u.password,'No embedded credentials in source URL');input=u.href;}else{input=safe(root,o.input);invariant(existsSync(input),'Local HTML missing');}
  invariant(o.out.endsWith('.html'),'Snapshot output must be .html');
  const png=o.out.replace(/\.html$/,'.live.png');invariant(!existsSync(safe(root,png)),'Snapshot image already exists');
  return run(process.execPath,[script,input,out],{cwd:root,env}).code;
}
