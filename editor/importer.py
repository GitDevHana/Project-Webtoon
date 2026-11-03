"""Read-only episode import; self-contained editable documents with stable source references."""
from pathlib import Path
import base64,copy,hashlib,json,sys,uuid,threading,re,math,xml.etree.ElementTree as ET
from html import unescape
from html.parser import HTMLParser
from datetime import datetime,timezone
ROOT=Path(__file__).resolve().parent.parent
EDITOR=ROOT/'editor'
CACHE=EDITOR/'cache'
SCHEMA='projectWT.editor/1'
LOCK=threading.Lock()

def has_scroll_panels(text):
    """Recognize SVG panels by parsed class tokens, independent of attribute order."""
    class Detector(HTMLParser):
        found=False
        def handle_starttag(self,tag,attrs):
            if tag=='svg' and 'panel' in dict(attrs).get('class','').split():
                self.found=True
    parser=Detector();parser.feed(text)
    return parser.found

def embedded_document(text):
    """Prefer the exact editable document over reconstructing its rendered geometry."""
    class DocumentParser(HTMLParser):
        active=False
        found=False
        def __init__(self):
            super().__init__(convert_charrefs=False)
            self.parts=[]
        def handle_starttag(self,tag,attrs):
            if tag=='script' and dict(attrs).get('id')=='wt-edit-document':
                self.active=True;self.found=True
        def handle_data(self,data):
            if self.active:self.parts.append(data)
        def handle_endtag(self,tag):
            if tag=='script':self.active=False
    parser=DocumentParser();parser.feed(text)
    if not parser.found:return None
    doc=json.loads(''.join(parser.parts))
    if doc.get('schemaVersion')!=SCHEMA or not isinstance(doc.get('panels'),list) or not isinstance(doc.get('assets'),dict):
        raise ValueError('Invalid embedded editable document')
    return doc
def now():return datetime.now(timezone.utc).isoformat()
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def episode_path(ep):
    if len(ep)!=4 or ep[:2]!='EP' or not ep[2:].isdigit():raise ValueError('Invalid episode')
    p=(ROOT/'episodes'/ep).resolve()
    if not p.is_relative_to((ROOT/'episodes').resolve()):raise ValueError('Outside episodes')
    return p
def load_manifest(ep):
    p=episode_path(ep)/(ep+'_manifest.json')
    return p,json.loads(p.read_text(encoding='utf-8-sig'))
def source_page(folder,ep):
    for suffix in ('_reader.html','_scroll.html'):
        page=folder/(ep+suffix)
        if page.is_file():return page
    raise FileNotFoundError(f'No reader or scroll HTML for {ep}')
def catalog():
    result=[]
    for folder in sorted((ROOT/'episodes').glob('EP[0-9][0-9]')):
        ep=folder.name
        try:
            _,m=load_manifest(ep)
            result.append({'id':ep,'title':m.get('episode_title') or ep,'cutCount':len(m.get('cuts',[])),'available':any((folder/(ep+s)).is_file() for s in ('_reader.html','_scroll.html')),'bakedText':ep=='EP01'})
        except (OSError,ValueError):continue
    return {'episodes':result}
