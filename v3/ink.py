
import subprocess,json,re,unicodedata,math,sys
from pathlib import Path
from PIL import Image,ImageFont,ImageDraw,features
from fontTools.ttLib import TTFont
assert features.check_feature('raqm'), 'libraqm required for Arabic and Indic shaping'
import csv
rtl_codes={'ara','ckb','fas','heb','pus','uig','urd','yid'}
cjk={'jpn':'Noto Sans CJK JP','yue':'Noto Sans CJK TC','cmn':'Noto Sans CJK SC','kor':'Noto Sans CJK KR'}
script_defaults={
 'ara':'Noto Naskh Arabic','ckb':'Noto Sans Arabic','fas':'Noto Naskh Arabic','pus':'Noto Naskh Arabic',
 'uig':'Noto Sans Arabic','urd':'Noto Nastaliq Urdu','heb':'Noto Sans Hebrew','yid':'Noto Sans Hebrew',
 'dzo':'Noto Serif Tibetan','chr':'Noto Sans Cherokee','amh':'Noto Sans Ethiopic','tir':'Noto Sans Ethiopic',
 'asm':'Noto Sans Bengali','ben':'Noto Sans Bengali','mya':'Noto Sans Myanmar','guj':'Noto Sans Gujarati',
 'khm':'Noto Sans Khmer','lao':'Noto Sans Lao','mal':'Noto Sans Malayalam','ori':'Noto Sans Oriya',
 'pan':'Noto Sans Gurmukhi','sin':'Noto Sans Sinhala','tam':'Noto Sans Tamil','tel':'Noto Sans Telugu'}
with open('phrases.tsv',encoding='utf-8',newline='') as src:
 rows=list(csv.DictReader(src,delimiter='\t'))
languages=[]
for i,row in enumerate(rows):
 code,name,t,note=(row[k].strip() for k in ('code','language','phrase','variant'))
 assert re.fullmatch('[a-z]{3}',code) and name and t
 fam=cjk.get(code,script_defaults.get(code,'Noto Serif'))
 languages.append(dict(id=i,code=code,name=name,phrase=unicodedata.normalize('NFC',t),
                       variant=note,font=fam,rtl=code in rtl_codes))
assert len({e['code'] for e in languages})==len(languages)
glyphs=list(dict.fromkeys("aBRjZΩθλμψΞДЯЮзчКйɮŋÆßåÉøعجحدبشيغمرظפצשקנאבदघञसरमपकचऋকঙজরভলছঅತಮಳಸಜರಕஅழமதநஎஉఘజణతరలఱപ്രണയമൻรักดลภวณฐააგთყფწխվհթԺԸ文愛月花山雨春光森言夢永あのゆさそつむシリエナコル한글봄꽃별달사뷔შწფقزشةአሀፍለገ"))
fc={}
cmaps={}
def use_font(fam,phrase):
 chars=tuple(ord(c) for c in phrase if unicodedata.category(c)[0] not in 'ZC')
 base=fam
 choices=[base,base+':'+'charset='+','.join(f'{c:x}' for c in chars),':charset='+','.join(f'{c:x}' for c in chars)]
 for choice in choices:
  if choice not in fc:
   out=subprocess.check_output(['fc-match','-f','%{file}|%{index}',choice],stderr=subprocess.DEVNULL,text=True)
   f,i=out.rsplit('|',1);fc[choice]=(f,int(i or 0)&65535)
  f,i=fc[choice]
  if (f,i) not in cmaps:
   tt=TTFont(f,fontNumber=i,lazy=True)
   cmaps[f,i]=set(tt.getBestCmap().keys())
  if set(chars)<=cmaps[f,i]:return f,i
 raise RuntimeError((fam,phrase,chars))
