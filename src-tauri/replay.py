from contextlib import closing
import bisect, collections, hashlib, io, json, lzma, math, os, re, sqlite3, struct, sys
from pathlib import Path

LIMIT = 32 * 1024 * 1024
ROOT = Path(__file__).resolve().parents[1] / '.local'
DB = ROOT / 'index.sqlite3'
IMPORTS = ROOT / 'imports'
MODS = 'NF EZ TD HD HR SD DT RX HT NC FL AT SO AP PF 4K 5K 6K 7K 8K FI RD CN TP 9K CO 1K 3K 2K V2 MR'.split()
MODES = ['standard','taiko','catch','mania']

def unpack_lz(data, limit=LIMIT):
    dec = lzma.LZMADecompressor(format=lzma.FORMAT_ALONE, memlimit=96*1024**2)
    result = dec.decompress(data, max_length=limit+1)
    if len(result)>limit or not dec.eof:
        raise ValueError('Повреждённый или слишком большой блок LZMA')
    return result

def results(mode, counts, extra=None):
    g,o,h,p,k,m = counts
    stats=(extra or {}).get('statistics',{})
    mx=(extra or {}).get('maximum_statistics',{})
    if mode==0:
        hits={'300':g,'100':o,'50':h,'Мисс':m}
        num,den=300*g+100*o+50*h,300*(g+o+h+m)
        for key,weight,label in [('large_tick_hit',30,'Тики'),('slider_tail_hit',150,'Хвосты')]:
            if mx.get(key):
                hits[label]=stats.get(key,0)
                hits['− '+label]=max(0,mx[key]-hits[label])
                num+=weight*hits[label]
                den+=weight*mx[key]
    elif mode==1:
        hits={'300':g,'150':o,'Мисс':m}
        num,den=2*g+o,2*(g+o+m)
    elif mode==2:
        hits={'Фрукты':g,'Капли':o,'Мелкие':h,'− мелкие':k,'Мисс':m}
        num,den=g+o+h,g+o+h+k+m
    else:
        hits={'MAX':p,'300':g,'200':k,'100':o,'50':h,'Мисс':m}
        perfect=305 if mx.get('perfect') else 300
        num,den=perfect*p+300*g+200*k+100*o+50*h,perfect*sum(counts)
    return hits,round(100*num/den,4) if den else 0

def parse(f, full=False):
    def get(fmt):
        return struct.unpack('<'+fmt,f.read(struct.calcsize('<'+fmt)))
    def string():
        flag=get('B')[0]
        if not flag:return ''
        if flag!=11:raise ValueError('Некорректная строка')
        n=0
        for i in range(4):
            b=get('B')[0]
            n|=(b&127)<<(7*i)
            if b<128:
                if n>4194304:break
                return f.read(n).decode('utf8','replace')
        raise ValueError('Длина строки')
    mode,version=get('Bi')
    md=string().lower()
    if mode>3 or not re.fullmatch('[a-f0-9]{32}',md):raise ValueError('Неверный заголовок .osr')
    player=string()[:128]
    string()
    *counts,score,combo,fc,mask=get('6HIHBI')
    life=string()
    ticks,n=get('qi')
    if not 0<n<=LIMIT:raise ValueError('Нет данных реплея')
    pos=f.tell()
    f.seek(0,2)
    if f.tell()<pos+n:raise ValueError('Файл обрезан')
    f.seek(pos+n)
    tail=f.read(8)
    if mask & (1<<23):f.read(8)
    extra={}
    block=f.read(4) if version>=30000000 else b''
    if len(block)==4:
        size=struct.unpack('<I',block)[0]
        if size:
            if size>2**20:raise ValueError('Размер метаданных')
            extra=json.loads(unpack_lz(f.read(size),2**20))
    mods=[v for i,v in enumerate(MODS) if mask>>i&1]
    if 'NC' in mods and 'DT' in mods:mods.remove('DT')
    if 'PF' in mods and 'SD' in mods:mods.remove('SD')
    if extra.get('mods'):mods=[v['acronym'] for v in extra['mods']]
    hits,acc=results(mode,counts,extra)
    rid=hashlib.sha256(str((md,mode,player,ticks,counts,score)).encode()).hexdigest()
    d=dict(id=rid,md=md,mode=MODES[mode],player=player,date=(ticks-621355968000000000)//10000,
           mods=mods,combo=combo,score=score,miss=counts[5],hits=hits,acc=acc,version=version,
           rank=extra.get('rank',''),statistics=extra.get('statistics',{}))
    if full:
        f.seek(pos)
        raw=unpack_lz(f.read(n))
        frames=[]
        t=0
        for item in raw.split(b','):
            if not item.strip():continue
            delta,x,y,keys=item.split(b'|')[:4]
            if delta==b'-12345':continue
            t+=int(delta)
            x,y=float(x),float(y)
            if not (math.isfinite(x) and math.isfinite(y)):continue
            frames.append([t,round(x,2),round(y,2),int(keys)])
            if len(frames)>500000:raise ValueError('Слишком много кадров')
        if not frames:raise ValueError('Нет кадров')
        frames.sort(key=lambda a:a[0])
        d['frames']=frames
        d['life']=[[int(t),float(h)] for t,h in re.findall(r'(-?\d+)\|([0-9.]+)',life)]
    return d

