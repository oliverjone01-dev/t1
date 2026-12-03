"""Build period pages from one September-derived template. Offline, standard library only."""
import json,hashlib
from pathlib import Path

def build(base):
    base=Path(base)
    template=(base/'_shared/template.html').read_text(encoding='utf-8')
    assert template.count('{{DATA_HASH}}')==1
    for period in sorted(p.parent.name for p in base.glob('????-??/data.json')):
        folder=base/period
        data=json.loads((folder/'data.json').read_text(encoding='utf-8'))
        s=data['summary']
        assert sum(c['leads'] for c in data['channels'])==s['leads']
        assert sum(c['sales'] for c in data['channels'])==s['sales']
        assert abs(sum(c['prepay'] for c in data['channels'])-s['prepay'])<.02
        assert len(data['economics'])==s['sales']
        page=template.replace('{{PERIOD}}',period)
        for token,path in [('DATA_HASH',folder/'data.json'),('CSS_HASH',base/'_shared/report.css'),('JS_HASH',base/'_shared/report.js')]:
            page=page.replace('{{'+token+'}}',hashlib.sha256(path.read_bytes()).hexdigest()[:16])
        (folder/'index.html').write_text(page,encoding='utf-8')
        print(period,len(page),'characters; validated',s['sales'],s['prepay'])

if __name__=='__main__':
    import sys
    build(sys.argv[1] if len(sys.argv)>1 else Path(__file__).resolve().parent.parent)
