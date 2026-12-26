import { t, getLanguage, setLanguage, formatNumber, formatDate, translateSystemMessage, localizeStatic } from './i18n.js';
import { localizedActivity } from './messages-app.js';
import {emptyDiagram,diagramSVG,CARD_LOOKS} from './diagram.js';
import {editDiagram} from './diagram-editor.js';
import { icon } from './icons.js';
import { markdown, escapeHTML as esc, safeURL } from './markdown.js';
import { Canvas } from './canvas.js';
import { Minimap } from './minimap.js';
import { initInspectorResize } from './inspector.js';
import { searchTasks, restoreCard, mergeStates, updateInPlace, applyFormChanges } from './model.js';
import { createChanges } from './changes.js';
import { CONTENT_LIMIT, contentLengthState, insertionExcess, readRemoteUpdate } from './editor-state.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const uid = () => crypto.randomUUID();
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const modifier = isMac ? '⌘' : 'Ctrl';
const TYPES = { diagram:[t("绘图"),'diagram'], todo:[t("待办清单"),'todo'], markdown:[t("Markdown 文档"),'markdown'], note:[t("便签"),'note'], image:[t("图片与截图"),'image'], file:[t("附件"),'file'], link:[t("链接"),'link'] };
const cardType = node => node.type === 'file' && node.localFile ? [t("本地文件"),'file'] : node.type === 'link' && node.localFolder ? [t("本地文件夹"),'folder'] : TYPES[node.type];
const referencedName = value => (value || '').trim().replace(/^"|"$/g,'').replaceAll('\\','/').split('/').at(-1);
const fileButtons = node => '<div class="file-actions"><button class="file-open" data-file-open="' + node.id + '">' + icon('external') + (esc(t("打开文件")) + "</button><button data-file-reveal=\"") + node.id + '">' + icon('folder') + (esc(t("打开所在文件夹")) + "</button></div>");
const STATUS = { active:t("进行中"), waiting:t("等待中"), inbox:t("收集中"), done:t("已完成"), archived:t("已归档") };
let state, filter = 'all', view = 'canvas', selected = null, connecting = null, inspectorMode = null;
let dirty = false, saving = null, saveTimer, lastError = null, editorTab = 'edit';
let savedBase, syncing = false, uploading = 0;
let settingsOpen = location.hash === '#/settings';
const collapsedGroups = new Set();
const searchCollapsedGroups = new Set();
try {
  const stored = JSON.parse(localStorage.getItem('workdesk.collapsedGroups') || '[]');
  if (Array.isArray(stored)) for (const id of stored) if (typeof id === 'string') collapsedGroups.add(id);
} catch { /* Preferences may be unavailable. */ }
function rememberGroups() {
  try { localStorage.setItem('workdesk.collapsedGroups', JSON.stringify([...collapsedGroups])); } catch { /* Optional preference. */ }
}
function expandGroup(id) { collapsedGroups.delete(id || ':ungrouped'); searchCollapsedGroups.delete(id || ':ungrouped'); rememberGroups(); }
function navigateSettings(open) {
  location.hash = open ? '/settings' : '/';
  settingsOpen = open;
  cancelConnection(); selectNode(null); closeInspector(); closePopover();
  closeDrawer();
  renderWorkspace();
  if (open) $('#settings-title').focus();
}
window.addEventListener('hashchange', () => {
  if (settingsOpen !== (location.hash === '#/settings')) navigateSettings(location.hash === '#/settings');
});
let composing = false, inspectorRendered = null;
const compositionWaiters = new Set();
const activePointers = new Set();
const activeTask = () => state?.tasks.find(t => t.id === state.activeTaskId);
const activeNode = () => activeTask()?.nodes.find(n => n.id === selected);
const cardCount = count => t(count===1?'1 张卡片':'{count} 张卡片',{count:formatNumber(count)});

