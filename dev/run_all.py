"""Every check: python dev/run_all.py   One test: python dev/run_all.py cards"""
import subprocess,sys,os,glob
here=os.path.dirname(os.path.abspath(__file__)); os.chdir(here); env={**os.environ,'PYTHONUTF8':'1'}; failed=[]
def run(*a): return subprocess.run(a,env=env,capture_output=True,text=True,encoding='utf-8')
if not os.path.exists('files/anki_new.apkg'):
    os.makedirs('files',exist_ok=True)
    for f in ('make_files.py','make_anki.py'):
        r=run(sys.executable,f)
        if r.returncode: sys.exit(r.stderr)
r=run('node','check.mjs'); print(r.stdout+r.stderr)
if r.returncode: failed.append('check.mjs')
r=run('node','unit.mjs')
if 'FAILED 0' not in r.stdout: failed.append('unit.mjs'); print(r.stdout[-2000:]+r.stderr)
for f in sorted(glob.glob(f"t_{sys.argv[1] if len(sys.argv)>1 else '*'}.py")):
    r=run(sys.executable,f); good=r.returncode==0 and 'FAILED 0' in r.stdout; print('ok  ' if good else 'FAIL',f,flush=True)
    if not good: failed.append(f); print('\n'.join(l for l in r.stdout.splitlines() if 'FAIL' in l)+r.stderr[-1500:])
print('All good' if not failed else 'To fix: '+', '.join(failed)); sys.exit(bool(failed))
