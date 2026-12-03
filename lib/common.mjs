import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync, mkdirSync, writeFileSync, renameSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const kit = fileURLToPath(new URL('../', import.meta.url));
export const pins = JSON.parse(readFileSync(resolve(kit, 'upstream.lock.json'), 'utf8'));
export const readJSON = p => JSON.parse(readFileSync(p, 'utf8'));
export function writeJSON(p, value) { mkdirSync(dirname(p), { recursive: true }); atomic(p, JSON.stringify(value, null, 2) + '\n'); }
export function atomic(p, value) { mkdirSync(dirname(p), { recursive: true }); const t = `${p}.webcraft-${process.pid}.tmp`; writeFileSync(t, value, { flag: 'wx' }); renameSync(t, p); }
export const hash = p => createHash('sha256').update(readFileSync(p)).digest('hex');
export const slash = p => p.split(sep).join('/');
export const idOK = x => typeof x === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(x);
export function invariant(ok, msg) { if (!ok) throw new Error(msg); }
export function safe(root, rel) {
  invariant(typeof rel === 'string' && rel.length && !isAbsolute(rel) && !rel.includes('\\') && !/^[A-Za-z]:/.test(rel) && !rel.split('/').includes('..'), `Unsafe relative path: ${rel}`);
  const r = realpathSync(root), p = resolve(r, rel), delta = relative(r, p);
  invariant(delta && delta !== '..' && !delta.startsWith(`..${sep}`) && !isAbsolute(delta), `Path escapes project: ${rel}`);
  let cur = r; for (const part of delta.split(sep)) { cur = resolve(cur, part); try { invariant(!lstatSync(cur).isSymbolicLink(), `Symlink not allowed: ${rel}`); } catch (e) { if(e.code!=='ENOENT')throw e; } }
  return p;
}
export function walk(root, rel, filter = () => true) {
  const p = safe(root, rel); if (!existsSync(p)) return [];
  if (!lstatSync(p).isDirectory()) return filter(p) ? [slash(relative(root, p))] : [];
  return readdirSync(p, { withFileTypes: true }).sort((a,b)=>a.name.localeCompare(b.name)).flatMap(e => {
    if (e.isSymbolicLink() || ['node_modules','.git','.next','.webcraft','dist','build','coverage'].includes(e.name)) return [];
    const child = `${rel}/${e.name}`; return e.isDirectory() ? walk(root, child, filter) : e.isFile() && filter(resolve(root, child)) ? [child] : [];
  });
}
export function run(command, args, {cwd, capture=false, env={}, timeout=1800000} = {}) {
  // Windows npm/cargo/git shims may have a .cmd extension. Do not enable a shell for untrusted input.
  let executable = command, actual = args;
  if (process.platform === 'win32' && command === 'npm') {
    const npm = resolve(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
    invariant(existsSync(npm), 'npm CLI not found alongside Node. Install the official Node.js distribution.');
    executable = process.execPath; actual = [npm, ...args];
  }
  const r = spawnSync(executable, actual, { cwd, env: {...process.env,...env}, encoding:'utf8', stdio:capture?'pipe':'inherit', maxBuffer:16*1024*1024, timeout, windowsHide:true });
  return { code:r.status ?? 2, stdout:r.stdout ?? '', stderr:r.stderr ?? '', error:r.error?.message ?? (r.signal ? `Signal ${r.signal}` : undefined) };
}
export function must(command, args, opts) { const r = run(command,args,opts); invariant(r.code===0, `${command} ${args.join(' ')} failed (${r.code}): ${r.error ?? r.stderr.slice(-1800)}`); return r; }
export function version(cmd, args=['--version']) {
  const options = {capture:true,timeout:10000};
  let r = run(cmd,args,options);
  if (process.platform === 'win32' && cmd === 'codex' && r.error) {
    // The global npm distribution exposes a Windows command shim instead of an executable on PATH.
    const npm = resolve(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
    if (existsSync(npm)) {
      const globalRoot = run(process.execPath,[npm,'root','--global'],options);
      const directory = globalRoot.stdout.trim();
      if (globalRoot.code===0 && isAbsolute(directory)) {
        const cli = resolve(directory,'@openai/codex/bin/codex.js');
        if (existsSync(cli)) r = run(process.execPath,[cli,...args],options);
      }
    }
  }
  return {ok:r.code===0, version:(r.stdout||r.stderr||r.error||'').trim().split('\n')[0]};
}
export function parseArgs(args) {
  const positional=[], options={};
  const switches=new Set(['help','configure-mcp','skip-architecture','skip-browser','static','update','approve','public','install','dry-run','primitive']);
  const repeat=new Set(['file','upstream-file','query','registry']);
  while(args.length){ const token=args.shift(); const s=token==='-h'?'--help':token; if(!s.startsWith('--')) {positional.push(s);continue;} const k=s.slice(2); invariant(/^[a-z][a-z-]+$/.test(k),`Invalid option ${s}`);
    if(switches.has(k)){invariant(!(k in options),`Duplicate ${s}`);options[k]=true;continue;}
    invariant(args.length && !args[0].startsWith('--'),`${s} requires a value`);const v=args.shift(); if(repeat.has(k))(options[k]??=[]).push(v);else{invariant(!(k in options),`Duplicate ${s}`);options[k]=v;}
  } return {positional,options};
}
export function checkOptions(options, allowed) { for(const key of Object.keys(options)) invariant(allowed.includes(key),`Unknown option --${key}`); }
export function projectPath(options) { const p=resolve(options.project??process.cwd()); invariant(existsSync(p)&&lstatSync(p).isDirectory(),'Project directory does not exist'); return realpathSync(p); }
export function config(root) { const c=readJSON(safe(root,'webcraft.config.json')); invariant(c.schemaVersion===1,'Unsupported configuration schema'); return c; }
export const paths={ ledger:'docs/webcraft/components.json', evidence:'docs/webcraft/evidence', initial:'docs/webcraft/initial-source.json', runtime:'.webcraft/runtime', tools:'.webcraft/tools', config:'webcraft.config.json' };
export function toolBin(root, pkg, name) {
  const base=safe(root,`${paths.tools}/node_modules/${pkg}`), manifest=readJSON(resolve(base,'package.json'));
  if(pins.npm[pkg]) invariant(manifest.version===pins.npm[pkg],`Installed ${pkg} differs from pinned version ${pins.npm[pkg]}`);
  const bin=typeof manifest.bin==='string'?manifest.bin:manifest.bin?.[name]; invariant(bin,`No ${name} executable in ${pkg}`); return safe(base,bin.replace(/^\.\//,''));
}
export function ledger(root){ const p=safe(root,paths.ledger), l=readJSON(p); invariant(l.schemaVersion===1&&Array.isArray(l.components),'Invalid component ledger');return {p,l}; }
