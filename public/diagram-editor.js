import {PAGE,KINDS,COLORS,anchor,nearestSide,clamp,diagramMarkup,diagramSVG,shapeOutline,styleFor,flowTemplate} from './diagram.js';
import {pngDialog} from './diagram-export.js';
import {formatPanel,themeControl,syncFormat} from './diagram-format.js';
import {t} from './i18n.js';
import {escapeHTML as esc} from './markdown.js';
import {icon} from './icons.js';

const names={process:'流程框',decision:'判断框',terminal:'起止符',data:'数据',database:'数据库',ellipse:'椭圆',document:'文档图形',subprocess:'子流程',preparation:'准备',manual:'手动操作',delay:'延迟',card:'卡片图形'};
const colorNames={violet:'紫色',blue:'蓝色',green:'绿色',amber:'琥珀色',rose:'玫瑰色'};
const button=(action,label,glyph)=>'<button type="button" data-action="'+action+'" title="'+esc(t(label))+'" aria-label="'+esc(t(label))+'">'+icon(glyph)+'</button>';
const key=()=>crypto.randomUUID();

export function editDiagram({node,onChange,download}) {
  const dialog=document.createElement('dialog');
  dialog.className='diagram-editor';
  dialog.setAttribute('aria-label',t('绘图编辑器'));
  let graph=structuredClone(node.diagram), selected=null, gesture=null;
  const undo=[],redo=[];
  let copiedStyle=null;
  const multiple=new Set();
  const palette=KINDS.map(kind=>'<button draggable="true" data-kind="'+kind+'"><svg viewBox="-3 -3 66 42" aria-hidden="true"><g fill="var(--purple-pale)" stroke="currentColor" stroke-width="2">'+shapeOutline(kind,60,36)+'</g></svg><span>'+t(names[kind])+'</span></button>').join('');
  dialog.innerHTML='<header class="diagram-bar">'+icon('diagram')+'<input class="diagram-title" maxlength="300" aria-label="'+t('图名')+'">'+
    '<div class="diagram-history">'+button('undo','撤销','undo')+button('redo','重做','redo')+'</div>'+
    '<button type="button" data-action="png">'+icon('download')+' '+t('导出 PNG')+'</button>'+
    '<button type="button" data-action="export">'+icon('download')+' '+t('导出 SVG')+'</button>'+'<button data-action="done" class="primary">'+t('关闭绘图')+'</button></header>'+
    '<div class="diagram-layout"><aside class="diagram-library"><h2>'+t('图形库')+'</h2><div class="diagram-palette">'+palette+'</div><div class="diagram-templates"><h2>'+t('流程模板')+'</h2>'+
    [['linear','顺序流程'],['branch','条件分支'],['loop','审核循环']].map(([key,text])=>'<button data-template="'+key+'">'+t(text)+'</button>').join('')+'</div></aside>' +
    '<div class="diagram-center"><div class="diagram-scroll"><svg class="diagram-page" viewBox="0 0 1200 800" tabindex="0" aria-label="'+t('绘图画布')+'"><g class="diagram-objects"></g><path class="diagram-guide" fill="none" pointer-events="none"/></svg></div>'+
    '<footer><span>'+t('点击或拖入图形，拖动边缘圆点连线。')+'</span><label>'+t('缩放')+' <select class="diagram-zoom"><option value="fit">'+t('适应窗口')+'</option><option>75%</option><option>100%</option><option>150%</option><option>200%</option></select></label></footer></div>'+
    '<aside class="diagram-properties"><h2>'+t('属性')+'</h2>'+themeControl()+
    '<section class="diagram-arrange" hidden><h3>'+t('排列选中图形')+'</h3>'+[
      ['left','左对齐'],['cx','水平居中'],['right','右对齐'],['top','顶对齐'],['cy','垂直居中'],['bottom','底对齐'],
      ['spaceX','水平等间距'],['spaceY','垂直等间距']
    ].map(([value,text])=>'<button data-arrange="'+value+'">'+t(text)+'</button>').join('')+'</section>'+'<p class="diagram-hint">'+t('选择图形或连线以编辑。')+'</p>'+
    '<div class="diagram-fields" hidden><label>'+t('文字')+'<textarea rows="3" maxlength="160"></textarea></label>'+
    '<div class="diagram-colors" role="group" aria-label="'+t('填充颜色')+'">'+Object.entries(COLORS).map(([name,colors])=>'<button data-color="'+name+'" aria-label="'+t(colorNames[name])+'" title="'+t(colorNames[name])+'" style="background:'+colors[0]+';border-color:'+colors[1]+'"></button>').join('')+'</div>'+
    formatPanel()+'<button data-action="delete" class="diagram-delete">'+icon('trash')+t('删除所选')+'</button></div></aside></div>';
  document.body.append(dialog);
  const $=selector=>dialog.querySelector(selector), svg=$('.diagram-page'), objects=$('.diagram-objects');
  const title=$('.diagram-title'),label=$('textarea');
  title.value=node.title;
  const item=()=>graph.shapes.find(s=>s.id===selected)||graph.connections.find(e=>e.id===selected);
  const snapshot=()=>structuredClone(graph);
  function draw() {
    objects.innerHTML=diagramMarkup(graph,{selected,multiple,interactive:true,dark:document.documentElement.dataset.theme==='dark'});
  }
  function refresh() {
    draw();
    const current=item();
    $('.diagram-templates').hidden=graph.shapes.length>0;
    for(const id of multiple)if(!graph.shapes.some(s=>s.id===id))multiple.delete(id);
    $('.diagram-arrange').hidden=multiple.size<2;
    for(const b of dialog.querySelectorAll('[data-arrange^=space]'))b.disabled=multiple.size<3;
    $('.diagram-hint').hidden=!!current;$('.diagram-fields').hidden=!current;
    $('.diagram-colors').hidden=!current?.kind;
    syncFormat(dialog,current,graph,copiedStyle);
    label.value=current?.label||'';label.maxLength=current?.kind?160:80;
    for(const b of dialog.querySelectorAll('[data-color]')){
      const preset=styleFor({kind:current?.kind,color:b.dataset.color},'classic',document.documentElement.dataset.theme==='dark');
      const actual=current?.kind && styleFor(current,graph.theme,document.documentElement.dataset.theme==='dark');
      b.setAttribute('aria-pressed',String(Boolean(actual && ['fill','stroke','ink'].every(k=>preset[k]===actual[k]))));
    }
    $('[data-action=undo]').disabled=!undo.length;$('[data-action=redo]').disabled=!redo.length;
  }
  function commit(before) {
    undo.push(before);if(undo.length>50)undo.shift();redo.length=0;
    onChange(snapshot(),title.value.trim()||t('未命名绘图'));refresh();
  }
  function travel(back) {
    const from=back?undo:redo, to=back?redo:undo;
    if (!from.length) return;
    to.push(snapshot());graph=from.pop();selected=null;multiple.clear();
    onChange(snapshot(),title.value.trim()||t('未命名绘图'));refresh();
  }
  function select(id,extend=false) {
    if(extend && graph.shapes.some(s=>s.id===id)) {
      if(multiple.has(id))multiple.delete(id);else multiple.add(id);
      selected=multiple.has(id)?id:[...multiple].at(-1)||null;
    } else {
      multiple.clear();selected=id;
      if(graph.shapes.some(s=>s.id===id))multiple.add(id);
    }
    refresh();
  }
  function selectedShapes(){return graph.shapes.filter(s=>multiple.has(s.id));}
  function arrange(mode) {
    const shapes=selectedShapes();if(shapes.length<2)return;
    const before=snapshot();
    const horizontal=['left','right','cx','spaceX'].includes(mode);
    const pos=horizontal?'x':'y',size=horizontal?'w':'h';
    const start=Math.min(...shapes.map(s=>s[pos])),end=Math.max(...shapes.map(s=>s[pos]+s[size]));
    if(mode.startsWith('space')){
      if(shapes.length<3)return;
      const gap=(end-start-shapes.reduce((sum,s)=>sum+s[size],0))/(shapes.length-1);
      let cursor=start;
      for(const shape of shapes.sort((a,b)=>a[pos]-b[pos])){
        shape[pos]=clamp(Math.round(cursor),0,(horizontal?PAGE.width:PAGE.height)-shape[size]);
        cursor+=shape[size]+gap;
      }
    }else{
      for(const shape of shapes)shape[pos]=Math.round(['left','top'].includes(mode)?start:
        ['right','bottom'].includes(mode)?end-shape[size]:(start+end-shape[size])/2);
    }
    commit(before);
  }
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
    graph.shapes.push(shape);multiple.clear();multiple.add(shape.id);selected=shape.id;commit(before);
  }
  function remove() {
    if(!item())return;
    const before=snapshot();graph.shapes=graph.shapes.filter(s=>!multiple.has(s.id));
    graph.connections=graph.connections.filter(e=>e.id!==selected&&!multiple.has(e.source)&&!multiple.has(e.target));
    multiple.clear();selected=null;commit(before);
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
  dialog.addEventListener('change',event=>{
    const control=event.target;
    if(control.hasAttribute('data-theme-choice')){
      const before=snapshot();graph.theme=control.value;commit(before);return;
    }
    const field=control.dataset.style,current=item();
    if(!field||!current)return;
    const before=snapshot();
    const value=control.type==='checkbox'?control.checked:
      ['size','width','radius'].includes(field)?Number(control.value):control.value;
    for(const target of multiple.size?selectedShapes():[current])target.style={...target.style,[field]:value};
    commit(before);
  });
  function duplicateSelection() {
    const originals=selectedShapes();
    if(!originals.length || originals.length+graph.shapes.length>200)return;
    const ids=new Map(originals.map(s=>[s.id,key()]));
    const edges=graph.connections.filter(e=>ids.has(e.source)&&ids.has(e.target));
    if(edges.length+graph.connections.length>500)return;
    const dx=clamp(20,0,PAGE.width-Math.max(...originals.map(s=>s.x+s.w)));
    const dy=clamp(20,0,PAGE.height-Math.max(...originals.map(s=>s.y+s.h)));
    multiple.clear();
    for(const original of originals){
      const copy={...structuredClone(original),id:ids.get(original.id),x:original.x+dx,y:original.y+dy};
      graph.shapes.push(copy);multiple.add(copy.id);
    }
    for(const edge of edges)graph.connections.push({...structuredClone(edge),id:key(),source:ids.get(edge.source),target:ids.get(edge.target)});
    selected=ids.get(selected);
    return true;
  }
  function objectAction(action) {
    const current=item();if(!current)return;
    const before=snapshot(),isShape=Boolean(current.kind),targets=isShape?selectedShapes():[current];
    switch(action){
      case 'copy-style':
        copiedStyle={shape:isShape,style:structuredClone(current.style||{}),color:current.color};
        refresh();return;
      case 'paste-style':
        if(!copiedStyle||copiedStyle.shape!==isShape)return;
        for(const target of targets){target.style=structuredClone(copiedStyle.style);if(isShape)target.color=copiedStyle.color;}
        break;
      case 'reset-style':
        for(const target of targets){delete target.style;if(isShape)target.color='violet';}
        break;
      case 'duplicate':{
        if(isShape){if(!duplicateSelection())return;break;}
        const items=graph.connections;
        if(items.length>=500)return;
        const copy=structuredClone(current);copy.id=key();
        items.push(copy);selected=copy.id;break;
      }
      case 'front':
      case 'back':
        if(!isShape)return;
        graph.shapes=graph.shapes.filter(s=>!multiple.has(s.id));
        if(action==='front')graph.shapes.push(...targets);else graph.shapes.unshift(...targets);
        break;
      default:return;
    }
    commit(before);
  }
  dialog.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.template && !graph.shapes.length){
      const before=snapshot(),template=flowTemplate(b.dataset.template,t,key);
      Object.assign(graph,template);commit(before);return;
    }
    if(b.dataset.arrange)return arrange(b.dataset.arrange);
    if(b.dataset.kind)return insert(b.dataset.kind);
    if(b.dataset.color&&item()?.kind){
      const before=snapshot();
      for(const shape of selectedShapes()){
        shape.color=b.dataset.color;
        if(shape.style){delete shape.style.fill;delete shape.style.stroke;delete shape.style.ink;}
        if(graph.theme && graph.theme!=='classic'){
          const palette=styleFor({kind:shape.kind,color:shape.color},'classic',document.documentElement.dataset.theme==='dark');
          shape.style={...shape.style,fill:palette.fill,ink:palette.ink,stroke:palette.stroke};
        }
      }
      commit(before);return;
    }
    switch(b.dataset.action) {
      case 'undo':return travel(true);
      case 'redo':return travel(false);
      case 'delete':return remove();
      case 'done':dialog.close();break;
      case 'png':return pngDialog(graph,title.value.trim()||t('未命名绘图'),download);
      case 'export':{
        const name=title.value.trim()||t('未命名绘图');
        download(name+'.svg',diagramSVG(graph,name,false,document.documentElement.dataset.theme==='dark'),'image/svg+xml');
        break;
      }
      default:objectAction(b.dataset.action);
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
    if(!el){
      const edge=e.target.closest('[data-connection]');
      select(edge?.dataset.connection||null);
      if(!edge) {
        const origin=point(e);gesture={box:true,id:e.pointerId,origin};
        svg.setPointerCapture(e.pointerId);
      }
      return;
    }
    e.preventDefault();
    if(e.shiftKey&&!port&&!resizing){select(el.dataset.shape,true);return;}
    if(!multiple.has(el.dataset.shape)||port||resizing) select(el.dataset.shape);
    else {selected=el.dataset.shape;refresh();}
    const shape=item();
    gesture={id:e.pointerId,origin:point(e),shape,port,resizing,before:snapshot(),original:{...shape}};
    svg.setPointerCapture(e.pointerId);
  };
  function move(e) {
    if(!gesture||gesture.id!==e.pointerId)return;
    const {origin,shape,port,resizing,original}=gesture,p=point(e);
    if(gesture.box) {
      $('.diagram-guide').setAttribute('d',`M${origin.x} ${origin.y}H${p.x}V${p.y}H${origin.x}Z`);return;
    }
    if(port){
      const [x,y]=anchor(shape,port);$('.diagram-guide').setAttribute('d','M'+x+' '+y+'L'+p.x+' '+p.y);return;
    }
    const dx=Math.round(p.x-origin.x),dy=Math.round(p.y-origin.y);
    if(resizing){
      shape.w=clamp(original.w+dx,64,PAGE.width-shape.x);shape.h=clamp(original.h+dy,40,PAGE.height-shape.y);
    }else{
      const initial=gesture.before.shapes.filter(s=>multiple.has(s.id));
      const offsetX=clamp(dx,-Math.min(...initial.map(s=>s.x)),PAGE.width-Math.max(...initial.map(s=>s.x+s.w)));
      const offsetY=clamp(dy,-Math.min(...initial.map(s=>s.y)),PAGE.height-Math.max(...initial.map(s=>s.y+s.h)));
      for(const start of initial){
        const target=graph.shapes.find(s=>s.id===start.id);
        target.x=start.x+offsetX;target.y=start.y+offsetY;
      }
    }
    draw();
  }
  function end(e,cancel=false) {
    if(!gesture||gesture.id!==e.pointerId)return;
    if(!cancel)move(e);
    const {shape,port,before,original,box,origin}=gesture;gesture=null;
    $('.diagram-guide').removeAttribute('d');
    if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
    if(box) {
      if(!cancel){
        const p=point(e),left=Math.min(p.x,origin.x),top=Math.min(p.y,origin.y);
        const right=Math.max(p.x,origin.x),bottom=Math.max(p.y,origin.y);
        for(const s of graph.shapes)if(s.x>=left&&s.y>=top&&s.x+s.w<=right&&s.y+s.h<=bottom)multiple.add(s.id);
        selected=[...multiple].at(-1)||null;
      }
      refresh();return;
    }
    if(cancel){graph=before;refresh();return;}
    if(port) {
      const hit=document.elementFromPoint(e.clientX,e.clientY),el=hit?.closest('[data-shape]');
      const target=graph.shapes.find(s=>s.id===el?.dataset.shape);
      if(target && target.id!==shape.id && graph.connections.length<500) {
        const to=hit.closest('[data-port]')?.dataset.port||nearestSide(target,point(e));
        if(!graph.connections.some(edge=>edge.source===shape.id&&edge.target===target.id&&edge.from===port&&edge.to===to)){
          const edge={id:key(),source:shape.id,target:target.id,from:port,to,label:''};
          graph.connections.push(edge);multiple.clear();selected=edge.id;commit(before);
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
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'&&item()){e.preventDefault();objectAction('duplicate');return;}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
      e.preventDefault();for(const shape of graph.shapes)multiple.add(shape.id);selected=[...multiple].at(-1)||null;refresh();return;
    }
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();travel(!e.shiftKey);}
    if((e.key==='Delete'||e.key==='Backspace')&&item()){e.preventDefault();remove();}
    if(e.key==='Enter'&&e.target===svg&&item()){e.preventDefault();label.focus();label.select();}
  };
  dialog.addEventListener('cancel',()=>document.activeElement?.blur());
  const themeObserver=new MutationObserver(()=>{draw();syncFormat(dialog,item(),graph,copiedStyle);});
  themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  dialog.addEventListener('close',()=>{themeObserver.disconnect();dialog.remove();},{once:true});
  dialog.showModal();refresh();svg.focus();
}
