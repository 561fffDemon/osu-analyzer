import io, base64, tempfile, struct, sys, zipfile, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src-tauri'))
from patterns import classify, diagnostics
from replay import analyse
from skins import skin_request


def obj(t,x=48,kind=1,sound=0,end=None):
    return [t,x,100,kind,sound,end or t]


class DiagnosticsTest(unittest.TestCase):
    def test_patterns(self):
        self.assertEqual(classify('mania',[obj(100),obj(210),obj(400,200,end=800)],4),
                         ['Одиночные ноты','Джеки','Удержания'])
        self.assertEqual(classify('standard',[obj(0),obj(250,300),obj(450,20,2)],0)[1:],
                         ['Прыжки','Слайдеры'])
        self.assertEqual(classify('taiko',[obj(0),obj(150,sound=2),obj(300,sound=4)],0)[1:],
                         ['Смена цвета','Большие удары'])
        self.assertEqual(classify('catch',[obj(0),obj(100,300),obj(270,100)],0)[1:],
                         ['Быстрые рывки','Смена направления'])

    def test_sections(self):
        notes=[obj(500),obj(600),obj(750),obj(22000)]
        events=[[500,'Нет нажатия',None,1,'Мисс'],[600,'Нет нажатия',None,1,'Мисс'],[22000,'Рано',-60,1,'200']]
        report=diagnostics('mania',notes,events,24000,4,True,False)
        self.assertEqual(report['sections'][0]['miss'],2)
        self.assertEqual(len(report['sections']),2)
        self.assertEqual(sum(r['problems'] for r in report['patterns']),3)
        self.assertEqual(report['mapped'],3)
        self.assertFalse(diagnostics('mania',[],events,2000,4,False,True)['sections'])
        self.assertEqual(diagnostics('mania',notes,[],24000,4,True,False)['mapped'],0)

    def test_simultaneous_notes(self):
        chord=[obj(1250),obj(1250,180),obj(1250,350)]
        report=diagnostics('mania',chord,[[1250,'Нет нажатия',None,2,'Мисс']],2000,4,True,False)
        self.assertEqual(report['sections'][0]['total'],3)
        self.assertEqual(report['patterns'][0]['label'],'Аккорды')
        self.assertEqual(report['patterns'][0]['miss'],1)

    def test_hit_times(self):
        for mode,mask in [('mania',0),('standard',1),('taiko',1),('catch',0)]:
            x=1 if mode=='mania' else 48
            data={'mode':mode,'mods':[],'miss':1,'hits':{},'life':[],
                  'frames':[[0,0,0,0],[480,x,100,mask],[550,0,0,0],[1500,0,0,0]]}
            result=analyse(data,[obj(500),obj(1000,350)],{'keys':4,'rules':['standard','taiko','catch','mania'].index(mode)})
            self.assertEqual(result['hitTimes'],[500 if mode=='catch' else 480,None])

    def test_partial_skin_does_not_replace_standard(self):
        def archive(w):
            buf=io.BytesIO()
            with zipfile.ZipFile(buf,'w') as z:
                z.writestr('skin.ini','[General]\nName: test')
                z.writestr('hitcircle.png',b'\x89PNG\r\n\x1a\n'+b'\0'*8+struct.pack('>II',w,w))
            return base64.b64encode(buf.getvalue())
        with tempfile.TemporaryDirectory() as name:
            root=Path(name)
            def upload(w):
                skin_request(dict(op='uploadSkin',scope='standard',bytes=archive(w)),root,[root,root])
            upload(128)
            with self.assertRaises(ValueError):upload(1)
            self.assertTrue((root/'custom-standard.osk').exists())
            self.assertFalse((root/'custom.osk').exists())

if __name__=='__main__':unittest.main()