localizeStatic();
$$('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
const resizeInspector = initInspectorResize();
$('#canvas-hint').innerHTML = (esc(t("拖动空白处平移")) + "<span>·</span>" + esc(t("双击卡片编辑")) + "<span>·</span>") + modifier + t(" + 滚轮缩放");

async function request(url, options = {}) {
  const headers = new Headers(options.headers);
  headers.set('Accept-Language',getLanguage());
  const response = await fetch(url, {...options,headers});
  const data = await response.json();
  if (!response.ok) { const error = new Error(translateSystemMessage(data.error || t("操作未完成，请重试"))); error.status = response.status; throw error; }
  return data;
}
function toast(message, options = {}) {
  const el = document.createElement('div');
  el.className = 'toast' + (options.error ? ' error' : '');
  el.innerHTML = icon(options.error ? 'help' : 'checkCircle') + '<span>' + esc(options.error?translateSystemMessage(message):message) + '</span>';
  if (options.action) {
    const button = document.createElement('button'); button.textContent = options.label || t("撤销");
    button.onclick = () => { options.action(); el.remove(); }; el.append(button);
  }
  $('#toasts').append(el); setTimeout(() => el.remove(), options.action ? 8000 : 4000);
}
function updateSaveStatus() {
  const el = $('#save-status');
  const text = lastError?.code === 'CONTENT_LIMIT' ? t("正文超限 · 尚未保存") : lastError?.status === 409 ? t("内容冲突 · 点击处理") : lastError ? t("保存失败 · 点击重试") : saving ? t("正在保存…") : dirty ? t("等待保存…") : t("已保存到本机");
  el.className = 'save-status' + (lastError ? ' error' : saving || dirty ? ' saving' : '');
  el.innerHTML = icon(lastError ? 'help' : saving || dirty ? 'clock' : 'checkCircle') + '<span>' + text + '</span>';
  el.title = lastError?translateSystemMessage(lastError.message):t("更改会自动保存到本机");
}
function markChanged(touchTask = true) {
  if (!state) return;
  dirty = true;
  if (touchTask && activeTask()) activeTask().updatedAt = new Date().toISOString();
  if (lastError?.code === 'CONTENT_LIMIT' && !oversizedContent()) lastError = null;
  clearTimeout(saveTimer); if(!composing)saveTimer = setTimeout(() => flushSave().catch(() => {}), 500);
  updateSaveStatus();
}
async function flushSave() {
  await waitForComposition();
  clearTimeout(saveTimer);
  if (saving) { await saving; if (dirty) return flushSave(); return; }
  if (!dirty || !state) return;
  if(lastError?.status===409) {showConflict();throw lastError;}
  const oversized = oversizedContent();
  if (oversized) {
    const error = new Error(t('「{title}」正文超过 {limit} 字符。输入仍在页面中，请缩短正文或先下载保留。',{title:oversized.title || t('未命名卡片'),limit:formatNumber(CONTENT_LIMIT)}));
    error.code = 'CONTENT_LIMIT';
    const alreadyShown = lastError?.code === error.code;
    lastError = error; updateSaveStatus();
    if (!alreadyShown) toast(error.message, {error:true});
    throw error;
  }
  const snapshot = structuredClone(state), base = structuredClone(savedBase); dirty = false; lastError = null;
  saving = Promise.resolve().then(()=>request('/api/state', {method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({changes:createChanges(base,snapshot)})}))
    .then(async result => {
      await waitForComposition();
      const merged=mergeStates(snapshot,state,result.state);
      adoptState(merged); savedBase=structuredClone(result.state);
      if(!canvas.interacting)renderWorkspace();
      if(inspectorMode==='node')syncInspector();
      else if(inspectorMode==='history')renderHistory();
    })
    .catch(error => { dirty = true; lastError = error; toast(error.status===409?t("同一份内容被同时修改，点击顶部保存状态处理。"):error.message, {error:true}); throw error; })
    .finally(() => { saving = null; updateSaveStatus(); });
  updateSaveStatus(); await saving;
  if (dirty) return flushSave();
}
function adoptState(next) {
  updateInPlace(state,next);
  if(selected&&!activeNode()){selected=null;closeInspector();}
}
function canSyncRemote() {
  if(!state||saving||dirty||uploading||canvas.interacting||connecting||composing||activePointers.size||document.querySelector('dialog[open]'))return false;
  if(document.body.classList.contains('resizing-inspector'))return false;
  if(document.activeElement?.closest('input,textarea,select,[contenteditable="true"]'))return false;
  if(window.getSelection()?.isCollapsed===false)return false;
  return !inspectorMode || inspectorMode==='history' || (inspectorMode==='node' && activeNode()?.type==='markdown' && editorTab==='preview');
}
async function syncRemote() {
  if(syncing || !canSyncRemote())return;
  syncing=true;
  const revision=state.revision;
  try {
    const remote=await readRemoteUpdate({getRevision:()=>state.revision,canApply:canSyncRemote,readRevision:()=>request('/api/revision'),readState:()=>request('/api/state')});
    if(!remote || !canSyncRemote() || state.revision!==revision)return;
    const active=state.activeTaskId;
    const viewports=new Map(state.tasks.map(t=>[t.id,structuredClone(t.viewport)]));
    savedBase=structuredClone(remote);
    if(remote.tasks.some(t=>t.id===active))remote.activeTaskId=active;
    for(const task of remote.tasks)if(viewports.has(task.id))task.viewport=viewports.get(task.id);
    adoptState(remote);renderWorkspace();
    if(inspectorMode==='node')syncInspector();
    else if(inspectorMode==='history')renderHistory();
    updateSaveStatus();
  } catch {} finally {syncing=false;}
}
function showConflict() {
  if($('#modal').open)return;
  showModal(t("这份内容有两处修改"),("<p class=\"help-note\">" + esc(t("网页和 AI（或另一窗口）修改了相同内容。你的页面内容仍然保留，服务端的新内容也没有被覆盖。")) + "</p><p class=\"help-note\">" + esc(t("先导出页面备份，再载入最新内容，对照备份整理修改。")) + "</p>"),
    ("<button class=\"secondary\" data-close-modal>" + esc(t("继续查看")) + "</button><button class=\"primary\" id=\"resolve-conflict\">" + esc(t("备份页面并载入最新")) + "</button>"));
  $('#resolve-conflict').onclick=async()=>{
    try {
      const snapshot=structuredClone(state), backup=await request('/api/backup');backup.state=snapshot;
      download(t("本地工作台-冲突页面备份-")+Date.now()+'.json',JSON.stringify(backup,null,2));
      const latest=await request('/api/state');const active=state.activeTaskId;
      if(latest.tasks.some(t=>t.id===active))latest.activeTaskId=active;
      savedBase=structuredClone(latest);adoptState(latest);dirty=false;lastError=null;
      closeInspector();$('#modal').close();renderWorkspace();updateSaveStatus();toast(t("已导出页面备份，并载入最新内容"));
    }catch(error){toast(error.message,{error:true});}
  };
}
function activity(source, task = activeTask(), vars = {}) {
  if (!task) return;
  task.activity ??= [];
  const item={id:uid(),i18n:{source,vars},at:new Date().toISOString()};
  item.text=localizedActivity(item);
  task.activity.unshift(item);
  task.activity = task.activity.slice(0, 150);
}
function fileSize(size) {
  if (!size) return t("本地文件");
  return size >= 1024 * 1024 ? formatNumber(size / (1024 * 1024),{minimumFractionDigits:1,maximumFractionDigits:1}) + ' MB' : formatNumber(Math.max(1, Math.round(size / 1024))) + ' KB';
}
function taskMatches(task) {
  return filter === 'all' ? task.status !== 'archived' : filter === 'active' ? ['active','waiting','inbox'].includes(task.status) : task.status === filter;
}
function cardResult(task, {node, before, match, after}) {
  const [type, glyph] = cardType(node);
  const title = node.title || type;
  return '<button class="card-result" data-task="'+task.id+'" data-result data-card="'+node.id+'" title="'+esc(title)+'">'+icon(glyph)+
    '<span><strong>'+esc(title)+'</strong><small>'+esc(before)+'<mark>'+esc(match)+'</mark>'+esc(after)+'</small></span></button>';
}
function renderSidebar() {
  if (!state) return;
  const scroll = $('#task-list').scrollTop;
  const focused = document.activeElement.closest('#task-list [data-result]')?.dataset;
  const groups = [...(state.groups || []), {id:':ungrouped', name:t("未分组")}];
  const query = $('#task-search').value.trim();
  const searching = Boolean(query);
  $('#clear-search').hidden = !$('#task-search').value;
  const filtered = state.tasks.filter(taskMatches);
  const matches = searchTasks(filtered, groups, query);
  const tasks = searching ? filtered.filter(task => matches.has(task.id)) : filtered;
  const taskEntry = task => '<button class="task-entry' + (!settingsOpen && state.activeTaskId === task.id ? ' selected' : '') + '" data-task="' + task.id + '" title="'+esc(task.title)+'"'+ (matches.get(task.id)?.direct ? ' data-result' : '') +'>' +
    '<span class="task-symbol">' + icon(task.icon || 'layers') + '</span><span class="task-entry-text"><span class="task-entry-title">' + esc(task.title) +
    '</span><span class="task-entry-meta ' + task.status + '"><span class="status-dot"></span><span class="entry-tag">' + esc(task.tag || STATUS[task.status]) + '</span><span>·</span>' + esc(cardCount(task.nodes.length)) + '</span></span></button>' +
    (matches.get(task.id)?.cards.map(hit => cardResult(task, hit)).join('') || '');
  $('#task-list').innerHTML = groups.map(group => {
    const members = tasks.filter(task => (task.groupId || ':ungrouped') === group.id);
    if (searching && !members.length) return '';
    const expanded = !(searching ? searchCollapsedGroups : collapsedGroups).has(group.id);
    return '<section class="task-group" data-group="'+group.id+'"><div class="group-heading"><button class="group-toggle" data-toggle-group="'+group.id+'" aria-expanded="'+expanded+'" aria-controls="group-items-'+group.id+'">'+icon('chevron')+'<span class="group-name">'+esc(group.name)+'</span><span class="group-count">'+formatNumber(members.length)+'</span></button>' +
      '<button class="icon-button tiny group-menu" data-group-menu="'+group.id+'" aria-label="'+esc(t("分组菜单：{name}",{name:group.name}))+'">'+icon('more')+'</button></div>' +
      '<div id="group-items-'+group.id+'"'+(expanded?'':' hidden')+'>'+members.map(taskEntry).join('')+(members.length?'':'<div class="group-empty">'+esc(t("暂无任务"))+'</div>')+'</div></section>';
  }).join('') + (searching && !tasks.length ? '<div class="no-results">'+esc(t("没有找到匹配的内容"))+'</div>' : '');
  $('#task-list').scrollTop = scroll;
  if (focused) {
    const button = $$('#task-list [data-result]').find(el => el.dataset.task === focused.task && el.dataset.card === focused.card);
    button?.focus({preventScroll:true});
  }
  $$('[data-filter]').forEach(el => {
    const f = el.dataset.filter; el.classList.toggle('active', f === filter);
    const count = f === 'all' ? state.tasks.filter(t => t.status !== 'archived').length : f === 'active' ? state.tasks.filter(t => ['active','waiting','inbox'].includes(t.status)).length : state.tasks.filter(t => t.status === f).length;
    const target = el.querySelector('.count') || (f === 'archived' ? $('#archived-count') : null);
    if (target) target.textContent = formatNumber(count);
  });
  $('#task-list-label').textContent = filter === 'archived' ? t("归档任务") : filter === 'done' ? t("已完成任务") : t("我的任务");
}
function renderHeader() {
  const task = activeTask();
  $('#task-header').classList.toggle('hidden', settingsOpen || !task);
  if (settingsOpen) { $('#breadcrumb-title').textContent = t("设置"); return; }
  if (!task) { $('#breadcrumb-title').textContent = t("新建第一个任务"); return; }
  $('#breadcrumb-title').textContent = task.title;
  $('#task-title').textContent = task.title;
  $('#task-tag').textContent = task.tag || t("个人任务");
  $('#task-goal').textContent = task.goal || t("为这件工作写下一个清晰的目标。");
  $('#card-count').textContent = cardCount(task.nodes.length);
  $('#next-action-text').textContent = task.nextAction || t("写下一个可以开始的小行动");
  $('#task-status').className = 'status-pill ' + task.status;
  $('#task-status').innerHTML = '<span></span>' + STATUS[task.status];
  $('#empty-state').classList.toggle('hidden', task.nodes.length > 0);
}
function renderCard(node) {
  const type = cardType(node), task = activeTask();
  let body = '', footer = '', extra = '';
  if (node.type === 'diagram') {
    body = node.diagram.shapes.length ? diagramSVG(node.diagram,node.title,true,document.documentElement.dataset.theme==='dark') : '<p class="node-text-empty">'+esc(t("打开编辑器添加图形"))+'</p>';
    footer = '<span>'+esc(t("绘图"))+'</span><button data-edit="'+node.id+'">'+icon('edit')+esc(t("编辑绘图"))+'</button>';
  } else if (node.type === 'markdown') {
    body = '<div class="markdown">' + (node.content ? markdown(node.content) : ("<p class=\"node-text-empty\">" + esc(t("双击，开始写下你的内容…")) + "</p>")) + '</div>';
    footer = ("<span>" + esc(t("Markdown 文档")) + "</span><button data-edit=\"") + node.id + '">' + icon('edit') + (esc(t("编辑")) + "</button>");
  } else if (node.type === 'todo') {
    const done = node.items.filter(i => i.done).length, total = node.items.length;
    body = '<div class="todo-progress"><span class="progress-track"><span class="progress-fill" style="display:block;width:' + (total ? done / total * 100 : 0) + '%"></span></span><span>' + formatNumber(done) + ' / ' + formatNumber(total) + '</span></div>';
    body += node.items.length ? node.items.slice(0,6).map(item => '<div class="todo-item' + (item.done ? ' done' : '') + '"><button class="check-box' + (item.done ? ' checked' : '') + '" data-toggle="' + item.id + '" aria-label="' + (item.done ? t("取消完成：") : t("完成：")) + esc(item.text) + '">' + (item.done ? icon('check') : '') + '</button><span class="todo-text">' + esc(item.text) + '</span></div>').join('') : ("<p class=\"node-text-empty\">" + esc(t("双击，添加一个具体的行动…")) + "</p>");
    if (total > 6) body += '<div class="todo-item-more">'+esc(t(total===7?'还有 1 项，双击查看':'还有 {count} 项，双击查看',{count:formatNumber(total-6)}))+'</div>';
    footer = '<span>' + (total && done === total ? t("全部完成，做得不错") : t("一步一步，向前推进")) + '</span><button data-edit="' + node.id + '">' + icon('plus') + (esc(t("添加")) + "</button>");
  } else if (node.type === 'note') {
    body = esc(node.content || t("双击，记下一个想法…"));
    extra = ' ' + (['yellow','blue','green','pink'].includes(node.color) ? node.color : 'yellow');
    footer = ("<span>" + esc(t("随手记下，稍后整理")) + "</span>") + icon('note');
  } else if (node.type === 'image') {
    body = node.assetId ? '<img src="/api/files/' + node.assetId + '" alt="' + esc(node.title) + '" draggable="false"><p class="image-caption">' + esc(node.content || node.fileName || t("图片")) + '</p>' : ("<p class=\"node-text-empty\">" + esc(t("拖入或粘贴一张截图")) + "</p>");
    footer = ("<span>" + esc(t("图片 · "))) + fileSize(node.size) + '</span><button data-preview="' + node.id + '">' + icon('external') + (esc(t("查看原图")) + "</button>");
  } else if (node.type === 'file') {
    const name = node.localFile ? referencedName(node.filePath) || t("尚未填写文件路径") : node.fileName || node.title;
    const ext = name.includes('.') ? name.split('.').at(-1).slice(0,5).toUpperCase() : 'FILE';
    body = '<div class="file-content"><span class="file-ext">' + esc(ext) + '</span><span class="file-info"><strong title="' + esc(name) + '">' + esc(name) + '</strong><small>' + (node.localFile ? t("原文件 · 修改直接保存到原路径") : t("附件副本 · 保存在工作台")) + '</small></span></div>';
    if (node.localFile) body += '<p class="folder-path" title="' + esc(node.filePath || '') + '">' + esc(node.filePath || t("编辑卡片，填写本机文件路径")) + '</p>';
    if (node.content) body += '<p class="link-description">' + esc(node.content) + '</p>';
    body += fileButtons(node);
    footer = '<span>' + (node.localFile ? t("本地文件引用") : t("附件副本")) + '</span><button data-edit="' + node.id + '">' + icon('edit') + (node.localFile ? t("编辑路径") : t("备注")) + '</button>';
  } else if (node.type === 'link') {
    const url = safeURL(node.url || '');
    let label = t("添加一个参考链接");
    if (url) { try { label = new URL(url).hostname || url; } catch {} }
    body = '<a class="link-preview" ' + (url ? 'href="' + esc(url) + '" target="_blank" rel="noopener noreferrer"' : 'data-edit="' + node.id + '"') + '>' + icon('link') + '<span>' + esc(label) + '</span>' + icon('arrowUpRight') + '</a>';
    if (node.localFolder) {
      extra = ' node-folder';
      const folderLabel = node.folderPath === undefined ? t("打开本地数据文件夹") : node.folderPath.trim() ? t("打开文件夹") : t("填写文件夹路径");
      body = '<button class="link-preview" data-folder="' + node.id + '">' + icon('folder') + '<span>' + folderLabel + '</span>' + icon('arrowUpRight') + '</button>';
      if (node.folderPath !== undefined) body += '<p class="folder-path" title="' + esc(node.folderPath) + '">' + esc(node.folderPath || t("尚未设置路径")) + '</p>';
    }
    body += '<p class="link-description">' + esc(node.content || t("参考资料，随手可得。")) + '</p>';
    footer = '<span>' + (node.localFolder ? t("本机文件夹") : t("参考链接")) + '</span>' + (node.localFolder ? '<button data-edit="' + node.id + '">' + icon('edit') + (esc(t("编辑路径")) + "</button>") : icon('link'));
  }
  const cardStyle=node.cardStyle;
  const styled=cardStyle && CARD_LOOKS.includes(cardStyle.look) && /^#[0-9a-f]{6}$/i.test(cardStyle.accent);
  if(styled)extra+=' card-look-'+cardStyle.look;
  const accent=styled?'--card-accent:'+cardStyle.accent+';':'';
  return '<article class="node node-' + node.type + extra + (selected === node.id ? ' selected' : '') + '" data-id="' + node.id + '" style="'+accent+'left:' + node.x + 'px;top:' + node.y + 'px;width:' + node.width + 'px" tabindex="0" aria-label="' + esc(t('{type}：{title}',{type:type[0],title:node.title})) + '">' +
    '<div class="node-header"><span class="node-type-icon">' + icon(type[1]) + '</span><span class="node-title">' + esc(node.title || type[0]) + '</span><button class="node-more" data-node-menu="' + node.id + ("\" aria-label=\"" + esc(t("卡片菜单")) + "\">") + icon('more') + '</button></div>' +
    '<div class="node-body">' + body + '</div><div class="node-footer">' + footer + '</div><button class="node-handle" data-connect="' + node.id + ("\" title=\"" + esc(t("按住并拖到另一张卡片")) + "\" aria-label=\"" + esc(t("从这张卡片建立连线")) + "\"></button></article>");
}
const canvas = new Canvas({getTask:activeTask,renderCard,escape:esc,isConnecting:() => !!connecting,onSelect:selectNode,onEdit:openEditor,onChange:markChanged,onConnectionStart:id=>startConnection(id,true),onConnectionEnd:cancelConnection,onConnect:(source,target)=>finishConnection(target,source)});
canvas.minimap = new Minimap({canvas});
function renderList() {
  const task = activeTask();
  $('#list-surface').innerHTML = task ? '<div class="list-heading"><span>'+esc(t('全部卡片'))+'</span><span>'+esc(cardCount(task.nodes.length))+' · '+esc(t('双击卡片编辑'))+'</span></div><div class="list-grid">'+task.nodes.map(renderCard).join('')+'</div>' : '';
}
function renderWorkspace() {
  const focusedCard = document.activeElement.matches('.node') ? document.activeElement.dataset.id : null;
  $('#settings-page').classList.toggle('hidden', !settingsOpen);
  $('#workspace').classList.toggle('hidden', settingsOpen);
  $('#open-settings').classList.toggle('active', settingsOpen);
  if (settingsOpen) $('#open-settings').setAttribute('aria-current', 'page');
  else $('#open-settings').removeAttribute('aria-current');
  $('#history-button').classList.toggle('hidden', settingsOpen);
  renderHeader(); renderSidebar();
  if (settingsOpen) return;
  canvas.render();
  if (view === 'list') renderList();
  if (focusedCard && focusedCard === selected) currentCard()?.focus({preventScroll:true});
}
function currentCard() {
  return $(view === 'list' ? '#list-surface .node.selected' : '#nodes .node.selected');
}
function revealSelection({focus=false}={}) {
  const card = currentCard();
  if (!card || !activeNode()) return;
  if (view === 'list') card.scrollIntoView({block:'center', behavior:'instant'});
  else {
    const rect = card.getBoundingClientRect(), surface = canvas.el.getBoundingClientRect();
    const bottom = Math.min($('.floating-tools').getBoundingClientRect().top, $('.zoom-toolbar').getBoundingClientRect().top);
    if (focus || rect.left < surface.left || rect.right > surface.right || rect.top < surface.top || rect.bottom > bottom)
      canvas.fit([activeNode()]);
  }
  if (focus) card.focus({preventScroll:true});
  card.classList.add('found');
}
function animateIn(element) {
  if (element && !reduceMotion.matches)
    element.animate([{opacity:.45, translate:'0 4px'}, {opacity:1, translate:'0 0'}], {duration:155, easing:'ease-out'});
}
// Confine the completion effect to the control that triggered it.
function celebrate(anchor) {
  if (!anchor || reduceMotion.matches) return;
  const rect=anchor.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const burst=document.createElement('span');
  burst.className='completion-burst';
  burst.setAttribute('aria-hidden','true');
  burst.style.left=rect.left+rect.width/2+'px';
  burst.style.top=rect.top+rect.height/2+'px';
  document.body.append(burst);
  for (let i=0;i<12;i++) {
    const particle=document.createElement('i');
    burst.append(particle);
    const angle=Math.PI*i/6, distance=i%2 ? 31 : 46;
    particle.animate([
      {transform:'scale(.4)',opacity:0},
      {opacity:1,offset:.16},
      {transform:`translate(${Math.cos(angle)*distance}px, ${Math.sin(angle)*distance-6}px) rotate(${i*34}deg)`,opacity:0}
    ],{duration:480,easing:'cubic-bezier(.12,.52,.36,1)'});
  }
  Promise.allSettled(burst.getAnimations({subtree:true}).map(a=>a.finished)).then(()=>burst.remove());
}
function toggleItem(item) {
  item.done=!item.done;
  activity(item.done?'完成待办「{title}」':'重新打开待办「{title}」',activeTask(),{title:item.text});
  markChanged();
}
function showItemChange(button,node,item,keyboard) {
  if (keyboard) button?.focus({preventScroll:true});
  if (!item.done || reduceMotion.matches) return;
  button?.animate([{scale:.8},{scale:1.16},{scale:1}], {duration:210});
  if (node.items.every(i=>i.done)) celebrate(button);
}
function selectNode(id) {
  if (id !== selected && inspectorMode === 'node') closeInspector();
  selected = id; canvas.select(id);
  $$('#list-surface .node').forEach(el => el.classList.toggle('selected', el.dataset.id === id));
}
function selectTask(id) {
  const next = state.tasks.find(task => task.id === id);
  if (!next) return;
  const changed = id !== state.activeTaskId;
  if (settingsOpen) { settingsOpen = false; location.hash = '/'; }
  if (!$('#task-search').value.trim()) expandGroup(next.groupId);
  state.activeTaskId = id; selected = null; cancelConnection(); closeInspector(); closePopover();
  closeDrawer(); renderWorkspace();
  if (changed) markChanged(false);
  if (view === 'list') $('#list-surface').scrollTop = 0;
  animateIn(view === 'list' ? $('#list-surface') : $('#canvas'));
}
function setView(mode) {
  if (mode === view) return;
  canvas.minimap.endDrag();
  view = mode;
  for (const name of ['canvas','list']) {
    const button = $('#'+name+'-view');
    button.classList.toggle('active', name === mode);
    button.setAttribute('aria-pressed', String(name === mode));
  }
  $('#list-surface').classList.toggle('hidden', mode !== 'list');
  $('#canvas').classList.toggle('hidden', mode !== 'canvas');
  $('.zoom-toolbar').classList.toggle('hidden', mode !== 'canvas');
  $('#canvas-hint').classList.toggle('hidden', mode !== 'canvas');
  cancelConnection(); if (mode === 'list') renderList();
  if (selected) revealSelection();
  canvas.minimap.update();
  animateIn(mode === 'list' ? $('#list-surface') : $('#canvas'));
}
function closeInspector() {
  finishComposition();
  $('#inspector').classList.add('hidden'); inspectorMode = null;
}
async function waitForComposition() {
  while(composing)await new Promise(resolve=>compositionWaiters.add(resolve));
}
function finishComposition() {
  composing=false;
  if(compositionWaiters.size)requestAnimationFrame(()=>{for(const resolve of compositionWaiters)resolve();compositionWaiters.clear();});
}
function oversizedContent() {
  for (const task of state?.tasks || []) {
    const node = task.nodes.find(node => (node.content || '').length > CONTENT_LIMIT);
    if (node) return node;
  }
  return null;
}
function updateContentLimit() {
  const hint=$('#node-content-limit'),node=activeNode();
  if(!hint || !node)return;
  const {length,remaining,excess}=contentLengthState(node.content || '');
  hint.textContent=excess
    ? t('已超出 {count} 字符，尚未保存；完整输入仍保留，请缩短或先下载。',{count:formatNumber(excess)})
    : t('{length} / {limit} 字符 · 还可输入 {remaining} 字符',{length:formatNumber(length),limit:formatNumber(CONTENT_LIMIT),remaining:formatNumber(remaining)});
  hint.style.color=excess?'#a54858':'var(--muted)';
  const input=$('#node-content-input');
  input?.setAttribute('aria-invalid',String(excess>0));
  $('#download-content-draft')?.classList.toggle('hidden',!excess);
}
function guardContentInsertion(event, inserted, label=t("输入")) {
  const input=event.target;
  if(input.id!=='node-content-input' || composing || event.isComposing || typeof inserted!=='string')return;
  const excess=insertionExcess(input.value,input.selectionStart,input.selectionEnd,inserted);
  // Always allow a replacement that shortens an existing oversized IME draft.
  if(!excess || excess<contentLengthState(input.value).excess)return;
  event.preventDefault();
  toast(t('{action}后将超出 {count} 字符，此次操作未添加；原文保持完整。',{action:label,count:formatNumber(excess)}),{error:true});
}
function syncInspector() {
  // A merge may update fields that were not being edited. Reflect the merged
  // content immediately so the next keystroke cannot overwrite an unseen AI edit.
  const node=activeNode();if(!node)return closeInspector();
  const todoInputs=$$('[data-item-input]');
  const todoChanged=node.type==='todo' && (todoInputs.length!==node.items.length || node.items.some((item,index)=>{
    const input=todoInputs[index];
    return !input || input.dataset.itemInput!==item.id || input.value!==item.text || input.parentElement.querySelector('.check-box').classList.contains('checked')!==item.done;
  }));
  const changed=($('#node-title-input')?.value!==node.title) ||
    ($('#node-content-input') && $('#node-content-input').value!==(node.content||'')) ||
    ($('#node-url-input') && $('#node-url-input').value!==(node.url||'')) ||
    ($('#node-folder-input') && $('#node-folder-input').value!==(node.folderPath||'')) ||
    ($('#node-file-path-input') && $('#node-file-path-input').value!==(node.filePath||'')) ||
    (inspectorRendered?.localFile!==node.localFile) ||
    (inspectorRendered?.filePath!==node.filePath) ||
    (inspectorRendered?.localFolder!==node.localFolder) ||
    (inspectorRendered?.folderPath!==node.folderPath) ||
    (editorTab==='preview' && inspectorRendered?.content!==node.content) ||
    (inspectorRendered?.assetId!==node.assetId) ||
    (node.type==='note' && $('.color-swatch.selected')?.dataset.color!==node.color) ||
    todoChanged;
  if(!changed || composing)return;
  const focus=document.activeElement;
  const inside=$('#inspector').contains(focus);
  const selector=inside?(focus.id?'#'+focus.id:focus.dataset.itemInput?'[data-item-input="'+focus.dataset.itemInput+'"]':null):null;
  const start=focus.selectionStart,end=focus.selectionEnd,direction=focus.selectionDirection;
  const scroll=$('.inspector-main')?.scrollTop||0,controlScroll=focus.scrollTop;
  renderInspector();
  if($('.inspector-main'))$('.inspector-main').scrollTop=scroll;
  const replacement=selector?$(selector):null;
  if(replacement){
    replacement.focus({preventScroll:true});
    if(typeof start==='number'&&typeof replacement.setSelectionRange==='function')replacement.setSelectionRange(start,end,direction);
    replacement.scrollTop=controlScroll;
  }
}
function openEditor(id, tab) {
  const node = activeTask()?.nodes.find(n => n.id === id);
  if (!node) return;
  if (node.type === 'diagram') {
    selectNode(id);closeInspector();
    editDiagram({node,download,onChange:(graph,title)=>{
      node.diagram=graph;node.title=title;markChanged();refreshNode(id);
    }});
    return;
  }
  selectNode(id); editorTab = tab || (node.type === 'markdown' && node.content?.trim() ? 'preview' : 'edit'); inspectorMode = 'node'; renderInspector();
}
function renderInspector() {
  const node = activeNode(); if (!node) return closeInspector();
  inspectorRendered=structuredClone(node);
  const type = cardType(node);
  const contentLimitHint='<p class="editor-hint" id="node-content-limit" role="status" aria-live="polite"></p><button class="subtle-button hidden" id="download-content-draft">'+icon('download')+(esc(t("下载完整正文")) + "</button>");
  let editor = ("<label class=\"field\"><span>" + esc(t("卡片标题")) + "</span><input id=\"node-title-input\" value=\"") + esc(node.title) + '" maxlength="300"></label>';
  if (node.type === 'markdown') {
    const tabs = [['edit','编辑'],['preview','预览']].map(([id,label])=>
      `<button data-editor-tab="${id}" aria-pressed="${editorTab===id}" class="${editorTab===id?'active':''}">${esc(t(label))}</button>`);
    editor += '<div class="editor-tabs">'+tabs.join('')+'</div>' +
      (editorTab === 'edit' ? ("<textarea id=\"node-content-input\" class=\"editor-textarea\" spellcheck=\"false\" aria-describedby=\"node-content-limit\" placeholder=\"" + esc(t("写下你的文档，支持 Markdown…")) + "\">") + esc(node.content) + ("</textarea><p class=\"editor-hint\">" + esc(t("支持标题、表格、列表、粗体、引用、代码块和链接。")) + "<br>" + esc(t("文档会同步保存为本地 .md 文件。")) + "</p>") : '<div class="editor-preview markdown">' + markdown(node.content || t("*还没有内容*")) + '</div>') + contentLimitHint +
      '<button class="subtle-button" id="download-md">' + icon('download') + (esc(t("下载 Markdown")) + "</button>");
  } else if (node.type === 'todo') {
    editor += ("<span class=\"field-label\">" + esc(t("行动清单")) + "</span><div id=\"editor-todos\">") + node.items.map(item => '<div class="editor-todo-item"><button class="check-box' + (item.done ? ' checked' : '') + '" data-editor-toggle="' + item.id + ("\" aria-label=\"" + esc(t("切换完成状态")) + "\">") + (item.done ? icon('check') : '') + '</button><input data-item-input="' + item.id + '" value="' + esc(item.text) + ("\" aria-label=\"" + esc(t("待办内容")) + "\" maxlength=\"5000\"><button class=\"icon-button\" data-remove-item=\"") + item.id + ("\" aria-label=\"" + esc(t("删除待办项")) + "\">") + icon('close') + '</button></div>').join('') + '</div><button class="add-todo-item" id="add-todo-item">' + icon('plus') + (esc(t("添加一项")) + "</button>");
  } else {
    if (node.type === 'image' && node.assetId) editor += '<img class="editor-image" src="/api/files/' + node.assetId + '" alt="' + esc(node.title) + '" data-preview="' + node.id + '">';
    if (node.type === 'file') {
      const name = node.localFile ? referencedName(node.filePath) || t("本地文件") : node.fileName || t("附件");
      editor += '<div class="editor-file"><span class="file-ext">' + esc(name.includes('.') ? name.split('.').at(-1).slice(0,5).toUpperCase() : 'FILE') + '</span><span class="file-info"><strong>' + esc(name) + '</strong><small>' + (node.localFile ? t("本地文件引用") : fileSize(node.size) + t(" · 导入时大小")) + '</small></span></div>';
      if (node.localFile) editor += ("<label class=\"field\"><span>" + esc(t("原文件路径")) + "</span><input id=\"node-file-path-input\" value=\"") + esc(node.filePath || '') + '" placeholder="' + (isMac ? t("/Users/你的用户名/Documents/报告.docx") : t("D:\\资料\\报告.docx")) + ("\" maxlength=\"32767\" spellcheck=\"false\" autocomplete=\"off\"></label><p class=\"editor-hint\">" + esc(t("只保存路径，不复制文件。打开后修改的是原文件；移动或删除后需更新路径。"))) + (isMac ? t("可在 Finder 选中文件，按 ⌥⌘C 复制路径后粘贴。") : t("可在资源管理器中右键“复制文件地址”后粘贴。")) + '</p>';
      else editor += ("<p class=\"editor-hint\">" + esc(t("这是导入时的附件副本，与原文件独立。打开后编辑这份副本，后续下载和备份会读取修改后的内容。")) + "</p>");
    }
    if (node.type === 'link') {
      editor += ("<label class=\"field\"><span>" + esc(t("链接类型")) + "</span><select id=\"node-link-kind\"><option value=\"web\"") + (!node.localFolder ? ' selected' : '') + (">" + esc(t("网页链接")) + "</option><option value=\"folder\"") + (node.localFolder ? ' selected' : '') + (">" + esc(t("本地文件夹")) + "</option></select></label>");
      if (node.localFolder) editor += ("<label class=\"field\"><span>" + esc(t("文件夹路径")) + "</span><input id=\"node-folder-input\" value=\"") + esc(node.folderPath || '') + '" placeholder="' + (isMac ? t("/Users/你的用户名/Documents/项目资料") : t("D:\\项目资料")) + '" maxlength="32767" spellcheck="false" autocomplete="off"></label><p class="editor-hint">' + (node.folderPath === undefined ? t("当前打开工作台数据目录，填写路径后可改为指定文件夹。") : t("填写本机完整文件夹路径。这里只保存引用，不复制文件夹内容。")) + '</p><button class="subtle-button" data-folder="' + node.id + '">' + icon('folder') + (esc(t("打开文件夹")) + "</button>");
      else editor += ("<label class=\"field\"><span>" + esc(t("链接地址")) + "</span><input id=\"node-url-input\" type=\"url\" value=\"") + esc(node.url || '') + '" placeholder="https://…"></label>';
    }
    editor += '<label class="field"><span>' + (node.type === 'note' ? t("便签内容") : t("备注")) + '</span><textarea id="node-content-input" rows="' + (node.type === 'note' ? 8 : 4) + ("\" aria-describedby=\"node-content-limit\" placeholder=\"" + esc(t("写下一点想法…")) + "\">") + esc(node.content || '') + '</textarea></label>'+contentLimitHint;
    if (node.type === 'note') editor += ("<span class=\"field-label\">" + esc(t("便签颜色")) + "</span><div class=\"color-picker\">") + ['yellow','blue','green','pink'].map((color,i) => '<button class="color-swatch ' + color + (node.color === color ? ' selected' : '') + '" data-color="' + color + '" aria-label="' + esc(t(['黄色便签','蓝色便签','绿色便签','粉色便签'][i])) + '"></button>').join('') + '</div>';
    if (node.type === 'file' || (node.type === 'image' && node.assetId)) editor += fileButtons(node);
    if (['image','file'].includes(node.type) && node.assetId) editor += '<a class="subtle-button file-download" href="/api/files/' + node.assetId + '?download=1">' + icon('download') + (esc(t("下载副本")) + "</a>");
  }
  $('#inspector').classList.remove('hidden');
  $('#inspector').innerHTML = '<div class="inspector-header"><span class="inspector-type">' + icon(type[1]) + type[0] + ("</span><span class=\"inspector-header-actions\"><button class=\"icon-button\" id=\"delete-node\" title=\"" + esc(t("删除卡片")) + "\" aria-label=\"" + esc(t("删除卡片")) + "\">") + icon('trash') + ("</button><button class=\"icon-button\" id=\"close-inspector\" aria-label=\"" + esc(t("关闭编辑器")) + "\">") + icon('close') + '</button></span></div><div class="inspector-main">' + editor + '</div><div class="inspector-footer"><span>' + icon('save') + (esc(t(" 更改自动保存")) + "</span><button id=\"connect-from-editor\">") + icon('link') + (esc(t(" 连接卡片")) + "</button></div>");
  updateContentLimit();
}
new MutationObserver(()=>{
  for(const el of document.querySelectorAll('.node-diagram[data-id] .node-body')){
    const node=activeTask()?.nodes.find(n=>n.id===el.closest('[data-id]').dataset.id);
    if(node?.diagram.shapes.length)el.innerHTML=diagramSVG(node.diagram,node.title,true,document.documentElement.dataset.theme==='dark');
  }
}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
function refreshNode(id = selected) {
  canvas.refreshNode(id); if (view === 'list') renderList();
  renderHeader(); renderSidebar();
}
function addNode(type, position, overrides = {}, open = true) {
  const task = activeTask(); if (!task) { taskDialog(); return; }
  const names = {diagram:t("未命名绘图"),todo:t("新的行动清单"),markdown:t("未命名文档"),note:t("一个新想法"),link:t("参考链接"),image:t("图片"),file:t("附件")};
  const node = {id:uid(),type,title:names[type],content:'',width:310,...(position || canvas.newPosition()),...overrides};
  if (type === 'diagram') node.diagram=emptyDiagram();
  if (type === 'todo') node.items = [{id:uid(),text:t("写下第一步行动"),done:false}];
  if (type === 'note') { node.color ??= 'yellow'; node.width = 270; }
  task.nodes.push(node); activity('添加卡片「{title}」',task,{title:node.title}); markChanged();
  selected = node.id; renderWorkspace();
  if (view === 'list') revealSelection();
  if (open) openEditor(node.id);
  if (!$('#modal').open && type !== 'diagram') animateIn(currentCard());
  return node;
}
function deleteNode(id) {
  const task = activeTask(), index = task.nodes.findIndex(n => n.id === id);
  if (index < 0) return;
  const node = structuredClone(task.nodes[index]), edges = task.edges.filter(e => e.source === id || e.target === id);
  task.nodes.splice(index,1); task.edges = task.edges.filter(e => e.source !== id && e.target !== id);
  if (selected === id) { selected = null; closeInspector(); }
  cancelConnection(); activity('移除卡片「{title}」',task,{title:node.title}); markChanged(); renderWorkspace();
  toast(t("卡片已移除"), {action:() => {
    restoreCard(task,index,node,edges); activity('恢复卡片「{title}」',task,{title:node.title}); markChanged(); renderWorkspace();
    if (task === activeTask()) animateIn($(view === 'list' ? '#list-surface' : '#nodes').querySelector('[data-id="'+id+'"]'));
  }});
}
function startConnection(id, dragging = false) {
  canvas.cancelConnectionDrag();
  if (view !== 'canvas') setView('canvas');
  connecting = id; closeInspector(); selectNode(id);
  $('#connection-hint').textContent = t(dragging ? '拖到目标卡片后松开，Esc 取消' : '点击目标卡片，建立关联');
  $('#workspace').classList.add('connecting'); $('#connection-banner').classList.remove('hidden');
}
function cancelConnection() {
  canvas.cancelConnectionDrag();
  connecting = null; $('#workspace').classList.remove('connecting'); $('#connection-banner').classList.add('hidden');
}
function finishConnection(target, source = connecting) {
  const task = activeTask();
  if (!source || source === target || !task?.nodes.some(node=>node.id===source) || !task.nodes.some(node=>node.id===target)) return;
  if (task.edges.some(e => e.source === source && e.target === target)) { toast(t("这两张卡片已经有关联")); cancelConnection(); return; }
  task.edges.push({id:uid(),source,target,label:''}); activity('建立卡片关联'); cancelConnection(); markChanged(); canvas.renderEdges(); toast(t("关联已建立 · 点击连线可以编辑"));
}
let menuTrigger;
function closePopover(returnFocus = false) {
  $('#popover').classList.add('hidden');
  if (returnFocus) menuTrigger?.focus({preventScroll:true});
  menuTrigger = null;
}
function popover(anchor, entries) {
  const el = $('#popover'); el.innerHTML = '';
  entries.forEach(entry => {
    if (!entry) { el.append(document.createElement('hr')); return; }
    if (entry.caption) { const caption = document.createElement('div'); caption.className = 'menu-caption'; caption.textContent = entry.caption; el.append(caption); return; }
    const button = document.createElement('button'); button.classList.toggle('danger', !!entry.danger);
    button.innerHTML = icon(entry.icon || 'circle') + '<span>' + esc(entry.label) + '</span>';
    button.onclick = () => { closePopover(); entry.action(); }; el.append(button);
  });
  menuTrigger = anchor;
  const rect = anchor.getBoundingClientRect(); el.classList.remove('hidden');
  el.scrollTop = 0;
  el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 9, rect.right - el.offsetWidth)) + 'px';
  el.style.top = (rect.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, rect.top - el.offsetHeight - 7) : rect.bottom + 6) + 'px';
  if (anchor.matches(':focus-visible')) el.querySelector('button')?.focus({preventScroll:true});
}
function taskMenu(anchor = $('#task-menu')) {
  const task = activeTask(); if (!task) return;
  popover(anchor,[
    {label:t("移动到分组"),icon:'folder',action:() => moveTaskDialog(task)},
    {label:t("编辑任务"),icon:'edit',action:() => taskDialog(task)},
    {label:task.status === 'done' ? t("重新开始") : t("标记为完成"),icon:'checkCircle',action:() => setTaskStatus(task.status === 'done' ? 'active' : 'done')},
    {label:task.status === 'waiting' ? t("继续推进") : t("标记为等待"),icon:'clock',action:() => setTaskStatus(task.status === 'waiting' ? 'active' : 'waiting')},
    null,
    {label:task.status === 'archived' ? t("恢复任务") : t("归档任务"),icon:task.status === 'archived' ? 'undo' : 'archive',action:() => setTaskStatus(task.status === 'archived' ? 'active' : 'archived')}
  ]);
}
function setTaskStatus(status) {
  const task = activeTask(); if (!task) return;
  task.status = status; activity('任务状态改为{status}',task,{status}); markChanged(); renderWorkspace();
  if (status === 'done') celebrate($('#task-status'));
  toast(status === 'archived' ? t("已归档 · 可以在左下角恢复") : t('任务已设为{status}',{status:STATUS[status]}));
}
function editCardStyle(node) {
  const names={default:'默认',outline:'描边',accent:'侧边色条',soft:'柔和底色'};
  const palette=['#7367df','#3879d2','#158579','#65a042','#d98c26','#dd6450','#c05291'];
  const [type,glyph]=cardType(node);
  const options=CARD_LOOKS.map(look=>`<label class="look-option">
    <input type="radio" name="look" value="${look}">
    <span class="look-thumbnail" aria-hidden="true"></span>${esc(t(names[look]))}</label>`).join('');
  const swatches=palette.map(color=>`<button type="button" data-accent="${color}" style="--swatch:${color}"
    aria-label="${color}" title="${color}">${icon('check')}</button>`).join('');
  showModal(t('卡片外观'),`<form id="card-look-form">
    <div class="look-preview" aria-hidden="true">
      <article inert><div class="node-header"><span class="node-type-icon">${icon(glyph)}</span>
        <span class="node-title">${esc(node.title || type)}</span></div><div class="look-lines"></div></article>
    </div>
    <fieldset><legend>${esc(t('卡片样式'))}</legend><div class="look-options">${options}</div></fieldset>
    <fieldset><legend>${esc(t('强调色'))}</legend>
      <div class="look-palette">${swatches}
        <label title="${esc(t('自定义强调色'))}"><input name="accent" type="color" aria-label="${esc(t('自定义强调色'))}"><output></output></label>
      </div>
      <small>${esc(t('选择颜色后会自动使用侧边色条'))}</small>
    </fieldset></form>`,
    `<button class="secondary" data-close-modal>${t('取消')}</button><button class="primary" form="card-look-form">${t('保存')}</button>`,
    {className:'card-look-dialog'});
  const form=$('#card-look-form'),{look,accent}=form.elements;
  const sample=form.querySelector('article');
  look.value=node.cardStyle?.look||'default';accent.value=node.cardStyle?.accent||palette[0];
  function preview() {
    form.style.setProperty('--card-accent',accent.value);
    sample.className='node node-'+node.type+' card-look-'+look.value;
    if (node.type==='note') sample.classList.add(['blue','green','pink'].includes(node.color) ? node.color : 'yellow');
    if (node.localFolder) sample.classList.add('node-folder');
    form.querySelector('output').value=accent.value.toUpperCase();
    for (const swatch of form.querySelectorAll('[data-accent]'))
      swatch.setAttribute('aria-pressed',String(look.value!=='default' && swatch.dataset.accent===accent.value));
    form.querySelector('small').style.visibility=look.value==='default'?'visible':'hidden';
  }
  function setAccent(color) {
    accent.value=color;
    if (look.value==='default') look.value='accent';
    preview();
  }
  form.oninput=event=>event.target===accent ? setAccent(accent.value) : preview();
  form.onclick=event=>{
    const swatch=event.target.closest('[data-accent]');
    if (swatch) setAccent(swatch.dataset.accent);
  };
  preview();
  form.querySelector('input:checked').focus({preventScroll:true});
  $('#modal').addEventListener('close',()=>form.remove(),{once:true});
  form.onsubmit=event=>{
    event.preventDefault();
    if(look.value==='default')delete node.cardStyle;
    else node.cardStyle={look:look.value,accent:accent.value};
    markChanged();refreshNode(node.id);$('#modal').close();
  };
}
function nodeMenu(anchor, id) {
  const node=activeTask()?.nodes.find(n=>n.id===id);
  popover(anchor,[
    {label:t("卡片外观"),icon:'settings',action:()=>editCardStyle(node)},
    {label:t("编辑卡片"),icon:'edit',action:() => openEditor(id,'edit')},
    ...((node?.type==='file'||node?.type==='image'&&node.assetId)?[
      {label:t("打开文件"),icon:'external',action:()=>fileAction(id,'open')},
      {label:t("打开所在文件夹"),icon:'folder',action:()=>fileAction(id,'reveal')},
      ...(node.assetId?[{label:t("下载副本"),icon:'download',action:()=>{const a=document.createElement('a');a.href='/api/files/'+node.assetId+'?download=1';a.click();}}]:[]),null
    ]:[]),
    {label:t("连接到其他卡片"),icon:'link',action:() => startConnection(id)},
    {label:t("复制卡片"),icon:'layers',action:() => {const node=structuredClone(activeTask().nodes.find(n=>n.id===id));node.id=uid();node.title+=t(" · 副本");node.x+=35;node.y+=35;if(node.items)node.items.forEach(i=>i.id=uid());activeTask().nodes.push(node);activity('复制卡片');markChanged();renderWorkspace();}},
    null,{label:t("移除卡片"),icon:'trash',danger:true,action:() => deleteNode(id)}
  ]);
}
function showModal(title, body, footer, options = {}) {
  const dialog = $('#modal'); dialog.className = options.className || '';
  $('#modal-content').innerHTML = '<div class="modal-header"><h2>' + esc(title) + ("</h2><button type=\"button\" class=\"icon-button\" data-close-modal aria-label=\"" + esc(t("关闭")) + "\">") + icon('close') + '</button></div><div class="modal-body">' + body + '</div><div class="modal-footer">' + footer + '</div>';
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  requestAnimationFrame(() => options.focus ? $(options.focus)?.focus() : null);
}
function groupOptions(selectedId) {
  return '<option value="">'+esc(t("未分组"))+'</option>'+(state.groups||[]).map(group=>'<option value="'+group.id+'"'+(group.id===selectedId?' selected':'')+'>'+esc(group.name)+'</option>').join('');
}
function groupDialog(group = null) {
  const originalName = group?.name;
  showModal(group?t("重命名分组"):t("新建分组"),'<form id="group-form"><label class="field"><span>'+esc(t("分组名称"))+'</span><input id="group-name-input" required maxlength="80" value="'+esc(group?.name||'')+'" placeholder="'+esc(t("例如：工作、个人、学习"))+'"></label></form>',
    '<button class="secondary" data-close-modal>'+esc(t("取消"))+'</button><button class="primary" form="group-form" type="submit">'+esc(t("保存"))+'</button>',{focus:'#group-name-input'});
  $('#group-form').onsubmit = event => {
    event.preventDefault();const name=$('#group-name-input').value.trim();
    if (!name) return $('#group-name-input').focus();
    if ((state.groups||[]).some(item=>item.id!==group?.id && item.name.toLowerCase()===name.toLowerCase())) return toast(t("分组名称已存在"),{error:true});
    if (group) {
      try {applyFormChanges(group,{name:originalName},{name});}
      catch {toast(t("这项内容已被同时更新。弹窗输入已保留，请先复制输入，再关闭弹窗查看最新内容。"),{error:true});return;}
    } else {
      if ((state.groups||[]).length>=200) return toast(t("最多可以创建 200 个分组"),{error:true});
      state.groups ??= [];state.groups.push({id:uid(),name});
    }
    markChanged(false);renderSidebar();$('#modal').close();
  };
}
function removeGroupDialog(group) {
  showModal(t("移除分组"),'<p>'+esc(t("移除「{name}」后，其中的任务会回到未分组，任务和卡片都会保留。",{name:group.name}))+'</p>',
    '<button class="secondary" data-close-modal>'+esc(t("取消"))+'</button><button class="secondary danger" id="confirm-remove-group">'+esc(t("移除分组"))+'</button>');
  $('#confirm-remove-group').onclick = () => {
    for (const task of state.tasks) if (task.groupId===group.id) {task.groupId=null;activity('更新任务信息',task);task.updatedAt=new Date().toISOString();}
    state.groups=state.groups.filter(item=>item.id!==group.id);
    collapsedGroups.delete(group.id);expandGroup(null);
    markChanged(false);renderSidebar();$('#modal').close();
  };
}
function groupMenu(anchor, id) {
  const group=state.groups?.find(group=>group.id===id);
  popover(anchor,[
    {label:t("添加任务"),icon:'plus',action:()=>taskDialog(null,group?.id||null)},
    ...(group?[null,{label:t("重命名分组"),icon:'edit',action:()=>groupDialog(group)},
      {label:t("移除分组"),icon:'trash',danger:true,action:()=>removeGroupDialog(group)}]:[])
  ]);
}
function moveTaskDialog(task) {
  const initial={groupId:task.groupId};
  showModal(t("移动到分组"),'<p class="modal-subtitle">'+esc(task.title)+'</p><form id="move-task-form"><label class="field"><span>'+esc(t("任务分组"))+'</span><select id="move-group-input">'+groupOptions(task.groupId)+'</select></label></form>',
    '<button class="secondary" data-close-modal>'+esc(t("取消"))+'</button><button class="primary" form="move-task-form" type="submit">'+esc(t("移动"))+'</button>',{focus:'#move-group-input'});
  $('#move-task-form').onsubmit = event => {
    event.preventDefault();
    try {applyFormChanges(task,initial,{groupId:$('#move-group-input').value||null});}
    catch {toast(t("这项内容已被同时更新。弹窗输入已保留，请先复制输入，再关闭弹窗查看最新内容。"),{error:true});return;}
    expandGroup(task.groupId);activity('更新任务信息',task);markChanged();renderSidebar();$('#modal').close();
  };
}
function taskDialog(task = null, groupId = null) {
  const initial=task?{groupId:task.groupId,title:task.title,tag:task.tag||'',goal:task.goal||'',nextAction:task.nextAction||''}:null;
  let body = '<p class="modal-subtitle">' + (task ? t("把目标和下一步写清楚，工作会更容易开始。") : t("一件工作，一个独立的画布。")) + ("</p><form id=\"task-form\"><label class=\"field\"><span>" + esc(t("任务名称")) + "</span><input id=\"task-name-input\" maxlength=\"120\" required placeholder=\"" + esc(t("例如：整理本周工作")) + "\" value=\"") + esc(task?.title || '') + ("\"></label><label class=\"field\"><span>" + esc(t("分类")) + "</span><input id=\"task-tag-input\" maxlength=\"40\" placeholder=\"" + esc(t("个人项目、日常工作…")) + "\" value=\"") + esc(task?.tag || '') + ("\"></label><label class=\"field\"><span>" + esc(t("工作目标")) + "</span><textarea id=\"task-goal-input\" maxlength=\"5000\" placeholder=\"" + esc(t("这件事完成后，你希望得到什么？")) + "\">") + esc(task?.goal || '') + ("</textarea></label><label class=\"field\"><span>" + esc(t("下一步行动")) + "</span><input id=\"task-next-input\" maxlength=\"5000\" placeholder=\"" + esc(t("一个现在就能着手的小行动")) + "\" value=\"") + esc(task?.nextAction || '') + '"></label></form>';
  body = body.replace('</form>', '<label class="field"><span>'+esc(t("任务分组"))+'</span><select id="task-group-input">'+groupOptions(task?.groupId || groupId)+'</select></label></form>');
  showModal(task ? t("编辑任务") : t("新建任务"),body,("<button class=\"secondary\" data-close-modal>" + esc(t("取消")) + "</button><button class=\"primary\" type=\"submit\" form=\"task-form\">") + (task ? t("保存修改") : t("创建工作区")) + '</button>',{focus:'#task-name-input'});
  $('#task-form').onsubmit = event => {
    event.preventDefault(); const title = $('#task-name-input').value.trim();
    if (!title) return $('#task-name-input').focus();
    const values = {title,groupId:$('#task-group-input').value || null,tag:$('#task-tag-input').value.trim(),goal:$('#task-goal-input').value.trim(),nextAction:$('#task-next-input').value.trim()};
    if (task) {
      try {applyFormChanges(task,initial,values);}
      catch {toast(t("这项内容已被同时更新。弹窗输入已保留，请先复制输入，再关闭弹窗查看最新内容。"),{error:true});return;}
      expandGroup(task.groupId); activity('更新任务信息',task); markChanged(); renderWorkspace();
    }
    else {
      const now = new Date().toISOString();
      const created = {id:uid(),...values,icon:'layers',status:'active',createdAt:now,updatedAt:now,nodes:[],edges:[],viewport:{x:0,y:0,zoom:1},activity:[]};
      state.tasks.unshift(created); filter = 'all'; $('#task-search').value = ''; selectTask(created.id); activity('创建任务'); markChanged(); toast(t("新工作区已准备好"));
    }
    $('#modal').close();
  };
}
function editNextAction() {
  const task = activeTask(); if (!task) return;
  const initial={nextAction:task.nextAction||''};
  showModal(t("下一步，做什么？"),("<p class=\"modal-subtitle\">" + esc(t("越具体的小行动，越容易开始。")) + "</p><form id=\"next-form\"><label class=\"field\"><span>" + esc(t("下一步行动")) + "</span><textarea id=\"next-input\" maxlength=\"5000\" rows=\"3\" placeholder=\"" + esc(t("例如：整理三张现场截图，确认复现步骤")) + "\">") + esc(task.nextAction || '') + '</textarea></label></form>',("<button class=\"secondary\" data-close-modal>" + esc(t("取消")) + "</button><button class=\"primary\" form=\"next-form\" type=\"submit\">" + esc(t("保存")) + "</button>"),{focus:'#next-input'});
  $('#next-form').onsubmit = event => {
    event.preventDefault();
    try {applyFormChanges(task,initial,{nextAction:$('#next-input').value.trim()});}
    catch {toast(t("下一步已被同时更新，请先复制弹窗输入，再关闭查看最新内容。"),{error:true});return;}
    activity('更新下一步行动');markChanged();renderHeader();$('#modal').close();
  };
}
function edgeDialog(id) {
  const task = activeTask(), edge = task?.edges.find(e => e.id === id); if (!edge) return;
  const initial={label:edge.label||''};
  showModal(t("卡片之间的关联"),'<p class="modal-subtitle">' + esc(task.nodes.find(n=>n.id===edge.source)?.title) + ' → ' + esc(task.nodes.find(n=>n.id===edge.target)?.title) + ("</p><form id=\"edge-form\"><label class=\"field\"><span>" + esc(t("关系说明")) + "</span><input id=\"edge-label-input\" maxlength=\"100\" value=\"") + esc(edge.label || '') + ("\" placeholder=\"" + esc(t("例如：参考资料、下一步、验证结果")) + "\"></label></form>"),("<button class=\"secondary danger\" id=\"remove-edge\">" + esc(t("删除连线")) + "</button><button class=\"primary\" type=\"submit\" form=\"edge-form\">" + esc(t("保存")) + "</button>"),{focus:'#edge-label-input'});
  $('#edge-form').onsubmit = event => {
    event.preventDefault();
    try {applyFormChanges(edge,initial,{label:$('#edge-label-input').value.trim()});}
    catch {toast(t("连线说明已被同时更新，请先复制弹窗输入，再关闭查看最新内容。"),{error:true});return;}
    markChanged();canvas.renderEdges();$('#modal').close();
  };
  $('#remove-edge').onclick = () => {task.edges=task.edges.filter(e=>e.id!==id);activity('移除卡片关联');markChanged();canvas.renderEdges();$('#modal').close();};
}
function previewImage(id) {
  const node = activeTask()?.nodes.find(n => n.id === id); if (!node?.assetId) return;
  showModal(node.title,'<img class="image-full" src="/api/files/' + node.assetId + '" alt="' + esc(node.title) + '">',fileButtons(node)+'<a class="subtle-button" href="/api/files/' + node.assetId + '?download=1">' + icon('download') + (esc(t("下载副本")) + "</a>"),{className:'image-modal'});
}
function download(name, bytes, mime = 'application/json') {
  const url = URL.createObjectURL(new Blob([bytes],{type:mime})), anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function exportBackup() {
  try {
    toast(t("正在打包本机资料…"));
    await flushSave().catch(() => {});
    const snapshot = structuredClone(state);
    const backup = await request('/api/backup'); backup.state = snapshot;
    download(t("本地工作台备份-") + new Date().toISOString().slice(0,10) + '.json',JSON.stringify(backup,null,2));
    toast(t("备份已导出，包含文档和附件"));
  } catch (error) {toast(error.message,{error:true});}
}
async function openFolder(cardId) {
  try {
    const options = {method:'POST'};
    if (typeof cardId === 'string') {
      const task = activeTask(), node = task?.nodes.find(node => node.id === cardId);
      if (!node) throw new Error(t("文件夹卡片不存在"));
      if (node.folderPath !== undefined && !node.folderPath.trim()) {
        openEditor(cardId); $('#node-folder-input')?.focus(); toast(t("请先填写文件夹路径"),{error:true}); return;
      }
      options.headers = {'Content-Type':'application/json'};
      options.body = JSON.stringify({taskId:task.id,cardId});
      await flushSave();
    }
    const result = await request('/api/open-folder',options);
    toast(result.foreground === false ? (isMac ? t("文件夹已打开，请在 Finder 查看") : t("文件夹已打开，请点击任务栏中的资源管理器查看")) : result.foreground === true ? t("文件夹已打开") : typeof cardId === 'string' ? t("已请求打开文件夹") : t("已请求打开本机数据文件夹"));
  }
  catch(error){toast(error.message,{error:true});}
}
async function fileAction(cardId,action) {
  try {
    const task=activeTask(),node=task?.nodes.find(n=>n.id===cardId);
    if(!node)throw new Error(t("文件卡片不存在"));
    if(node.localFile && !node.filePath?.trim()) {
      openEditor(cardId); $('#node-file-path-input')?.focus(); toast(t("请先填写原文件路径"),{error:true}); return;
    }
    const taskId=task.id;
    await flushSave();
    const result=await request('/api/file-action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({taskId,cardId,action})});
    toast(action==='open' ? t(node.localFile?'已请求使用默认程序打开原文件':'已请求使用默认程序打开附件副本') : result.foreground===false ? (isMac ? t("已定位文件，请在 Finder 查看") : t("已定位文件，请点击任务栏中的资源管理器查看")) : t("已打开所在文件夹并选中文件"));
  } catch(error) {toast(error.message,{error:true});}
}
async function uploadFiles(files, point) {
  if (!activeTask()) return taskDialog();
  const task = activeTask(); const taskId = task.id;
  uploading++;
  try { await flushSave(); } catch { uploading--; return; }
  let added = 0;
  for (const file of files) {
    if (file.size > 25 * 1024 * 1024) {toast(t('「{name}」超过 25 MB，请选择较小文件',{name:file.name}),{error:true});continue;}
    try {
      const uploaded = await request('/api/files?taskId=' + taskId + '&name=' + encodeURIComponent(file.name),{method:'POST',headers:{'Content-Type':file.type || 'application/octet-stream'},body:file});
      let type = /^image\//.test(file.type) ? 'image' : 'file', content = '', title = file.name;
      if (/\.(md|markdown)$/i.test(file.name) && file.size < 200000) {type='markdown';content=await file.text();title=file.name.replace(/\.(md|markdown)$/i,'');}
      const position = point ? {x:point.x+added*35,y:point.y+added*35} : state.activeTaskId === taskId ? canvas.newPosition() : {x:80+added*35,y:80+added*35};
      const node = {id:uid(),type,title,content,width:310,...position,assetId:uploaded.id,fileName:uploaded.name,size:uploaded.size,mime:uploaded.mime};
      task.nodes.push(node); activity('添加文件「{title}」',task,{title:file.name}); added++;
      markChanged(); renderWorkspace();
    } catch (error) {toast(t('添加失败：{error}',{error:translateSystemMessage(error.message)}),{error:true});}
  }
  if (added) {toast(t(added===1?'已添加 1 份资料':'已添加 {count} 份资料',{count:formatNumber(added)}));markChanged();}
  uploading--;
}
function connectAI() {
  const url=location.origin+'/mcp';
  const config=JSON.stringify({mcpServers:{workdesk:{url}}},null,2);
  showModal(t("让 AI 帮你整理工作台"),
    ("<div class=\"sync-pill\">" + esc(t("本地 MCP 已随工作台启动")) + "</div><p class=\"modal-subtitle\">" + esc(t("把下面的地址添加到智能体的 MCP 设置，选择 Streamable HTTP。")) + "</p><div class=\"connection-label\">" + esc(t("本机服务地址")) + "</div><div class=\"connection-field\">")+esc(url)+("</div><div class=\"connection-label\">" + esc(t("支持 URL 的客户端配置")) + "</div><pre class=\"connection-field\">")+esc(config)+("</pre><p class=\"help-note\">" + esc(t("智能体可以查询和更新任务，编辑文档、待办和连线，读取或添加附件，批量创建、修改和复制卡片。网页空闲时约 2 秒同步；只读预览和任务动态会更新，输入、选字和拖动时暂停刷新。")) + "</p><div class=\"connection-example\">" + esc(t("试着对智能体说：")) + "<br>" + esc(t("“在本地工作台里新建一个本周工作任务，列出三个待办，再放一份会议记录文档。”")) + "</div><p class=\"help-note\">" + esc(t("仅支持命令的客户端可使用项目中的 mcp-stdio.mjs，连接示例见 README。连接后，你授权的智能体将能读写工作台资料。")) + "</p>"),
    ("<button class=\"secondary\" id=\"copy-mcp-url\">" + esc(t("复制地址")) + "</button><button class=\"primary\" id=\"download-mcp-config\">" + esc(t("下载配置")) + "</button>"),{className:'mcp-modal'});
  $('#copy-mcp-url').onclick=async()=>{try{await navigator.clipboard.writeText(url);toast(t("MCP 地址已复制"));}catch{toast(t("请选中地址复制"));}};
  $('#download-mcp-config').onclick=()=>download('workdesk-mcp.json',config);
}
function help() {
  showModal(t("使用帮助"),("<p class=\"modal-subtitle\">" + esc(t("每个任务都有自己的画布，所有内容保存在本机。")) + "</p>") + [
    [t("新建任务"),'N'],[t("搜索任务或卡片"),'/'],[t("选择并打开搜索结果"),'↑ ↓ · Enter'],
    [t("绘图中聚焦选区或全部图形"),'F · Shift + F'],[t("退出专注模式"),'Esc'],[t("添加卡片"),t("底部工具栏")],[t("编辑卡片"),t("双击卡片")],[t("移动卡片"),t("拖动卡片")],[t("移动画布"),t("拖动空白处 / 中键拖动 / 滚轮")],[t("缩放画布"),modifier + t(" + 滚轮 / 触控板捏合")],[t("建立关联"),t("拖动卡片右侧圆点到目标卡片")],[t("小地图"),t("点击跳转，拖动视口框或使用方向键移动画布")],[t("粘贴截图"),modifier + ' + V'],[t("取消选择或连线"),'Esc'],[t("保存当前更改"),modifier + ' + S'],[t("调整右侧栏"),t("拖动左边缘；双击恢复宽度")]
  ].map(([name,key])=>'<div class="help-row"><strong>'+name+'</strong><kbd>'+key+'</kbd></div>').join('')+("<p class=\"help-note\">" + esc(t("文件也可以直接拖到画布里，单个附件最大 25 MB。")) + "<br>" + esc(t("左下角菜单可打开数据文件夹、导出包含附件的备份。")) + "</p>"),("<button class=\"primary\" data-close-modal>" + esc(t("开始整理")) + "</button>"));
}
function showHistory() {
  if (inspectorMode === 'history' && !$('#inspector').classList.contains('hidden')) return closeInspector();
  finishComposition();
  inspectorMode = 'history'; $('#inspector').classList.remove('hidden');
  renderHistory();
}
function renderHistory() {
  const scroll=$('.inspector-main')?.scrollTop || 0;
  const items = activeTask()?.activity || [];
  $('#inspector').innerHTML = '<div class="inspector-header"><span class="inspector-type">' + icon('history') + (esc(t("任务动态")) + "</span><button class=\"icon-button\" id=\"close-inspector\" aria-label=\"" + esc(t("关闭动态")) + "\">") + icon('close') + '</button></div><div class="inspector-main">' +
    (items.length ? items.map(item=>'<div class="activity-item"><strong>'+esc(localizedActivity(item))+'</strong><small>'+formatDate(item.at,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})+'</small></div>').join('') : ("<div class=\"activity-empty\">" + esc(t("从第一个行动开始，留下工作足迹。")) + "</div>")) + '</div>';
  $('.inspector-main').scrollTop=scroll;
}

// Task navigation and global controls.
let switchingLanguage = false;
$('#language-select').addEventListener('change',async event=>{
  const control=event.currentTarget,previous=getLanguage(),next=control.value;
  if(next===previous)return;
  if(switchingLanguage){control.value=previous;return;}
  switchingLanguage=true;
  control.disabled=true;
  const checkSwitch = () => {
    if(uploading)throw new Error(t('附件仍在导入，请完成后切换语言。'));
    if($('#modal').open)throw new Error(t('请先完成或关闭当前对话框，再切换语言。'));
  };
  try {
    checkSwitch();
    await flushSave();
    checkSwitch();
    setLanguage(next);
    location.reload();
  } catch(error) {
    control.value=previous;
    toast(t('语言未切换：{error}',{error:translateSystemMessage(error.message)}),{error:true});
  } finally {control.disabled=false;switchingLanguage=false;}
});
$('#task-list').addEventListener('click', event => {
  const toggle=event.target.closest('[data-toggle-group]'),menu=event.target.closest('[data-group-menu]'),entry=event.target.closest('[data-task]');
  if (toggle) {
    const id=toggle.dataset.toggleGroup;
    const collapsed=$('#task-search').value.trim() ? searchCollapsedGroups : collapsedGroups;
    if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id);
    if (collapsed === collapsedGroups) rememberGroups();
    const items = document.getElementById(toggle.getAttribute('aria-controls'));
    items.hidden = collapsed.has(id);
    toggle.setAttribute('aria-expanded', String(!items.hidden));
    if (!items.hidden) animateIn(items);
  } else if (menu) groupMenu(menu,menu.dataset.groupMenu);
  else if (entry) {
    selectTask(entry.dataset.task);
    if (!entry.dataset.card) return;
    selectNode(entry.dataset.card);
    revealSelection({focus:true});
  }
});
$('#new-group').onclick=()=>groupDialog();
$('#open-settings').onclick=()=>navigateSettings(true);
$('#back-to-workspace').onclick=()=>navigateSettings(false);
const searchBox = $('#task-search');
function refreshSearch() {
  searchCollapsedGroups.clear();
  $('#task-list').scrollTop = 0;
  renderSidebar();
}
searchBox.addEventListener('input', refreshSearch);
$('#clear-search').onclick = () => { searchBox.value = ''; refreshSearch(); searchBox.focus(); };
$('#sidebar').addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229 || !searchBox.value) return;
  const fromInput = event.target === searchBox;
  if (!fromInput && !event.target.matches('[data-result],#clear-search')) return;
  if (event.key === 'Escape') {
    event.preventDefault(); $('#clear-search').click(); return;
  }
  if (!['ArrowDown','ArrowUp','Enter'].includes(event.key)) return;
  const results = $$('#task-list [data-result]').filter(button => !button.closest('[hidden]'));
  if (event.key === 'Enter') {
    if (fromInput) { event.preventDefault(); results[0]?.click(); }
    return;
  }
  event.preventDefault();
  const index = results.indexOf(event.target);
  const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? results.length - 1 : index - 1;
  (results[next] || searchBox).focus();
});
$$('[data-filter]').forEach(button=>button.onclick=()=>{filter=button.dataset.filter;refreshSearch();});
$('#new-task').onclick = $('#new-task-small').onclick = () => taskDialog();
const narrow = matchMedia('(max-width:600px)');
let sidebarShown = true;
try { sidebarShown = localStorage.getItem('workdesk.sidebar') !== 'hidden'; } catch { /* Optional preference. */ }
function setSidebar(open) {
  const drawer = narrow.matches;
  if (!drawer && sidebarShown !== open) {
    sidebarShown = open;
    try { localStorage.setItem('workdesk.sidebar', open ? 'visible' : 'hidden'); } catch { /* Optional preference. */ }
  }
  $('#sidebar').classList.toggle('open', drawer && open);
  $('#sidebar').inert = !open;
  $('.main').inert = drawer && open;
  $('#inspector').inert = drawer && open;
  $('#sidebar-backdrop').hidden = !drawer || !open;
  document.body.classList.toggle('sidebar-hidden', !drawer && !open);
  resizeInspector();
  const button = $('#mobile-menu');
  button.setAttribute('aria-expanded', String(open));
  button.title = t(open ? '收起任务列表' : '打开任务列表');
  button.setAttribute('aria-label', button.title);
}
function closeDrawer() { if (narrow.matches) setSidebar(false); }
function resetSidebar() { setSidebar(!narrow.matches && sidebarShown); }
resetSidebar();
narrow.addEventListener('change', resetSidebar);
$('#mobile-menu').onclick = () => {
  setSidebar($('#sidebar').inert);
  if (narrow.matches) $('#new-task').focus({preventScroll:true});
};
$('#sidebar-backdrop').onclick = () => { closeDrawer(); $('#mobile-menu').focus(); };
$('#edit-task').onclick = () => taskDialog(activeTask());
$('#task-title').ondblclick = () => taskDialog(activeTask());
$('#next-action').onclick = editNextAction;
$('#task-menu').onclick = () => taskMenu();
$('#task-status').onclick = () => taskMenu($('#task-status'));
$('#canvas-view').onclick = () => setView('canvas');
$('#list-view').onclick = () => setView('list');
$('#zoom-in').onclick = () => canvas.zoom(1.15);
$('#zoom-out').onclick = () => canvas.zoom(1 / 1.15);
$('#zoom-value').onclick = () => {const task=activeTask();if(task)canvas.zoom(1/task.viewport.zoom);};
$('#fit-content').onclick = () => canvas.fit();
$('#cancel-connection').onclick = cancelConnection;
$('#save-status').onclick = () => lastError?.status===409?showConflict():flushSave().catch(()=>{});
$('#mcp-button').onclick = connectAI;
$('#toggle-task-details').onclick = () => {
  const button=$('#toggle-task-details'),open=button.getAttribute('aria-expanded')!=='true';
  button.setAttribute('aria-expanded',String(open));button.title=open?t("收起任务说明"):t("展开任务说明");$('#task-goal').classList.toggle('hidden',!open);
};
$('#help-button').onclick = help;
$('#history-button').onclick = showHistory;
$$('[data-quick-card]').forEach(button=>button.onclick=()=>addNode(button.dataset.quickCard));
$('#workspace-menu').onclick = () => popover($('#workspace-menu'),[
  {caption:t("本地工作空间")},{label:t("连接 AI · 本地 MCP"),icon:'bolt',action:connectAI},{label:t("打开数据文件夹"),icon:'folder',action:openFolder},{label:t("导出完整备份"),icon:'download',action:exportBackup},null,{label:t("使用帮助"),icon:'help',action:help}
]);
$$('[data-add]').forEach(button=>button.onclick=()=>addNode(button.dataset.add));
$('#add-folder').onclick = () => { addNode('link',undefined,{title:t("本地文件夹"),localFolder:true,folderPath:''}); $('#node-folder-input')?.focus(); };
$('#add-file').onclick = () => popover($('#add-file'),[
  {label:t("导入附件副本"),icon:'upload',action:()=>$('#file-input').click()},
  {label:t("添加本地文件"),icon:'file',action:()=>{addNode('file',undefined,{title:t("本地文件"),localFile:true,filePath:''});$('#node-file-path-input')?.focus();}}
]);
$('#add-image').onclick = () => $('#image-input').click();
[$('#file-input'),$('#image-input')].forEach(input=>input.onchange=()=>{uploadFiles([...input.files]);input.value='';});
$('#modal').addEventListener('click',event=>{if(event.target.closest('[data-close-modal]') || event.target===$('#modal'))$('#modal').close();});
document.addEventListener('pointerdown',event=>{
  activePointers.add(event.pointerId);
  if (!event.target.closest('#popover,#task-menu,#task-status,#workspace-menu,[data-node-menu],[data-group-menu]')) closePopover();
});
for(const type of ['pointerup','pointercancel'])window.addEventListener(type,event=>activePointers.delete(event.pointerId));
window.addEventListener('blur',()=>activePointers.clear());

