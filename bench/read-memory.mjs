// Run from the Argus checkout after scripts/perf-ab.mjs or perf-native.mjs.
// Node.js, no dependencies. Only aggregate counter values leave the original report.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
const root = "target/native-validation";
const line = (...cells) => console.log(cells.map(v => typeof v === "number" ? +v.toFixed(3) : v ?? "").join(","));
line("run","label","phase","exeSHA256","width","height","dpi","sampleMs","processCount","privateWorkingSetMiB","privateCommitMiB","workingSetMiB","gpuLocalMiB","gpuNonLocalMiB","presentedFPS","frameP95ms","processCPUPercent","busiestEnginePercent","systemBusyPercent","processorMHz","frames","frameP99ms","frameMaxMs","longFrames50ms","desktopRenders","retainedFrames","processRowKiB","timelineSampleKiB","historyValuesKiB","decodedIconKiB","glyphCapacityKiB","sourcePngKiB");
for (const name of process.argv.slice(2)) {
  const labels = existsSync(join(root,name,"result.json")) ? [name] : [];
  if (!labels.length) {
    for(let i=1;existsSync(join(root,name+"-b"+i,"result.json"));i++) {
      for(const side of i%2?["b","n"]:["n","b"])labels.push(name+"-"+side+i);
    }
  }
  if (!labels.length) throw Error("No measurements found for "+name);
  for (const label of labels) {
    const r=JSON.parse(readFileSync(join(root,label,"result.json"),"utf8"));
    const marks=r.events.filter(e=>e.event==="mark");
    if (r.exitCode!==0 || !r.summaries.length || marks.length!==r.summaries.length*2) throw Error("Incomplete run "+label);
    for (const [i,s] of r.summaries.entries()) {
      const end=marks[2*i+1];
      const pids=new Set(end.processes.map(p=>p.pid));
      function gpuMiB(key) {
        const values=Object.entries(end.gpu?.[key]??{}).filter(([k])=>pids.has(Number(k.split("_")[1])));
        return values.length ? values.reduce((n,[,v])=>n+v,0)/1048576 : null;
      }
      const conditions = r.events.find(e=>e.event==="ui-conditions" && e.label===s.tag+"-end");
      const sample = (kind, at) => r.events.find(e=>e.event===kind && e.label===s.tag+"-"+at);
      const count = (kind, prop) => {
        const a=sample(kind,"begin")?.[prop];
        const b=sample(kind,"end")?.[prop];
        return Number.isFinite(a) && Number.isFinite(b) ? b-a : null;
      };
      const mem=sample("ui-memory","end");
      const kib=v=>Number.isFinite(v)?v/1024:null;
      line(name,label,s.tag,r.sha256,r.client.width,r.client.height,r.client.dpi,s.durationMs,conditions?.processes,s.privateWorkingSetMiB,s.privateMiB,s.workingSetMiB,gpuMiB("gpuDedicated"),gpuMiB("gpuShared"),r.captureEnabled?s.presentedFps:null,r.captureEnabled?s.frameP95Ms:null,s.cpuPercent,s.gpuBusiestEnginePercent,s.systemBusyPercent,s.processorMhz,
        ...[s.observedFrames,s.frameP99Ms,s.frameMaxMs,s.longFrames50Ms].map(v=>r.captureEnabled?v:null),
        count("ui-render-counts","desktop"),count("ui-retained-frames","fastFrames"),
        kib(mem?.snapshots?.processRowCapacityBytes),kib(mem?.timeline?.sampleCapacityBytes),
        kib(mem?.recentHistory?.valueCapacityBytes),kib(mem?.icons?.decodedPixelBytes),
        kib(mem?.tables?.shapeRunAndGlyphCapacityBytes),kib(mem?.metadata?.sourcePngBytes));
    }
  }
}
