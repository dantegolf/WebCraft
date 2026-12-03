import { existsSync, lstatSync, readFileSync, writeFileSync, mkdirSync, cpSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { kit, pins, safe, readJSON, writeJSON, atomic, hash, invariant, run, must, version, paths, toolBin, config, walk } from './common.mjs';
import { record } from './components.mjs';
import { bundledFFmpeg } from './unslop.mjs';

const ROOT_FILES=['bin','lib','skills','templates','upstream.lock.json','NOTICE.md','LICENSE','package.json'];
function copyMissing(src, dst, allowTextEol=false) {
  const stat=lstatSync(src); invariant(!stat.isSymbolicLink(),`Refusing symlink ${src}`);
  if(stat.isDirectory()) { if(existsSync(dst)) invariant(lstatSync(dst).isDirectory()&&!lstatSync(dst).isSymbolicLink(),`Not a regular directory: ${dst}`); else mkdirSync(dst,{recursive:true}); for(const name of readdirSync(src)) copyMissing(resolve(src,name),resolve(dst,name),allowTextEol); return; }
  invariant(stat.isFile(),`Unsupported file type: ${src}`);
  if(existsSync(dst)){
    invariant(lstatSync(dst).isFile(),`Not a regular file: ${dst}`);
    if(hash(src)===hash(dst))return;
    if(allowTextEol&&/\.(?:md|mjs|txt|ya?ml)$/i.test(dst)){
      const a=readFileSync(src,'utf8'),b=readFileSync(dst,'utf8');
      if(!a.includes('\uFFFD')&&!b.includes('\uFFFD')&&a.replaceAll('\r\n','\n')===b.replaceAll('\r\n','\n'))return;
    }
    throw new Error(`Existing file differs; retained: ${dst}`);
  }
  mkdirSync(dirname(dst),{recursive:true}); cpSync(src,dst,{errorOnExist:true,force:false});
}
function appendBlock(file,block,start,end){
  const previous=existsSync(file)?readFileSync(file,'utf8'):'';
  if(previous.includes(start)||previous.includes(end)){
    invariant(previous.includes(start)&&previous.includes(end)&&previous.indexOf(start)<previous.indexOf(end),'Managed block is malformed; inspect manually.');
    const existing=previous.slice(previous.indexOf(start),previous.indexOf(end)+end.length);
    invariant(existing.replaceAll('\r\n','\n')===block.trim().replaceAll('\r\n','\n'),`Managed block in ${file} differs; inspect manually rather than overwrite.`); return;
  }
  atomic(file,`${previous.trimEnd()}${previous.trimEnd()?'\n\n':''}${block.trim()}\n`);
}
export function init(root){
  const runtime=safe(root,paths.runtime); mkdirSync(runtime,{recursive:true});
  if(resolve(kit)!==resolve(runtime)) for(const item of ROOT_FILES) copyMissing(resolve(kit,item),resolve(runtime,item));
  const skill=safe(root,'.agents/skills/webcraft'); copyMissing(resolve(kit,'skills/webcraft'),skill,true);
  for(const [src,dest] of [['webcraft.config.json',paths.config],['components.json',paths.ledger]]) {
    const p=safe(root,dest); if(!existsSync(p)) {mkdirSync(dirname(p),{recursive:true});cpSync(resolve(kit,'templates',src),p,{errorOnExist:true,force:false});}
  }
  const initial=safe(root,paths.initial);
  if(!existsSync(initial)){invariant(readJSON(safe(root,paths.ledger)).components.length===0,'Initial inventory is missing for a nonempty ledger; restore it from Git rather than regenerate.');const roots=config(root).sourceRoots;invariant(Array.isArray(roots),'Invalid source roots');const files=[...new Set(roots.flatMap(r=>walk(root,r,p=>/\.(tsx?|jsx?|css)$/.test(p))))].sort();writeJSON(initial,{schemaVersion:1,capturedAt:new Date().toISOString(),files:Object.fromEntries(files.map(f=>[f,hash(safe(root,f))]))});}
  const guide=safe(root,'AGENTS.md'); appendBlock(guide,readFileSync(resolve(kit,'templates/AGENTS.block.md'),'utf8'),'<!-- WEBCRAFT:BEGIN -->','<!-- WEBCRAFT:END -->');
  const ignore=safe(root,'.gitignore'); appendBlock(ignore,'# WEBCRAFT:BEGIN\n.webcraft/\n.agents/skills/unslop/\n.agents/skills/clone-website/\n.codex/config.toml\nplaywright-report/\ntest-results/\n# WEBCRAFT:END','# WEBCRAFT:BEGIN','# WEBCRAFT:END');
  console.log(`WebCraft initialized: ${root}`);
}
function checkout(pin, fn){
  const tmp=mkdtempSync(resolve(tmpdir(),'webcraft-upstream-'));
  try {must('git',['init','-q',tmp]);must('git',['-C',tmp,'fetch','--depth','1','--no-tags',pin.url,pin.sha],{timeout:180000});must('git',['-C',tmp,'-c','core.autocrlf=false','-c','core.eol=lf','-c',`core.hooksPath=${resolve(tmp,'.webcraft-no-hooks')}`,'checkout','--detach','FETCH_HEAD']);const sha=must('git',['-C',tmp,'rev-parse','HEAD'],{capture:true}).stdout.trim();invariant(sha===pin.sha,'Upstream revision mismatch');return fn(tmp);} finally {rmSync(tmp,{recursive:true,force:true});}
}
export function createApp(root){
  invariant(Number(process.versions.node.split('.')[0])>=24,'The pinned Next.js template requires Node.js 24+.');
  if(existsSync(root)){invariant(lstatSync(root).isDirectory()&&!lstatSync(root).isSymbolicLink()&&readdirSync(root).length===0,'Destination must be new or empty');}else mkdirSync(root,{recursive:true});
  const cloner=pins.git.cloner;
  checkout(cloner,tmp=>{for(const entry of readdirSync(tmp)){if(entry!=='.git')copyMissing(resolve(tmp,entry),resolve(root,entry));}});
  must('git',['init','-q',root]);
  appendBlock(safe(root,'.gitattributes'),
    '# WEBCRAFT:BEGIN\nsrc/** text=auto eol=lf\ndocs/webcraft/** text=auto eol=lf\n.agents/skills/webcraft/** text=auto eol=lf\n# WEBCRAFT:END',
    '# WEBCRAFT:BEGIN','# WEBCRAFT:END');
  init(root);
  const button='src/components/ui/button.tsx';
  record(root,{id:'button',kind:'existing',file:[button],primitive:true,license:cloner.license,
    source:`${cloner.url.replace(/\.git$/,'')}/blob/${cloner.sha}/${button}`,
    reason:'Base UI button included in the pinned Website Cloner template'});
  console.log('Template copied without an upstream Git remote. Run npm ci in the new app; then run the installed WebCraft setup.');
}
function installSkill(root,pin){
  const dest=safe(root,`.agents/skills/${pin.skillName}`);
  checkout(pin,tmp=>{
    // Existing template skills may already be identical; differing local files are never replaced.
    copyMissing(resolve(tmp,pin.skillPath),dest,true);
    const license=resolve(tmp,'LICENSE');if(existsSync(license))copyMissing(license,resolve(dest,'UPSTREAM-LICENSE.txt'),true);
    const notice=`Source: ${pin.url}\nRevision: ${pin.sha}\nLicense: ${pin.license}\n${pin.skillName==='unslop'?'Creator: Damir Sokolovsky (@heydamir)\n':''}`;
    const p=resolve(dest,'WEBCRAFT-UPSTREAM.txt');if(existsSync(p))invariant(readFileSync(p,'utf8')===notice,`Existing provenance differs: ${p}`);else writeFileSync(p,notice,{flag:'wx'});
  });
}
export function mcpCommands(root){
  return {awwwards:[process.execPath,toolBin(root,'awwwards-mcp','awwwards-mcp')],shadcn:[process.execPath,toolBin(root,'shadcn','shadcn'),'mcp']};
}
export function configureMCP(root){
  const commands=mcpCommands(root);const start='# WEBCRAFT-MCP:BEGIN', end='# WEBCRAFT-MCP:END';
  const snippet=[start,...Object.entries(commands).flatMap(([name,[cmd,...args]])=>[`[mcp_servers.${name}]`,`command = ${JSON.stringify(cmd)}`,`args = ${JSON.stringify(args)}`,`cwd = ${JSON.stringify(root)}`,'']),end].join('\n');
  const output=safe(root,'.webcraft/mcp-config.toml');atomic(output,snippet+'\n');
  const path=safe(root,'.codex/config.toml'), old=existsSync(path)?readFileSync(path,'utf8'):'';
  // Avoid duplicate tables, even when a user used TOML quotes or whitespace.
  const stripped=old.replace(/# WEBCRAFT-MCP:BEGIN[\s\S]*?# WEBCRAFT-MCP:END/g,'');
  invariant(!/mcp_servers\s*\.\s*["']?(awwwards|shadcn)["']?\s*(?:\]|\.|=)/i.test(stripped)&&!/^\s*["']?(awwwards|shadcn)["']?\s*=/mi.test(stripped)&&!/^\s*mcp_servers\s*=/mi.test(stripped),'Existing MCP configuration may conflict. Review .webcraft/mcp-config.toml and merge manually.');
  appendBlock(path,snippet,start,end);console.log(`MCP configuration: ${path}. Trust/reopen the project in Codex and run mcp list.`);
}
export function findArchitecture(root){
  const local=safe(root,`${paths.tools}/cargo/bin/deslop-please${process.platform==='win32'?'.exe':''}`);
  const expected=`deslop-please ${pins.cargo['deslop-please']}`;
  for(const command of [local,'deslop-please']){
    const installed=version(command);
    if(installed.ok&&installed.version===expected)return {command,version:installed.version};
  }
  return null;
}
export function setup(root,options){
  init(root);const report={schemaVersion:1,startedAt:new Date().toISOString(),checks:[]}; const reportPath=safe(root,'.webcraft/setup-report.json');
  const step=(name,fn)=>{try{fn();report.checks.push({name,status:'pass'});}catch(e){report.checks.push({name,status:'blocked',reason:e.message});console.error(`${name}: ${e.message}`);}writeJSON(reportPath,report);};
  const skip=(name,reason)=>report.checks.push({name,status:'skipped',reason});
  step('cloner-skill',()=>installSkill(root,pins.git.cloner));step('unslop-skill',()=>installSkill(root,pins.git.unslop));
  step('npm-toolbox',()=>{
    const d=safe(root,paths.tools);mkdirSync(d,{recursive:true});const p=resolve(d,'package.json');
    const dependencies={...pins.npm};const manifest={name:'webcraft-local-toolbox',version:'0.0.0',private:true,dependencies};
    if(existsSync(p))invariant(JSON.stringify(readJSON(p))===JSON.stringify(manifest),'Toolbox manifest changed; do not silently replace it.');else writeJSON(p,manifest);
    must('npm',[existsSync(resolve(d,'package-lock.json'))?'ci':'install','--no-audit','--no-fund'],{cwd:d});
    for(const [pkg,v] of Object.entries(dependencies))invariant(readJSON(resolve(d,'node_modules',pkg,'package.json')).version===v,`Unexpected installed version of ${pkg}`);
  });
  if(options['skip-browser'])skip('chromium','Explicitly skipped; visual checks unavailable');else step('chromium',()=>must(process.execPath,[toolBin(root,'playwright','playwright'),'install','chromium'],{cwd:root}));
  if(options['skip-architecture'])skip('deslop-please','Explicitly skipped; architecture gate unavailable');else step('deslop-please',()=>{
    if(findArchitecture(root))return;
    invariant(version('cargo').ok,'Install current Rust/Cargo (rustup) and make cargo available on PATH, then rerun setup.');
    const cargoRoot=safe(root,`${paths.tools}/cargo`);
    const build=run('cargo',['install','--locked','--force','--version',pins.cargo['deslop-please'],'--root',cargoRoot,'deslop-please'],{cwd:root,capture:true});
    const log='.webcraft/logs/deslop-install.json';
    writeJSON(safe(root,log),build);
    const windowsHelp=process.platform==='win32'?' On Windows, Cargo needs a matching C toolchain. See the WebCraft README Windows setup section.':'';
    invariant(build.code===0,`Cargo install failed (${build.code}). See ${log}.${windowsHelp}\n${build.error??build.stderr.trim().slice(-1800)}`);
    invariant(findArchitecture(root),`The pinned deslop-please executable did not start after installation. See ${log}.${windowsHelp}`);
  });
  if(options['configure-mcp'])step('codex-mcp-config',()=>configureMCP(root));else skip('codex-mcp-config','Run configure after reviewing the project; no automatic global configuration.');
  report.finishedAt=new Date().toISOString();writeJSON(reportPath,report);console.log(JSON.stringify(report,null,2));
  return report.checks.some(c=>c.status==='blocked')?2:report.checks.some(c=>c.status==='skipped')?3:0;
}
export function doctor(root){
  const check=(name,fn)=>{try{return {name,status:'pass',detail:fn()};}catch(e){return {name,status:'blocked',detail:e.message};}};
  const checks=[{name:'Node',status:(Number(process.versions.node.split('.')[0])>22||Number(process.versions.node.split('.')[0])===22&&Number(process.versions.node.split('.')[1])>=13)?'pass':'blocked',detail:process.version},...['npm','git','codex','cargo','gh'].map(name=>{const v=version(name);return {name,status:v.ok?'pass':'unavailable',detail:v.version};})];
  const ffmpeg=check('ffmpeg',()=>bundledFFmpeg(root));
  if(ffmpeg.status==='pass'){
    const binary=ffmpeg.detail;
    const v=version(binary??'ffmpeg',['-version']);
    checks.push({name:'ffmpeg',status:v.ok?'pass':'unavailable',detail:v.version,...(binary?{path:binary}:{})});
  }else checks.push(ffmpeg);
  for(const name of ['webcraft','clone-website','unslop'])checks.push(check(`skill:${name}`,()=>{const p=safe(root,`.agents/skills/${name}/SKILL.md`);invariant(existsSync(p),'Not installed');return p;}));
  for(const [pkg,bin] of [['awwwards-mcp','awwwards-mcp'],['shadcn','shadcn'],['playwright','playwright']])checks.push(check(`tool:${pkg}`,()=>toolBin(root,pkg,bin)));
  checks.push(check('deslop-please',()=>{const installed=findArchitecture(root);invariant(installed,`Working deslop-please ${pins.cargo['deslop-please']} not found. Run setup.`);return installed.version;}));
  checks.push(check('codex-config',()=>{const p=safe(root,'.codex/config.toml');invariant(existsSync(p),'No project config');return 'File exists; use mcp-check to verify actual protocol.';}));
  console.log(JSON.stringify({root,checks},null,2));return checks.some(c=>c.status==='blocked')?2:0;
}