// Card actions are shared between the canvas, list and editor.
document.addEventListener('click',event=>{
  const target = event.target, card = target.closest('.node');
  const find = selector => target.closest(selector);
  if (find('[data-connect]')) {
    event.preventDefault();
    if(event.detail===0)startConnection(find('[data-connect]').dataset.connect);
    return;
  }
  if (find('[data-node-menu]')) return nodeMenu(find('[data-node-menu]'),find('[data-node-menu]').dataset.nodeMenu);
  if (find('[data-edit]')) {event.preventDefault();return openEditor(find('[data-edit]').dataset.edit,'edit');}
  if (find('[data-preview]')) return previewImage(find('[data-preview]').dataset.preview);
  if (find('[data-folder]')) return openFolder(find('[data-folder]').dataset.folder);
  if (find('[data-file-open]')) return fileAction(find('[data-file-open]').dataset.fileOpen,'open');
  if (find('[data-file-reveal]')) return fileAction(find('[data-file-reveal]').dataset.fileReveal,'reveal');
  if (card && connecting && !target.closest('a,button')) return finishConnection(card.dataset.id);
  if (find('.edge-group')) return edgeDialog(find('.edge-group').dataset.edge);
  if (find('[data-toggle]') && card) {
    const node=activeTask().nodes.find(n=>n.id===card.dataset.id), item=node.items.find(i=>i.id===find('[data-toggle]').dataset.toggle);
    const previous = card.querySelector('.progress-fill').style.width;
    toggleItem(item);refreshNode(node.id);
    const surface = view === 'list' ? $('#list-surface') : $('#nodes');
    const updated = surface.querySelector('[data-id="'+node.id+'"]');
    const checkbox = updated.querySelector('[data-toggle="'+item.id+'"]');
    showItemChange(checkbox,node,item,!event.detail);
    if (!reduceMotion.matches) {
      const progress = updated.querySelector('.progress-fill');
      progress.animate([{width:previous},{width:progress.style.width}], {duration:220,easing:'ease-out'});
    }
    if(inspectorMode==='node' && selected===node.id)renderInspector();return;
  }
  if (find('#close-inspector')) return closeInspector();
  if (find('#delete-node')) return deleteNode(selected);
  if (find('#connect-from-editor')) return startConnection(selected);
  if (find('[data-editor-tab]')) {
    const next=find('[data-editor-tab]').dataset.editorTab;
    if (next===editorTab) return;
    const tabs=$('.editor-tabs');
    editorTab=next;renderInspector();
    $('.editor-tabs').replaceWith(tabs);
    for (const button of tabs.children) {
      const on=button.dataset.editorTab===next;
      button.classList.toggle('active',on);
      button.setAttribute('aria-pressed',String(on));
      if (on) button.focus({preventScroll:true});
    }
    animateIn($('.editor-preview, .editor-textarea'));
    return;
  }
  if (find('#inspector [data-color]')) {activeNode().color=find('[data-color]').dataset.color;markChanged();refreshNode();renderInspector();return;}
  if (find('[data-editor-toggle]')) {
    const node=activeNode(),item=node.items.find(i=>i.id===find('[data-editor-toggle]').dataset.editorToggle);
    const scroll=$('.inspector-main').scrollTop;
    toggleItem(item);refreshNode();renderInspector();
    $('.inspector-main').scrollTop=scroll;
    showItemChange($('[data-editor-toggle="'+item.id+'"]'),node,item,!event.detail);
    return;
  }
  if (find('[data-remove-item]')) {const node=activeNode();node.items=node.items.filter(i=>i.id!==find('[data-remove-item]').dataset.removeItem);markChanged();refreshNode();renderInspector();return;}
  if (find('#add-todo-item')) {activeNode().items.push({id:uid(),text:'',done:false});markChanged();refreshNode();renderInspector();$$('[data-item-input]').at(-1)?.focus();return;}
  if (find('#download-md')) {const node=activeNode();return download(node.title.replace(/[\\/:*?"<>|]/g,'_')+'.md',node.content,'text/markdown;charset=utf-8');}
  if (find('#download-content-draft')) {const node=activeNode();return download(node.title.replace(/[\\/:*?"<>|]/g,'_')+(node.type==='markdown'?'.md':'.txt'),node.content,'text/plain;charset=utf-8');}
  if (card && !canvas.wasDragged) selectNode(card.dataset.id);
});
$('#list-surface').addEventListener('dblclick',event=>{const card=event.target.closest('.node');if(card&&!event.target.closest('button,a'))openEditor(card.dataset.id);});
$('#inspector').addEventListener('paste',event=>guardContentInsertion(event,event.clipboardData?.getData('text/plain'),t("粘贴")));
$('#inspector').addEventListener('beforeinput',event=>{
  if(event.inputType==='insertFromPaste')return; // The paste handler sees the full clipboard before any truncation.
  if(event.inputType==='insertText' || event.inputType==='insertReplacementText')guardContentInsertion(event,event.data);
  else if(event.inputType==='insertLineBreak' || event.inputType==='insertParagraph')guardContentInsertion(event,'\n');
});
$('#inspector').addEventListener('input',event=>{
  const node=activeNode();if(!node||inspectorMode!=='node')return;
  if(event.target.id==='node-title-input')node.title=event.target.value;
  else if(event.target.id==='node-content-input')node.content=event.target.value;
  else if(event.target.id==='node-url-input')node.url=event.target.value;
  else if(event.target.id==='node-folder-input')node.folderPath=event.target.value;
  else if(event.target.id==='node-file-path-input') {
    node.filePath=event.target.value;
  }
  else if(event.target.dataset.itemInput){const item=node.items.find(i=>i.id===event.target.dataset.itemInput);if(item)item.text=event.target.value;}
  else return;
  updateContentLimit();markChanged();refreshNode();
});
$('#inspector').addEventListener('compositionstart',()=>{composing=true;clearTimeout(saveTimer);});
$('#inspector').addEventListener('compositionend',()=>{finishComposition();if(dirty)markChanged();});
$('#inspector').addEventListener('change',event=>{
  if(event.target.id==='node-file-path-input') {
    const node=activeNode();
    if(['本地文件','Local file'].includes(node?.title) && referencedName(node.filePath)) {node.title=referencedName(node.filePath);$('#node-title-input').value=node.title;markChanged();refreshNode();}
  }
  if (event.target.id === 'node-link-kind') {
    const node=activeNode(); if (!node || node.type!=='link') return;
    node.localFolder=event.target.value==='folder';
    if (node.localFolder) node.folderPath ??= '';
    markChanged(); refreshNode(); renderInspector();
    $(node.localFolder?'#node-folder-input':'#node-url-input')?.focus();
  }
  if(event.target.id==='node-url-input'&&event.target.value&&!safeURL(event.target.value))toast(t("请填写以 http:// 或 https:// 开头的链接"),{error:true});
});

// Drag-and-drop and clipboard attachment capture.
let dragDepth=0;
$('#workspace').addEventListener('dragenter',event=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();dragDepth++;$('#drop-overlay').classList.remove('hidden');}});
$('#workspace').addEventListener('dragover',event=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();event.dataTransfer.dropEffect='copy';}});
$('#workspace').addEventListener('dragleave',event=>{if(event.dataTransfer.types.includes('Files')&&--dragDepth<=0){dragDepth=0;$('#drop-overlay').classList.add('hidden');}});
$('#workspace').addEventListener('drop',event=>{event.preventDefault();dragDepth=0;$('#drop-overlay').classList.add('hidden');if(event.dataTransfer.files.length)uploadFiles([...event.dataTransfer.files],activeTask()?canvas.point(event.clientX,event.clientY):null);});
document.addEventListener('paste',event=>{
  if(document.querySelector('.diagram-editor[open]') || settingsOpen || event.target.closest('input,textarea,[contenteditable="true"]'))return;
  const images=[...(event.clipboardData?.items||[])].filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter(Boolean);
  if(images.length){event.preventDefault();uploadFiles(images.map((file,i)=>new File([file],t("截图-")+new Date().toISOString().replace(/[:.]/g,'-')+'-'+(i+1)+'.png',{type:file.type})));}
});
document.addEventListener('keydown',event=>{
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
  const editing=event.target.closest('input,textarea,select,[contenteditable="true"]');
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();flushSave().then(()=>toast(t("已保存到本机"))).catch(()=>{});return;}
  if(event.target.closest('dialog'))return;
  if(event.key==='Escape' && !$('#popover').classList.contains('hidden')){closePopover(true);return;}
  if(event.key==='Escape' && $('#sidebar').classList.contains('open')){closeDrawer();$('#mobile-menu').focus();return;}
  if(event.key==='Escape'){cancelConnection();closePopover();if(!$('#modal').open)closeInspector();selectNode(null);return;}
  if((event.key==='Enter' || event.key===' ') && event.target.matches('[data-connect]')){event.preventDefault();startConnection(event.target.dataset.connect);return;}
  if(event.key==='Enter' && connecting && event.target.matches('.node')){event.preventDefault();finishConnection(event.target.dataset.id);return;}
  if(editing||$('#modal').open)return;
  if(event.key==='/' && !event.ctrlKey && !event.metaKey){
    event.preventDefault(); setSidebar(true); $('#task-search').select(); return;
  }
  if(settingsOpen)return;
  if(event.key.toLowerCase()==='n'&&!event.ctrlKey&&!event.metaKey){event.preventDefault();taskDialog();}
  else if($('#sidebar').classList.contains('open') || event.target.closest('button,a,[role=separator]'))return;
  else if(event.key==='Enter'&&selected){event.preventDefault();openEditor(selected);}
  else if((event.key==='Delete'||event.key==='Backspace')&&selected){event.preventDefault();deleteNode(selected);}
});
window.addEventListener('beforeunload',event=>{if(dirty||saving){event.preventDefault();event.returnValue='';}});

try {
  state=await request('/api/state');savedBase=structuredClone(state);
  if(!state.tasks.some(t=>t.id===state.activeTaskId))state.activeTaskId=state.tasks[0]?.id||null;
  renderWorkspace();updateSaveStatus();
  setInterval(syncRemote,2000);
  window.addEventListener('focus',syncRemote);
  // The English sample is created by a locale change at revision 1.
  const task = activeTask();
  const freshSample = task?.id === 'task-welcome' && (state.revision === 0 || (state.revision === 1 && task.title === 'Welcome to Workdesk')) &&
    task.createdAt === task.updatedAt && task.activity?.length === 1 && task.activity[0].id === 'a-welcome' &&
    !task.viewport.x && !task.viewport.y && task.viewport.zoom === 1;
  if (!settingsOpen && freshSample) {
    const columns = canvas.el.clientWidth < 600 ? 2 : 3;
    const heights = $$('#nodes .node').map(card => card.offsetHeight);
    let y = 60;
    task.nodes.forEach((node,i) => {
      if (i && i % columns === 0) y += Math.max(...heights.slice(i - columns, i)) + 36;
      node.x = 60 + (i % columns) * (columns === 2 ? 365 : 400);
      node.y = y;
    });
    canvas.render();
    canvas.fit(task.nodes, false);
  }
} catch(error) {
  $('#workspace').innerHTML=("<div class=\"loading-error\"><div><h2>" + esc(t("暂时无法打开工作台")) + "</h2><p>")+esc(translateSystemMessage(error.message))+("</p><button class=\"primary\" id=\"reload-app\">" + esc(t("重新连接")) + "</button></div></div>");
  $('#reload-app').onclick=()=>location.reload();
  $('#save-status').innerHTML=icon('help')+("<span>" + esc(t("连接失败")) + "</span>");
}
