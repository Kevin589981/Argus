"""Join the native benchmark marks to aggregate allocation and scroll counters. Run from the repository root."""
from pathlib import Path
import json,csv,sys
from statistics import mean
root=Path('target/native-validation')
home=Path(__file__).resolve().parent
source=home/(sys.argv[1]+'.csv')
with source.open(encoding='utf-8-sig',newline='') as inp:
    rows=list(csv.DictReader(inp))
for label in dict.fromkeys(r['label'] for r in rows):
    data=json.loads((root/label/'result.json').read_text(encoding='utf8'))
    assert data['exitCode']==0
    cases={r['phase']:r for r in rows if r['label']==label}
    counts=[0,0,0,0]
    for e in data['events']:
        if e['event']=='gpu-scroll-texture':
            counts[0]+=int(e['action']=='create')
            counts[1]+=int(e['action']=='expire')
        if e['event']=='gpu-scroll-copy':
            counts[2]+=int(e['by'][0]!=0)
            counts[3]+=int(e['by'][1]!=0)
        if e['event']=='mark':
            tag,point=e['tag'].rsplit('-',1)
            if point=='begin':start=counts.copy()
            if point=='end':
                row=cases[tag]
                assert row['exeSHA256']==data['sha256']
                row['peakCommitMiB']=round(sum(p['peakPrivateBytes'] for p in e['processes'])/2**20,3)
                for key,now,old in zip(['newScrollTextures','expiredCopies','horizontalCopies','verticalCopies'],counts,start):
                    row[key]=now
                    row['inPhase_'+key]=now-old
with (home/(sys.argv[1]+'-detail.csv')).open('w',encoding='utf8',newline='') as f:
    out=csv.DictWriter(f,fieldnames=rows[0].keys())
    out.writeheader();out.writerows(rows)
for run in dict.fromkeys(r['run'] for r in rows):
    for phase in dict.fromkeys(r['phase'] for r in rows if r['run']==run):
        print(run,phase)
        for key in ['privateWorkingSetMiB','privateCommitMiB','peakCommitMiB','gpuLocalMiB','newScrollTextures','horizontalCopies','verticalCopies','presentedFPS','processCPUPercent','busiestEnginePercent','frameP95ms','frameP99ms','longFrames50ms']:
            vals=[[float(r[key]) for r in rows if r['run']==run and r['phase']==phase and r[key]!='' and r['label'].startswith(run+'-'+side)] for side in ['b','n']]
            if not all(vals):continue
            before,after=map(mean,vals)
            print(f'{key:25} {before:7.2f} {after:7.2f} {after-before:+7.2f}',[round(b-a,2) for a,b in zip(*vals)])
