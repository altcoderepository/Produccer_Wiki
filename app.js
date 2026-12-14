import { PAGE_SIZES, paginate, TAG_COLORS, normalizeTrack, normalizeLibrary, mergeLibrary, createTag, renameTag, deleteTag, saveArtist, deleteArtist, saveRelease, deleteRelease, saveCollection, deleteCollection, trackCoverUrl, trackArtistIds, filterTracks } from './data.mjs';

const icons = {
  edit:'<path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14l-1 7Z"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
  layers:'<path d="m3 7 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 17l9 5 9-5"/>',
  heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  check:'<rect x="3" y="3" width="18" height="18" rx="5"/><path d="m7 12 3 3 7-7"/>',
  wave:'<path d="M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  music:'<path d="M9 18V5l12-2v13M9 9l12-2"/><ellipse cx="6" cy="18" rx="3" ry="3"/><ellipse cx="18" cy="16" rx="3" ry="3"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  sliders:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2" fill="currentColor"/><circle cx="16" cy="12" r="2" fill="currentColor"/><circle cx="10" cy="18" r="2" fill="currentColor"/>',
  list:'<path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1"/>',
  arrow:'<path d="M6 18 18 6M6 6h12v12"/>'
};
const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.music}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = svg(el.dataset.icon); });
const $ = selector => document.querySelector(selector);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const seed = [
  {title:'Midnight Session',artist:'SØUL THEORY',tags:['тёплый бас','винтаж','свинг'],collection:'Грув и барабаны',notes:'Барабаны: сухой снейр, хэты со свингом. Бас оставляет паузы перед ударом бочки.\n\nИдея: попробовать сместить каждый второй хэт чуть позже сетки.'},
  {title:'After Hours',artist:'NOVA WAV',tags:['808','атмосфера','тёмный'],collection:'Мелодии и атмосфера',notes:''},
  {title:'Slow Motion',artist:'MILO PARKS',tags:['живые барабаны','мягкий','вокал'],collection:'Грув и барабаны',notes:'Мягкая атака бочки, короткая комната на клэпе. Аккорды с септимами создают глубину.\n\nИдея: оставить в аранжировке больше места для вокала.'},
  {title:'Concrete Dreams',artist:'EASTSIDE COLLECTIVE',tags:['слайды 808','энергия','перкуссия'],collection:'Бас и 808',notes:''},
  {title:'Sunday Tapes',artist:'DUST & VINYL',tags:['винил','джаз','уютный'],collection:'Мелодии и атмосфера',notes:'Короткая фортепианная петля с мягким фильтром. Шум винила тихо склеивает элементы.\n\nИдея: автоматизировать фильтр на переходе в новую секцию.'},
  {title:'Blue Hour',artist:'KAIROS',tags:['2-step','чопы','пространство'],collection:'Грув и барабаны',notes:''}
].map((t,i) => ({...t,id:`demo-${i}`,demo:true,favorite:i===1 || i===4,art:i+1,url:'',createdAt:Date.now()-i*86400000}));
const storageKey = 'beatbase.v1';
let state = normalizeLibrary({tracks:seed,collections:['Грув и барабаны','Мелодии и атмосфера','Бас и 808']});
let storageNotice = false;
let needsMigration = false;
try { const stored = localStorage.getItem(storageKey); if(stored) { state=normalizeLibrary(JSON.parse(stored)); needsMigration=true; } } catch { storageNotice=true; }
let view='all', collection='', layout='grid', editingId=null;
let filterArtistId = '', filterTagIds = [];
let filterCatalogSignature = '';
let editingCollectionName = null;
let currentPage = 1, pageSize = 6, paginationSignature = '';
try { const storedSize=Number(localStorage.getItem('beatbase.pageSize')); if(PAGE_SIZES.includes(storedSize)) pageSize=storedSize; } catch {}
let toastTimer;
function toast(message){ $('#toast').textContent=message; $('#toast').classList.add('visible'); clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3500); }
function persist(){try {localStorage.setItem(storageKey,JSON.stringify(state));return true;}catch{toast('Не удалось сохранить: хранилище браузера недоступно или заполнено. Экспортируй базу.');return false;}}
const trackTags = track => track.tagIds.map(id => state.tags.find(t => t.id === id)).filter(Boolean);
const trackRelease = track => state.releases.find(r=>r.id===track.releaseId);
const artistNames = ids => ids.map(id=>state.artists.find(a=>a.id===id)?.name).filter(Boolean).join(', ');
const artistName = track => artistNames(trackArtistIds(state,track)) || 'Исполнители не указаны';
const coverUrl = track => trackCoverUrl(state, track);
const artColors=[['#39251e','#b27343'],['#222239','#7178bc'],['#283329','#93a884'],['#392124','#b24f4b'],['#292b22','#b4a16f'],['#203138','#739fa9']];
function renderTrackFilters() {
  if (!state.artists.some(a=>a.id===filterArtistId)) filterArtistId = '';
  filterTagIds = filterTagIds.filter(id=>state.tags.some(tag=>tag.id===id));
  const signature = JSON.stringify([state.artists,state.tags]);
  // Rebuild only when the catalogs change, preserving focus during checkbox selection.
  if (signature !== filterCatalogSignature) {
    $('#filter-artist').innerHTML = '<option value="">Все артисты и группы</option>' + [...state.artists].sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(a=>`<option value="${escapeHTML(a.id)}">${escapeHTML(a.name)}${a.type==='group'?' (группа)':''}</option>`).join('');
    $('#filter-tag-options').innerHTML = state.tags.length ? [...state.tags].sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(tag=>`<label class="filter-tag-option"><input type="checkbox" value="${escapeHTML(tag.id)}"><span class="tag colored-tag" style="--tag-color:${tag.color}">${escapeHTML(tag.name)}</span></label>`).join('') : '<p class="tags-description">В справочнике пока нет тегов.</p>';
    filterCatalogSignature = signature;
  }
  $('#filter-artist').value = filterArtistId;
  $('#filter-artist').classList.toggle('has-filter',!!filterArtistId);
  $('#filter-tag-options').querySelectorAll('input').forEach(input=>{ input.checked=filterTagIds.includes(input.value); });
  $('#filter-tags-label').textContent = filterTagIds.length ? `Теги: ${filterTagIds.length}` : 'Все теги';
  $('#filter-tags').classList.toggle('has-filter',filterTagIds.length>0);
  $('#clear-tag-filters').disabled = !filterTagIds.length;
  const artist = state.artists.find(a=>a.id===filterArtistId);
  const artistChip = artist ? `<button class="filter-chip" data-clear-artist aria-label="Убрать фильтр исполнителя ${escapeHTML(artist.name)}">${escapeHTML(artist.name)} <span aria-hidden="true">×</span></button>` : '';
  const tagChips = filterTagIds.map(id=>state.tags.find(tag=>tag.id===id)).map(tag=>`<button class="filter-chip tag colored-tag" style="--tag-color:${tag.color}" data-clear-tag="${escapeHTML(tag.id)}" aria-label="Убрать фильтр тега ${escapeHTML(tag.name)}">${escapeHTML(tag.name)} <span aria-hidden="true">×</span></button>`).join('');
  $('#active-filters').innerHTML = artistChip + tagChips + '<button class="text-button" id="reset-track-filters">Сбросить фильтры</button>';
  $('#active-filters').hidden = !filterArtistId && !filterTagIds.length;
}
function render(){
  const tracks=state.tracks;
  renderTrackFilters();
  $('#artist-count').textContent=state.artists.length;$('#release-count').textContent=state.releases.length;$('#nav-count').textContent=tracks.length;$('#favorite-count').textContent=tracks.filter(t=>t.favorite).length;$('#total-stat').textContent=tracks.length;$('#tag-count').textContent=state.tags.length;$('#favorites-stat').textContent=tracks.filter(t=>t.favorite).length;$('#collections-stat').textContent=state.collections.length;$('#tab-count').textContent=tracks.length;
  $('#collections').innerHTML=state.collections.map((c,i)=>`<div class="collection-row"><button class="nav-item ${collection===c?'active':''}" data-collection="${escapeHTML(c)}"><span class="collection-dot" style="background:${['#a79ac4','#c4a574','#7fada3'][i%3]}"></span><span>${escapeHTML(c)}</span><span class="nav-count">${tracks.filter(t=>t.collection===c).length}</span></button><button type="button" class="collection-edit" data-edit-collection="${escapeHTML(c)}" aria-label="Редактировать коллекцию ${escapeHTML(c)}" title="Редактировать коллекцию">${svg('edit')}</button></div>`).join('');
  const title=collection||(view==='favorites'?'Избранное':'База треков');$('#page-title').innerHTML=escapeHTML(title)+'<span class="title-dot">.</span>';
  const filtered=filterTracks(state,{query:$('#search').value,artistId:filterArtistId,tagIds:filterTagIds,favorites:view==='favorites',collection});
  const sort=$('#sort').value;filtered.sort((a,b)=>sort==='title'?a.title.localeCompare(b.title):b.createdAt-a.createdAt);
  const signature=JSON.stringify([$('#search').value,filterArtistId,[...filterTagIds].sort(),view,collection,sort,pageSize]);
  if(signature!==paginationSignature) { currentPage=1; paginationSignature=signature; }
  const pagination=paginate(filtered,currentPage,pageSize);
  currentPage=pagination.page;
  $('#page-size').value=String(pageSize);
  $('#results-count').textContent=filtered.length ? `Показано ${pagination.start}–${pagination.end} из ${pagination.total} треков` : 'Найдено 0 треков';
  $('#track-grid').className='track-grid'+(layout==='list'?' list-layout':'');$('#track-grid').innerHTML=pagination.items.map(card).join('');$('#empty').hidden=filtered.length>0;
  renderPagination(pagination);
  document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',!collection&&b.dataset.view===view));
}
function renderPagination({page,pageCount,total}) {
  $('#pagination-bar').hidden=!total;
  $('#page-info').textContent=`Страница ${page} из ${pageCount}`;
  const button=(value,label,disabled=false,current=false)=>`<button type="button" data-page="${value}" ${disabled?'disabled':''} ${current?'aria-current="page"':''} aria-label="${typeof label==='number'?`Страница ${label}`:label}" class="${current?'current':''}">${label}</button>`;
  const visible=[...new Set([1,pageCount,page-1,page,page+1].filter(value=>value>=1&&value<=pageCount))].sort((a,b)=>a-b);
  let links='',previous=0;
  for(const value of visible) {
    if(value-previous===2) links+=button(previous+1,previous+1);
    else if(value-previous>2) links+='<span class="pagination-gap" aria-hidden="true">…</span>';
    links+=button(value,value,false,value===page);previous=value;
  }
  $('#track-pagination').innerHTML=button(page-1,'Назад',page===1)+links+button(page+1,'Вперёд',page===pageCount);
}
function coverImage(t) {
  return coverUrl(t) ? `<img class="cover-image" src="${escapeHTML(coverUrl(t))}" alt="Обложка ${escapeHTML(trackRelease(t)?.name || t.title)}" loading="lazy" referrerpolicy="no-referrer">` : '';
}
function releaseInfo(t) {
  const release = trackRelease(t);
  const parts = [release?.name, release?.year].filter(Boolean).map(escapeHTML);
  return parts.length ? `<div class="release-info">${parts.join(' · ')}</div>` : '';
}
// A failed external image reveals the existing artwork underneath it.
document.addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement && (event.target.classList.contains('cover-image') || event.target.classList.contains('artist-photo-image'))) event.target.hidden = true;
}, true);
function card(t){const [bg,fg]=artColors[t.art-1]||artColors[0];return `<article class="track-card"><div class="cover art-${t.art}" style="--art-bg:${bg};--art-fg:${fg}" data-open="${escapeHTML(t.id)}" role="button" tabindex="0" aria-label="Открыть ${escapeHTML(t.title)}"><div class="art-shape"></div>${coverImage(t)}<span class="cover-index">${t.demo?'DEMO / ':''}REFERENCE ${String(t.art).padStart(3,'0')}</span><span class="cover-type">BEATBASE COLLECTION</span><span class="open-cover">${svg('arrow')}</span><button class="favorite ${t.favorite?'selected':''}" data-favorite="${escapeHTML(t.id)}" aria-label="${t.favorite?'Убрать из избранного':'В избранное'}" aria-pressed="${t.favorite}">${svg('heart')}</button></div><div class="card-body"><div class="card-title-row"><button class="track-title" data-open="${escapeHTML(t.id)}">${escapeHTML(t.title)}</button></div><div class="artist">${escapeHTML(artistName(t))}</div>${releaseInfo(t)}<div class="track-tags">${trackTags(t).slice(0,3).map(tag=>`<span class="tag colored-tag" style="--tag-color:${tag.color}">${escapeHTML(tag.name)}</span>`).join('')}</div><div class="card-footer"><time>${new Date(t.createdAt).toLocaleDateString('ru-RU',{day:'numeric',month:'short'})}</time><div class="card-actions"><button type="button" class="card-edit" data-edit="${escapeHTML(t.id)}" title="Редактировать трек" aria-label="Редактировать ${escapeHTML(t.title)}">···</button><button type="button" class="card-delete" data-delete="${escapeHTML(t.id)}" title="Удалить трек" aria-label="Удалить трек ${escapeHTML(t.title)}">${svg('trash')}</button></div></div></div></article>`;}
function openForm(id){editingId=id||null;const t=state.tracks.find(t=>t.id===id);const form=$('#track-form');form.reset();$('#dialog-title').textContent=t?'Редактировать трек':'Новый трек';renderCollectionSelect();if(t){for(const key of ['title','url','notes','collection'])form.elements[key].value=t[key]??'';}else if(collection)form.elements.collection.value=collection;refreshEntitySelectors(t?.artistIds || [],t?.releaseId || '');renderTagPicker(t?.tagIds || []);updateCollectionEditButton();$('#track-dialog').showModal();}
$('#add-track').onclick=()=>openForm();$('#empty-add').onclick=()=>openForm();$('#close-dialog').onclick=$('#cancel-dialog').onclick=()=>$('#track-dialog').close();
$('#track-form').onsubmit=e=>{e.preventDefault();const f=e.currentTarget,previous=state.tracks.find(t=>t.id===editingId);try{const track=normalizeTrack({...previous,id:editingId||crypto.randomUUID(),title:f.elements.title.value,artistIds:selectedArtistIds('track-artists'),releaseId:f.elements.releaseId.value,url:f.elements.url.value,tagIds:selectedTagIds(),collection:f.elements.collection.value,notes:f.elements.notes.value,art:previous?.art||1+Math.floor(Math.random()*6),createdAt:previous?.createdAt||Date.now()},state);if(previous)state.tracks[state.tracks.indexOf(previous)]=track;else {state.tracks.unshift(track);currentPage=1;}const saved=persist();render();$('#track-dialog').close();if(saved)toast(previous?'Изменения сохранены':'Трек добавлен в библиотеку');}catch(error){toast(error.message);}};
function openDetail(id){const t=state.tracks.find(t=>t.id===id);if(!t)return;$('#detail-content').innerHTML=`<div class="dialog-header"><div><div class="eyebrow">${t.demo?'ДЕМОТРЕК · ПРИМЕР РАЗБОРА':'БИБЛИОТЕКА РЕФЕРЕНСОВ'}</div><h2>${escapeHTML(t.title)}</h2></div><button class="icon-button" data-close-detail aria-label="Закрыть">✕</button></div><div class="detail-release-header">${coverUrl(t)?`<div class="detail-cover">${svg('music')}${coverImage(t)}</div>`:''}<div><p class="detail-artist">${escapeHTML(artistName(t))}</p>${releaseInfo(t)}</div></div><div class="track-tags">${trackTags(t).map(tag=>`<span class="tag colored-tag" style="--tag-color:${tag.color}">${escapeHTML(tag.name)}</span>`).join('')}</div><h3>Заметки о продакшене</h3><div class="detail-notes">${escapeHTML(t.notes||'Отметь, что привлекло твоё внимание: грув, бас, мелодия или аранжировка.')}</div>${t.url?`<a class="detail-link" href="${escapeHTML(t.url)}" target="_blank" rel="noopener noreferrer">Слушать оригинал ${svg('arrow')}</a>`:''}${t.demo?'<p class="detail-notes">Это вымышленный трек для знакомства с библиотекой. Добавь свои референсы через кнопку «Добавить трек».</p>':''}<div class="dialog-footer"><button class="danger" data-delete="${escapeHTML(t.id)}">Удалить</button><button class="primary" data-edit="${escapeHTML(t.id)}">Редактировать</button></div>`;if(!$('#detail-dialog').open)$('#detail-dialog').showModal();}
document.addEventListener('click',e=>{
  const favorite=e.target.closest('[data-favorite]');if(favorite){const t=state.tracks.find(t=>t.id===favorite.dataset.favorite);t.favorite=!t.favorite;persist();render();return;}
  const edit=e.target.closest('[data-edit]');if(edit){$('#detail-dialog').close();openForm(edit.dataset.edit);return;}
  const open=e.target.closest('[data-open]');if(open){openDetail(open.dataset.open);return;}
  if(e.target.closest('[data-close-detail]'))$('#detail-dialog').close();
  const del=e.target.closest('[data-delete]');if(del&&confirm('Удалить трек из библиотеки?')){state.tracks=state.tracks.filter(t=>t.id!==del.dataset.delete);const saved=persist();render();$('#detail-dialog').close();if(saved)toast('Трек удалён');}
  const navigation=e.target.closest('[data-view]');if(navigation){view=navigation.dataset.view;collection='';render();}
  const editCollection=e.target.closest('[data-edit-collection]');if(editCollection){openCollectionForm(editCollection.dataset.editCollection);return;}
  const c=e.target.closest('[data-collection]');if(c){collection=c.dataset.collection;view='all';render();}
  const layoutButton=e.target.closest('[data-layout]');if(layoutButton){layout=layoutButton.dataset.layout;document.querySelectorAll('[data-layout]').forEach(b=>b.classList.toggle('active',b===layoutButton));render();}
});
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#search').focus();}const target=e.target.closest('[data-open]');if(target&&e.target===target&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openDetail(target.dataset.open);}});
$('#filter-artist').onchange = e => { filterArtistId=e.target.value; render(); };
$('#filter-tag-options').onchange = () => {
  filterTagIds=[...$('#filter-tag-options').querySelectorAll('input:checked')].map(input=>input.value);
  render();
};
$('#clear-tag-filters').onclick = () => { filterTagIds=[]; render(); };
$('#active-filters').onclick = e => {
  if (e.target.closest('[data-clear-artist]')) filterArtistId='';
  const tag=e.target.closest('[data-clear-tag]');
  if (tag) filterTagIds=filterTagIds.filter(id=>id!==tag.dataset.clearTag);
  if (e.target.closest('#reset-track-filters')) { filterArtistId=''; filterTagIds=[]; }
  render();
};
document.addEventListener('click', e => {
  if (!e.target.closest('#filter-tags')) $('#filter-tags').open=false;
});
$('#filter-tags').addEventListener('keydown', e => {
  if (e.key==='Escape') { e.preventDefault(); $('#filter-tags').open=false; $('#filter-tags summary').focus(); }
});
$('#page-size').onchange=e=>{
  const value=Number(e.target.value);
  pageSize=PAGE_SIZES.includes(value)?value:6;
  try { localStorage.setItem('beatbase.pageSize',String(pageSize)); } catch {}
  currentPage=1;render();
};
$('#track-pagination').onclick=e=>{
  const button=e.target.closest('button[data-page]');
  if(!button||button.disabled)return;
  currentPage=Number(button.dataset.page);render();
  $('.results-bar').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
};
$('#search').oninput=render;$('#sort').onchange=render;
$('#reset-search').onclick=()=>{$('#search').value='';render();$('#search').focus();};
function renderCollectionSelect(selected = $('#track-form').elements.collection.value) {
  $('#track-form').elements.collection.innerHTML='<option value="">Без коллекции</option>'+state.collections.map(name=>`<option>${escapeHTML(name)}</option>`).join('');
  $('#track-form').elements.collection.value=selected;
  updateCollectionEditButton();
}
function updateCollectionEditButton() {
  $('#edit-track-collection').hidden=!$('#track-form').elements.collection.value;
}
function openCollectionForm(name = null) {
  editingCollectionName=name;
  $('#collection-form').reset();$('#collection-error').textContent='';
  $('#collection-title').textContent=name===null?'Новая коллекция':'Редактировать коллекцию';
  $('#save-collection').textContent=name===null?'Создать коллекцию':'Сохранить изменения';
  $('#delete-collection').hidden=name===null;
  $('#collection-form').elements.name.value=name || '';
  $('#collection-dialog').showModal();
  $('#collection-form').elements.name.focus();
}
$('#new-collection').onclick=()=>openCollectionForm();
$('#close-collection').onclick=$('#cancel-collection').onclick=()=>$('#collection-dialog').close();
$('#track-form').elements.collection.onchange=updateCollectionEditButton;
$('#edit-track-collection').onclick=()=>openCollectionForm($('#track-form').elements.collection.value);
$('#delete-collection').onclick=()=>{
  const name=editingCollectionName;
  if(name===null)return;
  const count=state.tracks.filter(track=>track.collection===name).length;
  if(!confirm(`Удалить коллекцию «${name}»? Треки (${count}) останутся в общей базе без этой коллекции.`))return;
  try {
    const selected=$('#track-form').elements.collection.value;
    deleteCollection(state,name);
    if(collection===name) { collection='';view='all'; }
    const saved=persist();render();
    renderCollectionSelect(selected===name?'':selected);
    $('#collection-dialog').close();editingCollectionName=null;
    if(saved)toast('Коллекция удалена. Треки сохранены.');
  } catch(error) { $('#collection-error').textContent=error.message; }
};
$('#collection-form').onsubmit=e=>{
  e.preventDefault();
  try {
    const previous=editingCollectionName, selected=$('#track-form').elements.collection.value;
    const name=saveCollection(state,e.currentTarget.elements.name.value,previous);
    if(previous===null || collection===previous) collection=name;
    if(previous===null) view='all';
    const saved=persist();render();
    renderCollectionSelect(selected===previous?name:selected);
    $('#collection-dialog').close();
    if(saved)toast(previous===null?'Коллекция создана':'Коллекция переименована');
  } catch(error) { $('#collection-error').textContent=error.message; }
};
$('#export').onclick=()=>{const blob=new Blob([JSON.stringify({version:4,...state},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`beatbase-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('База экспортирована в JSON');};
$('#import').onclick=()=>$('#import-file').click();$('#import-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>5*1024*1024)throw Error('Максимальный размер файла — 5 МБ');const data=JSON.parse(await file.text());if(!Array.isArray(data.tracks))throw Error('Нужен JSON с массивом tracks');if(data.tracks.length>5000)throw Error('Максимум 5000 треков за один импорт');const merged=mergeLibrary(state,normalizeLibrary(data));state=merged.state;currentPage=1;const count=merged.count;const saved=persist();render();if(saved)toast(`Добавлено треков: ${count}. Дубликаты пропущены.`);}catch(error){toast('Импорт не выполнен: '+error.message);}finally{e.target.value='';}};
$('#help').onclick=()=>{ $('#detail-content').innerHTML='<div class="dialog-header"><h2>Твоя база знаний о битах</h2><button class="icon-button" data-close-detail aria-label="Закрыть">✕</button></div><div class="detail-notes">Добавляй ссылки на любимые треки, собирай коллекции и записывай свои наблюдения о продакшене.\n\nШесть вымышленных демотреков показывают, как можно оформить библиотеку. Их можно редактировать и удалять.\n\nДанные хранятся только в этом браузере. Экспортируй базу кнопкой рядом с профилем, чтобы сохранить резервную копию. JSON можно импортировать на другом устройстве.\n\n⌘ / Ctrl + K — перейти к поиску.</div>';$('#detail-dialog').showModal(); };
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',e=>{if(e.target===dialog){const rect=dialog.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close();}}));
let editingTagId = null;
function selectedTagIds() {
  return [...document.querySelectorAll('#tag-picker input:checked')].map(input => input.value);
}
function renderTagPicker(ids = selectedTagIds()) {
  $('#tag-picker').innerHTML = state.tags.length ? state.tags.map(tag => `<label class="tag-choice colored-tag" style="--tag-color:${tag.color}"><input type="checkbox" value="${escapeHTML(tag.id)}" ${ids.includes(tag.id) ? 'checked' : ''}><span>${escapeHTML(tag.name)}</span></label>`).join('') : '<p class="tags-description">Тегов пока нет. Создай первый в справочнике.</p>';
}
function renderColorPicker(selected = TAG_COLORS[0]) {
  const names = ['Оранжевый', 'Жёлтый', 'Зелёный', 'Бирюзовый', 'Синий', 'Фиолетовый', 'Розовый', 'Серый'];
  const colors = TAG_COLORS.includes(selected) ? TAG_COLORS : [...TAG_COLORS, selected];
  $('#tag-color-picker').innerHTML = colors.map((color, i) => `<label class="color-swatch" style="--tag-color:${color}"><input type="radio" name="color" value="${color}" ${color === selected ? 'checked' : ''} aria-label="${names[i] || 'Сохранённый цвет'}"><span aria-hidden="true"></span></label>`).join('');
}
function resetTagForm() {
  editingTagId = null;
  $('#tag-form').reset();
  renderColorPicker();
  $('#save-tag').textContent = 'Добавить тег';
  $('#cancel-tag-edit').hidden = true;
  $('#tag-error').textContent = '';
}
function renderTagManager() {
  $('#tag-list').innerHTML = state.tags.length ? [...state.tags].sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(tag => {
    const count = state.tracks.filter(t=>t.tagIds.includes(tag.id)).length;
    return `<div class="tag-row"><div><strong class="tag-name-color" style="--tag-color:${tag.color}">${escapeHTML(tag.name)}</strong><small>В треках: ${count}</small></div><div class="tag-actions"><button class="secondary" data-rename-tag="${escapeHTML(tag.id)}" aria-label="Редактировать тег ${escapeHTML(tag.name)}">Изменить</button><button class="danger" data-delete-tag="${escapeHTML(tag.id)}" aria-label="Удалить тег ${escapeHTML(tag.name)}">Удалить</button></div></div>`;
  }).join('') : '<p class="tags-description">Справочник пуст. Добавь первый тег выше.</p>';
}
function openTags() {
  resetTagForm(); renderTagManager(); $('#tags-dialog').showModal();
}
$('#manage-tags').onclick = $('#track-manage-tags').onclick = openTags;
$('#close-tags').onclick = () => $('#tags-dialog').close();
$('#cancel-tag-edit').onclick = resetTagForm;
$('#tag-form').onsubmit = e => {
  e.preventDefault();
  try {
    const name = $('#tag-name').value;
    const color = $('#tag-color-picker input:checked').value;
    if (editingTagId) renameTag(state, editingTagId, name, color);
    else createTag(state, name, color);
    const saved = persist();
    render(); renderTagManager();
    if ($('#track-dialog').open) renderTagPicker();
    resetTagForm(); $('#tag-name').focus();
    if (saved) toast('Тег сохранён');
  } catch (error) { $('#tag-error').textContent = error.message; }
};
$('#tag-list').onclick = e => {
  const edit = e.target.closest('[data-rename-tag]');
  if (edit) {
    const tag = state.tags.find(t=>t.id===edit.dataset.renameTag);
    editingTagId = tag.id; $('#tag-name').value = tag.name; renderColorPicker(tag.color);
    $('#save-tag').textContent = 'Сохранить'; $('#cancel-tag-edit').hidden = false;
    $('#tag-error').textContent = ''; $('#tag-name').focus(); return;
  }
  const remove = e.target.closest('[data-delete-tag]');
  if (remove) {
    const tag = state.tags.find(t=>t.id===remove.dataset.deleteTag);
    const count = state.tracks.filter(t=>t.tagIds.includes(tag.id)).length;
    if (!confirm(`Удалить тег «${tag.name}»? Он будет убран из треков (${count}). Сами треки сохранятся.`)) return;
    deleteTag(state, tag.id);
    const saved = persist(); render(); renderTagManager();
    if ($('#track-dialog').open) renderTagPicker();
    if (editingTagId === tag.id) resetTagForm();
    if (saved) toast('Тег удалён');
  }
};
let editingArtistId = null, editingReleaseId = null;
let artistTarget = null, releaseTarget = null;
const artistTypeLabel = artist => artist.type === 'group' ? 'Группа' : 'Артист';
function releaseLabel(release) {
  return [release.name, artistNames(release.artistIds), release.year].filter(Boolean).join(' · ');
}
function selectedArtistIds(picker) {
  return [...$('#'+picker).querySelectorAll('input:checked')].map(input=>input.value);
}
function artistPhoto(artist) {
  const initials = artist.name.trim().split(/\s+/).slice(0,2).map(part=>[...part][0]).join('').toLocaleUpperCase('ru') || '♪';
  return `<span class="artist-photo" aria-hidden="true"><span class="artist-initials">${escapeHTML(initials)}</span>${artist.photoUrl ? `<img class="artist-photo-image" src="${escapeHTML(artist.photoUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>`;
}
function updateArtistPhotoPreview() {
  const form=$('#artist-form');
  let photoUrl=form.elements.photoUrl.value.trim();
  try { if(!['http:','https:'].includes(new URL(photoUrl).protocol)) photoUrl=''; } catch { photoUrl=''; }
  $('#artist-photo-preview').innerHTML=artistPhoto({name:form.elements.name.value,photoUrl});
}
$('#artist-form').elements.photoUrl.onchange=updateArtistPhotoPreview;
$('#artist-form').elements.name.oninput=updateArtistPhotoPreview;
function renderArtistPicker(picker, selected = selectedArtistIds(picker)) {
  $('#'+picker).innerHTML = state.artists.length ? [...state.artists].sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(artist=>`<label class="artist-choice"><input type="checkbox" value="${escapeHTML(artist.id)}" ${selected.includes(artist.id)?'checked':''}>${artistPhoto(artist)}<span>${escapeHTML(artist.name)}<small>${artistTypeLabel(artist)}</small></span></label>`).join('') : '<p class="tags-description">Исполнителей пока нет. Добавь артиста или группу.</p>';
}
function refreshEntitySelectors(artistIds = selectedArtistIds('track-artists'), releaseId = $('#track-form').elements.releaseId.value) {
  const trackForm = $('#track-form');
  renderArtistPicker('track-artists',artistIds);
  renderArtistPicker('release-artists');
  trackForm.elements.releaseId.innerHTML = '<option value="">Без релиза</option>' + [...state.releases].sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(r=>`<option value="${escapeHTML(r.id)}">${escapeHTML(releaseLabel(r))}</option>`).join('');
  trackForm.elements.releaseId.value = releaseId;
  updateTrackReleaseHint();
}
function updateTrackReleaseHint() {
  const release = state.releases.find(r=>r.id===$('#track-form').elements.releaseId.value);
  $('#track-release-hint').textContent = release ? `Релиз: ${releaseLabel(release)}. ${release.coverUrl ? 'Есть обложка релиза.' : 'Обложка не указана.'}` : 'Год и обложка берутся из выбранного релиза.';
}
$('#track-form').elements.releaseId.onchange = updateTrackReleaseHint;
function resetArtistForm() {
  editingArtistId = null; $('#artist-form').reset(); updateArtistPhotoPreview(); $('#artist-error').textContent = '';
  $('#save-artist').textContent = 'Добавить исполнителя'; $('#cancel-artist-edit').hidden = true;
}
function resetReleaseForm() {
  editingReleaseId = null; $('#release-form').reset(); renderArtistPicker('release-artists',[]); $('#release-error').textContent = '';
  $('#save-release').textContent = 'Добавить релиз'; $('#cancel-release-edit').hidden = true;
}
function renderArtistManager() {
  $('#artist-list').innerHTML = state.artists.length ? [...state.artists].sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(a=>`<div class="tag-row"><div class="artist-row-info">${artistPhoto(a)}<div><strong>${escapeHTML(a.name)}</strong><small>${artistTypeLabel(a)} · Треков: ${state.tracks.filter(t=>trackArtistIds(state,t).includes(a.id)).length} · Релизов: ${state.releases.filter(r=>r.artistIds.includes(a.id)).length}</small></div></div><div class="tag-actions"><button class="secondary" data-edit-artist="${escapeHTML(a.id)}" aria-label="Редактировать исполнителя ${escapeHTML(a.name)}">Изменить</button><button class="danger" data-delete-artist="${escapeHTML(a.id)}" aria-label="Удалить исполнителя ${escapeHTML(a.name)}">Удалить</button></div></div>`).join('') : '<p class="tags-description">Исполнителей пока нет. Добавь артиста или группу выше.</p>';
}
function renderReleaseManager() {
  $('#release-list').innerHTML = state.releases.length ? [...state.releases].sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(r=>`<div class="tag-row"><div><strong>${escapeHTML(r.name)}</strong><small>${escapeHTML(artistNames(r.artistIds) || 'Исполнители не указаны / сборник')}${r.year ? ` · ${r.year}` : ''} · Треков: ${state.tracks.filter(t=>t.releaseId===r.id).length}</small></div><div class="tag-actions"><button class="secondary" data-edit-release="${escapeHTML(r.id)}" aria-label="Редактировать релиз ${escapeHTML(r.name)}">Изменить</button><button class="danger" data-delete-release="${escapeHTML(r.id)}" aria-label="Удалить релиз ${escapeHTML(r.name)}">Удалить</button></div></div>`).join('') : '<p class="tags-description">Релизов пока нет. Добавь альбом, EP или сингл выше.</p>';
}
function openArtists(target = null) {
  artistTarget = target; resetArtistForm(); renderArtistManager(); $('#artists-dialog').showModal();
}
function openReleases(target = null) {
  releaseTarget = target; resetReleaseForm(); refreshEntitySelectors();
  if (target === 'track') renderArtistPicker('release-artists',selectedArtistIds('track-artists'));
  renderReleaseManager(); $('#releases-dialog').showModal();
}
$('#manage-artists').onclick = () => openArtists();
$('#track-manage-artists').onclick = () => openArtists('track');
$('#release-manage-artists').onclick = () => openArtists('release');
$('#manage-releases').onclick = () => openReleases();
$('#track-manage-releases').onclick = () => openReleases('track');
$('#close-artists').onclick = () => $('#artists-dialog').close();
$('#close-releases').onclick = () => $('#releases-dialog').close();
$('#cancel-artist-edit').onclick = resetArtistForm;
$('#cancel-release-edit').onclick = resetReleaseForm;
function refreshCatalogs() {
  render(); refreshEntitySelectors(); renderArtistManager(); renderReleaseManager();
}
$('#artist-form').onsubmit = e => {
  e.preventDefault();
  try {
    const form = e.currentTarget, isNew = !editingArtistId;
    const artist = saveArtist(state, {name:form.elements.name.value, type:form.elements.type.value,photoUrl:form.elements.photoUrl.value}, editingArtistId);
    const saved = persist(); refreshCatalogs();
    if (isNew && artistTarget === 'track') renderArtistPicker('track-artists',[...selectedArtistIds('track-artists'),artist.id]);
    if (isNew && artistTarget === 'release') renderArtistPicker('release-artists',[...selectedArtistIds('release-artists'),artist.id]);
    resetArtistForm();
    if (saved) toast('Исполнитель сохранён');
  } catch (error) { $('#artist-error').textContent = error.message; }
};
$('#release-form').onsubmit = e => {
  e.preventDefault();
  try {
    const form = e.currentTarget, isNew = !editingReleaseId;
    const release = saveRelease(state, {name:form.elements.name.value, artistIds:selectedArtistIds('release-artists'), year:form.elements.year.value, coverUrl:form.elements.coverUrl.value}, editingReleaseId);
    const saved = persist(); refreshCatalogs();
    if (isNew && releaseTarget === 'track') {
      $('#track-form').elements.releaseId.value = release.id;
      updateTrackReleaseHint();
    }
    resetReleaseForm();
    if (saved) toast('Релиз сохранён');
  } catch (error) { $('#release-error').textContent = error.message; }
};
$('#artist-list').onclick = e => {
  const edit = e.target.closest('[data-edit-artist]');
  if (edit) {
    const artist = state.artists.find(a=>a.id===edit.dataset.editArtist);
    editingArtistId = artist.id;
    $('#artist-form').elements.name.value = artist.name; $('#artist-form').elements.type.value = artist.type;
    $('#artist-form').elements.photoUrl.value = artist.photoUrl || ''; updateArtistPhotoPreview();
    $('#save-artist').textContent = 'Сохранить исполнителя'; $('#cancel-artist-edit').hidden = false;
    $('#artist-error').textContent = ''; $('#artist-form').elements.name.focus(); return;
  }
  const remove = e.target.closest('[data-delete-artist]');
  if (remove) {
    const artist = state.artists.find(a=>a.id===remove.dataset.deleteArtist);
    if (!confirm(`Удалить исполнителя «${artist.name}»? Его привязки будут убраны из треков и релизов. Треки и релизы сохранятся.`)) return;
    deleteArtist(state,artist.id); const saved = persist(); refreshCatalogs();
    if (editingArtistId === artist.id) resetArtistForm();
    if (saved) toast('Исполнитель удалён');
  }
};
$('#release-list').onclick = e => {
  const edit = e.target.closest('[data-edit-release]');
  if (edit) {
    const release = state.releases.find(r=>r.id===edit.dataset.editRelease);
    editingReleaseId = release.id; refreshEntitySelectors();
    for (const key of ['name','year','coverUrl']) $('#release-form').elements[key].value = release[key] ?? '';
    renderArtistPicker('release-artists',release.artistIds);
    $('#save-release').textContent = 'Сохранить релиз'; $('#cancel-release-edit').hidden = false;
    $('#release-error').textContent = ''; $('#release-form').elements.name.focus(); return;
  }
  const remove = e.target.closest('[data-delete-release]');
  if (remove) {
    const release = state.releases.find(r=>r.id===remove.dataset.deleteRelease);
    if (!confirm(`Удалить релиз «${release.name}»? Его привязки будут убраны из треков. Сами треки сохранятся.`)) return;
    deleteRelease(state,release.id); const saved = persist(); refreshCatalogs();
    if (editingReleaseId === release.id) resetReleaseForm();
    if (saved) toast('Релиз удалён');
  }
};
render();if(needsMigration)persist();if(storageNotice)toast('Не удалось прочитать сохранённую базу. Показаны демотреки.');
