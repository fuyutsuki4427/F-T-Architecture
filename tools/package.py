"""Package only the offline runtime, UI, category dictionary and docs. Never copy databases."""
import json
import subprocess
from pathlib import Path
import zipfile
import sys
from shutil import which
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]) if len(sys.argv)>1 else root/'dist'
out.mkdir(exist_ok=True,parents=True)
version=json.loads((root/'package.json').read_text('utf8'))['version']
name=f'T-Architecture-{version}-Windows-x64'
node=Path(which('node'))
assert subprocess.check_output([node,'-p','process.version+" "+process.arch']).strip()==b'v24.14.1 x64'
lic=root/'work/NODE-LICENSE.txt'
assert lic.stat().st_size>50000
files=['package.json','启动模拟版.cmd','启动正式库.cmd','private/dictionary.json','web/index.html','docs/快速开始.md','docs/内网部署.md']
files+=['server/'+n+'.ts' for n in ['domain','main','fixtures','store','platforms']]
files+=[p.relative_to(root).as_posix() for p in (root/'web/assets').iterdir() if p.suffix in ('.css','.js','.glb')]
with zipfile.ZipFile(out/(name+'.zip'),'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
 for f in files:
  z.write(root/f,name+'/'+f)
 z.write(node,name+'/runtime/node.exe')
 z.write(lic,name+'/runtime/LICENSE.txt')
 for m in ['vue','@vue/runtime-core','@vue/runtime-dom','@vue/reactivity','@vue/shared','lucide-vue-next','three']:
  z.write(root/'node_modules'/m/'LICENSE',name+'/licenses/'+m.replace('/','-')+'.txt')
 z.writestr(name+'/使用说明.txt',b'\xef\xbb\xbf'+(root/'docs/快速开始.md').read_bytes())
print(out/(name+'.zip'))
