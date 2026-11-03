/* projectWT editor document and renderer. Local, no dependencies. */
(function(g){
'use strict';
const SCHEMA='projectWT.editor/1',W=1080;
const uid=p=>p+'_'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2,8));
const copy=x=>JSON.parse(JSON.stringify(x));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,d=0)=>Number.isFinite(+v)?+v:d;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
function emptyDoc(){return {schemaVersion:SCHEMA,id:uid('doc'),title:'새 회차',episode:'EP00',canvasWidth:W,assets:{},panels:[],deletedPanels:[],directives:{preserveStyle:true,sourceFidelity:true,notes:''},baseline:{originalPanelIds:[],panels:[]},createdAt:new Date().toISOString()};}
function layer(type,more={}){
 return {id:uid(type),type,x:100,y:100,w:type==='balloon'?600:500,h:type==='balloon'?230:250,rotation:0,opacity:1,locked:false,hidden:false,text:'',fontSize:52,color:'#29251e',fill:type==='region'?'transparent':'#ffffff',stroke:type==='region'?'#e57439':'#29251e',strokeWidth:type==='region'?5:3,align:'center',shape:'ellipse',speaker:'LEON',tail:{x:.3,y:1.13},...more};
}
function panel(more={}){return {id:uid('NEW'),originCutId:null,title:'새 콘티',height:1000,gapAfter:100,background:'#ffffff',notes:'',redraw:true,reviewed:false,layers:[],...more};}
function normalize(d){
 if(!d||d.schemaVersion!==SCHEMA||!Array.isArray(d.panels)||!d.assets||typeof d.assets!=='object')throw Error('projectWT 편집 파일이 아닙니다. 회차 HTML 또는 .wtedit.json을 선택하세요.');
 if(d.panels.length>1000)throw Error('한 번에 1,000컷까지 불러올 수 있습니다.');
 d.canvasWidth=W;d.id=d.id||uid('doc');d.episode=/^EP\d{2,3}$/.test(d.episode)?d.episode:'EP00';d.deletedPanels=d.deletedPanels||[];d.directives={preserveStyle:true,sourceFidelity:true,notes:'',...d.directives};d.baseline=d.baseline||{panels:copy(d.panels),originalPanelIds:d.panels.map(p=>p.id)};
 if(!d.baseline.panels)d.baseline.panels=copy(d.panels);
 d.assets=Object.fromEntries(Object.entries(d.assets).map(([id,a])=>[id,typeof a==='string'?{id,src:a}:a]));
 const ids=new Set();
 for(const p of d.panels){
  if(!p.id||ids.has(p.id))p.id=uid('cut');ids.add(p.id);
  p.height=clamp(num(p.height,1000),1,1000000);p.gapAfter=clamp(num(p.gapAfter,90),0,5000);p.background=p.background||'#fff';p.notes=String(p.notes||'');p.layers=p.layers||[];p.redraw=!!p.redraw;
  for(const l of p.layers){
   l.id=l.id||uid(l.type);l.x=num(l.x);l.y=num(l.y);l.w=clamp(num(l.w,500),8,6000);l.h=clamp(num(l.h,250),.1,1000000);l.rotation=num(l.rotation);l.opacity=clamp(num(l.opacity,1),0,1);
   if(!['image','balloon','text','stroke','rect','region','arrow'].includes(l.type))throw Error('지원하지 않는 레이어 종류: '+l.type);
   if(l.type==='image'&&(!d.assets[l.assetId]||!/^data:image\/(png|jpeg|webp|gif|svg\+xml);/i.test(d.assets[l.assetId].src||'')))throw Error('그림 데이터가 빠졌거나 외부 링크입니다: '+p.id);
  }
 }
 return d;
}
function snapshot(d){return copy({panels:d.panels,deletedPanels:d.deletedPanels,directives:d.directives,title:d.title,projectContext:d.projectContext,projectContext:d.projectContext});}
function restore(d,s){Object.assign(d,copy(s));return d;}
function wrapText(text,size,width){
 const chars=Math.max(5,Math.floor(width/size));let out=[];
 for(const line of String(text).split('\n')){
  let current='';
  for(const token of line.split(/(\s+)/)){if(current.length+token.length>chars&&current){out.push(current.trimEnd());current='';}if(token.length>chars){for(const ch of token){if(current.length>=chars){out.push(current);current='';}current+=ch;}}else current+=token;}
  out.push(current.trimEnd());
 }
 return out;
}
function shapeSVG(l){
 const w=l.w,h=l.h,sw=num(l.strokeWidth,3),fill=esc(l.fill||'#fff'),stroke=esc(l.stroke||'#29251e'),drawingWidth=l.pathWidth||Math.max(8,...(l.points||[[w,h]]).map(p=>p[0])),drawingHeight=l.pathHeight||Math.max(8,...(l.points||[[w,h]]).map(p=>p[1]));
 if(l.type==='balloon'&&l.shape==='thought'){
  const path=`M ${w*.16} ${h*.06} C ${w*.04} ${-h*.01}, ${-w*.03} ${h*.28}, ${w*.04} ${h*.43} C ${-w*.02} ${h*.67}, ${w*.07} ${h*.94}, ${w*.22} ${h*.92} C ${w*.37} ${h*1.03}, ${w*.62} ${h*1.03}, ${w*.75} ${h*.93} C ${w*.97} ${h*.99}, ${w*1.03} ${h*.7}, ${w*.97} ${h*.51} C ${w*1.04} ${h*.23}, ${w*.87} ${-h*.02}, ${w*.73} ${h*.06} C ${w*.58} ${-h*.03}, ${w*.31} ${-h*.03}, ${w*.16} ${h*.06} Z`;
  const paper=esc(l.fill&&l.fill!=='transparent'?l.fill:'#ffffff'),ink=esc(l.stroke&&l.stroke!=='transparent'?l.stroke:'#40392f');
  return `<svg class="bubble-shape thought-shape" width="100%" height="100%" viewBox="0 0 ${w} ${h}" style="overflow:visible"><path d="${path}" fill="${paper}" stroke="${ink}" stroke-width="${num(l.strokeWidth)||3}"/><ellipse cx="${w*.24}" cy="${h+12}" rx="13" ry="9" fill="${paper}" stroke="${ink}" stroke-width="2.5"/><ellipse cx="${w*.19}" cy="${h+32}" rx="6" ry="4" fill="${paper}" stroke="${ink}" stroke-width="2"/></svg>`;
 }
 if(l.type==='balloon'){
  const tx=clamp(num(l.tail?.x,.3),-.5,1.5)*w,ty=num(l.tail?.y,1.13)*h;
  const tail=l.shape==='box'?'':'<path d="M '+(w*.28)+' '+(h*.82)+' L '+tx+' '+ty+' L '+(w*.42)+' '+(h*.88)+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'" stroke-linejoin="round"/>';
  const body=l.shape==='box'?'<rect x="'+sw+'" y="'+sw+'" width="'+(w-2*sw)+'" height="'+(h-2*sw)+'" rx="12" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'"/>':'<ellipse cx="'+w/2+'" cy="'+h/2+'" rx="'+(w/2-sw)+'" ry="'+(h/2-sw)+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'"/>';
  return '<svg class="bubble-shape" width="100%" height="100%" viewBox="0 0 '+w+' '+h+'" style="overflow:visible">'+tail+body+'</svg>';
 }
 if(l.type==='arrow'){
  const pts=l.points||[[0,h],[w,0]],a=pts[0],b=pts[pts.length-1],angle=Math.atan2(b[1]-a[1],b[0]-a[0]),head=Math.min(42,Math.max(14,Math.hypot(b[0]-a[0],b[1]-a[1])*.25)),x1=b[0]-head*Math.cos(angle-.5),y1=b[1]-head*Math.sin(angle-.5),x2=b[0]-head*Math.cos(angle+.5),y2=b[1]-head*Math.sin(angle+.5);
  return '<svg width="100%" height="100%" viewBox="0 0 '+drawingWidth+' '+drawingHeight+'" preserveAspectRatio="none" style="overflow:visible"><path d="M '+a[0]+' '+a[1]+' L '+b[0]+' '+b[1]+' M '+x1+' '+y1+' L '+b[0]+' '+b[1]+' L '+x2+' '+y2+'" fill="none" stroke="'+stroke+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 }
 if(l.type==='stroke'){
  const pts=l.points||[],d=pts.map((p,i)=>(i?'L':'M')+' '+num(p[0])+' '+num(p[1])).join(' ');
  return '<svg width="100%" height="100%" viewBox="0 0 '+drawingWidth+' '+drawingHeight+'" preserveAspectRatio="none" style="overflow:visible"><path d="'+d+'" fill="none" stroke="'+stroke+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 }
 return '<svg width="100%" height="100%" viewBox="0 0 '+w+' '+h+'" style="overflow:visible"><rect x="'+sw/2+'" y="'+sw/2+'" width="'+(w-sw)+'" height="'+(h-sw)+'" rx="3" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'" '+(l.type==='region'?'stroke-dasharray="18 10"':'')+'/></svg>';
}

