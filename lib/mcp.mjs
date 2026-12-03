import { spawn } from 'node:child_process';
import { mcpCommands } from './setup.mjs';

// A real stdio MCP initialize + tools/list handshake, not a proxy for browser or registry execution.
export function probe(command,args,cwd,timeout=30000){return new Promise(resolve=>{
  let child;try{child=spawn(command,args,{cwd,stdio:['pipe','pipe','pipe'],windowsHide:true});}catch(e){resolve({status:'blocked',reason:e.message});return;}
  let buffer='',stderr='',outcome;let timer;
  const finish=result=>{
    if(outcome)return;
    outcome=result;
    child.kill('SIGKILL');
    child.stdin.destroy();child.stdout.destroy();child.stderr.destroy();
  };
  const send=message=>child.stdin.write(JSON.stringify(message)+'\n');
  timer=setTimeout(()=>finish({status:'blocked',reason:'MCP handshake timed out',stderr:stderr.slice(-1000)}),timeout);
  child.on('error',e=>finish({status:'blocked',reason:e.message}));
  child.once('close',(code,signal)=>{
    clearTimeout(timer);
    resolve(outcome??{status:'blocked',reason:`MCP exited ${signal??code}`,stderr:stderr.slice(-1000)});
  });
  child.stdin.on('error',e=>finish({status:'blocked',reason:e.message}));
  child.stderr.on('data',d=>{stderr=(stderr+d).slice(-2000);});
  child.stdout.on('data',d=>{buffer+=d.toString();if(buffer.length>2e6){finish({status:'blocked',reason:'Oversized MCP response'});return;}for(let i;(i=buffer.indexOf('\n'))!==-1;){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);let msg;try{msg=JSON.parse(line);}catch{continue;}if(msg.error){finish({status:'blocked',reason:JSON.stringify(msg.error)});return;}if(msg.id===1){if(!msg.result?.protocolVersion||!msg.result?.capabilities?.tools){finish({status:'blocked',reason:'Invalid MCP initialization response or no tools capability'});return;}send({jsonrpc:'2.0',method:'notifications/initialized'});send({jsonrpc:'2.0',id:2,method:'tools/list',params:{}});}if(msg.id===2){const tools=msg.result?.tools?.map(t=>t.name)??[];finish({status:tools.length?'pass':'blocked',tools,reason:tools.length?undefined:'No tools advertised'});return;}}});
  send({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'webcraft-doctor',version:'0.1.0'}}});
});}
export async function checkMCP(root){const commands=mcpCommands(root);let results=[];for(const [name,[command,...args]] of Object.entries(commands)){const r=await probe(command,args,root);if(name==='awwwards'&&r.status==='pass'&&!['search_sites','capture_live_site','analyze_page_structure'].every(x=>r.tools.includes(x))){r.status='blocked';r.reason='Expected full-profile tools not found';}results.push({name,...r});}console.log(JSON.stringify(results,null,2));return results.some(r=>r.status!=='pass')?2:0;}
