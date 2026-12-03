import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { init, configureMCP } from '../lib/setup.mjs';
import { audit, record, search, preview, install, acceptChange } from '../lib/components.mjs';
import { config, readJSON, writeJSON, hash, safe, run, kit, paths, parseArgs } from '../lib/common.mjs';
import { validateVisual, visual, gate } from '../lib/quality.mjs';
import { probe } from '../lib/mcp.mjs';
import { unslop } from '../lib/unslop.mjs';
import { enableRegistry } from '../lib/registries.mjs';

function fixture(t){const root=mkdtempSync(resolve(tmpdir(),'webcraft-test-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return root;}
function file(root,path,text){const p=resolve(root,path);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,text);return p;}
function cfg(root,fn){const c=config(root);fn(c);writeJSON(resolve(root,paths.config),c);return c;}
function makeApp(t,{withButton=false}={}){const r=fixture(t);file(r,'package.json',JSON.stringify({name:'fixture',private:true,scripts:{lint:'node -e "process.exit(0)"',typecheck:'node -e "process.exit(0)"',build:'node -e "process.exit(0)"'}}));file(r,'AGENTS.md','# Existing app\nKeep this.\n');file(r,'src/app/page.tsx','export default function Page(){return <main>Menu</main>}');if(withButton)file(r,buttonFile,buttonSource);init(r);return r;}
const buttonFile='src/components/ui/button.tsx';
const buttonSource='export function Button(){return <button type="button">Add</button>}\n';
function installFakeShadcn(root){
  // Deterministic fake executable. The integration test exercises WebCraft receipts/guards, not the live shadcn service.
  const base='.webcraft/tools/node_modules/shadcn';file(root,`${base}/package.json`,JSON.stringify({name:'shadcn',version:'4.23.1',bin:{shadcn:'cli.mjs'}}));
  file(root,`${base}/cli.mjs`, `import { mkdirSync, writeFileSync } from 'node:fs';import {resolve} from 'node:path';const a=process.argv.slice(2);const cmd=a[0];if(cmd==='search'){console.log(JSON.stringify([{name:'button'}]));}else if(cmd==='view'){console.log(JSON.stringify({name:'button',files:[{path:${JSON.stringify(buttonFile)},content:${JSON.stringify(buttonSource)}}]}));}else if(cmd==='add'&&a.includes('--dry-run')){console.log('would add button.tsx');}else if(cmd==='add'&&a.includes('--yes')){mkdirSync(resolve(process.cwd(),'src/components/ui'),{recursive:true});writeFileSync(resolve(process.cwd(),${JSON.stringify(buttonFile)}),${JSON.stringify(buttonSource)},{flag:'wx'});console.log('installed button');}else{process.exitCode=2;}`);
}
function fakeMCP(root){const script=`import readline from 'node:readline';const rl=readline.createInterface({input:process.stdin});rl.on('line',line=>{const m=JSON.parse(line);if(m.id===1)console.log(JSON.stringify({jsonrpc:'2.0',id:1,result:{protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'mock',version:'1'}}}));if(m.id===2)console.log(JSON.stringify({jsonrpc:'2.0',id:2,result:{tools:[{name:'fixture-tool'}]}}));});`;return file(root,'mock-mcp.mjs',script);}

test('01: all three mode orders place component-plan before build/polish; exact-clone audit-only',()=>{const m=readJSON(resolve(kit,'templates/modes.json'));for(const steps of Object.values(m)){assert.equal(steps[0],'preflight');assert.equal(steps.at(-1),'handoff');assert(steps.indexOf('architecture')<steps.indexOf('verification'));assert(steps.includes('component-plan'));}assert(m['original-design'].indexOf('component-plan')<m['original-design'].indexOf('build'));assert(m['exact-clone'].includes('visual-audit-only'));assert(!m['exact-clone'].includes('visual-polish'));assert(m.polish.indexOf('baseline')<m.polish.indexOf('visual-polish'));});
test('02: init preserves app instructions and is idempotent',t=>{const r=makeApp(t);const initial=readFileSync(resolve(r,'AGENTS.md'),'utf8');assert(initial.startsWith('# Existing app\nKeep this.'));assert.equal(initial.match(/WEBCRAFT:BEGIN/g).length,1);const c=config(r);c.mode='polish';writeJSON(resolve(r,paths.config),c);init(r);assert.equal(readFileSync(resolve(r,'AGENTS.md'),'utf8'),initial);assert.equal(config(r).mode,'polish');assert(existsSync(resolve(r,'.webcraft/runtime/bin/webcraft.mjs')));});
test('03: init refuses to overwrite user-edited installed skill',t=>{const r=makeApp(t);const p=resolve(r,'.agents/skills/webcraft/SKILL.md');writeFileSync(p,'my customized skill');assert.throws(()=>init(r),/Existing file differs/);assert.equal(readFileSync(p,'utf8'),'my customized skill');});
test('04: safe path rejects traversal, Windows-style absolute path, and symlink',t=>{const r=fixture(t);assert.throws(()=>safe(r,'../escape'),/Unsafe/);assert.throws(()=>safe(r,'C:/escape'),/Unsafe/);assert.throws(()=>safe(r,'a\\b'),/Unsafe/);if(process.platform!=='win32'){symlinkSync('/tmp',resolve(r,'linked'));assert.throws(()=>safe(r,'linked/out'),/Symlink/);symlinkSync(resolve(r,'missing'),resolve(r,'dangling'));assert.throws(()=>safe(r,'dangling/out'),/Symlink/);}});
test('05: parser rejects duplicate and missing flags',()=>{assert.throws(()=>parseArgs(['--id','x','--id','y']),/Duplicate/);assert.throws(()=>parseArgs(['--project']),/requires/);assert.deepEqual(parseArgs(['component','search','--query','button','--query','menu']).options.query,['button','menu']);});
test('06: raw JSX primitives and unregistered UI file are detected',t=>{const r=makeApp(t);file(r,'src/app/page.tsx','export default function Page(){return <button>Bad</button>}');file(r,buttonFile,buttonSource);const a=audit(r);assert.equal(a.status,'fail');assert(a.diagnostics.some(x=>x.code==='raw-primitive'&&x.path==='src/app/page.tsx'));assert(a.diagnostics.some(x=>x.code==='unregistered-primitive'));});
test('07: registering existing primitive and using real import passes; fake JSX fails',t=>{const r=makeApp(t,{withButton:true});record(r,{id:'button',kind:'existing',source:'fixture:existing',file:[buttonFile],license:'internal',reason:'Fixture baseline',primitive:true});file(r,'src/app/page.tsx',`import { Button } from '../components/ui/button'; export default function Page(){return <Button/>}`);cfg(r,c=>c.requiredUsages=[{path:'src/app/page.tsx',component:'button'}]);assert.equal(audit(r).status,'pass');file(r,'src/app/page.tsx','const Button=()=> <div>Fake</div>; export default function Page(){return <Button/>}');assert(audit(r).diagnostics.some(d=>d.code==='required-component-not-rendered'));});
test('08: registry search > preview > actual CLI add > ledger receipt, mock registry only',t=>{const r=makeApp(t);installFakeShadcn(r);const opts={id:'button',item:'button',file:[buttonFile],license:'MIT',reason:'fixture',primitive:true,approve:true};assert.throws(()=>install(r,opts),/ENOENT|no such file/);search(r,{id:'button',query:['button']});preview(r,{id:'button',item:'button'});assert.throws(()=>install(r,{...opts,approve:false}),/approval|approve/i);install(r,opts);assert.equal(readFileSync(resolve(r,buttonFile),'utf8'),buttonSource);assert.equal(audit(r).status,'pass');assert.equal(readJSON(resolve(r,paths.ledger)).components[0].kind,'registry');assert.throws(()=>search(r,{id:'button',query:['button']}),/Already registered/);});
test('09: refuses unapproved registry or arbitrary URL before invoking installer',t=>{const r=makeApp(t);installFakeShadcn(r);assert.throws(()=>preview(r,{id:'button',item:'https://example.com/payload.json'}),/registry item/);assert.throws(()=>preview(r,{id:'button',item:'@unknown/button'}),/not approved/);assert.throws(()=>search(r,{id:'button',query:['button'],registry:['@unknown']}),/Unknown registry/);});
test('10: changed approved source fails; changing ledger hash alone still fails; explicit change chain passes',t=>{const r=makeApp(t,{withButton:true});const p=resolve(r,buttonFile);record(r,{id:'button',kind:'existing',source:'fixture',file:[buttonFile],license:'internal',reason:'Approved',primitive:true});const ledgerPath=resolve(r,paths.ledger),before=readJSON(ledgerPath);file(r,buttonFile,buttonSource.replace('Add','Buy'));assert(audit(r).diagnostics.some(d=>d.code==='component-drift'));const bad=readJSON(ledgerPath);bad.components[0].files[buttonFile]=hash(p);writeJSON(ledgerPath,bad);assert(audit(r).diagnostics.some(d=>d.code==='invalid-receipt-chain'));writeJSON(ledgerPath,before);assert.throws(()=>acceptChange(r,{id:'button',reason:'Review'}),/approval/i);acceptChange(r,{id:'button',reason:'Approved label',approve:true});assert.equal(audit(r).status,'pass');});
test('11: custom source requires actual search evidence and approval',t=>{const r=makeApp(t);installFakeShadcn(r);file(r,'src/components/product.tsx','export const Product=()=> <article>Pizza</article>');const o={id:'product',kind:'custom',source:'internal',file:['src/components/product.tsx'],license:'internal',reason:'Product specific composition'};assert.throws(()=>record(r,o),/ENOENT|no such file/);search(r,{id:'product',query:['product card']});assert.throws(()=>record(r,o),/approval/i);record(r,{...o,approve:true});assert.equal(audit(r).status,'pass');});
test('12: exact raw tag exception is scoped to a file, not folder',t=>{const r=makeApp(t);file(r,'src/app/page.tsx','export default function Page(){return <input/>}');cfg(r,c=>c.rawExceptions=[{path:'src/app/page.tsx',tags:['input'],reason:'Native file picker exception'}]);assert.equal(audit(r).status,'pass');file(r,'src/app/other.tsx','export const Other=()=> <input/>');assert(audit(r).diagnostics.some(d=>d.path==='src/app/other.tsx'&&d.code==='raw-primitive'));});
test('13: component receipt deletion and duplicate file ownership fail',t=>{const r=makeApp(t,{withButton:true});record(r,{id:'button',kind:'existing',source:'fixture',file:[buttonFile],license:'internal',reason:'Approved',primitive:true});assert.throws(()=>record(r,{id:'other',kind:'existing',source:'fixture',file:[buttonFile],license:'internal',reason:'duplicate',primitive:true}),/already registered/);rmSync(resolve(r,'docs/webcraft/evidence/button.record.json'));assert(audit(r).diagnostics.some(d=>d.code==='missing-evidence'));});
test('14: MCP handshake returns advertised tools from mock process',async t=>{const r=fixture(t);const result=await probe(process.execPath,[fakeMCP(r)],r,5000);assert.equal(result.status,'pass');assert.deepEqual(result.tools,['fixture-tool']);});
test('15: MCP process exit is blocked, not pass',async t=>{const r=fixture(t);const result=await probe(process.execPath,['-e','process.exit(2)'],r,3000);assert.equal(result.status,'blocked');});
test('16: project MCP config is local and idempotent, preserves existing unrelated server',t=>{const r=makeApp(t);installFakeShadcn(r);file(r,'.webcraft/tools/node_modules/awwwards-mcp/package.json',JSON.stringify({version:'1.22.1',bin:{'awwwards-mcp':'cli.mjs'}}));file(r,'.webcraft/tools/node_modules/awwwards-mcp/cli.mjs','');file(r,'.codex/config.toml','[mcp_servers.other]\ncommand = "test"\n');configureMCP(r);const p=resolve(r,'.codex/config.toml'),first=readFileSync(p,'utf8');configureMCP(r);assert.equal(readFileSync(p,'utf8'),first);assert(first.includes('[mcp_servers.other]'));assert(first.includes('[mcp_servers.awwwards]'));});
test('17: MCP collision does not overwrite existing config',t=>{const r=makeApp(t);installFakeShadcn(r);file(r,'.webcraft/tools/node_modules/awwwards-mcp/package.json',JSON.stringify({version:'1.22.1',bin:{'awwwards-mcp':'cli.mjs'}}));file(r,'.webcraft/tools/node_modules/awwwards-mcp/cli.mjs','');const p=file(r,'.codex/config.toml','[mcp_servers.shadcn]\ncommand="custom"\n');assert.throws(()=>configureMCP(r),/conflict/);assert.equal(readFileSync(p,'utf8'),'[mcp_servers.shadcn]\ncommand="custom"\n');});
test('18: visual requires desktop + mobile, loopback and bounded threshold',t=>{const r=makeApp(t);const v=config(r).visual;assert.doesNotThrow(()=>validateVisual(v));assert.throws(()=>validateVisual({...v,baseURL:'https://example.com'}),/local test/);assert.throws(()=>validateVisual({...v,viewports:[v.viewports[0]]}),/mobile/);assert.throws(()=>validateVisual({...v,maxDiffPixelRatio:1}),/tolerance/);assert.throws(()=>validateVisual({...v,routes:[{id:'home',path:'//example.com'}]}),/route/);});
test('19: no visual baseline cannot silently pass; update needs approval',t=>{const r=makeApp(t);assert.throws(()=>visual(r),/baseline missing/);assert.throws(()=>visual(r,{update:true}),/approve/i);});
test('20: static gate returns incomplete with skipped architecture and visual, not pass',t=>{const r=makeApp(t);cfg(r,c=>{c.architecture.required=false;c.quality.requiredScripts=[];c.quality.optionalScripts=[];});assert.equal(gate(r,{staticOnly:true}),2);const report=readJSON(resolve(r,'.webcraft/gate-report.json'));assert.equal(report.status,'incomplete');assert.equal(report.checks.find(c=>c.name==='visual').status,'skipped');});
test('21: missing required npm script blocks gate',t=>{const r=makeApp(t);cfg(r,c=>{c.architecture.required=false;c.quality.requiredScripts=['not-present'];c.quality.optionalScripts=[];});assert.equal(gate(r,{staticOnly:true}),2);assert.equal(readJSON(resolve(r,'.webcraft/gate-report.json')).checks.find(c=>c.name==='npm-not-present').status,'blocked');});
test('22: CLI invalid modes and unknown flags fail; help works',()=>{const bin=resolve(kit,'bin/webcraft.mjs');assert.equal(run(process.execPath,[bin,'--help'],{capture:true}).code,0);assert.equal(run(process.execPath,[bin,'plan','anything'],{capture:true}).code,2);assert.equal(run(process.execPath,[bin,'plan','polish','--weird','value'],{capture:true}).code,2);});

test('23: Unslop wrapper resolves pinned skill and toolbox, preserves existing output',t=>{const r=makeApp(t);file(r,'.agents/skills/unslop/scripts/snapshot.mjs',`import {writeFileSync,mkdirSync} from 'node:fs';import {dirname} from 'node:path';if(!process.env.NODE_PATH.includes('node_modules'))process.exit(2);mkdirSync(dirname(process.argv[3]),{recursive:true});writeFileSync(process.argv[3],'fixture snapshot');`);mkdirSync(resolve(r,'.webcraft/tools/node_modules'),{recursive:true});file(r,'original.html','<h1>Test</h1>');assert.equal(unslop(r,'snapshot',{input:'original.html',out:'.webcraft/snapshot.html'}),0);assert.equal(readFileSync(resolve(r,'.webcraft/snapshot.html'),'utf8'),'fixture snapshot');assert.throws(()=>unslop(r,'snapshot',{input:'original.html',out:'.webcraft/snapshot.html'}),/already exists/);assert.throws(()=>unslop(r,'snapshot',{input:'../secret.html',out:'.webcraft/next.html'}),/Unsafe/);});

test('24: curated registry merge honors style, approval, and existing entries',t=>{const r=makeApp(t);const p=file(r,'components.json',JSON.stringify({style:'base-nova',registries:{'@other':'https://example.com/{name}'}}));assert.throws(()=>enableRegistry(r,{name:'tailark',license:'reviewed'}),/approve/);enableRegistry(r,{name:'tailark',license:'reviewed OSS',approve:true});enableRegistry(r,{name:'tailark',license:'reviewed OSS',approve:true});const native=readJSON(p);assert.equal(native.registries['@tailark-oss'],'https://oss.tailark.com/r/{name}.json');assert.equal(native.registries['@other'],'https://example.com/{name}');assert.equal(config(r).registries.length,1);assert.throws(()=>enableRegistry(r,{name:'21st-dev',license:'reviewed',approve:true}),/manual sources/);native.registries['@tailark-oss']='https://example.com/r/{name}.json';writeJSON(p,native);assert.throws(()=>enableRegistry(r,{name:'tailark',license:'reviewed OSS',approve:true}),/differs/);});

test('25: new handmade primitive cannot be disguised as pre-existing; imported source must match reviewed original',t=>{const r=makeApp(t);file(r,buttonFile,buttonSource);const o={id:'button',kind:'existing',source:'fixture',file:[buttonFile],license:'internal',reason:'fake existing',primitive:true};assert.throws(()=>record(r,o),/captured before/);file(r,'.webcraft/sources/original.tsx',buttonSource.replace('Add','Different'));const imported={...o,kind:'imported',source:'https://example.com/source.tsx','upstream-file':['.webcraft/sources/original.tsx'],approve:true};assert.throws(()=>record(r,imported),/must match/);file(r,'.webcraft/sources/original.tsx',buttonSource);record(r,imported);assert.equal(audit(r).status,'pass');});

test('26: invalid gate config replaces stale pass report with blocked result',t=>{const r=makeApp(t);writeJSON(resolve(r,'.webcraft/gate-report.json'),{status:'pass'});file(r,paths.config,'not valid JSON');assert.equal(gate(r,{staticOnly:true}),2);const report=readJSON(resolve(r,'.webcraft/gate-report.json'));assert.equal(report.status,'incomplete');assert.equal(report.checks[0].name,'gate-configuration');});

test('27: subcommand help works without an initialized project',t=>{
  const result=run(process.execPath,[resolve(kit,'bin/webcraft.mjs'),'component','--help'],{cwd:fixture(t),capture:true});
  assert.equal(result.code,0,result.stderr);
  assert.match(result.stdout,/component audit/);
  assert.deepEqual(parseArgs(['component','search','--query','-h']).options,{query:['-h']});
});

test('28: init is idempotent after a Git checkout converts managed blocks to CRLF',t=>{
  const root=makeApp(t);
  const files=['AGENTS.md','.gitignore','.agents/skills/webcraft/SKILL.md'];
  const contents=files.map(rel=>readFileSync(resolve(root,rel),'utf8').replace(/\r?\n/g,'\r\n'));
  files.forEach((rel,i)=>file(root,rel,contents[i]));
  init(root);
  files.forEach((rel,i)=>assert.equal(readFileSync(resolve(root,rel),'utf8'),contents[i]));
});

test('29: timed-out MCP process cannot hold a probe open by handling SIGTERM',{skip:process.platform==='win32'},async t=>{
  const root=fixture(t);
  const ready=resolve(root,'ready'),terminated=resolve(root,'term');
  const server=file(root,'busy-mcp.mjs',`import {writeFileSync} from 'node:fs';
    process.on('SIGTERM',()=>writeFileSync(${JSON.stringify(terminated)},'handled'));
    writeFileSync(${JSON.stringify(ready)},'ready');
    setTimeout(()=>process.exit(0),3000);
  `);
  const result=await probe(process.execPath,[server],root,1200);
  assert.equal(result.reason,'MCP handshake timed out');
  assert(existsSync(ready));
  assert(!existsSync(terminated));
});

test('30: doctor reports an unsafe toolbox path without dropping the other checks',t=>{
  const root=makeApp(t);
  symlinkSync(fixture(t),resolve(root,'.webcraft/tools'),'junction');
  const result=run(process.execPath,[resolve(kit,'bin/webcraft.mjs'),'doctor','--project',root],{capture:true});
  assert.equal(result.code,2,result.stderr);
  const {checks}=JSON.parse(result.stdout);
  assert.match(checks.find(c=>c.name==='ffmpeg'&&c.status==='blocked').detail,/Symlink/);
  assert(checks.some(c=>c.name==='codex-config'));
});