EXTRACT=r"""(async()=>{
await document.fonts.ready;
for(const im of document.querySelectorAll('img')){im.loading='eager';}
await Promise.all(Array.from(document.querySelectorAll('img')).map(im=>im.decode().catch(()=>{})));
const reader=document.querySelector('.reader')||document.querySelector('main'),rw=reader.getBoundingClientRect().width,k=1080/rw;
const rel=(r,s)=>({x:(r.left-s.left)*k,y:(r.top-s.top)*k,w:r.width*k,h:r.height*k});
let panels=[];
for(const s of document.querySelectorAll('.scene[data-cut]')){
 const sr=s.getBoundingClientRect(),layers=[];
 let n=0;
 for(const el of s.querySelectorAll('img.art,svg.art,.letter,.label,.memory-label,.intro')){
   const css=getComputedStyle(el),r=el.getBoundingClientRect();
   if(css.display==='none'||css.visibility==='hidden'||r.width<3||r.height<3||css.clipPath==='inset(50%)')continue;
   const box=rel(r,sr),id=s.dataset.cut+'-L'+(++n),tag=el.tagName.toLowerCase();
   if(tag==='img'||tag==='svg'){
     let src,width,height,path;
     if(tag==='svg'){
       const v=el.viewBox.baseVal,use=el.querySelector('use'),ref=use&&document.querySelector(use.getAttribute('href')),i=new Image();
       if(!ref)continue;i.src=ref.getAttribute('href');await i.decode();
       const cv=document.createElement('canvas');cv.width=Math.ceil(v.width);cv.height=Math.ceil(v.height);
       cv.getContext('2d').drawImage(i,v.x,v.y,v.width,v.height,0,0,cv.width,cv.height);
       src=cv.toDataURL('image/png');width=cv.width;height=cv.height;path=ref.getAttribute('href');
     }else{const cv=document.createElement('canvas');cv.width=el.naturalWidth;cv.height=el.naturalHeight;cv.getContext('2d').drawImage(el,0,0);src=cv.toDataURL('image/webp',.98);width=cv.width;height=cv.height;path=el.getAttribute('src');}
     layers.push({id,type:'image',...box,src,width,height,path,rotation:0,opacity:parseFloat(css.opacity)||1,locked:false});
   }else{
     const speech=el.classList.contains('speech'),thought=el.classList.contains('thought');
     layers.push({id,type:speech?'balloon':'text',...box,text:el.innerText,fontSize:parseFloat(css.fontSize)*k,lineHeight:parseFloat(css.lineHeight)*k,rotation:0,opacity:1,color:css.color,fill:speech?'#ffffff':'transparent',stroke:speech?'#29251e':'transparent',strokeWidth:speech?1.5*k:0,align:css.textAlign,speaker:el.dataset.speaker||'',shape:speech?'ellipse':thought?'thought':'box',tail:speech?{x:.38,y:1+20/Math.max(box.h,1)}:null,locked:false});
   }
 }
 panels.push({id:s.dataset.cut,originCutId:s.dataset.cut,title:s.getAttribute('aria-label')||s.dataset.cut,width:1080,height:Math.max(sr.height*k,80),background:getComputedStyle(s).backgroundColor==='rgba(0, 0, 0, 0)'?'#ffffff':getComputedStyle(s).backgroundColor,gapAfter:parseFloat(getComputedStyle(s).marginBottom)*k,notes:'',redraw:false,layers});
 // x must be relative to complete reader-width panel, not narrow source scene.
 const offset=(sr.left-reader.getBoundingClientRect().left)*k;
 for(const l of layers)l.x+=offset;
}
return {title:document.title,panels};
})()"""
def extract_scroll(page,manifest):
    """Read the self-contained SVG cut format used by EP05 onward."""
    html=page.read_text(encoding='utf-8-sig')
    title=re.search(r'<title>(.*?)</title>',html,re.S)
    source={c['cut_id']:c for c in manifest.get('cuts',[])}
    sections=list(re.finditer(r'<section\b([^>]*\bdata-cut="(C\d+)"[^>]*)>(.*?)</section>',html,re.S))
    panels=[]
    def local(tag):return tag.rsplit('}',1)[-1]
    def num(value,default=0):
        try:return float(value)
        except (TypeError,ValueError):return default
    def offset(transform):
        match=re.search(r'translate\(\s*([-\d.]+)[ ,]+([-\d.]+)',transform or '')
        return (num(match.group(1)),num(match.group(2))) if match else (0,0)
    for section in sections:
        attrs,cut_id,body=section.groups()
        svg=ET.fromstring(body.strip())
        view=svg.attrib.get('viewBox','0 0 1080 1000').split()
        height=num(view[3],1000)
        gap=re.search(r'--gap:\s*([\d.]+)',attrs)
        layers=[]
        asset=source.get(cut_id,{}).get('asset')
        def walk(element,ox=0,oy=0,in_letter=False):
            dx,dy=offset(element.attrib.get('transform'))
            ox+=dx;oy+=dy
            tag=local(element.tag);classes=element.attrib.get('class','').split()
            if tag=='image' and 'art' in classes:
                layers.append({'id':f'{cut_id}-L{len(layers)+1}','type':'image','x':ox+num(element.attrib.get('x')),'y':oy+num(element.attrib.get('y')),'w':num(element.attrib.get('width')),'h':num(element.attrib.get('height')),
                               'src':element.attrib.get('href',''),'width':num(element.attrib.get('width')),'height':num(element.attrib.get('height')),'path':asset,'rotation':0,'opacity':1,'locked':False})
                return
            if tag=='g' and 'letter' in classes:
                texts=[e for e in element.iter() if local(e.tag)=='text']
                words='\n'.join(''.join(e.itertext()) for e in texts)
                font=num(texts[0].attrib.get('font-size'),48) if texts else 48
                shapes=[e for e in element if local(e.tag) in ('rect','ellipse','path')]
                shape=shapes[0] if shapes else None
                if shape is not None and local(shape.tag)=='rect':
                    x=ox+num(shape.attrib.get('x'));y=oy+num(shape.attrib.get('y'));w=num(shape.attrib.get('width'));h=num(shape.attrib.get('height'))
                elif shape is not None and local(shape.tag)=='ellipse':
                    rx=num(shape.attrib.get('rx'));ry=num(shape.attrib.get('ry'))
                    x=ox+num(shape.attrib.get('cx'))-rx;y=oy+num(shape.attrib.get('cy'))-ry;w=2*rx;h=2*ry
                elif shape is not None and local(shape.tag)=='path':
                    coords=[num(v) for v in re.findall(r'[-+]?(?:\d*\.\d+|\d+)',shape.attrib.get('d',''))]
                    xs,ys=coords[::2],coords[1::2]
                    x=ox+min(xs,default=0);y=oy+min(ys,default=0)
                    w=max(xs,default=0)-min(xs,default=0);h=max(ys,default=0)-min(ys,default=0)
                else:
                    textxs=[num(e.attrib.get('x')) for e in texts];textys=[num(e.attrib.get('y')) for e in texts]
                    x=ox+min(textxs,default=0)-max(font*2,len(words)*font*.3);y=oy+min(textys,default=0)-font*1.5
                    w=max(font*4,len(words)*font*.6);h=max(font*2,(max(textys,default=0)-min(textys,default=0))+font*2)
                speech='speech' in classes;thought='thought' in classes
                layers.append({'id':f'{cut_id}-L{len(layers)+1}','type':'balloon' if speech or thought else 'text','x':x,'y':y,'w':w,'h':h,'text':words,
                               'fontSize':font,'lineHeight':font*1.25,'rotation':0,'opacity':1,'color':texts[0].attrib.get('fill','#2d2923') if texts else '#2d2923',
                               'fill':shape.attrib.get('fill','transparent') if shape is not None else 'transparent','stroke':shape.attrib.get('stroke','transparent') if shape is not None else 'transparent',
                               'strokeWidth':num(shape.attrib.get('stroke-width')) if shape is not None else 0,'align':'center','speaker':element.attrib.get('data-speaker',''),
                               'shape':'thought' if thought else 'ellipse' if speech else 'box','tail':{'x':.38,'y':1.1} if speech else None,'locked':False})
                return
            if tag=='text' and 'sfx' in classes and not in_letter:
                font=num(element.attrib.get('font-size'),48);words=''.join(element.itertext())
                layers.append({'id':f'{cut_id}-L{len(layers)+1}','type':'text','x':ox+num(element.attrib.get('x'))-font,'y':oy+num(element.attrib.get('y'))-font,
                               'w':max(font*2,len(words)*font),'h':font*1.4,'text':words,'fontSize':font,'lineHeight':font*1.2,'rotation':0,'opacity':1,
                               'color':element.attrib.get('fill','#2d2923'),'fill':'transparent','stroke':'transparent','strokeWidth':0,'align':'center','speaker':'','shape':'box','tail':None,'locked':False})
                return
            for child in element:walk(child,ox,oy,in_letter or 'letter' in classes)
        walk(svg)
        panels.append({'id':cut_id,'originCutId':cut_id,'title':source.get(cut_id,{}).get('narrative_function',cut_id),'width':1080,'height':height,
                       'background':'#ffffff','gapAfter':num(gap.group(1)) if gap else 0,'notes':'','redraw':False,'layers':layers})
    if len(panels)!=len(source):raise ValueError(f'Scroll panel count mismatch: {len(panels)} vs {len(source)}')
    return {'title':title.group(1) if title else page.stem,'panels':panels}

