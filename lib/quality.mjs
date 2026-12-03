import { existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { kit, config, safe, readJSON, writeJSON, invariant, idOK, run, toolBin, paths, version, pins } from './common.mjs';
import { audit } from './components.mjs';
import { architectureBin } from './setup.mjs';
export function validateVisual(v){
  invariant(v&&typeof v.baseURL==='string','Missing visual configuration');const u=new URL(v.baseURL);invariant(['http:','https:'].includes(u.protocol)&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)&&!u.username&&!u.password,'Visual tests only run against a local test server');
  invariant(Array.isArray(v.viewports)&&v.viewports.length>=2&&v.viewports.some(x=>x.width<=480)&&v.viewports.some(x=>x.width>=1024),'Configure at least one mobile and one desktop viewport');
  const names=new Set();for(const x of v.viewports){invariant(idOK(x.name)&&!names.has(x.name)&&Number.isInteger(x.width)&&Number.isInteger(x.height)&&x.width>=240&&x.width<=3840&&x.height>=240&&x.height<=3840,'Invalid or duplicate viewport');names.add(x.name);}
  invariant(Array.isArray(v.routes)&&v.routes.length,'Configure representative local routes');const ids=new Set();
  for(const r of v.routes){invariant(idOK(r.id)&&!ids.has(r.id)&&typeof r.path==='string'&&r.path.startsWith('/')&&!r.path.startsWith('//')&&new URL(r.path,u).origin===u.origin,'Invalid local route or duplicate route ID');ids.add(r.id);invariant(Array.isArray(r.steps??[])&&Array.isArray(r.assertVisible??[])&&Array.isArray(r.mask??[]),'Invalid route steps');for(const step of r.steps??[]){invariant(['click','fill','press','hover','visible','text'].includes(step.action)&&typeof step.selector==='string'&&step.selector.trim(),'Unsupported visual test step');if(['fill','press','text'].includes(step.action))invariant(typeof step.value==='string','Step value required');}}
  invariant(v.routes.some(r=>r.snapshot!==false),'At least one visual snapshot required');invariant(Number.isFinite(v.maxDiffPixelRatio)&&v.maxDiffPixelRatio>=0&&v.maxDiffPixelRatio<=0.05,'Screenshot tolerance must be 0..0.05');
}
export function visual(root,{update=false,approve=false}={}){
  const c=config(root);validateVisual(c.visual);invariant(!update||approve,'Updating baselines requires explicit --approve after human review');
  if(!update)for(const vp of c.visual.viewports)for(const r of c.visual.routes.filter(r=>r.snapshot!==false)){const p=safe(root,`tests/webcraft/baselines/${r.id}-${vp.name}.png`);invariant(existsSync(p),`Approved baseline missing: ${p}. First run visual --update --approve after reviewing the design.`);}
  const working=safe(root,`${paths.tools}/visual-runner`);mkdirSync(working,{recursive:true});for(const file of ['visual.spec.mjs','playwright.config.mjs'])copyFileSync(resolve(kit,'templates',file),resolve(working,file));
  return run(process.execPath,[toolBin(root,'@playwright/test','playwright'),'test','--config',resolve(working,'playwright.config.mjs'),`--update-snapshots=${update?'all':'none'}`],{cwd:root,env:{WEBCRAFT_PROJECT:root,WEBCRAFT_VISUAL_CONFIG:safe(root,paths.config)}});
}
export function gate(root,{staticOnly=false}={}){
  const report={schemaVersion:1,scope:staticOnly?'static-only':'full',startedAt:new Date().toISOString(),status:'running',checks:[]};const file=safe(root,'.webcraft/gate-report.json');writeJSON(file,report);
  function record(name,fn){try{const result=fn();report.checks.push({name,...result});}catch(e){report.checks.push({name,status:'blocked',reason:e.message});}writeJSON(file,report);}
  const command=(name,cmd,args)=>record(name,()=>{const r=run(cmd,args,{cwd:root,capture:true});const log=`.webcraft/logs/${name}.json`;writeJSON(safe(root,log),r);return {status:r.code===0?'pass':r.code===1?'fail':'blocked',exitCode:r.code,log};});
  try {
  const c=config(root),pkg=readJSON(safe(root,'package.json'));
  record('component-audit',()=>audit(root));
  invariant(c.quality&&Array.isArray(c.quality.requiredScripts)&&Array.isArray(c.quality.optionalScripts),'Invalid quality configuration');
  for(const name of new Set(c.quality.requiredScripts)){invariant(/^[a-z][a-z0-9:-]*$/.test(name),'Invalid npm script');if(!pkg.scripts?.[name])record(`npm-${name}`,()=>({status:'blocked',reason:'Required script missing'}));else command(`npm-${name.replaceAll(':','-')}`,'npm',['run',name]);}
  for(const name of new Set(c.quality.optionalScripts)){invariant(/^[a-z][a-z0-9:-]*$/.test(name),'Invalid optional npm script');if(c.quality.requiredScripts.includes(name))continue;if(pkg.scripts?.[name])command(`npm-${name.replaceAll(':','-')}`,'npm',['run',name]);}
  if(c.architecture?.required===false)record('deslop-please',()=>({status:'skipped',reason:'Explicitly disabled in config; no full pass'}));else record('deslop-please',()=>{const bin=architectureBin(root);const v=version(bin);invariant(v.ok&&v.version.endsWith(` ${pins.cargo['deslop-please']}`),'Pinned deslop-please is unavailable or has a different version');const args=['--lang','ts','--json'];if(c.architecture?.allowFile){const p=safe(root,c.architecture.allowFile);invariant(existsSync(p),'Reviewed allowlist missing');args.push('--allow',p);}const r=run(bin,args,{cwd:root,capture:true});writeJSON(safe(root,'.webcraft/logs/deslop-please.json'),r);return {status:r.code===0?'pass':r.code===1?'fail':'blocked',exitCode:r.code,log:'.webcraft/logs/deslop-please.json'};});
  if(staticOnly)record('visual',()=>({status:'skipped',reason:'Static-only run'}));else record('visual',()=>{const r=visual(root);return {status:r.code===0?'pass':r.code===1?'fail':'blocked',exitCode:r.code};});
  } catch(e) { record('gate-configuration',()=>({status:'blocked',reason:e.message})); }
  report.finishedAt=new Date().toISOString();report.status=report.checks.some(x=>x.status==='fail')?'fail':report.checks.some(x=>['blocked','skipped'].includes(x.status))?'incomplete':'pass';writeJSON(file,report);console.log(JSON.stringify(report,null,2));return report.status==='pass'?0:report.status==='fail'?1:2;
}
