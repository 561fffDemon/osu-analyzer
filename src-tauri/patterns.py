from collections import Counter, defaultdict
from math import hypot

WEIGHTS = {'Мисс': 1.0, '50': .78, '100': .53, '150': .42, '200': .25}


def classify(mode, notes, cols, inferred=False):
    labels = []
    if mode == 'mania':
        rows = defaultdict(list)
        for t, x, _, _, _, end in notes:
            rows[t].append((min(cols - 1, max(0, int(x * cols / 512))), end))
        last = {}
        running = 0
        prev = None
        for t, row in rows.items():
            running = running + 1 if prev is not None and t-prev <= 185 else 1
            prev = t
            for lane, end in row:
                if inferred:
                    category = 'Плотные серии' if running >= 3 else 'Раздельные ноты'
                elif end > t:
                    category = 'Удержания'
                elif t-last.get(lane, -10000) <= 210:
                    category = 'Аккорд-джеки' if len(row) > 1 else 'Джеки'
                elif len(row) >= 3:
                    category = 'Аккорды'
                elif len(row) == 2:
                    category = 'Джампстрим' if running >= 3 else 'Двойные ноты'
                elif running >= 3:
                    category = 'Стримы'
                else:
                    category = 'Одиночные ноты'
                labels.append(category)
                last[lane] = t
        return labels

    run = 0
    for i, (t,x,y,kind,sound,end) in enumerate(notes):
        pt,px,py,_,ps,_ = notes[i-1] if i else (t-10000,x,y,0,0,t)
        dt = max(1,t-pt)
        run = run+1 if dt <= 180 else 1
        if mode == 'standard':
            dist = hypot(x-px,y-py)
            if kind & 2:
                category = 'Слайдеры'
            elif dist >= 135 and dt <= 420:
                category = 'Прыжки'
            elif dist <= 25 and dt <= 300:
                category = 'Стаки'
            elif run >= 5:
                category = 'Стримы'
            elif run >= 3:
                category = 'Короткие серии'
            else:
                category = 'Одиночные круги'
        elif mode == 'taiko':
            if bool(sound & 10) != bool(ps & 10):run=1
            if sound & 4:
                category = 'Большие удары'
            elif dt <= 240 and bool(sound & 10) != bool(ps & 10):
                category = 'Смена цвета'
            elif run >= 3:
                category = 'Серии одного цвета'
            else:
                category = 'Кацу' if sound & 10 else 'Дон'
        else:
            dx = x-px
            if i>=2 and dt<350 and (px-notes[i-2][1])*dx < 0 and abs(dx)>45:
                category = 'Смена направления'
            elif abs(dx)/dt > .85:
                category = 'Быстрые рывки'
            elif abs(dx)>160:
                category = 'Дальние переходы'
            elif run>=3:
                category = 'Плотные серии'
            else:
                category = 'Одиночные фрукты'
        labels.append(category)
    return labels


def diagnostics(mode, notes, events, duration, cols, lanes, converted):
    usable = [n for n in notes if 0 <= n[0] <= duration and not n[3]&8
              and not (n[3]&2 and (mode=='taiko' or (mode=='mania' and converted)))]
    inferred = converted or (mode=='mania' and not lanes)
    labels = classify(mode,usable,cols,inferred)
    index = defaultdict(list)
    for i,(t,x,_,_,_,end) in enumerate(usable):
        lane = min(cols-1,max(0,int(x*cols/512)))+1 if lanes else None
        index[(t,lane,False)].append(i)
        if end>t:
            index[(end,lane,True)].append(i)
    by_note = {}
    for event in sorted(events,key=lambda e:-WEIGHTS.get(e[4],0)):
        t,why,_,lane,grade = event
        if grade not in WEIGHTS:
            continue
        choices = index.get((t,lane,why=='Ранний отпуск'),())
        i = next((j for j in choices if j not in by_note),None)
        if i is not None:
            by_note[i]=event

    points = []
    for i,n in enumerate(usable):
        e=by_note.get(i)
        points.append((e[0] if e else n[0],labels[i],e[4] if e else None))
    points.sort(key=lambda p:p[0])
    grouped = defaultdict(list)
    for p in points:
        grouped[p[1]].append(p)

    def summary(total,counts):
        loss=sum(WEIGHTS[g]*v for g,v in counts.items())
        return dict(total=total,problems=sum(counts.values()),miss=counts['Мисс'],
                    counts=dict(counts),priority=round(loss/(total+12)**.65,4))

    def worst(group):
        windows=[]
        left=right=0
        counts=Counter()
        first=0
        for t,_,grade in group:
            if not grade:continue
            start=max(0,min(t-1500,duration-10000))
            if windows and windows[-1]['start']==start:continue
            end=min(start+10000,duration)
            while right<len(group) and group[right][0]<=end:
                g=group[right][2]
                if g:counts[g]+=1
                right+=1
            while group[left][0]<start:
                g=group[left][2]
                if g:
                    counts[g]-=1
                    if not counts[g]:del counts[g]
                left+=1
            first=max(first,left)
            while not group[first][2]:first+=1
            row=summary(right-left,counts)
            windows.append(dict(row,start=start,end=end,at=group[first][0]))
        windows.sort(key=lambda w:(-w['priority'],-w['miss'],w['start']))
        result=[]
        for w in windows:
            if all(w['start']>=other['end'] or other['start']>=w['end'] for other in result):
                result.append(w)
                if len(result)==8:break
        return result

    patterns=[]
    for label,group in grouped.items():
        row=summary(len(group),Counter(p[2] for p in group if p[2]))
        places=worst(group) if row['problems'] else []
        patterns.append(dict(row,label=label,at=places[0]['at'] if places else group[0][0]))
    patterns.sort(key=lambda r:(-r['priority'],-r['problems'],-r['total']))
    return dict(patterns=patterns,sections=worst(points),inferred=inferred,
                mapped=len(by_note),objects=len(points))