def map_info(raw):
    text=raw.partition(b'[HitObjects]')[0].decode('utf-8-sig','replace')
    meta={}
    for line in text.splitlines():
        key,sep,val=line.partition(':')
        if sep and key.strip() in ('Title','Artist','Version','Mode','CircleSize','OverallDifficulty'):
            meta[key.strip()]=val.strip()[:250]
    return dict(title=meta.get('Title',''),artist=meta.get('Artist',''),diff=meta.get('Version',''),
                keys=round(float(meta.get('CircleSize','4'))),rules=int(meta.get('Mode','0')),od=float(meta.get('OverallDifficulty','5')))

def roots(opt):
    defaults=[Path(os.environ['LOCALAPPDATA'])/'osu!',Path(os.environ['APPDATA'])/'osu']
    return [Path(os.path.expandvars(p)) if p and Path(os.path.expandvars(p)).is_absolute() else defaults[i]
            for i,p in enumerate([opt.get('source0'),opt.get('source1')])]

def entries(folder):
    try:
        with os.scandir(folder) as it:
            yield from it
    except (FileNotFoundError,NotADirectoryError,PermissionError):
        return

def candidates(opt):
    stable,lazer=roots(opt)
    for folder,src,pattern in [(IMPORTS,'import','.osr'),(stable/'Songs','songs','.osu'),
                                (lazer/'files','lazer',None)]:
        for entry in entries(folder):
            if src=='import':
                if entry.name.lower().endswith(pattern):yield entry,src
            elif entry.is_dir():
                if src=='songs':
                    for child in entries(entry.path):
                        if child.name.lower().endswith(pattern):yield child,src
                else:
                    for part in entries(entry.path):
                        if not part.is_dir():continue
                        for child in entries(part.path):
                            if len(child.name)==64 and re.fullmatch('[a-fA-F0-9]{64}',child.name):
                                yield child,src
    if opt.get('stable',True):
        for folder in (stable/'Replays',stable/'Data/r',stable):
            for entry in entries(folder):
                if entry.name.lower().endswith('.osr'):yield entry,'stable'
    if opt.get('lazer',True):
        for entry in entries(lazer/'exports'):
            if entry.name.lower().endswith('.osr'):yield entry,'exports'

def inspect_file(path,src):
    with path.open('rb') as f:
        b=f.read(64)
        if b[5:7]==b'\x0b ' and b[0]<4:
            f.seek(0)
            d=parse(f)
            return 'replay',d
        if src in ('songs','lazer') and b.lstrip(b'\xef\xbb\xbf \r\n').startswith(b'osu file format'):
            f.seek(0)
            raw=f.read()
            return 'map',dict(md=hashlib.md5(raw).hexdigest(),**map_info(raw))
        if path.suffix.lower()=='.osr':raise ValueError('Не .osr')
        return '-',{}

