import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { config, ledger, paths, safe, readJSON, writeJSON, hash, invariant, walk, idOK, toolBin, must, pins } from './common.mjs';

const itemOK=x=>typeof x==='string'&&/^(?:@[a-z0-9][a-z0-9-]*\/)?[A-Za-z0-9][A-Za-z0-9.-]*$/.test(x);
const registryOK=x=>typeof x==='string'&&/^@[a-z0-9][a-z0-9-]*$/.test(x);
function configuredRegistries(root){
  const c=config(root);invariant(Array.isArray(c.registries),'registries must be an array');const approved=c.registries;
  for(const entry of approved){invariant(registryOK(entry.name)&&entry.name!=='@shadcn'&&typeof entry.license==='string'&&entry.license.trim()&&typeof entry.url==='string'&&entry.url.startsWith('https://')&&entry.url.includes('{name}'),'Invalid approved registry entry');}
  const project=safe(root,'components.json');const native=existsSync(project)?readJSON(project):null;
  for(const entry of approved){const v=native?.registries?.[entry.name];invariant((typeof v==='string'?v:v?.url)===entry.url,`Registry ${entry.name} does not match components.json. Configure it explicitly.`);}
  return ['@shadcn',...approved.map(x=>x.name)];
}
function registryItem(root,item){invariant(itemOK(item),'Use a registry item name, not a URL or option');const registry=item.startsWith('@')?item.split('/')[0]:'@shadcn';invariant(configuredRegistries(root).includes(registry),`Registry ${registry} not approved`);return registry;}
function cli(root,args){return must(process.execPath,[toolBin(root,'shadcn','shadcn'),...args,'--cwd',root],{cwd:root,capture:true});}
const logResult=r=>({exitCode:r.code,stdout:r.stdout,stderr:r.stderr});
function evidenceFile(root,id,kind){invariant(idOK(id),'Use a kebab-case id');return `${paths.evidence}/${id}.${kind}.json`;}
function writeEvidence(root,id,kind,data){const rel=evidenceFile(root,id,kind);writeJSON(safe(root,rel),{schemaVersion:1,recordedAt:new Date().toISOString(),...data});return rel;}
export function search(root,o){invariant(idOK(o.id),'--id is required');invariant(!ledger(root).l.components.some(c=>c.id===o.id),'Already registered; reuse the component or choose another ID');const queries=o.query??[];invariant(queries.length>=1&&queries.every(q=>q.trim()&&q.length<=200&&!q.startsWith('-')),'At least one valid --query required');const approved=configuredRegistries(root);const registries=o.registry??approved;invariant(registries.length&&registries.every(r=>approved.includes(r)),'Unknown registry');const results=queries.map(query=>({query,...logResult(cli(root,['search',...registries,'-q',query,'-l','20']))}));const file=writeEvidence(root,o.id,'search',{registries,results});console.log(JSON.stringify({file,results},null,2));return 0;}
function getSearch(root,id){const path=evidenceFile(root,id,'search');const e=readJSON(safe(root,path));invariant(e.results?.length&&e.results.every(x=>x.exitCode===0),'Search evidence is absent or failed');return {path,record:e};}
export function preview(root,o){invariant(!ledger(root).l.components.some(c=>c.id===o.id),'Already registered; reuse the component');const registry=registryItem(root,o.item);const {path,record}=getSearch(root,o.id);invariant(record.registries.includes(registry),'Search did not include this registry');const result=cli(root,['view',o.item]);const dry=cli(root,['add',o.item,'--dry-run']);const f=writeEvidence(root,o.id,'preview',{item:o.item,registry,search:path,searchHash:hash(safe(root,path)),view:logResult(result),dryRun:logResult(dry)});console.log(JSON.stringify({file:f,view:result.stdout,dryRun:dry.stdout},null,2));return 0;}
function targetFiles(root,o){const files=o.file??[];invariant(files.length&&new Set(files).size===files.length,'Provide one or more distinct --file paths');const c=config(root);for(const rel of files){invariant(/\.(tsx?|jsx?|css)$/.test(rel)&&!rel.startsWith('.'),'Expected a project source file');safe(root,rel);invariant(c.sourceRoots.some(r=>rel.startsWith(r+'/')),'Source file is outside configured sourceRoots');}return files;}
function snapshotFiles(root,files){return Object.fromEntries(files.map(rel=>{const p=safe(root,rel);invariant(existsSync(p)&&lstatSync(p).isFile(),`Missing source file ${rel}`);return [rel,hash(p)];}));}
function addEntry(root,entry){const {p,l}=ledger(root);invariant(!l.components.some(c=>c.id===entry.id),'Component id already exists; use existing component or review drift');for(const c of l.components)for(const f of Object.keys(entry.files))invariant(!Object.hasOwn(c.files,f),`File ${f} already owned by ${c.id}`);l.components.push(entry);l.components.sort((a,b)=>a.id.localeCompare(b.id));writeJSON(p,l);}
function preflightEntry(root,o,files){invariant(idOK(o.id),'--id required');invariant(typeof o.license==='string'&&o.license.trim(),'State reviewed --license');invariant(typeof o.reason==='string'&&o.reason.trim(),'Document --reason');const {l}=ledger(root);invariant(!l.components.some(c=>c.id===o.id||Object.keys(c.files).some(p=>files.includes(p))),'Component id or source path already registered');}
export function install(root,o){
  const registry=registryItem(root,o.item);const files=targetFiles(root,o);preflightEntry(root,o,files);invariant(o.approve,'Review the preview, license and dependencies first, then pass --approve');
  const f=evidenceFile(root,o.id,'preview'),e=readJSON(safe(root,f));invariant(e.item===o.item&&e.registry===registry&&e.view?.exitCode===0&&e.dryRun?.exitCode===0,'Preview does not match the requested item');invariant(e.searchHash===hash(safe(root,e.search)),'Search evidence changed after preview');
  // Refuse to overwrite existing files; existing approved sources must be reused, not reinstalled.
  for(const rel of files)invariant(!existsSync(safe(root,rel)),`File already exists: ${rel}. Reuse it or register as existing.`);
  const installed=cli(root,['add',o.item,'--yes']);const actual=snapshotFiles(root,files);
  const receipt=writeEvidence(root,o.id,'install',{item:o.item,registry,preview:f,previewHash:hash(safe(root,f)),files:actual,cliVersion:pins.npm.shadcn,result:logResult(installed)});
  addEntry(root,{id:o.id,kind:'registry',item:o.item,source:registry,license:o.license,reason:o.reason,primitive:!!o.primitive,files:actual,evidence:[e.search,f,receipt]});
  console.log(`Registered installed component ${o.id}. Review git diff and register any installed dependency components separately.`);return 0;
}
export function record(root,o){
  invariant(['existing','imported','custom'].includes(o.kind),'--kind must be existing, imported, or custom');const files=targetFiles(root,o);preflightEntry(root,o,files);
  invariant(typeof o.source==='string'&&o.source.trim(),'--source required (actual source URL or internal origin)');
  let evidence=[],originFiles;
  if(o.kind==='existing'){const initial=readJSON(safe(root,paths.initial));invariant(initial.schemaVersion===1&&files.every(rel=>initial.files?.[rel]===hash(safe(root,rel))),'Existing registration requires a file captured before WebCraft installation, unchanged. New files require registry/imported/custom provenance.');}
  if(o.kind==='imported'){
    const u=new URL(o.source);invariant(u.protocol==='https:'&&!u.username&&!u.password,'Imported code requires its actual public HTTPS source URL');invariant(o.approve,'Review source and license before --approve');
    const originals=o['upstream-file']??[];invariant(originals.length===files.length,'Provide each unmodified --upstream-file in corresponding order');originFiles={};
    for(let i=0;i<files.length;i++){const rel=originals[i];invariant(rel.startsWith('.webcraft/sources/'),'Store original reviewed code under .webcraft/sources/');const original=safe(root,rel);invariant(existsSync(original)&&hash(original)===hash(safe(root,files[i])),`Imported source must match actual reviewed code before adaptation: ${files[i]}`);originFiles[files[i]]={path:rel,sha256:hash(original)};}
  }
  if(o.kind==='custom'){const s=getSearch(root,o.id);evidence.push(s.path);invariant(o.approve,'Custom implementation requires explicit approval after search');}
  const actual=snapshotFiles(root,files);const receipt=writeEvidence(root,o.id,'record',{kind:o.kind,source:o.source,reason:o.reason,files:actual,license:o.license,manual:true,originFiles});evidence.push(receipt);
  addEntry(root,{id:o.id,kind:o.kind,source:o.source,license:o.license,reason:o.reason,primitive:!!o.primitive,files:actual,evidence});console.log(`Registered ${o.id} as ${o.kind}; manual provenance is not proof of registry installation.`);return 0;
}
export function acceptChange(root,o){
  invariant(o.approve,'Explicit approval required to update approved component hash');invariant(typeof o.reason==='string'&&o.reason.trim(),'--reason required');const {l,p}=ledger(root);const e=l.components.find(c=>c.id===o.id);invariant(e,'Unknown component');const next=snapshotFiles(root,Object.keys(e.files));const before=e.files;invariant(JSON.stringify(next)!==JSON.stringify(before),'No content changes');
  const rel=writeEvidence(root,o.id,`change-${Date.now()}`,{reason:o.reason,before,after:next,manual:true});e.files=next;e.evidence.push(rel);writeJSON(p,l);console.log('Approved component content updated. Re-run visual checks; never approve a drift simply to silence a check.');return 0;
}
function typescript(root){for(const base of [safe(root,'package.json'),safe(root,`${paths.tools}/package.json`),resolve(import.meta.dirname,'../package.json')]){try{return createRequire(base)('typescript');}catch{}}throw new Error('TypeScript parser unavailable; install the app dependencies or run WebCraft setup. No regex-only fallback.');}
export function audit(root){
  const ts=typescript(root),c=config(root),{l}=ledger(root);const diagnostics=[],owners=new Map(),ids=new Set(),approvedPrimitives=new Set();const err=(code,detail,path)=>diagnostics.push({code,path,detail});
  for(const e of l.components){
    if(!idOK(e.id)||ids.has(e.id)||!['registry','existing','imported','custom'].includes(e.kind)||!e.source||!e.license||!e.reason||!e.files||!Object.keys(e.files).length||!Array.isArray(e.evidence)||!e.evidence.length){err('invalid-entry',String(e.id));continue;}ids.add(e.id);
    for(const evidence of e.evidence){try{const p=safe(root,evidence);if(!evidence.startsWith(paths.evidence+'/')||!existsSync(p)||readJSON(p).schemaVersion!==1)throw Error('Missing/invalid evidence');}catch(ex){err('missing-evidence',ex.message,evidence);}}
    if(e.kind==='registry'){
      try{const receipt=readJSON(safe(root,evidenceFile(root,e.id,'install'))),preview=readJSON(safe(root,evidenceFile(root,e.id,'preview')));invariant(receipt.result?.exitCode===0&&receipt.item===e.item&&receipt.registry===e.source&&preview.item===e.item&&receipt.previewHash===hash(safe(root,receipt.preview))&&preview.searchHash===hash(safe(root,preview.search)),'Registry receipt mismatch');}catch(ex){err('missing-install-proof',ex.message,e.id);}
    }
    if(e.kind==='custom'){try{getSearch(root,e.id);}catch(ex){err('custom-without-search',ex.message,e.id);}}
    // Verify the ledger against its original receipt and an explicit, ordered approval chain.
    try {
      const first=readJSON(safe(root,evidenceFile(root,e.id,e.kind==='registry'?'install':'record')));
      invariant(first.files&&typeof first.files==='object','Original receipt has no files');
      if(e.kind!=='registry')invariant(first.kind===e.kind&&first.source===e.source,'Manual provenance receipt mismatch');
      if(e.kind==='existing'){const initial=readJSON(safe(root,paths.initial));invariant(Object.entries(first.files).every(([f,h])=>initial.files?.[f]===h),'File was not present at initial source inventory');}
      if(e.kind==='imported')invariant(Object.entries(first.files).every(([f,h])=>first.originFiles?.[f]?.sha256===h),'Imported-source proof missing');
      const canonical=o=>JSON.stringify(Object.entries(o??{}).sort(([a],[b])=>a.localeCompare(b)));
      let previous=first.files;
      for(const path of e.evidence.filter(p=>p.startsWith(`${paths.evidence}/${e.id}.change-`))){const change=readJSON(safe(root,path));invariant(change.manual===true&&change.reason?.trim()&&canonical(change.before)===canonical(previous)&&Object.keys(change.after??{}).sort().join('|')===Object.keys(previous).sort().join('|'),'Broken change approval chain');previous=change.after;}
      invariant(canonical(previous)===canonical(e.files),'Ledger differs from receipt history; do not silently rewrite hashes');
    } catch(ex) {err('invalid-receipt-chain',ex.message,e.id);}

    for(const [rel,expected] of Object.entries(e.files)){
      try{const p=safe(root,rel);if(owners.has(rel))err('duplicate-owner',`${owners.get(rel)} and ${e.id}`,rel);owners.set(rel,e.id);if(e.primitive===true)approvedPrimitives.add(rel);if(!existsSync(p)||!lstatSync(p).isFile())err('missing-component','Registered file missing',rel);else if(hash(p)!==expected)err('component-drift','Approved file changed; review diff and visual baseline',rel);}catch(ex){err('unsafe-path',ex.message,rel);}
    }
  }
  invariant(Array.isArray(c.sourceRoots)&&Array.isArray(c.primitiveRoots)&&Array.isArray(c.rawTags)&&Array.isArray(c.rawExceptions),'Invalid audit configuration');
  const isCode=p=>/\.(tsx|jsx|ts|js)$/.test(p)&&!(/\.(test|spec|stories)\.[jt]sx?$/.test(p));
  const files=[...new Set(c.sourceRoots.flatMap(r=>walk(root,r,isCode)))].sort();
  const primitives=[...new Set(c.primitiveRoots.flatMap(r=>walk(root,r,isCode)))];
  for(const rel of primitives)if(!owners.has(rel))err('unregistered-primitive','Primitive must be recorded before reuse',rel);
  const exceptions=new Map();for(const e of c.rawExceptions){invariant(typeof e.path==='string'&&e.reason?.trim()&&Array.isArray(e.tags)&&e.tags.every(t=>c.rawTags.includes(t)),'Invalid raw exception: exact path, tags and reason required');safe(root,e.path);exceptions.set(e.path,e.tags);}
  const tags=new Set(c.rawTags);
  const usageRequirements=c.requiredUsages??[];invariant(Array.isArray(usageRequirements),'requiredUsages must be an array');
  const verifiedUsages=new Set();const entryById=new Map(l.components.map(e=>[e.id,e]));
  let compilerOptions={moduleResolution:ts.ModuleResolutionKind.Bundler,baseUrl:root,paths:{'@/*':['./src/*','./*']}};
  const tsconfig=ts.findConfigFile(root,ts.sys.fileExists,'tsconfig.json');if(tsconfig){const result=ts.readConfigFile(tsconfig,ts.sys.readFile);if(!result.error)compilerOptions={...compilerOptions,...ts.parseJsonConfigFileContent(result.config,ts.sys,root).options};}
  for(const req of usageRequirements){invariant(idOK(req.component)&&typeof req.path==='string','Invalid required usage');safe(root,req.path);if(!entryById.has(req.component))err('required-component-missing',req.component,req.path);}

  for(const rel of files){const text=readFileSync(safe(root,rel),'utf8');const kind=/\.[tj]sx$/.test(rel)?(rel.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.JSX):undefined;const sf=ts.createSourceFile(rel,text,ts.ScriptTarget.Latest,true,kind);
    if(sf.parseDiagnostics?.length)err('parse-error','File could not be fully parsed',rel);
    const imports=new Map();
    for(const stmt of sf.statements){if(!ts.isImportDeclaration(stmt)||!ts.isStringLiteral(stmt.moduleSpecifier)||!stmt.importClause||stmt.importClause.isTypeOnly)continue;const resolved=ts.resolveModuleName(stmt.moduleSpecifier.text,safe(root,rel),compilerOptions,ts.sys).resolvedModule?.resolvedFileName;if(!resolved)continue;
      const owner=[...owners.entries()].find(([p])=>resolve(root,p)===resolve(resolved))?.[1];if(!owner)continue;const clause=stmt.importClause;if(clause.name)imports.set(clause.name.text,owner);if(clause.namedBindings&&ts.isNamedImports(clause.namedBindings))for(const spec of clause.namedBindings.elements)if(!spec.isTypeOnly)imports.set(spec.name.text,owner);
    }
    const visit=node=>{if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){const tag=node.tagName.getText(sf);const owner=imports.get(tag);if(owner)verifiedUsages.add(`${rel}::${owner}`);if(tags.has(tag)&&!approvedPrimitives.has(rel)&&!(exceptions.get(rel)??[]).includes(tag)){const line=sf.getLineAndCharacterOfPosition(node.getStart(sf)).line+1;err('raw-primitive',`<${tag}> at line ${line}; reuse a registered primitive or justify an exception`,rel);}}
      if(ts.isCallExpression(node)&&node.arguments.length&&/^(?:React\.)?createElement$/.test(node.expression.getText(sf))&&ts.isStringLiteral(node.arguments[0])){const tag=node.arguments[0].text;if(tags.has(tag)&&!approvedPrimitives.has(rel)&&!(exceptions.get(rel)??[]).includes(tag))err('raw-primitive',`createElement(${tag}); reuse a registered primitive`,rel);}
      ts.forEachChild(node,visit);};visit(sf);
  }
  for(const req of usageRequirements)if(!verifiedUsages.has(`${req.path}::${req.component}`))err('required-component-not-rendered',`Expected direct JSX usage of registered ${req.component}`,req.path);
  if(!files.length)err('no-source-coverage','No source files found; configure sourceRoots');
  return {status:diagnostics.length?'fail':'pass',filesScanned:files.length,components:l.components.length,diagnostics,limits:'Syntactic AST check, not a proof of all component reuse or source authenticity; visual and human review still required.'};
}
