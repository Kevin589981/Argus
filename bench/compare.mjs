// Run from the Argus checkout. Uses the repository's test identity and fixture.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { release } from 'node:os';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const {values: args} = parseArgs({ options: {
  base: {type:'string'}, candidate: {type:'string'}, probe: {type:'string',default:'target/debug/argus-window-probe.exe'},
  width: {type:'string',default:'1600'}, height: {type:'string',default:'1000'},
  pairs: {type:'string',default:'3'}, tag: {type:'string',default:'depth-'+Date.now()},
  mode: {type:'string',default:'default'}, scenario: {type:'string',default:'fixed'},
  diagnostics: {type:'boolean',default:false}
}});
assert(args.base && args.candidate, 'Pass --base and --candidate with two Release executables');
assert(/^[a-z0-9-]+$/.test(args.tag));
assert(['default','opaque'].includes(args.mode));
assert(['fixed','cpu','coverage'].includes(args.scenario));
assert([args.width,args.height,args.pairs].every(x => /^[1-9][0-9]*$/.test(x)));
const {phaseFigures} = await import(pathToFileURL(resolve('scripts/lib/perf-ab.mjs')));
const output = resolve('target/native-validation', args.tag);
assert(!existsSync(output), 'Choose a fresh --tag');
const bench = resolve('scripts/perf-ab.mjs');
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const sha = {b:digest(args.base), n:digest(args.candidate)};
assert.notEqual(sha.b,sha.n);
const env = {...process.env, ARGUS_TEST_DATA_ROOT:resolve('target/test-profiles'), ARGUS_LOCALE:'zh-CN'};
delete env.ARGUS_GPUI_OPAQUE_WINDOW;
delete env.ARGUS_GPUI_DIAGNOSTICS;
if (args.diagnostics) env.ARGUS_GPUI_DIAGNOSTICS='1';
const options = ['--probe',resolve(args.probe),'--width',args.width,'--height',args.height,
  '--warmup',args.diagnostics?'3':'5', '--seconds',args.diagnostics?'2':args.scenario==='cpu'?'10':'5',
  '--scenario',join(import.meta.dirname,args.scenario+'.json'),
  '--fixture','tools/window-probe/fixtures/desktop.json','--stream-fixture'];
if(args.mode==='opaque') options.push('--opaque-window');
if(args.diagnostics) options.push('--no-capture');
const result=spawnSync(process.execPath,[bench,args.tag,resolve(args.base),resolve(args.candidate),
  '--pairs',args.pairs,'--default-scheduling','--',...options],{env,windowsHide:true,stdio:'inherit'});
if(result.error) throw result.error;
assert.equal(result.status,0);
const rows=[];
for(let pair=1;pair<=Number(args.pairs);pair++) {
  for(const side of pair%2 ? ['b','n'] : ['n','b']) {
    const label=args.tag+'-'+side+pair;
    const run=JSON.parse(readFileSync(resolve('target/native-validation',label,'result.json'),'utf8'));
    assert.equal(run.exitCode,0);
    assert.equal(run.sha256.toLowerCase(),sha[side]);
    assert.equal(run.client.width,Number(args.width));
    assert.equal(run.client.height,Number(args.height));
    const figures=phaseFigures(run);
    const surfaces=run.events.filter(e=>e.event==='gpu-window-surface');
    const adapters=run.events.find(e=>e.event==='hardware')?.adapters??[];
    let end=-1;
    if(args.diagnostics && side==='n') assert(run.events.some(e=>e.event.startsWith('gpu-')), 'No GPU diagnostic events');
    for(const [i,s] of run.summaries.entries()){
      const begin=end+1;
      end=run.events.findIndex(e=>e.event==='mark' && e.tag===s.tag+'-end');
      assert(end>=begin);
      const created=run.events.slice(begin,end).filter(e=>e.event==='gpu-depth-texture');
      const f=figures[i].figures;
      const mark=run.events[end];
      const pids=new Set(mark.processes.map(p=>p.pid));
      const locals=Object.entries(mark.gpu?.gpuDedicated??{});
      const active=adapters.filter(a=>locals.some(([k,v])=>v>0&&pids.has(+k.split('_')[1])&&
        k.toLowerCase().includes('_luid_'+a.luid.toLowerCase()+'_')));
      const names=active.map(a=>a.name.replace(/[^a-zA-Z0-9() ._-]/g,'').replace(/^[^a-zA-Z0-9]+/,''));
      rows.push({
        windows:release(),localMemoryAdapters:[...new Set(names)].join('|')||'unknown',
        hwndSwapChain:surfaces.at(-1)?.hwndSwapChain,
        pair,side,mode:args.mode,phase:s.tag,sha256:sha[side],width:run.client.width,height:run.client.height,dpi:run.client.dpi,
        sampleMs:s.durationMs,privateWSMiB:f.privateWorkingSetMiB,privateMiB:f.privateMiB,gpuLocalMiB:f.gpuLocalMiB,
        gpuNonLocalMiB:f.gpuNonLocalMiB,cpuPercent:s.cpuPercent,gpuPercent:f.gpuBusiestEnginePercent,
        systemBusyPercent:s.systemBusyPercent,fps:run.captureEnabled?f.presentedFps:null,
        frameP95ms:run.captureEnabled?f.frameP95Ms:null,over50ms:run.captureEnabled?s.longFrames50Ms:null,
        depthCreatedSincePreviousEnd:args.diagnostics&&side==='n'?
          (created.map(e=>e.width+'x'+e.height+'-D'+e.bits+'-q'+e.quads).join('|')||'none'):null
      });
    }
  }
}
assert(rows.length);
const line=fields=>fields.map(x=>typeof x==='number'?+x.toFixed(4):x??'').join(',');
const csv=[line(Object.keys(rows[0])), ...rows.map(r=>line(Object.values(r)))].join('\n')+'\n';
writeFileSync(join(output,'aggregate.csv'),csv);
console.log('Aggregate counters: '+join(output,'aggregate.csv'));