# Preserve the small plant atlas. Render full-resolution, shaped masks only
# for the phrase that lifts off the petal in Read mode.
if '--read-only' in sys.argv:
 atlas=json.loads(Path('assets/ink.json').read_text(encoding='utf-8'))
 atlas_width,atlas_height=Image.open('assets/ink.png').size
 out=Path('assets/read')
 out.mkdir(exist_ok=True)
 for e, original in zip(languages, atlas['phrases'], strict=True):
  assert (e['code'],e['phrase'])==(original['code'],original['phrase'])
  t=e['phrase']; direction='rtl' if e['rtl'] else 'ltr'
  file,i=use_font(e['font'],t)
  n=99
  while True:
   small=ImageFont.truetype(file,n,index=i,layout_engine=ImageFont.Layout.RAQM)
   box=small.getbbox(t,direction=direction,stroke_width=1)
   if box[2]-box[0]<=1050:break
   n=int(n*.84)
  f=ImageFont.truetype(file,n*3,index=i,layout_engine=ImageFont.Layout.RAQM)
  x0,y0,x1,y1=f.getbbox(t,direction=direction,stroke_width=2)
  w=round(original['uv'][2]*atlas_width)*3
  h=round(original['uv'][3]*atlas_height)*3
  # Match original tile sizing exactly, including the clear edge.
  im=Image.new('L',(x1-x0+36,y1-y0+36))
  ImageDraw.Draw(im).text((18-x0,18-y0),t,font=f,fill=255,stroke_width=2,direction=direction)
  im.thumbnail((w,h),Image.Resampling.LANCZOS)
  rgba=Image.new('RGBA',(w,h),(255,255,255,0))
  rgba.paste((255,255,255,255),((w-im.width)//2,(h-im.height)//2),im)
  rgba.save(out/(e['code']+'.png'),optimize=True)
 print('Built',len(languages),'full-resolution Read masks')
 sys.exit(0)

tiles=[]
for n,e in enumerate(languages+[dict(phrase=g,font='Noto Sans',rtl=False) for g in glyphs]):
 t=e['phrase'];direction='rtl' if e['rtl'] else 'ltr'
 size=99 if n<len(languages) else 92
 file,i=use_font(e['font'],t)
 f=ImageFont.truetype(file,size,index=i,layout_engine=ImageFont.Layout.RAQM)
 bbox=f.getbbox(t,direction=direction,stroke_width=1)
 while bbox[2]-bbox[0]>1050:
  size=int(size*.84);f=ImageFont.truetype(file,size,index=i,layout_engine=ImageFont.Layout.RAQM);bbox=f.getbbox(t,direction=direction,stroke_width=1)
 x0,y0,x1,y1=bbox
 pad=7
 im=Image.new('L',(x1-x0+2*pad,y1-y0+2*pad))
 d=ImageDraw.Draw(im)
 d.text((pad-x0,pad-y0),t,font=f,fill=255,stroke_width=1,direction=direction)
 assert im.getbbox()
 e['ratio']=(x1-x0+2*pad)/(y1-y0+2*pad)
 tiles.append((e,im))
atlas=Image.new('L',(4096,4096))
x=y=row=0
for e,im in sorted(tiles,key=lambda a:-a[1].height):
 w,h=im.size
 if x+w+14>4096:x=0;y+=row;row=0
 row=max(row,h+14)
 assert y+h+14<=4096
 atlas.paste(im,(x+7,y+7));e['box']=[x+7,y+7,w,h]
 x+=w+14
used=2**math.ceil(math.log2(y+row));atlas=atlas.crop((0,0,4096,used))
alpha=Image.new('RGBA',atlas.size,(255,255,255,0));alpha.putalpha(atlas);alpha.save('assets/ink.png',optimize=True)
for e,_ in tiles:
 x,y,w,h=e.pop('box')
 e['uv']=[x/4096,1-(y+h)/used,w/4096,h/used]
json.dump({'phrases':languages,'glyphs':[e for e,_ in tiles[len(languages):]]},open('assets/ink.json','w'),ensure_ascii=False,separators=(',',':'))
print('Atlas',atlas.size,len(languages),'phrases',len(glyphs),'characters, font coverage verified')