def extract_legacy(page,manifest,ep):
    """Import original crop strips and older HTML readers without launching Chrome."""
    text=page.read_text(encoding='utf-8-sig');title=re.search(r'<title>(.*?)</title>',text,re.S)
    cuts={c['cut_id']:c for c in manifest.get('cuts',[])};panels=[]
    def attrs(s):return dict(re.findall(r'([\w:-]+)="([^"]*)"',s))
    strips={a.get('id'):a for a in (attrs(s) for s in re.findall(r'<image\b[^>]*>',text))}
    for match in re.finditer(r'<section\b([^>]*\bdata-cut="(C\d+)"[^>]*)>(.*?)</section>',text,re.S):
        tag,cid,body=match.groups();a=attrs(tag);classes=a.get('class','').split();c=cuts.get(cid,{})
        frac=1.0
        for cls in ('normal','open','narrow','large','wide','small','insert'):
            if cls in classes:
                rule=re.search(r'\.'+cls+r'\s*\{[^}]*width:\s*([\d.]+)%',text)
                if rule:frac=float(rule.group(1))/100
        width=1080*frac;x=(1080-width)/2;y=0;layers=[]
        art=re.search(r'<(?:svg|img)\b[^>]*\bclass="art"[^>]*>',body)
        if not art:raise ValueError(f'Missing artwork in {ep} {cid}')
        entries=[]
        for el in re.finditer(r'<(div|p)\b([^>]*)>(.*?)</\1>',body,re.S):
            at=attrs(el.group(2));cl=at.get('class','').split()
            if not any(k in cl for k in ('letter','label','memory-label','intro')):continue
            if ep=='EP01' and 'letter' in cl and 'free-text' not in cl:continue
            words=unescape(re.sub('<[^>]*>','',re.sub(r'<br\s*/?>','\n',el.group(3))))
            if words.strip():entries.append((el.start(),'text',at,words))
        entries.append((art.start(),'image',attrs(art.group(0)),''));entries.sort(key=lambda n:n[0])
        for _,kind,at,words in entries:
            lid=cid+'-L'+str(len(layers)+1)
            if kind=='image':
                if ep=='EP01':
                    rect=c.get('source_rect');assert rect and len(rect)==4
                    ref=strips['strip-'+str(c['source_strip'])]
                    iw,ih=float(ref['width']),float(ref['height']);h=width*rect[3]/rect[2]
                    crop=dict(zip(('x','y','w','h'),rect))
                    layer={'crop':crop,'width':iw,'height':ih,'path':c['asset']}
                else:
                    iw,ih=float(at['width']),float(at['height']);h=width*ih/iw
                    layer={'width':iw,'height':ih,'path':at.get('src') or c['asset']}
                layers.append({'id':lid,'type':'image','x':x,'y':y,'w':width,'h':h,'src':'', 'rotation':0,'opacity':1,'locked':False,**layer});y+=h
            else:
                cl=at.get('class','').split();speech='speech' in cl;thought='thought' in cl
                tw=min(width-60,900);font=54;lines=sum(max(1,math.ceil(len(t)/max(8,int(tw/font*.85)))) for t in words.split('\n'))
                th=max(80,lines*78+(90 if speech or thought else 30));y+=20
                layers.append({'id':lid,'type':'balloon' if speech or thought else 'text','x':(1080-tw)/2,'y':y,'w':tw,'h':th,'text':words,'fontSize':font,'lineHeight':78,'rotation':0,'opacity':1,'locked':False,'color':'#29251e','fill':'#fff' if speech or thought else 'transparent','stroke':'#40392f' if speech or thought else 'transparent','strokeWidth':3 if speech or thought else 0,'align':'center','speaker':at.get('data-speaker',''),'shape':'thought' if thought else 'ellipse' if speech else 'box','tail':{'x':.35,'y':1.1} if speech else None});y+=th+25
        gap=450 if 'transition-gap' in classes else 320 if 'wide-gap' in classes else 75 if 'short' in classes else 190
        panels.append({'id':cid,'originCutId':cid,'title':unescape(a.get('aria-label',cid)),'width':1080,'height':max(80,y),'gapAfter':gap,'background':'#fff','notes':'','redraw':False,'layers':layers})
    if [p['id'] for p in panels]!=list(cuts):raise ValueError(f'{ep} source/manifest cut order mismatch')
    return {'title':unescape(title.group(1)) if title else page.stem,'panels':panels}
