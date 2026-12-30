from pathlib import Path
import collections, filecmp, json, os, subprocess, sys, tempfile, zipfile
root=Path(__file__).resolve().parent
os.chdir(root)
out=root/'拾帧独立版'
assert not list(out.rglob('*.asar')) and not (out/'resources/business').exists()
for f in Path('app').iterdir():
    if not f.is_file(): continue
    assert filecmp.cmp(f,out/'resources'/f,shallow=False),f.name
    if f.suffix in ['.js','.cjs']:
        subprocess.run(['node','--check',f],check=True)
        code=f.read_text('utf8')
        for term in ['business.cjs','sanjv','在线工作台','三聚','app.asar']:
            assert term not in code,(f.name,term)
lib=Path('runtime/resources/library')
files=[p for p in lib.rglob('*') if p.is_file()]
assert collections.Counter(x.parent.name for x in files)==dict(stickers=454,lightfx=166,transitions=166,textures=304,masks=166,bgm_mixkit=103)
for f in files:
    assert filecmp.cmp(f,out/f.relative_to('runtime'),shallow=False)
with tempfile.TemporaryDirectory(dir=root,prefix='qa-') as tmp:
    assert Path(tmp).resolve().parent==root
    subprocess.run([out/'拾帧.exe','--test-shizhen'],check=True,timeout=100,env={**os.environ,'TMP':tmp,'TEMP':tmp},creationflags=subprocess.CREATE_NO_WINDOW)
result=json.loads(Path('probe.json').read_text('utf8'))
assert result['windows']==1 and result['title']=='拾帧' and len(set(result['pages']))==21
assert result['integration']['count']==1359 and result['integration']['dedup']=='已完成'
assert result['integration']['accessResume']
assert result['integration']['savedTitles']==3
assert result['integration']['quickROI']=='-6.79-20%-1.1'
assert result['integration']['recognized']=='已识别 2 条链接'
assert result['compass']['total']==100 and '全类目选品' in result['pages']
assert '一刀不剪' in result['pages'] and '开始溯源' in result['home']
print('PASS',result['pages'],flush=True)

def package(name,paths):
    with zipfile.ZipFile(name,'w',zipfile.ZIP_DEFLATED,compresslevel=2) as z:
        for p in paths:
            if p.is_file():z.write(p,p.relative_to(root))
    with zipfile.ZipFile(name) as z:
        assert not any(x.endswith(('.asar','business.cjs')) for x in z.namelist())
        assert z.testzip() is None
        print(name,len(z.namelist()),Path(name).stat().st_size,flush=True)
if '--pack' in sys.argv:
    package('拾帧独立版-Windows.zip',out.rglob('*'))
    package('拾帧独立版-完整工程.zip',list((root/'app').rglob('*'))+list((root/'runtime').rglob('*'))+[root/name for name in ['build.py','test.cjs','verify.py','README.md','使用说明.md','home.png','icon.png','probe.json','library.png','advanced.png','trace.png','trace-test.cjs','rank-test.cjs','selection.png','rank-preview.png']])