def scan(db,opt):
    old={r[0]:r[1:] for r in db.execute('select path,stamp,kind,payload from files')}
    maps,items,seen={}, {},set()
    bad=0
    for p,src in candidates(opt):
        key=p.path
        try:
            st=p.stat()
            stamp=f'{st.st_size}:{st.st_mtime_ns}'
            if st.st_size>LIMIT or st.st_size<7:continue
            seen.add(key)
            if key in old and old[key][0]==stamp:
                _,kind,payload=old[key]
                if kind=='-':continue
                d=json.loads(payload)
            else:
                kind,d=inspect_file(Path(key),src)
                db.execute('insert or replace into files values(?,?,?,?)',(key,stamp,kind,json.dumps(d,ensure_ascii=False)))
            if kind=='map':maps[d['md']]=d
            if kind=='replay' and (src!='lazer' or opt.get('lazer',True)):
                d['source']=src
                items.setdefault(d['id'],d)
        except (ValueError,TypeError,KeyError,IndexError,OSError,EOFError,struct.error,lzma.LZMAError,OverflowError,AttributeError):
            bad+=1
    db.executemany('delete from files where path=?',[(p,) for p in old.keys()-seen])
    for d in items.values():
        d.update(maps.get(d['md'],{}))
    db.commit()
    return dict(records=sorted(items.values(),key=lambda d:d['date'],reverse=True),bad=bad,
                paths=[str(p) for p in roots(opt)],size=DB.stat().st_size)


def objects(raw):
    notes=[]
    for line in raw.decode('utf-8-sig','replace').partition('[HitObjects]')[2].splitlines():
        if line.startswith('['):break
        parts=line.split(',')
        if len(parts)<5 or line.startswith('//'):continue
        x,y,t,typ,sound=map(int,parts[:5])
        end=int(parts[5].split(':')[0]) if typ&128 else t
        notes.append([t,x,y,typ,sound,end])
    return sorted(notes)

def analyse(d,notes,meta):
    mode=d['mode']
    mods=d['mods']
    frames=d.pop('frames')
    converted=meta.get('rules')!=MODES.index(mode)
    cols=next((int(v[0]) for v in mods if re.fullmatch('[1-9]K',v)),meta.get('keys',4) if not converted else 0)
    if mode=='mania':
        cols=cols or max((int(x).bit_length() for t,x,y,k in frames if t>=0 and 0<=x<65536),default=4)
        cols=min(18,max(1,cols))
    else:cols=0
    randomised=any(v in mods for v in ('RD','MR','MIRROR','DA'))
    lanes=mode=='mania' and not converted and not randomised and cols==meta.get('keys')
    keys=collections.defaultdict(list)
    presses=[]
    track=[]
    prev=0
    for t,x,y,k in frames:
        mask=int(x) if cols else k
        if cols and (mask<0 or mask>=1<<cols):mask=0
        if mode=='standard':mask=int(bool(k&5))+2*int(bool(k&10))
        if mode=='taiko':mask=k&15
        rising=mask & ~prev
        if cols:
            for j in range(cols):
                if rising>>j&1:
                    keys[j].append(t)
                    presses.append(t)
        elif rising:presses.append(t)
        if mask!=prev or not track or (not cols and t-track[-1][0]>=15):
            track.append([t,mask,x,y])
        prev=mask
    times=[f[0] for f in track]
    duration=max(1,frames[-1][0])
    errors=[]
    offsets=[]
    if not notes:
        reason='Нет локальной карты с совпадающим MD5. Показаны только записанные действия.'
    elif converted:
        reason='Конвертированная карта. Сравнение по времени исходных объектов без восстановления раскладки.'
    else:
        reason='Оценка по входным данным и объектам карты. Счётчики взяты из реплея.'
    if randomised:reason+=' Модификаторы могут менять расположение объектов.'
    od=meta.get('od',5)
    if 'HR' in mods:od=min(10,od*1.4)
    if 'EZ' in mods:od/=2
    radius=max(8,54.4-4.48*meta.get('keys',5))
    window={'mania':max(80,151-3*od),'taiko':max(35,120-8*od),'standard':max(60,200-10*od),'catch':80}[mode]
    early_window=math.floor(188-3*od)+0.5 if lanes else window
    used=set()
    cursors=[0]*cols
    hit_times=[None]*len(notes)
    for ni,(t,x,y,typ,sound,end) in enumerate(notes):
        if t<0 or t>duration+100 or typ&8:continue
        if converted and mode=='mania' and typ&2:continue
        i=max(0,bisect.bisect_right(times,t)-1)
        if mode=='catch':
            dx=abs(track[i][2]-x)
            if dx>radius*1.5:errors.append([t,'Ловец в стороне',round(dx),None])
            else:hit_times[ni]=t
            continue
        lane=min(cols-1,max(0,int(x*cols/512))) if lanes else -1
        stream=keys[lane] if lanes else presses
        if lanes:
            j=cursors[lane]
            while j<len(stream) and stream[j]<t-early_window:j+=1
            cursors[lane]=j
            cand=(j,) if j<len(stream) and stream[j]<=t+window else ()
        else:
            left=bisect.bisect_left(stream,t-window)
            right=bisect.bisect_right(stream,t+window)
            cand=[j for j in range(left,right) if j not in used]
        label='Нет нажатия'
        if mode=='standard' and not randomised:
            def distance(j):
                _,_,cx,cy=track[bisect.bisect_left(times,stream[j])]
                return math.hypot(cx-x,cy-(384-y if 'HR' in mods else y))
            if cand:
                label='Курсор вне круга'
                cand=[j for j in cand if distance(j)<=radius]
        if mode=='taiko' and not converted:
            if typ&2:continue
            if cand:
                label='Другой цвет удара'
                cand=[j for j in cand if track[bisect.bisect_left(times,stream[j])][1] & (10 if sound&10 else 5)]
        if not cand:
            errors.append([t,label,None,lane+1 if lanes else None])
            continue
        j=cand[0] if lanes else min(cand,key=lambda j:abs(stream[j]-t))
        if lanes:cursors[lane]=j+1
        else:used.add(j)
        delta=stream[j]-t
        if lanes and delta < -window:
            errors.append([t,'Слишком рано',delta,lane+1])
            continue
        hit_times[ni]=stream[j]
        offsets.append(delta)
        if lanes and end>t+120 and end<=duration:
            held=track[max(0,bisect.bisect_right(times,end-100)-1)][1]>>lane&1
            if not held:errors.append([end,'Ранний отпуск',None,lane+1])
        if abs(delta)>{"mania":64-3*od,"standard":80-6*od,"taiko":50-3*od}.get(mode,window):errors.append([t,'Поздно' if delta>0 else 'Рано',delta,lane+1 if lanes else None])
    if not notes and d['life']:
        for (pt,h),(t,v) in zip(d['life'],d['life'][1:]):
            if v<h-.08:errors.append([t,'Снижение HP',None,None])
    judgments=rank_errors(d,errors,od)
    report=diagnostics(mode,notes,judgments,duration,cols,lanes,converted)
    return dict(reportVersion=3,report=report,hitTimes=hit_times if not converted and not randomised else [],judgements=judgments,duration=duration,errors=sorted(errors,key=lambda e:e[0]),track=track,cols=cols,
                lanes=lanes,notes=notes if not converted and not randomised else [],
                offset=round(sum(offsets)/len(offsets),1) if offsets else None,
                reason=reason,actions=len(presses),samples=len(frames),life=d['life'])

