(() => {
'use strict';
const $=id=>document.getElementById(id);
const canvas=$('arte'), surface=$('surface'), selection=$('selection'), ctx=canvas.getContext('2d');
const names={photo:'Fotografia',white:'Texto branco',hot:'Destaque'};
const state={zoom:100,x:0,y:0,pos:60,white:100,hot:100};
let resources=null,loading=null,photo=null,photoToken=0,selected=null,geometry=null,valid=false,frame=0,gesture=null,priorCount=0,exporting=false,photoLoading=false;
const pointers=new Map();
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const sizeKey=mode=>mode==='photo'?'zoom':mode;
const sizeValue=mode=>state[sizeKey(mode)];
const img=blob=>createImageBitmap(blob);
function setStatus(text,kind=''){const el=$('status');if(el.textContent!==text)el.textContent=text;el.className='status '+kind}
function setResourceStatus(text,kind=''){const el=$('resourceStatus');el.textContent=text;el.className='status '+kind}
function trim(im){const temp=document.createElement('canvas');temp.width=im.width;temp.height=im.height;const x=temp.getContext('2d');x.drawImage(im,0,0);const d=x.getImageData(0,0,temp.width,temp.height).data;let l=temp.width,r=-1,t=temp.height,b=-1;for(let y=0;y<temp.height;y++)for(let i=0;i<temp.width;i++)if(d[(y*temp.width+i)*4+3]){l=Math.min(l,i);r=Math.max(r,i);t=Math.min(t,y);b=Math.max(b,y)}if(r<l)throw Error('PNG vazio');return [l,t,r-l+1,b-t+1]}
async function loadAssets(){
 if(resources)return resources;if(loading)return loading;
 loading=(async()=>{try{
 setResourceStatus('Carregando recursos oficiais...');
 const entries=await Promise.all(['logo','chancela','fonte'].map(async k=>{const res=await fetch('assets/'+k+'.b64');if(!res.ok)throw Error('Falha ao carregar '+k);const bytes=Uint8Array.from(atob((await res.text()).trim()),v=>v.charCodeAt(0));return [k,new Blob([bytes],{type:k==='fonte'?'font/ttf':'image/png'})]}));
 const a=Object.fromEntries(entries), ff=new FontFace('Insanos',await a.fonte.arrayBuffer());
 const [logo,stamp]=await Promise.all([img(a.logo),img(a.chancela),ff.load()]);
 document.fonts.add(ff);resources={logo,stamp,logoTrim:trim(logo),stampTrim:trim(stamp)};
 setResourceStatus('Recursos oficiais carregados automaticamente.','ok');schedule();return resources;
 }catch(e){setResourceStatus('Recursos oficiais indisponíveis. Tente novamente.','error');setStatus(e.message,'error');return null}finally{loading=null}})();return loading;
}
function phraseBlocks(){return $('frase').value.trim().toUpperCase().split(/\r?\n+|(?<=[.!?])\s+/).map(t=>t.trim()).filter(Boolean)}
function syncHighlight(){
 const blocks=phraseBlocks(),sel=$('destaque'),old=Number(sel.value);sel.replaceChildren(new Option('Sem destaque','-1'),...blocks.map((t,i)=>new Option((i+1)+' — '+t,String(i))));
 sel.value=String(priorCount===0&&blocks.length?Math.min(1,blocks.length-1):old>=blocks.length?blocks.length-1:old);priorCount=blocks.length;
}
function dims(){const f=$('format').value;return f==='original'?[photo.width,photo.height]:f==='square'?[1080,1080]:[1080,1920]}
function photoFit(w,h){const fit=Math.min(w/photo.width,h/photo.height);return {fit,fill:Math.ceil(100*Math.max(w/photo.width,h/photo.height)/fit)}}
function zoomMax(){if(!photo)return 500;const [w,h]=dims();return Math.max(500,photoFit(w,h).fill)}
function setSize(mode,value){if(!mode)return;const key=sizeKey(mode);state[key]=clamp(value,mode==='photo'?100:50,mode==='photo'?zoomMax():180);schedule()}
function available(mode){if(mode==='photo')return !!photo;const lines=phraseBlocks(),hi=Number($('destaque').value);return !!photo&&(mode==='hot'?hi>=0&&hi<lines.length:lines.some((_,i)=>i!==hi))}
function select(mode){selected=mode&&available(mode)?mode:null;surface.classList.toggle('selected',!!selected);updateTools();updateOverlay()}
function updateTools(){
 for(const b of document.querySelectorAll('[data-select]')){const m=b.dataset.select;b.disabled=!available(m);b.setAttribute('aria-pressed',String(selected===m))}
 $('sizeControls').hidden=!selected;$('selectionStatus').textContent=selected?names[selected]+' selecionado':'Toque ou clique na prévia';
 $('deselect').disabled=!selected;$('photoActions').hidden=!photo;
 if(selected)$('sizeReadout').value=Math.round(sizeValue(selected))+'%';
 $('toolHelp').textContent=selected==='photo'?'Arraste a foto para enquadrar. Puxe os cantos, use a roda do mouse ou faça pinça com dois dedos para ajustar o zoom.':selected?'Arraste a frase para cima ou para baixo, mantendo o alinhamento centralizado. Puxe os cantos ou faça pinça com dois dedos para ajustar somente a fonte selecionada.':'Dê dois cliques ou dois toques na foto ou frase. Arraste para mover e use os cantos ou a pinça de dois dedos para mudar o tamanho.';
}
function union(rows){if(!rows.length)return null;const left=Math.min(...rows.map(r=>r.x)),top=Math.min(...rows.map(r=>r.y));return {x:left,y:top,w:Math.max(...rows.map(r=>r.x+r.w))-left,h:Math.max(...rows.map(r=>r.y+r.h))-top}}
function updateOverlay(){
 if(!selected||!geometry||surface.hidden){selection.hidden=true;return}
 const {w,h,bounds}=geometry;let b=selected==='photo'?{x:.025*w,y:.025*h,w:.95*w,h:.95*h}:bounds[selected];
 if(!b){selection.hidden=true;return}
 const extra=Math.max(5,w*.008), x=clamp(b.x-extra,0,w-1),y=clamp(b.y-extra,0,h-1);
 const right=clamp(b.x+b.w+extra,x+1,w),bottom=clamp(b.y+b.h+extra,y+1,h);
 selection.style.left=(x/w*100)+'%';selection.style.top=(y/h*100)+'%';selection.style.width=((right-x)/w*100)+'%';selection.style.height=((bottom-y)/h*100)+'%';
 selection.dataset.mode=selected;$('selectionTag').textContent=names[selected]+' · '+Math.round(sizeValue(selected))+'%';selection.hidden=false;
}
function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw()})}
function flush(){if(frame){cancelAnimationFrame(frame);frame=0}draw()}
function updateExports(){ $('baixar').disabled=!valid||exporting;$('whatsapp').disabled=!valid||exporting }
function draw(){
 valid=false;geometry=null;updateExports();
 if(photoLoading)return;
 if(!photo){surface.hidden=true;$('placeholder').hidden=false;$('toolbar').hidden=true;updateOverlay();return}
 if(!resources){setStatus('Aguardando recursos oficiais...');return}
 try{
 const [w,h]=dims(),s=Math.min(w,h),x=ctx;
 if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
 surface.style.width='min(100%, '+Math.max(1,Math.floor(690*w/h))+'px)';
 x.clearRect(0,0,w,h);x.fillStyle='#111';x.fillRect(0,0,w,h);
 const fit=photoFit(w,h).fit,scale=fit*state.zoom/100,pw=photo.width*scale,ph=photo.height*scale,ex=Math.max(0,pw-w),ey=Math.max(0,ph-h),dx=(w-pw)/2+ex*state.x/200,dy=(h-ph)/2+ey*state.y/200;
 x.drawImage(photo,dx,dy,pw,ph);x.fillStyle='rgba(0,0,0,.5)';x.fillRect(0,0,w,h);
 const yellow='#F5CA28';
 function stamp(im,a,cx,y,mw,mh,center){const k=Math.min(mw/a[2],mh/a[3]);x.drawImage(im,...a,cx-a[2]*k*(center?.5:1),y,a[2]*k,a[3]*k);return a[3]*k}
 const z=.032*s,top=.035*h,left=.05*w;
 const shapes=['M0 0H24V24L12 17L0 24Z','M12 24C9 21 0 14 0 7C0 -1 9 -2 12 5C15 -2 24 -1 24 7C24 14 15 21 12 24Z','M0 8L24 0L17 24L11 14L0 8Z','M12 0C19 0 24 4 24 11C24 18 18 22 11 22L0 24L3 17C1 15 0 13 0 11C0 4 5 0 12 0Z'];
 x.fillStyle=yellow;shapes.forEach((shape,i)=>{x.save();x.translate(left+i*z*1.8,top);x.scale(z/24,z/24);x.fill(new Path2D(shape));x.restore()});
 x.fillStyle='white';x.textBaseline='alphabetic';x.textAlign='left';
 const header=[$('header1').value,$('header2').value].map(t=>Array.from(t.trim().toUpperCase()).join(' '));
 for(let i=0;i<2;i++){let fs=.021*s;x.font=fs+'px sans-serif';while(x.measureText(header[i]).width>.68*w&&fs>5){fs*=.95;x.font=fs+'px sans-serif'}x.fillText(header[i],left,top+z*(2+i))}
 stamp(resources.logo,resources.logoTrim,w-left,top,.16*w,z*3,false);
 const a=resources.stampTrim,k=Math.min(.65*w/a[2],.12*h/a[3]),fy=h-.035*h-a[3]*k;stamp(resources.stamp,a,w/2,fy,.65*w,.12*h,true);
 for(const side of [-1,1]){x.save();x.translate(side<0?.025*w:.975*w,h/2);x.rotate(side*Math.PI/2);x.font=.023*s+'px sans-serif';x.fillStyle='rgba(255,255,255,.59)';x.textAlign='center';x.textBaseline='middle';const motto='INSANOS SEMPRE, SEMPRE INSANOS';const width=x.measureText(motto).width;x.scale(.68*h/width,1);x.fillText(motto,0,0);x.restore()}
 const lines=phraseBlocks(),hi=Number($('destaque').value),maxw=.76*w,pad=.012*s,m=[];
 lines.forEach((t,i)=>{const hot=i===hi;let fs=s*(hot?.085:.055)*state[hot?'hot':'white']/100;
 const family=hot?'Insanos':'sans-serif',weight=hot?'':'bold ';const set=()=>x.font=weight+fs+'px '+family;set();const words=t.split(/\s+/);
 while(words.some(v=>x.measureText(v).width>maxw-2*pad)&&fs>5){fs*=.95;set()}
 let row='';const add=v=>m.push({t:v,hot,font:x.font,width:x.measureText(v).width,height:fs*1.28});
 for(const word of words){const next=row?row+' '+word:word;if(row&&x.measureText(next).width>maxw-2*pad){add(row);row=word}else row=next}if(row)add(row)
 });
 const total=m.reduce((sum,v)=>sum+v.height,0),minY=.20*h,maxY=Math.max(minY,Math.min(.80*h,fy-.025*h-total)),tooTall=total>fy-.025*h-minY;
 let y=clamp(h*state.pos/100,minY,maxY),startY=y;
 // Selection geometry is kept separate from the exported bitmap.
 const rows=[];
 x.save();x.beginPath();x.rect(0,minY,w,Math.max(0,fy-.025*h-minY));x.clip();
 x.textBaseline='middle';x.textAlign='center';
 for(const v of m){x.font=v.font;const px=v.hot?pad:.03*s;const l=(w-v.width)/2-px,r=(w+v.width)/2+px;
 const rowBottom=Math.min(y+v.height,fy-.025*h);if(rowBottom>y)rows.push({x:l,y,w:r-l,h:rowBottom-y,mode:v.hot?'hot':'white'});
 if(v.hot){x.fillStyle=yellow;x.fillRect((w-v.width)/2-pad,y,v.width+2*pad,v.height)}
 x.save();x.fillStyle=v.hot?'#101010':'white';
 if(!v.hot){const px=.018*s,fade=.012*s,l=(w-v.width)/2-px,r=(w+v.width)/2+px;const g=x.createLinearGradient(l-fade,0,r+fade,0);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(fade/(r-l+2*fade),'rgba(0,0,0,.65)');g.addColorStop(1-fade/(r-l+2*fade),'rgba(0,0,0,.65)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(l-fade,y,r-l+2*fade,v.height);x.fillStyle='white'}
 x.fillText(v.t,w/2,y+v.height/2);x.restore();y+=v.height;
 }x.restore();
 geometry={w,h,ex,ey,minY,maxY,startY,rows,bounds:{white:union(rows.filter(r=>r.mode==='white')),hot:union(rows.filter(r=>r.mode==='hot'))}};
 surface.hidden=false;$('placeholder').hidden=true;$('toolbar').hidden=false;
 if(selected&&!available(selected))selected=null;surface.classList.toggle('selected',!!selected);
 valid=!!lines.length&&!tooTall;
 if(tooTall)setStatus('Frase muito alta. Diminua a fonte ou reduza o texto.','error');
 else if(!lines.length)setStatus('Digite sua frase para salvar.');
 else setStatus('Arte pronta · '+w+' × '+h,'ok');
 updateExports();updateTools();updateOverlay();
 }catch(e){setStatus('Não foi possível renderizar: '+e.message,'error');updateExports();updateOverlay()}
}
async function chooseFile(){
 const file=$('foto').files[0];if(!file)return;const token=++photoToken;
 photoLoading=true;valid=false;updateExports();setStatus('Carregando fotografia...');
 try{const next=await img(file);if(token!==photoToken){next.close?.();return}photo?.close?.();photo=next;state.zoom=100;state.x=state.y=0;selected=null;
 const ready=await loadAssets();if(token!==photoToken)return;photoLoading=false;if(!ready)return;schedule()
 }catch(e){if(token===photoToken){photoLoading=false;setStatus('Não foi possível abrir a fotografia.','error');updateExports()}}
}
function point(event){const rect=surface.getBoundingClientRect();return {x:(event.clientX-rect.left)*canvas.width/rect.width,y:(event.clientY-rect.top)*canvas.height/rect.height,cx:event.clientX,cy:event.clientY}}
function hit(p){
 if(!geometry)return null;const tolerance=canvas.width/surface.getBoundingClientRect().width*8;
 for(const r of geometry.rows){if(p.x>=r.x-tolerance&&p.x<=r.x+r.w+tolerance&&p.y>=r.y&&p.y<=r.y+r.h)return r.mode}
 return 'photo';
}
function distance(a,b){return Math.hypot(a.cx-b.cx,a.cy-b.cy)}
function dragStart(p,mode,kind='move',corner=null){
 if(!geometry||!mode)return null;const b=mode==='photo'?{x:.025*geometry.w,y:.025*geometry.h,w:.95*geometry.w,h:.95*geometry.h}:geometry.bounds[mode];
 let anchor=null;
 if(kind==='resize'&&b)anchor={x:corner.includes('w')?b.x+b.w:b.x,y:corner.includes('n')?b.y+b.h:b.y};
 return {kind,mode,start:p,size:sizeValue(mode),x:state.x,y:state.y,position:geometry.startY,ex:geometry.ex,ey:geometry.ey,anchor,dist:anchor?Math.max(1,Math.hypot(p.x-anchor.x,p.y-anchor.y)):1,moved:false}
}
function moveFrom(g,p){
 if(!geometry)return;const dx=p.x-g.start.x,dy=p.y-g.start.y;
 if(g.kind==='resize'&&g.anchor){const d=Math.hypot(p.x-g.anchor.x,p.y-g.anchor.y);setSize(g.mode,g.size*d/g.dist);return}
 if(g.mode==='photo'){if(g.ex>0)state.x=clamp(g.x+200*dx/g.ex,-100,100);if(g.ey>0)state.y=clamp(g.y+200*dy/g.ey,-100,100)}
 else state.pos=clamp(g.position+dy,geometry.minY,geometry.maxY)/geometry.h*100;
 schedule();
}
surface.addEventListener('pointerdown',event=>{
 if(!geometry||event.button>0)return;event.preventDefault();const p=point(event);pointers.set(event.pointerId,p);try{surface.setPointerCapture(event.pointerId)}catch{}
 if(pointers.size===2){const [a,b]=pointers.values();const mode=selected||hit(a);select(mode);gesture={kind:'pinch',mode,size:sizeValue(mode),dist:Math.max(1,distance(a,b))};surface.classList.add('dragging');return}
 if(pointers.size>2)return;
 const handle=event.target.closest('.handle'),target=handle?selected:hit(p);
 // A touch that begins outside the existing selection can become a second-finger pinch without switching the selected element.
 if(event.pointerType==='touch'&&selected&&target!==selected&&!handle){gesture={kind:'tap',target,start:p,moved:false};return}
 select(target);gesture=dragStart(p,selected,handle?'resize':'move',handle?.dataset.corner);surface.classList.add('dragging');
 if(event.pointerType==='mouse')surface.focus({preventScroll:true})
});
surface.addEventListener('pointermove',event=>{
 if(!pointers.has(event.pointerId)||!gesture)return;event.preventDefault();const p=point(event);pointers.set(event.pointerId,p);
 if(gesture.kind==='pinch'&&pointers.size>=2){const [a,b]=pointers.values();setSize(gesture.mode,gesture.size*distance(a,b)/gesture.dist);return}
 if(gesture.kind==='pinch-end')return;
 if(gesture.kind==='tap'){if(distance(p,gesture.start)>8){const old=gesture;select(old.target);gesture=dragStart(old.start,selected);if(gesture){gesture.moved=true;surface.classList.add('dragging');moveFrom(gesture,p)}}return}
 if(pointers.size===1){if(distance(p,gesture.start)>3)gesture.moved=true;if(gesture.moved)moveFrom(gesture,p)}
});
function finish(event,cancelled=false){
 if(!pointers.has(event.pointerId))return;pointers.delete(event.pointerId);
 if(gesture?.kind==='tap'&&!cancelled&&!pointers.size)select(gesture.target);
 if(pointers.size){if(gesture?.kind==='pinch')gesture={kind:'pinch-end'};return}
 gesture=null;surface.classList.remove('dragging');schedule()
}
surface.addEventListener('pointerup',e=>finish(e));surface.addEventListener('pointercancel',e=>finish(e,true));surface.addEventListener('lostpointercapture',e=>finish(e,true));
surface.addEventListener('dblclick',event=>{event.preventDefault();if(geometry)select(hit(point(event)))});
surface.addEventListener('contextmenu',event=>{if(geometry)event.preventDefault()});
surface.addEventListener('wheel',event=>{if(selected!=='photo'||!geometry)return;event.preventDefault();setSize('photo',state.zoom*Math.exp(-event.deltaY*.0015))},{passive:false});
function nudge(dx,dy){if(!geometry||!selected)return;if(selected==='photo'){if(geometry.ex)state.x=clamp(state.x+dx*200/geometry.ex,-100,100);if(geometry.ey)state.y=clamp(state.y+dy*200/geometry.ey,-100,100)}else state.pos=clamp(geometry.startY+dy,geometry.minY,geometry.maxY)/geometry.h*100;schedule()}
surface.addEventListener('keydown',event=>{if(!selected)return;const step=geometry.h*(event.shiftKey?.035:.012);if(['+','=','-'].includes(event.key)){event.preventDefault();setSize(selected,sizeValue(selected)+(event.key==='-'?-5:5))}else if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();nudge(event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0,event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0)}else if(event.key==='Escape'){event.preventDefault();select(null)}});
for(const btn of document.querySelectorAll('[data-select]'))btn.addEventListener('click',()=>select(btn.dataset.select));
$('deselect').onclick=()=>select(null);
$('less').onclick=()=>setSize(selected,sizeValue(selected)-5);
$('more').onclick=()=>setSize(selected,sizeValue(selected)+5);
$('up').onclick=()=>nudge(0,-geometry.h*.015);$('down').onclick=()=>nudge(0,geometry.h*.015);
function restorePhoto(){state.zoom=100;state.x=state.y=0;schedule()}
$('resetPhoto').onclick=restorePhoto;
$('fillPhoto').onclick=()=>{if(!photo)return;const [w,h]=dims();state.zoom=photoFit(w,h).fill;state.x=state.y=0;schedule()};
$('resetSelection').onclick=()=>{if(selected==='photo')restorePhoto();else if(selected){state[selected]=100;state.pos=60;schedule()}};
$('foto').addEventListener('change',chooseFile);$('choosePhoto').onclick=()=>$('foto').click();
$('frase').addEventListener('input',()=>{syncHighlight();schedule()});syncHighlight();
for(const id of ['destaque','header1','header2','format'])$(id).addEventListener('input',()=>{if(id==='format'&&photo)state.zoom=clamp(state.zoom,100,zoomMax());schedule()});
$('criar').onclick=async()=>{if(!photo){$('foto').click();return}if(!resources&&!await loadAssets())return;flush();$('preview').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})};
function save(blob,name){if(!blob)throw Error('Não foi possível gerar a imagem.');const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),10000)}
$('baixar').onclick=async()=>{flush();if(!valid||exporting)return;exporting=true;updateExports();try{const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));save(blob,'insanos-arte.png')}catch(e){setStatus(e.message,'error')}finally{exporting=false;updateExports()}};
$('whatsapp').onclick=async()=>{flush();if(!valid||exporting)return;exporting=true;updateExports();try{
 const limit=15000000;let scale=1,blob=null;const temp=document.createElement('canvas');
 // Capture the clean bitmap once, so subsequent gestures cannot alter this export.
 const source=document.createElement('canvas');source.width=canvas.width;source.height=canvas.height;source.getContext('2d').drawImage(canvas,0,0);
 for(let attempt=0;attempt<12;attempt++){temp.width=Math.max(1,Math.round(source.width*scale));temp.height=Math.max(1,Math.round(source.height*scale));temp.getContext('2d').drawImage(source,0,0,temp.width,temp.height);for(const quality of [.95,.90,.85,.80]){blob=await new Promise(resolve=>temp.toBlob(resolve,'image/jpeg',quality));if(blob&&blob.type==='image/jpeg'&&blob.size<limit)break;blob=null}if(blob)break;scale*=.8}
 if(!blob)throw Error('Não foi possível gerar JPEG abaixo de 15 MB.');save(blob,'insanos-arte-whatsapp.jpg');setStatus('JPEG pronto · '+(blob.size/1000000).toFixed(2)+' MB · '+temp.width+' × '+temp.height,'ok')
 }catch(e){setStatus(e.message,'error')}finally{exporting=false;updateExports()}};
loadAssets();
})();