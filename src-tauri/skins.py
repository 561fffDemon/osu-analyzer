import base64, io, re, struct, zipfile
from pathlib import Path

def key(name):
    return name.replace('\\','/').strip().lower().lstrip('./')

def decode(raw):
    for encoding in ['utf-8-sig','utf-16','cp1251']:
        try:return raw.decode(encoding)
        except UnicodeError:pass
    return raw.decode('utf-8','replace')

def read_skin(source, count, mode):
    archive=None
    if isinstance(source,Path) and source.is_dir():
        folder=source.resolve()
        files={key(p.relative_to(folder).as_posix()):p for p in source.rglob('*')
               if p.suffix.lower() in ('.ini','.png') and p.resolve().is_relative_to(folder)}
        def read(p):
            return p.read_bytes() if p.stat().st_size<=4*1024**2 else b''
    else:
        archive=zipfile.ZipFile(source)
        files={key(i.filename):i for i in archive.infolist() if i.file_size<=4*1024**2}
        def read(p):return archive.read(p)
    try:
        index=next((k for k in sorted(files,key=len) if k=='skin.ini' or k.endswith('/skin.ini')),None)
        prefix=index[:-8] if index else ''
        ini=decode(read(files[index])) if index else ''
        section=''
        blocks=[]
        general={}
        for line in ini.splitlines():
            line=line.split('//',1)[0].strip()
            if line.startswith('['):
                section=line.lower()
                if section=='[mania]':blocks.append({})
            elif ':' in line:
                k,v=line.split(':',1)
                if section=='[mania]':blocks[-1][k.lower().strip()]=v.strip()
                elif section=='[general]':general[k.lower().strip()]=v.strip()
        config=next((b for b in blocks if b.get('keys')==str(count)),{})
        sprites={}
        images={}
        def add(slot,*names):
            for name in names:
                if not name:continue
                stem=prefix+key(name).removesuffix('.png')
                for suffix in ('@2x.png','.png','-0@2x.png','-0.png','0.png'):
                    path=stem+suffix
                    if path not in files:continue
                    if path not in images:
                        blob=read(files[path])
                        if not blob.startswith(b'\x89PNG\r\n\x1a\n') or len(blob)<24:continue
                        w,h=struct.unpack('>II',blob[16:24])
                        if not 1<w*h<=4096**2:continue
                        images[path]=base64.b64encode(blob).decode()
                    sprites[slot]=path
                    return
        if mode=='mania':
            for j in range(count):
                kind='S' if j*2==count-1 else str(1+min(j,count-1-j)%2)
                for suffix in ('','H','L','T'):
                    add(str(j)+suffix,config.get('noteimage'+str(j)+suffix.lower()),'mania-note'+kind+suffix,'mania-note1'+suffix)
                add('up'+str(j),config.get('keyimage'+str(j)),'mania-key'+kind)
                add('down'+str(j),config.get('keyimage'+str(j)+'d'),'mania-key'+kind+'D')
        elif mode=='standard':
            for kind in ('hitcircle','hitcircleoverlay','approachcircle','cursor','sliderstartcircle','sliderstartcircleoverlay'):add(kind,kind)
        elif mode=='taiko':
            add('don','taikohitcircle','taiko-hitcircle')
            add('overlay','taikohitcircleoverlay','taiko-hitcircleoverlay')
        elif mode=='catch':
            add('fruit','fruit-apple','fruit-orange')
            add('catcher','fruit-catcher-idle','fruit-catcher')
        return dict(name=general.get('name','Скин')[:96],sprites=sprites,images=images)
    finally:
        if archive:archive.close()

def skin_request(req,root,paths):
    stable,lazer=paths
    scope=req.get('scope','all')
    if scope not in ('mania','standard','taiko','catch','all'):raise ValueError('Неизвестный режим')
    saved=root/('custom.osk' if scope=='all' else 'custom-'+scope+'.osk')
    if req['op']=='uploadSkin':
        raw=base64.b64decode(req['bytes'],validate=True)
        if len(raw)>67108864:raise ValueError('Лимит .osk — 64 МБ')
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            if not any(key(k).replace('@2x','').endswith(('skin.ini','hitcircle.png','mania-note1.png','fruit-apple.png','fruit-catcher.png')) for k in z.namelist()):
                raise ValueError('Не найден skin.ini или спрайты osu!')
        if scope!='all':
            slots=read_skin(io.BytesIO(raw),4,scope)['sprites']
            if scope=='standard' and not any(k in slots for k in ('hitcircle','hitcircleoverlay')):
                raise ValueError('В архиве нет кругов standard. Текущий скин сохранён.')
            if scope in ('taiko','catch') and not slots:raise ValueError('В архиве нет текстур выбранного режима')
        tmp=saved.with_suffix('.tmp')
        tmp.write_bytes(raw)
        tmp.replace(saved)
        return True
    count=max(1,min(18,int(req.get('cols') or 4)))
    mode=req.get('mode','mania')
    client=req.get('client','lazer')
    if req.get('custom'):
        if not saved.exists():raise ValueError('Загрузите .osk в настройках')
        return read_skin(saved,count,mode)
    name=req.get('name','').strip().casefold()
    if client=='stable':
        if not name:
            for cfg in stable.glob('osu!.*.cfg'):
                match=re.search(r'(?im)^Skin\s*=\s*(.+)$',decode(cfg.read_bytes()))
                if match:
                    name=match[1].strip().casefold()
                    break
        folder=stable/'Skins'
        if folder.is_dir():
            for p in folder.iterdir():
                if p.name.casefold()==name and p.is_dir() and not p.is_symlink():
                    return read_skin(p,count,mode)
    exports=sorted((lazer/'exports').glob('*.osk'),key=lambda p:p.stat().st_mtime,reverse=True)
    for path in exports:
        if name and name not in path.stem.casefold():continue
        try:
            result=read_skin(path,count,mode)
            if result['sprites']:
                result['name']+=' · экспорт'
                return result
        except (OSError,ValueError,zipfile.BadZipFile):continue
    return dict(name='Кольца · нет спрайтов',sprites={},images={})
