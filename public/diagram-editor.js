import {PAGE,KINDS,COLORS,anchor,nearestSide,clamp,diagramMarkup,diagramSVG,drawioXML,shapeOutline} from './diagram.js';
import {t} from './i18n.js';
import {escapeHTML as esc} from './markdown.js';
import {icon} from './icons.js';

const names={process:'流程框',decision:'判断框',terminal:'起止符',data:'数据',database:'数据库',ellipse:'椭圆'};
const colorNames={violet:'紫色',blue:'蓝色',green:'绿色',amber:'琥珀色',rose:'玫瑰色'};
const button=(action,label,glyph)=>'<button type="button" data-action="'+action+'" title="'+esc(t(label))+'" aria-label="'+esc(t(label))+'">'+icon(glyph)+'</button>';
const key=()=>crypto.randomUUID();

export function editDiagram({node,onChange,download}) {
  const dialog=document.createElement('dialog');
  dialog.className='diagram-editor';
  dialog.setAttribute('aria-label',t('绘图编辑器'));
  let graph=structuredClone(node.diagram), selected=null, gesture=null;
  const undo=[],redo=[];
  const palette=KINDS.map(kind=>'<button draggable="true" data-kind="'+kind+'"><svg viewBox="-3 -3 66 42" aria-hidden="true"><g fill="var(--purple-pale)" stroke="currentColor" stroke-width="2">'+shapeOutline(kind,60,36)+'</g></svg><span>'+t(names[kind])+'</span></button>').join('');
  dialog.innerHTML='<header class="diagram-bar">'+icon('diagram')+'<input class="diagram-title" maxlength="300" aria-label="'+t('图名')+'">'+
    '<div class="diagram-history">'+button('undo','撤销','undo')+button('redo','重做','redo')+'</div>'+
    '<select class="diagram-export" aria-label="'+t('导出格式')+'"><option value="svg">SVG</option><option value="drawio">draw.io</option></select>'+
    button('export','导出绘图','download')+'<button data-action="done" class="primary">'+t('关闭绘图')+'</button></header>'+
    '<div class="diagram-layout"><aside class="diagram-library"><h2>'+t('图形库')+'</h2><div class="diagram-palette">'+palette+'</div></aside>'+
    '<div class="diagram-center"><div class="diagram-scroll"><svg class="diagram-page" viewBox="0 0 1200 800" tabindex="0" aria-label="'+t('绘图画布')+'"><g class="diagram-objects"></g><path class="diagram-guide" fill="none" pointer-events="none"/></svg></div>'+
    '<footer><span>'+t('点击或拖入图形，拖动边缘圆点连线。')+'</span><label>'+t('缩放')+' <select class="diagram-zoom"><option value="fit">'+t('适应窗口')+'</option><option>75%</option><option>100%</option><option>150%</option><option>200%</option></select></label></footer></div>'+
    '<aside class="diagram-properties"><h2>'+t('属性')+'</h2><p class="diagram-hint">'+t('选择图形或连线以编辑。')+'</p>'+
    '<div class="diagram-fields" hidden><label>'+t('文字')+'<textarea rows="3" maxlength="160"></textarea></label>'+
    '<div class="diagram-colors" role="group" aria-label="'+t('填充颜色')+'">'+Object.entries(COLORS).map(([name,colors])=>'<button data-color="'+name+'" aria-label="'+t(colorNames[name])+'" title="'+t(colorNames[name])+'" style="background:'+colors[0]+';border-color:'+colors[1]+'"></button>').join('')+'</div>'+
    '<button data-action="delete" class="diagram-delete">'+icon('trash')+t('删除所选')+'</button></div></aside></div>';
  document.body.append(dialog);
  const $=selector=>dialog.querySelector(selector), svg=$('.diagram-page'), objects=$('.diagram-objects');
  const title=$('.diagram-title'),label=$('textarea');
  title.value=node.title;
  const item=()=>graph.shapes.find(s=>s.id===selected)||graph.connections.find(e=>e.id===selected);
  const snapshot=()=>structuredClone(graph);
  function draw() {
    objects.innerHTML=diagramMarkup(graph,{selected,interactive:true,dark:document.documentElement.dataset.theme==='dark'});
  }
  function refresh() {
    draw();
    const current=item();
    $('.diagram-hint').hidden=!!current;$('.diagram-fields').hidden=!current;
    $('.diagram-colors').hidden=!current?.kind;
    label.value=current?.label||'';label.maxLength=current?.kind?160:80;
    for(const b of dialog.querySelectorAll('[data-color]')) b.setAttribute('aria-pressed',String(current?.color===b.dataset.color));
    $('[data-action=undo]').disabled=!undo.length;$('[data-action=redo]').disabled=!redo.length;
  }
  function commit(before) {
    undo.push(before);if(undo.length>50)undo.shift();redo.length=0;
    onChange(snapshot(),title.value.trim()||t('未命名绘图'));refresh();
  }
  function travel(back) {
    const from=back?undo:redo, to=back?redo:undo;
    if (!from.length) return;
    to.push(snapshot());graph=from.pop();selected=null;
    onChange(snapshot(),title.value.trim()||t('未命名绘图'));refresh();
  }
  function select(id) {selected=id;refresh();}
  function point(e) {
    const transform=svg.getScreenCTM();
    return new DOMPoint(e.clientX,e.clientY).matrixTransform(transform.inverse());
  }
  function insert(kind,pos) {
    if(!KINDS.includes(kind)||graph.shapes.length>=200)return;
    const before=snapshot(),w=kind==='decision'?156:144,h=kind==='decision'?96:72;
    let x,y;
    if(pos){x=pos.x-w/2;y=pos.y-h/2;}
    else {
      let slot=0;
      while(slot<36 && graph.shapes.some(s=>Math.abs(s.x-(72+(slot%6)*180))<66 && Math.abs(s.y-(80+Math.floor(slot/6)*124))<50))slot++;
      x=72+(slot%6)*180;y=80+(Math.floor(slot/6)%6)*124;
    }
    const shape={id:key(),kind,x:clamp(Math.round(x),0,PAGE.width-w),y:clamp(Math.round(y),0,PAGE.height-h),w,h,label:t(names[kind]),color:'violet'};
    graph.shapes.push(shape);selected=shape.id;commit(before);
  }
  function remove() {
    if(!item())return;
    const before=snapshot();graph.shapes=graph.shapes.filter(s=>s.id!==selected);
    graph.connections=graph.connections.filter(e=>e.id!==selected&&e.source!==selected&&e.target!==selected);
    selected=null;commit(before);
  }
  title.oninput=()=>onChange(snapshot(),title.value.trim()||t('未命名绘图'));
  title.onblur=()=>{title.value=title.value.trim()||t('未命名绘图');};
  let editingText=false;
  label.onfocus=()=>{editingText=false;};
  label.oninput=()=>{
    const current=item();
    if (!current || current.label===label.value) return;
    if (!editingText) {
      undo.push(snapshot());
      if (undo.length>50) undo.shift();
      editingText=true;
    }
    redo.length=0;
    current.label=label.value;
    onChange(snapshot(),title.value.trim()||t('未命名绘图'));
    draw();
    $('[data-action=undo]').disabled=false;
    $('[data-action=redo]').disabled=true;
  };
  $('.diagram-zoom').onchange=e=>{
    const zoom=parseInt(e.target.value,10)/100;
    svg.style.width=zoom?PAGE.width*zoom+'px':'100%';
    svg.style.height=zoom?PAGE.height*zoom+'px':'100%';
  };
  dialog.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.kind)return insert(b.dataset.kind);
    if(b.dataset.color&&item()?.kind){const before=snapshot();item().color=b.dataset.color;commit(before);return;}
    switch(b.dataset.action) {
      case 'undo':return travel(true);
      case 'redo':return travel(false);
      case 'delete':return remove();
      case 'done':dialog.close();break;
      case 'export':{
        const format=$('.diagram-export').value, name=title.value.trim()||t('未命名绘图');
        const isSVG=format==='svg';
        download(name+'.'+format,isSVG?diagramSVG(graph,name):drawioXML(graph,name),isSVG?'image/svg+xml':'application/xml');break;
      }
    }
  };
  dialog.ondragstart=e=>{
    const kind=e.target.closest('[data-kind]')?.dataset.kind;
    if(kind){e.dataTransfer.setData('application/x-workdesk-shape',kind);e.dataTransfer.effectAllowed='copy';}
  };
  svg.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-workdesk-shape'))e.preventDefault();};
  svg.ondrop=e=>{e.preventDefault();insert(e.dataTransfer.getData('application/x-workdesk-shape'),point(e));};
  svg.onpointerdown=e=>{
    if (e.button!==0||gesture)return;
    const el=e.target.closest('[data-shape]'), port=e.target.closest('[data-port]')?.dataset.port;
    const resizing=e.target.hasAttribute('data-size');
    svg.focus();
    if(!el){select(e.target.closest('[data-connection]')?.dataset.connection||null);return;}
    e.preventDefault();
    select(el.dataset.shape);const shape=item();
    gesture={id:e.pointerId,origin:point(e),shape,port,resizing,before:snapshot(),original:{...shape}};
    svg.setPointerCapture(e.pointerId);
  };
  function move(e) {
    if(!gesture||gesture.id!==e.pointerId)return;
    const {origin,shape,port,resizing,original}=gesture,p=point(e);
    if(port){
      const [x,y]=anchor(shape,port);$('.diagram-guide').setAttribute('d','M'+x+' '+y+'L'+p.x+' '+p.y);return;
    }
    const dx=Math.round(p.x-origin.x),dy=Math.round(p.y-origin.y);
    if(resizing){
      shape.w=clamp(original.w+dx,64,PAGE.width-shape.x);shape.h=clamp(original.h+dy,40,PAGE.height-shape.y);
    }else{
      shape.x=clamp(original.x+dx,0,PAGE.width-shape.w);shape.y=clamp(original.y+dy,0,PAGE.height-shape.h);
    }
    draw();
  }
  function end(e,cancel=false) {
    if(!gesture||gesture.id!==e.pointerId)return;
    if(!cancel)move(e);
    const {shape,port,before,original}=gesture;gesture=null;
    $('.diagram-guide').removeAttribute('d');
    if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
    if(cancel){graph=before;refresh();return;}
    if(port) {
      const hit=document.elementFromPoint(e.clientX,e.clientY),el=hit?.closest('[data-shape]');
      const target=graph.shapes.find(s=>s.id===el?.dataset.shape);
      if(target && target.id!==shape.id && graph.connections.length<500) {
        const to=hit.closest('[data-port]')?.dataset.port||nearestSide(target,point(e));
        if(!graph.connections.some(edge=>edge.source===shape.id&&edge.target===target.id&&edge.from===port&&edge.to===to)){
          const edge={id:key(),source:shape.id,target:target.id,from:port,to,label:''};
          graph.connections.push(edge);selected=edge.id;commit(before);
        }
      }
    } else if(['x','y','w','h'].some(field=>shape[field]!==original[field]))commit(before);
  }
  svg.onpointermove=move;svg.onpointerup=e=>end(e);svg.onpointercancel=e=>end(e,true);svg.onlostpointercapture=e=>end(e,true);
  svg.ondblclick=e=>{if(e.target.closest('[data-shape],[data-connection]')&&item()){label.focus();label.select();}};
  dialog.onkeydown=e=>{
    e.stopPropagation();
    if(e.isComposing||e.keyCode===229)return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();document.activeElement.blur();return;}
    if(e.key==='Escape'&&gesture){e.preventDefault();end({pointerId:gesture.id},true);return;}
    if(e.target.closest('textarea,input,select')||gesture)return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();travel(!e.shiftKey);}
    if((e.key==='Delete'||e.key==='Backspace')&&item()){e.preventDefault();remove();}
    if(e.key==='Enter'&&e.target===svg&&item()){e.preventDefault();label.focus();label.select();}
  };
  dialog.addEventListener('cancel',()=>document.activeElement?.blur());
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();refresh();svg.focus();
}