def detail(db,rid,raw_json=False):
    row=db.execute("select payload from analysis where id=? and json_extract(payload,'$.reportVersion')=3",(rid,)).fetchone()
    if row:
        return row[0] if raw_json else json.loads(row[0])
    found=db.execute("select path from files where kind='replay' and json_extract(payload,'$.id')=?",(rid,)).fetchone()
    if not found:raise ValueError('Обновите список реплеев')
    with open(found[0],'rb') as f:d=parse(f,True)
    if d['id']!=rid:raise ValueError('Файл изменился. Обновите список.')
    m=db.execute("select path,payload from files where kind='map' and json_extract(payload,'$.md')=?",(d['md'],)).fetchone()
    notes,meta=[],{}
    if m:
        raw=Path(m[0]).read_bytes()
        if hashlib.md5(raw).hexdigest()==d['md']:
            notes=objects(raw)
            meta=json.loads(m[1])
    result=analyse(d,notes,meta)
    if notes or raw_json:
        payload=json.dumps(result,separators=(',',':'),ensure_ascii=False,allow_nan=False)
    if notes:
        db.execute('insert or replace into analysis values(?,?)',(rid,payload))
        db.commit()
    return payload if raw_json else result


def new_files(opt,since):
    stable,lazer=roots(opt)
    for folder in (stable/'Data/r',stable/'Replays',stable):
        for entry in entries(folder):
            if entry.name.lower().endswith('.osr'):
                yield entry,'stable'
    for first in entries(lazer/'files'):
        if not re.fullmatch('[a-fA-F0-9]',first.name):continue
        for second in entries(first.path):
            if not re.fullmatch('[a-fA-F0-9]{2}',second.name):continue
            if second.stat().st_mtime<since:continue
            for entry in entries(second.path):
                if len(entry.name)==64:yield entry,'lazer'


