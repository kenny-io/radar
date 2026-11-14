import json,time,urllib.request,subprocess,threading,sys
S=sys.argv[1]
d=json.load(open(S+'/seed.json')); links=json.load(open(S+'/links.json'))
srv=subprocess.run(['lsof','-ti','tcp:3491'],capture_output=True,text=True).stdout.split()
print('web server pid(s):', srv, '| NODE_ENV forced to production by next start; dev stubs are off')
print('local page server answers:', urllib.request.urlopen('http://127.0.0.1:3492/good.html',timeout=5).status)
def act(action, inp):
    body=json.dumps({'action':action,'input':inp,'reply':'rev'}).encode()
    req=urllib.request.Request('http://127.0.0.1:3491/api/b/%s/act'%d['bid'],data=body,headers={'content-type':'application/json','cookie':d['cookie'],'x-radar-client':'1','origin':'http://127.0.0.1:3491'},method='POST')
    t=time.time()
    try:
        r=urllib.request.urlopen(req,timeout=60); out=json.loads(r.read()); code=r.status
    except urllib.error.HTTPError as e:
        code=e.code; out=json.loads(e.read() or b'{}')
    return code, round(time.time()-t,2), json.dumps({k:v for k,v in out.items() if k not in('workspace','rev')})[:200]
def readers():
    out=[]
    for p in subprocess.run(['pgrep','-f','max-old-space-size=384'],capture_output=True,text=True).stdout.split():
        pp=subprocess.run(['ps','-o','ppid=','-p',p],capture_output=True,text=True).stdout.strip()
        if pp in srv: out.append(p)
    return out
def health():
    t=time.time(); urllib.request.urlopen('http://127.0.0.1:3491/api/health',timeout=30).read(); return (time.time()-t)*1000
print('health once, ms:', round(health(),1), round(health(),1))
print('readers that are children of the web server, before:', readers())
for name in ['good','stall','oom','good']:
    worst=[0.0]; n=[0]; stop=[False]
    def ping():
        while not stop[0]:
            try: worst[0]=max(worst[0],health()); n[0]+=1
            except Exception as e: worst[0]=float('inf')
            time.sleep(0.02)
    th=threading.Thread(target=ping); th.start()
    res=act('backlinks.recheck',{'id':links[name]})
    during=readers()
    stop[0]=True; th.join()
    print('recheck of the link on %s.html:'%name, res, '| slowest of %d health requests meanwhile: %.0f ms'%(n[0],worst[0]), '| reader children of the web server now:', during)
print('server still answers:', round(health(),1), 'ms')
