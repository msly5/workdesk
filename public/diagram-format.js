import {t} from './i18n.js';
import {styleFor,ARROWS,LINES,THEMES} from './diagram.js';

const strings={solid:'实线',dashed:'虚线',dotted:'点线',orthogonal:'直角',straight:'直线',curved:'曲线',
  none:'无',triangle:'实心箭头',open:'开放箭头',diamond:'菱形',circle:'圆点',left:'左对齐',center:'居中',right:'右对齐',
  top:'上方',middle:'中间',bottom:'下方',classic:'经典',blueprint:'蓝图',monochrome:'单色'};
function options(values) {
  return values.map(value=>`<option value="${value}">${strings[value]?t(strings[value]):value}</option>`).join('');
}
function field(key,label,values,type='select') {
  const control=type==='select'?`<select data-style="${key}">${options(values)}</select>`:
    `<input type="${type}" data-style="${key}">`;
  return `<label>${t(label)}${control}</label>`;
}
export function themeControl(){
  return `<label class="diagram-theme">${t('整图配色')}<select data-theme-choice>${options(THEMES)}</select></label>`;
}
export function formatPanel() {
  const btn=(action,label)=>`<button type="button" data-action="${action}">${t(label)}</button>`;
  return `<div class="diagram-style-grid">
    <div data-for="shape">${field('background','显示底色',null,'checkbox')}</div>
    <div data-for="shape">${field('border','显示边框',null,'checkbox')}</div>
    <div data-for="shape">${field('fill','填充颜色',null,'color')}</div>
    ${field('stroke','线条颜色',null,'color')}${field('width','线宽',[1,2,3,4,5,6,7,8])}${field('line','线型',LINES)}
    <div data-for="corner">${field('radius','圆角',[0,5,10,15,20])}</div>
    <div data-for="shape">${field('shadow','阴影',null,'checkbox')}</div>
    <div data-for="edge">${field('path','走线',['orthogonal','straight','curved'])}</div>
    <div data-for="edge">${field('start','起点',ARROWS)}</div>
    <div data-for="edge">${field('end','终点',ARROWS)}</div>
    ${field('ink','文字颜色',null,'color')}${field('size','字号',[10,12,13,14,16,18,20,24,28,32,36,48,64])}
    <div data-for="shape">${field('align','文字对齐',['left','center','right'])}</div>
    <div data-for="shape">${field('valign','垂直对齐',['top','middle','bottom'])}</div>
    ${field('underline','下划线',null,'checkbox')}${field('bold','粗体',null,'checkbox')}${field('italic','斜体',null,'checkbox')}
    </div><div class="diagram-object-tools">${btn('copy-style','复制样式')}${btn('paste-style','粘贴样式')}${btn('reset-style','重置样式')}${btn('duplicate','复制对象')}
    <button data-for="shape" data-action="front">${t('置于顶层')}</button><button data-for="shape" data-action="back">${t('置于底层')}</button></div>`;
}
export function syncFormat(dialog,item,graph,copied) {
  dialog.querySelector('[data-theme-choice]').value=graph.theme||'classic';
  if(!item)return;
  const shape=Boolean(item.kind);
  for(const el of dialog.querySelectorAll('[data-for]')){
    el.hidden= !({shape,edge:!shape,corner:['text','process','subprocess'].includes(item.kind)}[el.dataset.for]);
  }
  const style=styleFor(item,graph.theme,document.documentElement.dataset.theme==='dark');
  for(const el of dialog.querySelectorAll('[data-style]')){
    const field=el.dataset.style,value=style[field];
    el.disabled=shape && (
      (['width','line'].includes(field) && !style.border) ||
      (['shadow','radius'].includes(field) && !style.background && !style.border)
    );
    if(el.type==='checkbox')el.checked=value;
    else {
      // MCP can set intermediate sizes and radii that are not among the common presets.
      if(el.tagName==='SELECT' && typeof value==='number' && ![...el.options].some(o=>Number(o.value)===value))el.add(new Option(value,value));
      el.value=value;
    }
  }
  dialog.querySelector('[data-action=paste-style]').disabled=!copied||copied.shape!==shape;
}
