"""从工程内的运行时、媒体工具和本地素材构建独立版。"""
from pathlib import Path
import shutil,os
root=Path(__file__).resolve().parent
os.chdir(root)
out=root/'拾帧独立版'
runtime=root/'runtime'
if not (runtime/'拾帧.exe').exists():
    raise RuntimeError('缺少 runtime 目录，请解压完整工程包')
if (out/'resources/business').exists() or list(runtime.rglob('*.asar')):
    raise RuntimeError('输出目录或运行时中发现非独立版组件')
for component in ('拾帧.exe','resources/ffmpeg/ffmpeg.exe','resources/ffmpeg/ffprobe.exe'):
    with (runtime/component).open('rb') as stream:
        if stream.read(2)!=b'MZ':
            raise RuntimeError(f'{component} 缺少实际的 Windows 程序。请在仓库中运行 git lfs pull，或使用完整工程包。')
def copy(a,b):
    a,b=Path(a),Path(b)
    if not b.is_file() or (a.stat().st_size,a.stat().st_mtime_ns)!=(b.stat().st_size,b.stat().st_mtime_ns):
        shutil.copy2(a,b)
shutil.copytree(runtime,out,dirs_exist_ok=True,copy_function=copy)
shutil.copytree('app',out/'resources/app',dirs_exist_ok=True,copy_function=copy)
copy('icon.png',out/'resources/app-icon.png')
copy('使用说明.md',out/'使用说明.md')
print(out/'拾帧.exe')
