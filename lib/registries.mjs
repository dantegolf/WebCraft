import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { kit, config, safe, readJSON, writeJSON, invariant, paths } from './common.mjs';
const catalog=()=>readJSON(resolve(kit,'templates/registries.catalog.json'));
export function listRegistries(root){const c=config(root);console.log(JSON.stringify(catalog().sources.map(s=>({...s,enabled:s.kind==='builtin'||c.registries.some(r=>r.name===s.name)})),null,2));return 0;}
export function enableRegistry(root,o){
  invariant(o.approve&&typeof o.license==='string'&&o.license.trim(),'Review usage terms and pass --license and --approve');
  const source=catalog().sources.find(s=>s.id===o.name);invariant(source?.kind==='registry','Choose a supported registry from registry list; manual sources are not auto-enabled');
  const nativePath=safe(root,'components.json');invariant(existsSync(nativePath),'Initialize shadcn in the target application first; no automatic preset replacement.');
  const native=readJSON(nativePath),c=config(root);let url=source.url;
  if(source.baseURL){const style=String(native.style??'');if(style.startsWith('base-'))url=source.baseURL;else if(style.startsWith('radix-')||['default','new-york','new-york-v4'].includes(style))url=source.radixURL;else throw Error(`Unclear/incompatible primitive base for ${source.id}: ${style}`);}
  invariant(url,'Registry URL missing');const registries=native.registries??{};invariant(registries&&typeof registries==='object'&&!Array.isArray(registries),'Invalid shadcn registry config');
  const old=registries[source.name];invariant(old===undefined||(typeof old==='string'?old:old?.url)===url,`Existing ${source.name} URL differs; do not overwrite`);
  invariant(Array.isArray(c.registries),'Invalid WebCraft registry config');const prev=c.registries.find(r=>r.name===source.name);invariant(!prev||(prev.url===url&&prev.license===o.license),`Existing ${source.name} approval differs; review manually`);
  if(old===undefined){native.registries={...registries,[source.name]:url};writeJSON(nativePath,native);}
  if(!prev){c.registries.push({name:source.name,url,license:o.license,docs:source.docs});writeJSON(safe(root,paths.config),c);}
  console.log(`Enabled ${source.name}; license and access remain item-specific. Restart Codex if needed.`);return 0;
}
