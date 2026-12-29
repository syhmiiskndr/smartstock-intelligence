"""Size -> weight regression for apple and orange, trained on ECUSTFD (Liang & Li, arXiv:1705.07632).
The data is not committed (the repo states no licence): clone https://github.com/Liang-yc/ECUSTFD-resized-
and run  python fit_weight.py <clone folder>  (needs pandas, numpy, xlrd).
Error is leave-one-fruit-out on their photos (coin as size reference), not on our webcam."""
import glob,re,collections,sys
import xml.etree.ElementTree as ET, pandas as pd, numpy as np
R=sys.argv[1]
for fruit in ('apple','orange'):
    w={r.id:r['weight(g)'] for _,r in pd.read_excel(R+'/density.xls',sheet_name=fruit).iterrows()}
    for view in ('T','S'):
        S=collections.defaultdict(list)
        for f in glob.glob(f'{R}/Annotations/{fruit}[0-9]*{view}(*.xml'):
            oid=re.match(rf'.*/({fruit}\d+)',f).group(1); B={}
            for o in ET.parse(f).getroot().findall('object'):
                b=o.find('bndbox'); x1,y1,x2,y2=(float(b.find(k).text) for k in ('xmin','ymin','xmax','ymax')); B[o.find('name').text]=(x2-x1)*(y2-y1)
            if fruit in B and 'coin' in B: S[oid].append(np.sqrt(B[fruit]/B['coin']))
        ids=sorted(S); x=np.log([np.median(S[i]) for i in ids]); y=np.log([w[i] for i in ids]); Y=np.exp(y)
        def loo(fit):
            e=[]
            for k in range(len(ids)):
                m=np.arange(len(ids))!=k; e.append(abs(fit(x[m],y[m],x[k])-Y[k]))
            e=np.array(e); return f'MAE {e.mean():.1f} g ({(e/Y).mean()*100:.1f}%), worst {e.max():.0f} g'
        free=np.polyfit(x,y,1)
        print(fruit,view,'fruits',len(ids),'images',sum(map(len,S.values())),'weight',Y.min(),'-',Y.max(),'exp %.2f'%free[0])
        print('   fitted line   ',loo(lambda a,b,t: np.exp(np.polyval(np.polyfit(a,b,1),t))))
        print('   fixed cube law',loo(lambda a,b,t: np.exp((b-3*a).mean()+3*t)))
        print('   always average',loo(lambda a,b,t: np.exp(b).mean()))
