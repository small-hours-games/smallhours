#!/usr/bin/env python3
"""When each word of a lobby song is really sung, from its separated vocals (demucs).

  python3 scripts/song-align.py vocals.wav public/shows/<song>.lyrics.json out.json      (needs torch, torchaudio < 2.9 and ffmpeg)

The words of the lyrics file are looked for in the sound; their old times are not used, only listed
next to the new ones. out.json has old, new and conf (0..1) per word. A word is found about 0.03 s
after its sound begins. Below conf 0.4, and wherever old and new differ much, check by ear or
against another recogniser before you use the time: a wrong or missing word pulls its neighbours along.
"""
import sys,json,re,subprocess,numpy as np,torch,torchaudio
from torchaudio.functional import forced_align
v,ly,out=sys.argv[1:]
SAY={'L-':'EL','G-':'GEE','T-':'TEE','M':'EM','L-G-T-M,':'EL GEE TEE EM','L-G-T-M':'EL GEE TEE EM','3':'THREE','a.m.':'AY EM','95':'NINETY FIVE','45':'FORTY FIVE','’09':'OH NINE','AI':'AY EYE','AI,':'AY EYE','CEO':'SEE EE OH'}
L=json.load(open(ly))['lines']
W=[(i,j,w) for i,l in enumerate(L) for j,(t,w) in enumerate(l['words'])]
S=[SAY.get(w) or re.sub(r"[^A-Z' ]",'',w.upper().replace('’',"'")) for i,j,w in W]
for (i,j,w),s in zip(W,S):
    if not re.search('[A-Z]',s): sys.exit(f'Add {w!r} to SAY: it has no letters to align')
x=torch.from_numpy(np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',v,'-ac','1','-ar','16000','-f','f32le','-'],capture_output=True).stdout,np.float32).copy())
b=torchaudio.pipelines.WAV2VEC2_ASR_LARGE_960H; m=b.get_model().eval(); lab=b.get_labels(); ix={c:i for i,c in enumerate(lab)}
C,P=16000*16,16000*2; em=[]
with torch.inference_mode():
    for s in range(0,len(x),C):
        a=max(0,s-P); seg=x[a:s+C+P]; seg=(seg-seg.mean())/(seg.std()+1e-5)
        e=torch.log_softmax(m(seg[None])[0][0],-1); f=round((s-a)/320); em.append(e[f:f+round(min(C,len(x)-s)/320)])
em=torch.cat(em);
tok=[];own=[]
for k,s in enumerate(S):
    for c in s.replace(' ','|')+'|': tok.append(ix[c]); own.append(k if c!='|' else -1)
al,sc=forced_align(em[None],torch.tensor([tok],dtype=torch.int32),blank=0)
al=al[0].tolist(); sc=sc[0].exp().tolist(); T=len(x)/16000/len(em); first={};conf={}; p=-1; prev=0
for f,a in enumerate(al):
    if a!=0 and a!=prev: p+=1
    if a!=0 and own[p]>=0: first.setdefault(own[p],f*T); conf.setdefault(own[p],[]).append(sc[f])
    prev=a
json.dump([{'line':i,'word':j,'text':w,'old':L[i]['words'][j][0],'new':round(first[k],2),'conf':round(float(np.mean(conf[k])),2)} for k,(i,j,w) in enumerate(W)],open(out,'w'))
