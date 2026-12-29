"""Offline smoke test of the Windows package with a disposable, isolated database."""
from pathlib import Path
import json, os, secrets, subprocess, socket, tempfile, time, zipfile
from contextlib import contextmanager
from urllib.request import Request, build_opener, ProxyHandler
from urllib.error import HTTPError, URLError
root=Path(__file__).resolve().parents[1]
opener=build_opener(ProxyHandler({}))
def request(url, path='/api/state', body=None, origin=None, key=None, status=200):
    headers={'Content-Type':'application/json','Origin':origin or url}
    if key: headers['X-TA-Key']=key
    req=Request(url+path,json.dumps(body).encode() if body else None,headers)
    try:
        with opener.open(req,timeout=4) as r:
            assert r.status==status
            return json.load(r) if path.startswith('/api/') else r.read()
    except HTTPError as err:
        assert err.code==status,(err.code,err.read())
@contextmanager
def start(folder,clean=False,key=None):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=str(sock.getsockname()[1])
    url='http://127.0.0.1:'+port
    env=dict(os.environ,TA_PORT=port,TA_DATA=str(folder/'trial'),TA_PROXY_KEY=key or '',TA_ORIGIN='https://trial.invalid' if key else '')
    with subprocess.Popen([folder/'runtime/node.exe','--disable-warning=ExperimentalWarning','server/main.ts']+(['--clean'] if clean else []),cwd=folder,env=env,creationflags=subprocess.CREATE_NO_WINDOW) as proc:
        try:
            for _ in range(80):
                if proc.poll() is not None: raise RuntimeError('Offline server exited early')
                try:
                    with socket.create_connection(('127.0.0.1',int(port)),timeout=.2): break
                except OSError: time.sleep(.08)
            yield url
        finally:
            proc.terminate()
            proc.wait(timeout=4)
def run():
    with tempfile.TemporaryDirectory(dir=root/'work',prefix='本机 验证 ') as temp:
        version=json.loads((root/'package.json').read_text('utf8'))['version']
        package=root/'dist'/f'T-Architecture-{version}-Windows-x64.zip'
        with zipfile.ZipFile(package) as z:
            assert not any('sqlite' in p or '/data/' in p or '/node_modules/' in p for p in z.namelist())
            z.extractall(temp)
        folder=Path(temp)/package.stem
        with start(folder) as url:
            state=request(url)
            assert len(state['boms'])==603 and state['demo'] and not state['plans']
            assert b'/assets/' in request(url,'/')
            models=list((folder/'web/assets').glob('*.glb'))
            assert len(models)==2 and all(any(p.name.startswith(k+'-') for p in models) for k in ('tractor','options'))
            for glb in models:
                assert request(url,'/assets/'+glb.name)==glb.read_bytes()
            request(url,origin='https://outside.invalid',status=403)
            request(url,'/private/dictionary.json',status=404)
            request(url,'/api/change',{'action':'retire','rev':0,'payload':{'id':'SIM-A-0001'}},origin='https://outside.invalid',status=403)
            b=state['boms'][0]
            plan=dict(base=b,items=b['items'],focus=b['items'][0],name='测试 01')
            request(url,'/api/change',dict(action='plan',payload=plan,rev=0))
        with start(folder,True) as url:
            assert request(url)['boms']==[] and request(url)['platforms']==[]
            for rev in range(2):
                b=dict(id='TEST-01',version=['S','A'][rev],items=['ABCD311010000K','0000312020000'][:2-rev])
                request(url,'/api/change',dict(action='import',payload=b,rev=rev))
            assert len(request(url,'/api/history/TEST-01')[0]['bom']['items'])==2
        with start(folder) as url:
            state=request(url)
            assert state['plans']==[plan] and len(state['boms'])==603
        secret=secrets.token_hex(24)
        with start(folder,True,secret) as url:
            origin='https://trial.invalid'
            request(url,origin=origin,status=403)
            request(url,key=secret,status=403)
            assert request(url,origin=origin,key=secret)['boms']==[b]
            s=request(url,'/api/change',dict(action='platform',payload=dict(name='Test',prefixes=['ABCD']),rev=2),origin=origin,key=secret)
            tid=s['platforms'][0]['id']
            request(url,'/api/change',dict(action='bind',payload=dict(type='vehicle',keys=['TEST-01'],platformId=tid),rev=3),origin=origin,key=secret)
        with start(folder,True) as url:
            assert request(url)['bindings']==[dict(type='vehicle',key='TEST-01',platformId=tid)]
    print('PASS: portable boot, data isolation, write, restart, history, origin, proxy key, private path exclusion')
if __name__=='__main__':run()