def import_episode(ep):
    folder=episode_path(ep);mp,m=load_manifest(ep)
    page=source_page(folder,ep)
    signatures=[digest(mp),digest(page),'importer-15-native-edit-document']
    for c in m.get('cuts',[]):
        if c.get('asset'):
            asset=(folder/c['asset']).resolve()
            if not asset.is_relative_to(ROOT.resolve()):raise ValueError('Asset outside project')
            signatures.append(digest(asset))
    key=hashlib.sha256('|'.join(signatures).encode()).hexdigest()
    CACHE.mkdir(parents=True,exist_ok=True);cached=CACHE/(ep+'_'+key+'.json')
    with LOCK:
        if cached.exists():return json.loads(cached.read_text(encoding='utf-8'))
        text=page.read_text(encoding='utf-8-sig')
        native=embedded_document(text)
        if native is not None:
            if native.get('episode')!=ep or [p['id'] for p in native['panels']]!=[c['cut_id'] for c in m['cuts']]:
                raise ValueError('Embedded document episode/cut order mismatch')
            for p in native['panels']:
                for l in p['layers']:
                    if l['type']=='image' and not native['assets'].get(l.get('assetId'),{}).get('src','').startswith('data:image/'):
                        raise ValueError('Missing embedded image asset')
            cached.write_text(json.dumps(native,ensure_ascii=False),encoding='utf-8')
            return native
        if has_scroll_panels(text):
            data=extract_scroll(page,m)
        else:
            data=extract_legacy(page,m,ep)
        assets={};cuts={c['cut_id']:c for c in m.get('cuts',[])}
        for p in data['panels']:
            c=cuts.get(p['id'],{})
            p['source']={k:copy.deepcopy(v) for k,v in c.items() if k not in ['lettering','state','sequence_state']}
            for l in p['layers']:
                if l['type']!='image':continue
                aid=ep+'-'+p['id']+'-'+l['id']
                path=l.get('path') or c.get('asset')
                if not path:raise ValueError(f'No source asset for {ep} {p["id"]}')
                original=(folder/path).resolve()
                if not original.is_relative_to(ROOT.resolve()):raise ValueError('Image outside project')
                if l.get('crop'):aid=ep+'-'+original.stem
                raw=original.read_bytes()
                import mimetypes
                mime=mimetypes.guess_type(original.name)[0] or 'image/webp'
                l['src']='data:'+mime+';base64,'+base64.b64encode(raw).decode()
                assets[aid]={'id':aid,'src':l.pop('src'),'mime':mime,'width':l.pop('width'),'height':l.pop('height'),'originalPath':str(original.relative_to(ROOT)).replace('\\','/'),'sha256':hashlib.sha256(raw).hexdigest()}
                l.pop('path',None)
                l['assetId']=aid;l['bakedText']=ep=='EP01'
                l['preserveAspectRatio']=True
        doc={'schemaVersion':SCHEMA,'id':str(uuid.uuid4()),'title':data['title'],'episode':ep,'canvasWidth':1080,'bakedText':ep=='EP01','warnings':(['EP01 original dialogue is baked into the art. Use region annotation/redraw; existing baked text cannot be moved separately.'] if ep=='EP01' else []),'assets':assets,'panels':data['panels'],'directives':{'preserveStyle':True,'sourceFidelity':True,'notes':''},'baseline':{'episode':ep,'manifestPath':str(mp.relative_to(ROOT)).replace('\\','/'),'manifestSha256':digest(mp),'originalPanelIds':list(cuts),'panels':copy.deepcopy(data['panels']),'styleRefs':['references/adopted_v03/ep01_01.webp','references/adopted_v03/ep01_04.webp'],'sourceRanges':m.get('source_ranges',m.get('source_range',[]))},'deletedPanels':[],'createdAt':now(),'updatedAt':now()}
        cached.write_text(json.dumps(doc,ensure_ascii=False),encoding='utf-8')
        return doc
if __name__=='__main__':
    import argparse
    a=argparse.ArgumentParser();a.add_argument('episode',nargs='?');args=a.parse_args()
    if args.episode:
        d=import_episode(args.episode);print(json.dumps({'episode':args.episode,'panels':len(d['panels']),'assets':len(d['assets']),'layers':sum(len(p['layers']) for p in d['panels'])}))
    else:print(json.dumps(catalog()))

