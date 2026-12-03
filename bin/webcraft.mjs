#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { kit, parseArgs, projectPath, checkOptions, invariant, readJSON, run, must, version, safe, writeJSON, config } from '../lib/common.mjs';
import { init, setup, createApp, doctor, configureMCP } from '../lib/setup.mjs';
import { search, preview, install, record, acceptChange, audit } from '../lib/components.mjs';
import { gate, visual } from '../lib/quality.mjs';
import { checkMCP } from '../lib/mcp.mjs';
import { unslop } from '../lib/unslop.mjs';
import { listRegistries, enableRegistry } from '../lib/registries.mjs';
const help=`WebCraft 0.1.0 — research, component reuse, design and code quality for Codex

  node bin/webcraft.mjs new --project PATH                 Pinned Next.js template, new/empty directory
  node bin/webcraft.mjs init --project PATH                Add WebCraft without overwriting existing files
  node bin/webcraft.mjs setup --project PATH --configure-mcp
       [--skip-browser] [--skip-architecture]            Install pinned tools & skills; skips are incomplete
  node bin/webcraft.mjs configure --project PATH           Project-local MCP config (no global edits)
  node bin/webcraft.mjs doctor --project PATH              Inspect installation
  node bin/webcraft.mjs mcp-check --project PATH           Real MCP initialize/tools/list
  node bin/webcraft.mjs plan original-design|exact-clone|polish

  In an initialized app, use node .webcraft/runtime/bin/webcraft.mjs:
  registry list                                         Curated component sources
  registry enable --name PROVIDER --license LICENSE --approve
  component search --id ID --query QUERY [--query QUERY] [--registry @shadcn]
  component preview --id ID --item ITEM
  component install --id ID --item ITEM --file FILE [--file FILE] --license LICENSE --reason REASON [--primitive] --approve
  component record --id ID --kind existing|imported|custom --source SOURCE --file FILE [--upstream-file ORIGINAL] --license LICENSE --reason REASON [--primitive] [--approve]
  component accept-change --id ID --reason REASON --approve
  component audit
  unslop snapshot --input URL_OR_HTML --out FILE.html   Authorized source; isolated toolbox
  unslop story --input FILE.html --out FILE.mp4          Optional change video
  visual [--update --approve]                              Local app running; approved baselines required
  gate [--static]                                          Static + architecture + visual; skipped != pass

  Publish THIS toolkit: node bin/webcraft.mjs publish --name webcraft [--public]
  Requires authenticated GitHub CLI, clean project, and explicit invocation; private by default.
  All project-scoped commands accept --project PATH (default: current directory).
`;
async function main(){
  if(process.argv.length===3&&['--help','-h'].includes(process.argv[2])){console.log(help);return 0;}
  const {positional:p,options:o}=parseArgs(process.argv.slice(2));const [cmd,sub]=p;
  if(!cmd||['help','-h','--help'].includes(cmd)){console.log(help);return 0;}
  if(cmd==='plan'){checkOptions(o,[]);invariant(p.length===2,'Choose a mode');const modes=readJSON(resolve(kit,'templates/modes.json'));invariant(Object.hasOwn(modes,sub),'Unknown mode');console.log(JSON.stringify({mode:sub,steps:modes[sub]},null,2));return 0;}
  if(cmd==='new'){checkOptions(o,['project']);invariant(p.length===1&&o.project,'--project PATH is required');createApp(resolve(o.project));return 0;}
  if(cmd==='publish'){
    checkOptions(o,['name','public']);invariant(p.length===1&&(!o.name||/^[a-zA-Z0-9._-]{1,80}$/.test(o.name)),'Invalid repository name');
    const root=kit;invariant(existsSync(resolve(root,'README.md'))&&existsSync(resolve(root,'tests')),'Run from original toolkit, not installed runtime');
    invariant(version('gh').ok,'Install GitHub CLI from https://cli.github.com/ and run gh auth login');must('gh',['auth','status'],{cwd:root});
    if(!existsSync(resolve(root,'.git'))){must('git',['init','-b','main'],{cwd:root});must('git',['add','--all'],{cwd:root});must('git',['commit','-m','Initial WebCraft toolkit'],{cwd:root});}
    invariant(!must('git',['status','--porcelain'],{cwd:root,capture:true}).stdout.trim(),'Working tree must be clean; review and commit intended files before publishing.');
    invariant(!must('git',['remote'],{cwd:root,capture:true}).stdout.trim(),'A remote already exists; refusing to replace or push to it.');
    const user=must('gh',['api','user','--jq','.login'],{cwd:root,capture:true}).stdout.trim();invariant(/^[A-Za-z0-9-]+$/.test(user),'Cannot resolve authenticated GitHub account');
    const name=o.name??'webcraft';const target=`${user}/${name}`;const found=run('gh',['repo','view',target,'--json','nameWithOwner'],{cwd:root,capture:true});invariant(found.code!==0,`Repository ${target} already exists. No overwrite.`);
    // gh repo create will refuse existing names, including inaccessible private repositories.
    must('gh',['repo','create',target,o.public?'--public':'--private','--source','.','--remote','origin','--push'],{cwd:root});console.log(`Published https://github.com/${target}`);return 0;
  }
  const root=projectPath(o);
  if(cmd==='registry'){invariant(p.length===2&&['list','enable'].includes(sub),'Choose registry list or enable');checkOptions(o,sub==='list'?['project']:['project','name','license','approve']);return sub==='list'?listRegistries(root):enableRegistry(root,o);}
  if(cmd==='unslop'){checkOptions(o,['project','input','out']);invariant(p.length===2&&o.input&&o.out,'unslop requires subcommand, --input and --out');return unslop(root,sub,o);}
  if(cmd==='component'){
    invariant(p.length===2,'Choose a component subcommand');const fns={search,preview,install,record,'accept-change':acceptChange};
    const allowed={search:['id','query','registry'],preview:['id','item'],install:['id','item','file','license','reason','primitive','approve'],record:['id','kind','source','file','upstream-file','license','reason','primitive','approve'],'accept-change':['id','reason','approve'],audit:[]};invariant(Object.hasOwn(allowed,sub),'Unknown component subcommand');checkOptions(o,['project',...allowed[sub]]);
    if(sub==='audit'){const r=audit(root);console.log(JSON.stringify(r,null,2));return r.status==='pass'?0:1;}return fns[sub](root,o);
  }
  invariant(p.length===1,'Unexpected positional arguments');
  const opts={init:[],setup:['configure-mcp','skip-browser','skip-architecture'],configure:[],doctor:[],'mcp-check':[],visual:['update','approve'],gate:['static']};invariant(Object.hasOwn(opts,cmd),`Unknown command ${cmd}`);checkOptions(o,['project',...opts[cmd]]);
  if(cmd==='init'){init(root);return 0;}if(cmd==='setup')return setup(root,o);if(cmd==='configure'){configureMCP(root);return 0;}if(cmd==='doctor')return doctor(root);if(cmd==='mcp-check')return await checkMCP(root);
  if(cmd==='visual')return visual(root,o).code;if(cmd==='gate')return gate(root,{staticOnly:!!o.static});return 2;
}
try{process.exitCode=await main();}catch(e){console.error(`WebCraft: ${e.message}`);process.exitCode=2;}
