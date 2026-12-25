import hashlib,base64,json,os,re,shutil,sys
src,dst=sys.argv[1],sys.argv[2]
shutil.rmtree(dst,ignore_errors=True); shutil.copytree(src,dst)
v=open(f'{dst}/vault.js').read()
names=re.search(r"SCRIPTS = \[(.*?)\]",v).group(1).replace("'","").replace(" ","").split(',')
fp=f'{dst}/food.js'
L={n:base64.b64encode(hashlib.sha256(open(f'{dst}/{n}.js','rb').read()).digest()).decode() for n in ['fooddata','zxing']}
fs=re.sub(r"/\*LAZY\*/.*?/\*END\*/","/*LAZY*/"+json.dumps(L)+"/*END*/",open(fp).read(),flags=re.S); open(fp,'w').write(fs)
H={n:hashlib.sha256(open(f'{dst}/{n}.js','rb').read()).hexdigest() for n in names}
v=re.sub(r"/\*INTEGRITY\*/.*?/\*END\*/","/*INTEGRITY*/"+json.dumps(H)+"/*END*/",v,flags=re.S)
open(f'{dst}/vault.js','w').write(v)
sri=base64.b64encode(hashlib.sha256(v.encode()).digest()).decode()
h=open(f'{dst}/index.html').read()
h=h.replace('<script src="vault.js"></script>',f'<script src="vault.js" integrity="sha256-{sri}" crossorigin="anonymous"></script>')
open(f'{dst}/index.html','w').write(h)
print(len(H),'files hashed')
