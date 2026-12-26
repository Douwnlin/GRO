#!/usr/bin/env python3
"""Builds GRO from source/.   python3 source/build/build.py X.Y.Z [--installer]
Web app    -> repo root (what Cloudflare serves)
Windows    -> desktop/ (update package and update.json; with --installer also GRO-Setup-<shell version>.exe)"""
import glob, hashlib, json, os, re, shutil, subprocess, sys, tempfile, zipfile
SRC = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); ROOT = os.path.dirname(SRC)
V = sys.argv[1]; assert re.fullmatch(r'\d+\.\d+\.\d+', V), 'version must look like 1.2.3'
s = lambda *p: os.path.join(SRC, *p)
tmp = tempfile.mkdtemp()

# web app: shared files + web files, with fingerprints of every script
web, out = os.path.join(tmp, 'web'), os.path.join(tmp, 'out')
shutil.copytree(s('app'), web); shutil.copytree(s('web'), web, dirs_exist_ok=True)
subprocess.run([sys.executable, s('build', 'mkpwa.py'), web, out], check=True)
sw = os.path.join(out, 'sw.js'); t = open(sw).read(); open(sw, 'w').write(re.sub(r'gro-\d+\.\d+\.\d+', 'gro-' + V, t))
for f in os.listdir(out): shutil.copy(os.path.join(out, f), os.path.join(ROOT, f))

# Windows page files: the same shared files and the same sign-in screen
desk = os.path.join(tmp, 'desk')
shutil.copytree(s('app'), desk)
for f in ['web/vault.js', 'web/icon-192.png', 'desktop/index.html']: shutil.copy(s(*f.split('/')), desk)
open(os.path.join(desk, 'version.json'), 'w').write(json.dumps({'version': V, 'native': 1}))
dd = os.path.join(ROOT, 'desktop'); os.makedirs(dd, exist_ok=True)
for old in glob.glob(dd + '/gro-web-*.zip'): os.remove(old)
zp = os.path.join(dd, f'gro-web-{V}.zip')
with zipfile.ZipFile(zp, 'w', zipfile.ZIP_DEFLATED) as z:
    for f in sorted(os.listdir(desk)): z.write(os.path.join(desk, f), f)
sha = hashlib.sha256(open(zp, 'rb').read()).hexdigest()
open(os.path.join(dd, 'update.json'), 'w').write(json.dumps({'version': V, 'url': os.path.basename(zp), 'sha256': sha}, indent=1))
open(os.path.join(dd, 'version.json'), 'w').write(json.dumps({'version': V, 'native': 1}))

if '--installer' in sys.argv:
    stage = os.path.join(tmp, 'inst'); app = os.path.join(stage, 'app'); shutil.copytree(desk, app)
    for f in ['main.js', 'higgsfield.js', 'preload.js', 'package.json', 'icon.ico']: shutil.copy(s('desktop', f), app)
    subprocess.run(['npm', 'install', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--no-package-lock'], cwd=app, check=True)
    for f in ['install.ps1', 'installer.nsi', 'icon.ico']: shutil.copy(s('desktop', f), stage)
    subprocess.run(['makensis', '-V2', 'installer.nsi'], cwd=stage, check=True)
    for old in glob.glob(dd + '/GRO-Setup-*.exe'): os.remove(old)
    for f in glob.glob(stage + '/GRO-Setup-*.exe'): shutil.copy(f, dd)
shutil.rmtree(tmp); print('built', V)