def recent(db,opt):
    since=opt['since']/1000-3
    expected=opt.get('md','').lower()
    candidates_new=[]
    for entry,source in new_files(opt,since):
        try:
            st=entry.stat()
            if st.st_mtime<since or not 40<st.st_size<=LIMIT:continue
            path=Path(entry.path)
            with path.open('rb') as f:
                if f.read(7)[5:7]!=b'\x0b ':continue
                f.seek(0)
                d=parse(f)
            if expected and d['md']!=expected:continue
            if opt.get('mode') and d['mode']!=opt['mode']:continue
            if opt.get('player') and d['player'].casefold()!=opt['player'].casefold():continue
            candidates_new.append((st.st_mtime,path,source,d,st))
        except (ValueError,TypeError,KeyError,IndexError,OSError,EOFError,struct.error,lzma.LZMAError,OverflowError,AttributeError):
            continue
    for _,path,src,d,st in sorted(candidates_new,reverse=True):
        if opt.get('exclude') and d['id'] in opt['exclude']:continue
        with path.open('rb') as f:parse(f,True)
        db.execute('insert or replace into files values(?,?,?,?)',(str(path),f'{st.st_size}:{st.st_mtime_ns}','replay',json.dumps(d)))
        info=db.execute("select payload from files where kind='map' and json_extract(payload,'$.md')=?",(d['md'],)).fetchone()
        if info:d.update(json.loads(info[0]))
        d['source']=src
        db.commit()
        return d
    return None

def rank_errors(d,errors,od):
    groups=collections.defaultdict(list)
    for event in errors:
        t,label,v,col=event
        if label=='Снижение HP':
            groups['HP'].append(event)
            continue
        if label not in ('Рано','Поздно'):grade='Мисс'
        elif d['mode']=='mania':
            grade='200' if abs(v)<=97-3*od else '100' if abs(v)<=127-3*od else '50'
        elif d['mode']=='standard':grade='100' if abs(v)<=140-8*od else '50'
        else:grade='150'
        groups[grade].append(event)
    result=[]
    for grade in ('Мисс','200','150','100','50','HP'):
        items=groups[grade]
        if grade=='Мисс':items.sort(key=lambda e:e[1]=='Ранний отпуск')
        else:items.sort(key=lambda e:-abs(e[2] or 0))
        cap=d['miss'] if grade=='Мисс' else d['hits'].get(grade,len(items))
        result.extend([*event,grade] for event in sorted(items[:cap],key=lambda e:e[0]))
    return result

def main(req,raw_detail=False):
    import base64
    ROOT.mkdir(exist_ok=True)
    op=req['op']
    if op in ('skin','uploadSkin'):
        return skin_request(req,ROOT,roots(req))
    if op=='import':
        raw=base64.b64decode(req['bytes'],validate=True)
        if len(raw)>LIMIT:raise ValueError('Лимит файла 32 МБ')
        d=parse(io.BytesIO(raw),True)
        IMPORTS.mkdir(exist_ok=True)
        path=IMPORTS/(d['id']+'.osr')
        if not path.exists():
            temp=path.with_suffix('.tmp')
            temp.write_bytes(raw)
            temp.replace(path)
        return d['id']
    with closing(sqlite3.connect(DB,timeout=30)) as db:
        db.execute('create table if not exists files(path text primary key,stamp text,kind text,payload text)')
        db.execute('create table if not exists analysis(id text primary key,payload text)')
        db.execute("create index if not exists by_replay on files(json_extract(payload,'$.id')) where kind='replay'")
        db.execute("create index if not exists by_map on files(json_extract(payload,'$.md')) where kind='map'")
        if op=='recent':return recent(db,req)
        if op=='scan':return scan(db,req)
        if op=='clear':
            db.execute('delete from files')
            db.execute('delete from analysis')
            db.commit()
            db.execute('vacuum')
        if op in ('clear','size'):return DB.stat().st_size
        if op=='detail':return detail(db,req['id'],raw_detail)
        raise ValueError('Неизвестный запрос')

if __name__!='__main__':
    from skins import skin_request
    from patterns import diagnostics
if __name__=='__main__':
    result=main(request,raw_detail=True)
    print(result if request['op']=='detail' else json.dumps(result,ensure_ascii=False,allow_nan=False,separators=(',',':')))