/* Explicit composition renderer. New documents opt in; legacy rendering is unchanged. */
function reorderPanel(d,sourceId,targetId,side='before'){
 if(!['before','after'].includes(side)||sourceId===targetId)return false;
 const source=d.panels.find(p=>p.id===sourceId),target=d.panels.find(p=>p.id===targetId);
 if(!source||!target)return false;
 const next=d.panels.filter(p=>p!==source),at=next.indexOf(target)+(side==='after'?1:0);next.splice(at,0,source);
 if(next.every((p,i)=>p===d.panels[i]))return false;
 d.panels=next;return true;
}
function compositionFontCSS(d){
 return (d.fonts||[]).map(f=>{
  if(!/^[^{};<>\n\r"\\]+$/.test(f.family||'')||!/^data:(font\/(woff2?|ttf|otf)|application\/font-woff);base64,[A-Za-z0-9+/=]+$/.test(f.src||''))throw Error('Invalid embedded font.');
  return '@font-face{font-family:"'+f.family+'";src:url("'+f.src+'");font-weight:'+num(f.weight,400)+';font-style:normal;font-display:block}';
 }).join('');
}
function compositionMetrics(l,d){
 const f=num(l.fontSize,48),pad=l.padding||[20,24,20,24],family=l.fontFamily||d.typography?.family||'sans-serif',lh=f*num(l.lineHeight,1.35),available=Math.max(1,l.w-pad[1]-pad[3]);
 const compact=s=>String(s).replace(/\s/g,'');
 let lines=Array.isArray(l.render_lines)&&l.lines_for===l.text&&compact(l.render_lines.join(''))===compact(l.text)?l.render_lines:null;
 if(!lines){
  lines=[];
  const units=s=>Array.from(s).reduce((n,c)=>n+(/\s/.test(c)?.35:c.charCodeAt(0)>255?1:.56),0);
  for(const paragraph of String(l.text||'').split('\n')){
   let line='';
   for(const token of paragraph.split(/(\s+)/)){
    if(units(line+token)*f>available&&line.trim()){lines.push(line.trimEnd());line='';}
    if(units(token)*f>available){for(const ch of token){if(units(line+ch)*f>available&&line){lines.push(line);line='';}line+=ch;}}
    else line+=token;
   }
   lines.push(line.trimEnd());
  }
 }
 const overflow=lines.length*lh>l.h-pad[0]-pad[2]+.1;
 return {f,pad,family,lh,lines,overflow};
}
function softBalloonGeometry(l){
 const w=l.w,h=l.h,s=num(l.strokeWidth,2.5),cx=w/2,cy=h/2,rx=Math.max(2,cx-s),ry=Math.max(2,cy-s),tail=l.tail||{};
 const side=tail.side||'bottom',tx=num(tail.x,.5)*w,ty=num(tail.y,1.1)*h;
 const fallback={top:-Math.PI/2,right:0,bottom:Math.PI/2,left:Math.PI}[side]??Math.PI/2;
 const dx=tx-cx,dy=ty-cy,angle=Math.hypot(dx,dy)<1?fallback:Math.atan2(dy,dx);
 // Soft superellipse: wide enough for dialogue, rounded throughout, without flat card edges.
 const at=t=>{const c=Math.cos(t),a=Math.sin(t),p=.76;return [cx+rx*Math.sign(c)*Math.pow(Math.abs(c),p),cy+ry*Math.sign(a)*Math.pow(Math.abs(a),p)];};
 const anchor=at(angle),outX=tx-anchor[0],outY=ty-anchor[1],distance=Math.hypot(outX,outY),normal=[Math.cos(angle),Math.sin(angle)];
 // A point inside the balloon still supplies a direction; never fold the tail through its body.
 const outside=(tx-cx)*(tx-cx)/(rx*rx)+(ty-cy)*(ty-cy)/(ry*ry)>1;
 const length=outside?Math.min(clamp(num(tail.maxLength,72),36,84),Math.max(28,distance)):44;
 const direction=outside&&distance>1?[outX/distance,outY/distance]:normal;
 const tip=[anchor[0]+direction[0]*length,anchor[1]+direction[1]*length];
 const q0=at(angle-.001),q1=at(angle+.001),speed=Math.max(1,Math.hypot(q1[0]-q0[0],q1[1]-q0[1])/.002);
 const delta=clamp(clamp(Math.min(w,h)*.10,17,27)/speed,.045,.28);
 const step=(2*Math.PI-2*delta)/64,points=Array.from({length:65},(_,i)=>at(angle+delta+i*step));
 const f=n=>Number(n.toFixed(3)),pair=p=>f(p[0])+' '+f(p[1]);
 let path='M '+pair(points[0]);
 for(let i=0;i<64;i++){
  const a=points[i],b=points[i+1],prev=i?points[i-1]:at(angle+delta-step),next=i+2<points.length?points[i+2]:at(angle+2*Math.PI-delta+step);
  path+=' C '+pair([a[0]+(b[0]-prev[0])/6,a[1]+(b[1]-prev[1])/6])+' '+pair([b[0]-(next[0]-a[0])/6,b[1]-(next[1]-a[1])/6])+' '+pair(b);
 }
 const start=points[0],end=points[64],bend=8,tangent=[-direction[1],direction[0]];
 const c1=[end[0]+direction[0]*length*.48+tangent[0]*bend,end[1]+direction[1]*length*.48+tangent[1]*bend];
 const c2=[start[0]+direction[0]*length*.32+tangent[0]*bend,start[1]+direction[1]*length*.32+tangent[1]*bend];
 path+=' Q '+pair(c1)+' '+pair(tip)+' Q '+pair(c2)+' '+pair(start)+' Z';
 return {path,anchor,tip,length,direction};
}
function compositionSVG(l,d){
 const w=l.w,h=l.h,m=compositionMetrics(l,d),sw=num(l.strokeWidth,2.5),fill=esc(l.fill||'#fff'),ink=esc(l.stroke||'#35312d');
 let shape='',kind=l.shape==='thought'?'thought':l.type==='balloon'&&l.shape!=='box'?'speech':l.box?'narration':'free';
 if(kind==='thought'){
  shape=shapeSVG({...l,shape:'thought'}).replace(/<\/?svg[^>]*>/g,'').replace(/<ellipse[^>]*\/>/g,'');
  const side=l.tail?.side||'bottom',tx=num(l.tail?.x,.35)*w,ty=num(l.tail?.y,1.12)*h;
  if((l.balloonStyle||d.balloonStyle)==='soft-oval-short-v1'){
   const g=softBalloonGeometry(l);shape+=[21,43].map((v,i)=>'<ellipse cx="'+(g.anchor[0]+g.direction[0]*v).toFixed(3)+'" cy="'+(g.anchor[1]+g.direction[1]*v).toFixed(3)+'" rx="'+(i?5:9)+'" ry="'+(i?4:7)+'" fill="'+fill+'" stroke="'+ink+'" stroke-width="'+sw+'"/>').join('');
  }else{
   const bx=side==='left'?0:side==='right'?w:clamp(tx,w*.15,w*.85),by=side==='top'?0:side==='bottom'?h:h*.5;
   shape+=[.38,.78].map((v,i)=>'<ellipse cx="'+(bx+(tx-bx)*v)+'" cy="'+(by+(ty-by)*v)+'" rx="'+(i?5:10)+'" ry="'+(i?4:7)+'" fill="'+fill+'" stroke="'+ink+'" stroke-width="'+sw+'"/>').join('');
  }
 }else if(kind==='speech'){
  if((l.balloonStyle||d.balloonStyle)==='soft-oval-short-v1'){
   const g=softBalloonGeometry(l);shape='<path class="soft-comic-balloon" data-tail-length="'+g.length.toFixed(3)+'" d="'+g.path+'" fill="'+fill+'" stroke="'+ink+'" stroke-width="'+sw+'" stroke-linejoin="round"/>';
  }else{
  const r=Math.min(w*.22,h*.43),s=sw,tail=l.tail||{},side=tail.side||'bottom',tx=num(tail.x,.4)*w,ty=num(tail.y,1.1)*h,b=16;
  const ax=clamp(tx,r+b,w-r-b),ay=clamp(ty,r+b,h-r-b);
  const top=side==='top'?' L '+(ax-b)+' '+s+' Q '+ax+' '+s+' '+tx+' '+ty+' Q '+ax+' '+s+' '+(ax+b)+' '+s:'';
  const right=side==='right'?' L '+(w-s)+' '+(ay-b)+' Q '+(w-s)+' '+ay+' '+tx+' '+ty+' Q '+(w-s)+' '+ay+' '+(w-s)+' '+(ay+b):'';
  const bottom=side==='bottom'?' L '+(ax+b)+' '+(h-s)+' Q '+ax+' '+(h-s)+' '+tx+' '+ty+' Q '+ax+' '+(h-s)+' '+(ax-b)+' '+(h-s):'';
  const left=side==='left'?' L '+s+' '+(ay+b)+' Q '+s+' '+ay+' '+tx+' '+ty+' Q '+s+' '+ay+' '+s+' '+(ay-b):'';
  const path='M '+r+' '+s+top+' L '+(w-r)+' '+s+' Q '+(w-s)+' '+s+' '+(w-s)+' '+r+right+' L '+(w-s)+' '+(h-r)+' Q '+(w-s)+' '+(h-s)+' '+(w-r)+' '+(h-s)+bottom+' L '+r+' '+(h-s)+' Q '+s+' '+(h-s)+' '+s+' '+(h-r)+left+' L '+s+' '+r+' Q '+s+' '+s+' '+r+' '+s+' Z';
  shape='<path d="'+path+'" fill="'+fill+'" stroke="'+ink+'" stroke-width="'+sw+'" stroke-linejoin="round"/>';
  }
 }else if(kind==='narration'){
  shape='<rect x="'+sw/2+'" y="'+sw/2+'" width="'+(w-sw)+'" height="'+(h-sw)+'" fill="'+fill+'" stroke="'+ink+'" stroke-width="'+sw+'"/>';
 }
 const align=l.align||(kind==='narration'?'left':'center'),x=align==='left'?m.pad[3]:align==='right'?w-m.pad[1]:w/2,anchor={left:'start',right:'end',center:'middle'}[align]||'middle';
 const y=(l.verticalAlign==='top'||kind==='narration')?m.pad[0]:(h-m.lines.length*m.lh)/2;
 const text=m.lines.map((line,i)=>'<text class="editable-comic-glyph" x="'+x+'" y="'+(y+i*m.lh+m.f*.86)+'" text-anchor="'+anchor+'" font-family="'+esc(m.family)+'" font-size="'+m.f+'" font-weight="'+(l.bold?700:num(l.fontWeight,400))+'" fill="'+esc(l.color||'#29251e')+'">'+esc(line)+'</text>').join('');
 return '<svg class="editable-comic-lettering" data-lettering-overflow="'+m.overflow+'" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 '+w+' '+h+'" style="overflow:visible" aria-label="'+esc(l.text)+'">'+shape+text+'</svg>';
}
function compositionErrors(d){
 const errors=[];
 if(d.letteringContract!==2){
  if(d.projectContext?.projectName==='projectWT'&&Number((d.episode||'').slice(2))>=13)errors.push('13화 이후 원고는 명시적 식자 배치 계약이 필요합니다. renderer/COMPOSITION.md를 확인하세요.');
  return errors;
 }
 if(d.typography?.requireEmbeddedFont&&!d.fonts?.some(f=>f.family===d.typography.family))errors.push('배포용 한글 글꼴 파일을 문서에 내장하세요.');
 for(const p of d.panels)for(const l of p.layers){
  if(!['text','balloon'].includes(l.type)||l.annotation||l.hidden)continue;
  const m=compositionMetrics(l,d);
  if(m.overflow)errors.push(p.id+'/'+l.id+': 글자가 상자를 넘칩니다. 상자나 줄바꿈을 조정하세요.');
  if(d.typography?.requireEmbeddedFont&&!d.fonts?.some(f=>f.family===m.family))errors.push(p.id+': 선택한 글꼴이 내장돼 있지 않습니다.');
 }
 return errors;
}

function layerMarkup(l,d,annotations=false){
 if(l.hidden||(l.type==='region'||l.annotation)&&!annotations)return '';
 let inside='';
 const composed=(d.letteringContract===2||l.letteringVersion===2)&&['text','balloon'].includes(l.type);
 const rendered=composed?null:l.renderedSVG,exact=rendered?.version===1&&typeof rendered.markup==='string'&&rendered.inputs&&Object.entries(rendered.inputs).every(([key,value])=>JSON.stringify(l[key]??null)===JSON.stringify(value));
 if(composed)inside=compositionSVG(l,d);
 else if(exact)inside=rendered.markup;
 else if(l.type==='image'){
  const a=d.assets[l.assetId];if(!a)return '';
  if(l.crop){const c=l.crop;inside='<svg role="img" aria-label="'+esc(l.alt||'원본 그림의 이어진 구간')+'" width="100%" height="100%" viewBox="'+c.x+' '+c.y+' '+c.w+' '+c.h+'" preserveAspectRatio="none"><image href="'+esc(a.src)+'" width="'+a.width+'" height="'+a.height+'"/></svg>';}else inside='<img draggable="false" src="'+esc(a.src)+'" alt="'+esc(l.alt||'웹툰 그림')+'" style="width:100%;height:100%;object-fit:contain;display:block">';
 }else if(['balloon','rect','region','stroke','arrow'].includes(l.type))inside=shapeSVG(l);
 if(!composed&&!exact&&(l.type==='balloon'||l.type==='text')){
  if(l.type==='text'&&l.box)inside=shapeSVG({...l,type:'rect'});
  if(l.type==='balloon'&&l.shape==='thought'){
   const compact=t=>String(t).replace(/\s/g,''),saved=l.render_lines;
   const lines=Array.isArray(saved)&&compact(saved.join(''))===compact(l.text)?saved:wrapText(l.text,num(l.fontSize,52),l.w*.82);
   const f=num(l.fontSize,52),lh=f*1.45,top=(l.h-lines.length*lh)/2;
   inside+='<svg class="layer-text thought-text" width="100%" height="100%" viewBox="0 0 '+l.w+' '+l.h+'" style="position:absolute;inset:0;overflow:visible">'+lines.map((line,i)=>'<text x="'+l.w/2+'" y="'+(top+(i+.77)*lh)+'" text-anchor="middle" font-size="'+f+'" font-weight="'+(l.bold?'700':'400')+'" fill="'+esc(l.color||'#2c2721')+'">'+esc(line)+'</text>').join('')+'</svg>';
  }else{
  const pad=l.type==='balloon'?'10% 8%':l.box?'18px':'0';
  inside+='<div class="layer-text" style="position:absolute;inset:0;display:flex;align-items:'+(l.type==='text'&&l.box?'flex-start':'center')+';justify-content:'+({left:'flex-start',right:'flex-end'}[l.align]||'center')+';padding:'+pad+';font-size:'+num(l.fontSize,52)+'px;line-height:1.5;color:'+esc(l.color||'#29251e')+';font-weight:'+(l.bold?'700':'400')+';text-align:'+esc(l.align||'center')+';white-space:pre-wrap;word-break:keep-all;overflow-wrap:anywhere">'+esc(l.text)+'</div>';
 }
 }
 if(l.type==='region'&&annotations)inside+='<span class="request-tag">수정 요청</span><div class="request-caption">'+esc(l.notes||'영역 선택 후 수정 내용을 적으세요')+'</div>';
 if(l.type==='image'&&Array.isArray(l.clipPolygon)&&l.clipPolygon.length>=3&&l.clipPolygon.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))){
  inside='<div style="width:100%;height:100%;clip-path:polygon('+l.clipPolygon.map(p=>p[0]+'% '+p[1]+'%').join(',')+')">'+inside+'</div>';
 }
 const owner=d.panels?.find(p=>p.layers?.includes(l)),depth=owner?owner.layers.indexOf(l):0;
 return '<div class="layer" data-layer="'+esc(l.id)+'" data-type="'+l.type+'" data-annotation="'+!!l.annotation+'" style="position:absolute;z-index:'+depth+';left:'+l.x+'px;top:'+l.y+'px;width:'+l.w+'px;height:'+l.h+'px;transform:rotate('+num(l.rotation)+'deg);opacity:'+num(l.opacity,1)+';'+(l.locked?'cursor:default;':'')+'">'+inside+'</div>';
}
function revision(d){
 const before=new Map((d.baseline.panels||[]).map(p=>[p.id,p])),currentIds=d.panels.map(p=>p.id),baseIds=d.baseline.originalPanelIds||[...before.keys()];
 let changes=[];
 for(let i=0;i<d.panels.length;i++){
  const p=d.panels[i],b=before.get(p.id),layerChanges=[];
  if(b){
   const old=new Map((b.layers||[]).map(l=>[l.id,l]));
   for(const l of p.layers){const was=old.get(l.id);if(!was)layerChanges.push({operation:'add_layer',layer:copy(l)});else if(JSON.stringify(l)!==JSON.stringify(was))layerChanges.push({operation:'update_layer',layerId:l.id,before:copy(was),after:copy(l)});old.delete(l.id);}
   for(const [id,l]of old)layerChanges.push({operation:'delete_layer',layerId:id,before:copy(l)});
  }
  const regions=p.layers.filter(l=>l.type==='region').map(l=>({id:l.id,rect:{x:l.x,y:l.y,w:l.w,h:l.h},rotation:l.rotation,request:l.notes||'',editMode:l.editMode||'local_edit',preserveSubjectIdentity:true,preserveComposition:true,targetLayerIds:l.targetLayerIds||[]}));
  const geometryChanged=b&&['height','gapAfter','background'].some(k=>b[k]!==p[k]);
  const layerOrder=p.layers.map(l=>l.id),layerOrderChanged=!!b&&JSON.stringify(layerOrder)!==JSON.stringify((b.layers||[]).map(l=>l.id));
  if(!b||layerChanges.length||geometryChanged||layerOrderChanged||p.notes||p.redraw||p.reviewed)changes.push({panelId:p.id,originCutId:p.originCutId||null,order:i+1,operation:!b?'add_panel':'update_panel',source:p.source||null,title:p.title,notes:p.notes||'',redraw:!!p.redraw,reviewed:!!p.reviewed,geometry:{height:p.height,gapAfter:p.gapAfter,background:p.background},layoutSplit:!!p.layoutSplit,isSpacer:!!p.isSpacer,artworkAction:p.artworkAction||null,layerOrder,layerOrderChanged,regions,annotations:p.layers.filter(l=>l.annotation||['arrow','stroke'].includes(l.type)).map(l=>copy(l)),layerChanges:!b?p.layers.map(l=>({operation:'add_layer',layer:copy(l)})):layerChanges,hasSketch:p.layers.some(l=>l.type==='stroke'),needsArtwork:!!p.redraw||!b&&!p.layoutSplit&&!p.isSpacer&&!p.layers.some(l=>l.type==='image')||regions.some(r=>r.request.trim())});
 }
 const deletions=baseIds.filter(id=>!currentIds.includes(id)).map(id=>({panelId:id,source:before.get(id)?.source||null,operation:'delete_panel'}));
 return {schemaVersion:'projectWT.revision/1',documentId:d.id,episode:d.episode,title:d.title,createdAt:new Date().toISOString(),status:'human_edits_ready_for_codex',baseline:copy({...d.baseline,panels:undefined}),directives:copy(d.directives),projectContext:copy(d.projectContext||null),editPolicy:{default:'local_edit',preserveSubjectIdentity:true,preserveComposition:true,additionalArtworkOnlyWhenRequested:true},panelOrder:currentIds,orderChanged:JSON.stringify(baseIds.filter(id=>currentIds.includes(id)))!==JSON.stringify(currentIds.filter(id=>baseIds.includes(id))),changes,deletions,summary:{totalPanels:d.panels.length,changedPanels:changes.length,addedPanels:changes.filter(c=>c.operation==='add_panel').length,deletedPanels:deletions.length,redrawPanels:changes.filter(c=>c.needsArtwork).length},applyInstructions:['Read project AGENTS.md, PROMPT.md and memory before applying.','Read the latest project instructions and original source. Preserve the current project style and subject identity.','Keep placement and dialogue edits as shown. Edit existing images locally: change only the requested feature or region, preserving the rest, including face, pose, expression, composition and subject form except changes explicitly requested by the user. Additional artwork requires an explicit request.','Region rectangles, pen sketches, arrows and annotation text boxes are human directions, not final artwork. Interpret the text and pointer targets together. Layout-only image slices retain the original asset and must not trigger regeneration. Do not count spacers, slices or placeholders as new narrative shots.','Do not silently invent source events. Record conflicts and resolve with the user when materially necessary.','Review whole episode and mobile, deliver HTML and manifest.']};
}
function exportReader(d,{annotations=false,embedDocument=true}={}){
 const compositionIssues=compositionErrors(d);if(compositionIssues.length)throw Error(compositionIssues.join('\n'));
 const content=d.panels.map((p,i)=>'<section class="reader-panel" data-cut="'+esc(p.id)+'" style="position:relative;width:1080px;height:'+p.height+'px;margin-bottom:'+p.gapAfter+'px;background:'+esc(p.background)+'">'+p.layers.map(l=>layerMarkup(l,d,annotations)).join('')+(annotations&&p.notes?'<aside class="panel-note">'+esc(p.notes)+'</aside>':'')+'</section>').join('');
 const embedded=embedDocument?'<script type="application/json" id="wt-edit-document">'+JSON.stringify(d).replace(/</g,'\\u003c')+'</script>':'';
 return '<!doctype html><html lang="ko"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(d.episode+' '+d.title)+'</title><style>'+compositionFontCSS(d)+'*{box-sizing:border-box}body{margin:0;background:#eeeae2;font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif}.reader-wrap{margin:auto;max-width:720px;overflow:hidden;background:#fff}.reader{width:1080px;transform-origin:top left}.layer img{user-select:none}.layer-text{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif}.bubble-shape{position:absolute;inset:0}.request-tag{position:absolute;top:-38px;left:0;background:#e57439;color:#fff;font-size:26px;padding:3px 12px}.request-caption{position:absolute;top:100%;left:0;width:100%;font-size:30px;color:#b94b19;background:#fff5e9;padding:10px}.panel-note{position:absolute;bottom:0;left:0;background:#fff3de;color:#9e4d20;font-size:32px;padding:12px;white-space:pre-wrap}.end{text-align:center;font-size:45px;padding:75px 0}</style></head><body><div class="reader-wrap"><main class="reader">'+content+'<footer class="end">'+esc(d.episode==='EP00'?d.title:d.episode.replace('EP',''))+'화 편집본 끝</footer></main></div>'+embedded+'<script>(function(){const r=document.querySelector(".reader"),w=document.querySelector(".reader-wrap");function fit(){let z=w.clientWidth/1080;r.style.zoom=z}addEventListener("resize",fit);fit()})();</script></body></html>';
}
async function importHTML(html,name='회차'){
 const dom=new DOMParser().parseFromString(html,'text/html'),embedded=dom.getElementById('wt-edit-document');
 if(embedded)return normalize(JSON.parse(embedded.textContent));
 const scenes=[...dom.querySelectorAll('.scene[data-cut],.scene[id]')].filter(s=>s.querySelector('img.art, img'));
 if(!scenes.length)throw Error('분리된 그림을 찾지 못했습니다. 회차 목록에서 불러오거나 편집 JSON을 선택하세요.');
 const d=emptyDoc();d.episode=name.match(/EP\d{2,3}/i)?.[0].toUpperCase()||'EP00';d.title=dom.querySelector('title')?.textContent||name;
 let ai=0;
 for(const s of scenes){
  const im=s.querySelector('img.art,img'),src=im.getAttribute('src')||'';
  if(!src.startsWith('data:image/'))throw Error('그림이 포함된 _scroll.html을 선택하세요. 상대경로 reader 파일은 회차 목록에서 불러오세요.');
  const natural=new Image();natural.src=src;await natural.decode();const iw=natural.naturalWidth,ih=natural.naturalHeight;if(!iw||!ih)throw Error('그림 크기를 읽을 수 없습니다.');const frac=s.classList.contains('insert')?.64:s.classList.contains('small')?.76:s.classList.contains('normal')?.94:1,w=W*frac;
  const p=panel({id:s.id||uid('cut'),originCutId:s.id,title:im.alt||s.id,redraw:false,layers:[],gapAfter:s.classList.contains('short')?75:s.classList.contains('wide-gap')?320:s.classList.contains('transition-gap')?450:190});
  const nodes=[...s.querySelectorAll('.letter')],imageIndex=[...s.querySelectorAll('*')].indexOf(im);let y=0;
  function textLayer(el){const type=el.classList.contains('speech')?'balloon':'text',text=el.textContent.replace(/\r/g,'');const lines=wrapText(text,52,760).length,h=Math.max(type==='balloon'?180:85,lines*78+(type==='balloon'?85:15)),isP=el.dataset.speaker==='PRIN',l=layer(type,{x:isP?220:55,y,w:805,h,text,speaker:el.dataset.speaker||'LEON',fontSize:52,fill:'#fff',shape:'ellipse'});p.layers.push(l);y+=h+65;}
  nodes.filter(n=>[...s.querySelectorAll('*')].indexOf(n)<imageIndex).forEach(textLayer);
  const aid='image_'+(++ai);d.assets[aid]={id:aid,src,mime:'image/webp',width:iw,height:ih};p.layers.push(layer('image',{x:(W-w)/2,y,w,h:w*ih/iw,assetId:aid,alt:im.alt,originalAspect:iw/ih}));y+=w*ih/iw+60;
  nodes.filter(n=>[...s.querySelectorAll('*')].indexOf(n)>imageIndex).forEach(textLayer);
  p.height=Math.ceil(y);d.panels.push(p);
 }
 d.baseline={episode:d.episode,importedFrom:name,originalPanelIds:d.panels.map(p=>p.id),panels:copy(d.panels),styleRefs:[],note:'HTML import; source manifest not supplied. Verify original source before redraw.'};
 return normalize(d);
}
g.WTCore={SCHEMA,W,uid,copy,esc,num,clamp,emptyDoc,layer,panel,normalize,snapshot,restore,wrapText,shapeSVG,layerMarkup,revision,exportReader,importHTML,reorderPanel,compositionFontCSS,compositionMetrics,compositionSVG,compositionErrors,softBalloonGeometry};
})(typeof window!=='undefined'?window:globalThis);


