import json,re,sys,importlib.util
def load(p):
    spec=importlib.util.spec_from_file_location('m',p); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m.ROWS
rows=[]
for f in sys.argv[2:]: rows+=load(f)
NUM={'{0} open tasks','{0} timed today','{0} unread','{0} notes','{0} items','{0} item','{0} requests routed','+{0} more','{0} completed'}
out=[]
seen={}
for r in rows:
    assert len(r)==8,(len(r),r[0])
    if r[0] in NUM: r=tuple(c.replace('{0}','{#0}') for c in r)
    # placeholders must match across languages
    ph=lambda s:sorted(re.findall(r'\{#?\d\}',s))
    for i,c in enumerate(r[1:],1):
        assert ph(c)==ph(r[0]),('placeholder mismatch',r[0],i,c)
    seen[r[0]]=r
lines=',\n'.join('  '+json.dumps(list(r),ensure_ascii=False) for r in seen.values())
block='// --- PACK_ROWS_3 (generated): English | de | es | fr | it | pt | ru | zh ---\nconst PACK_ROWS_3 = [\n'+lines+'\n];\n'
block+="PACK_ROWS_3.forEach(r => ['de', 'es', 'fr', 'it', 'pt', 'ru', 'zh'].forEach((c, i) => { PACKS[c][r[0]] = r[i + 1]; }));\n// --- end PACK_ROWS_3 ---\n"
p=sys.argv[1]; s=open(p).read()
if '// --- PACK_ROWS_3' in s: s=re.sub(r"// --- PACK_ROWS_3.*?// --- end PACK_ROWS_3 ---\n",lambda m:block,s,flags=re.S)
else:
    k="PACK_ROWS_RZ.forEach(r => { PACKS.ru[r[0]] = r[1]; PACKS.zh[r[0]] = r[2]; });\n"; assert k in s; s=s.replace(k,k+block)
# numeric placeholders in the template compiler
s=s.replace("/\\{\\d\\}/.test(k)","/\\{#?\\d\\}/.test(k)")
open(p,'w').write(s); print(len(seen),'rows')
