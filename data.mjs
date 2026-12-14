export const tagNameKey = name => name.trim().toLocaleLowerCase('ru');
export const TAG_COLORS = ['#e98b5a', '#d2ad45', '#78aa55', '#39a68c', '#539fd2', '#8e81d5', '#d475a8', '#92959e'];
export const PAGE_SIZES = [6, 9, 12, 15, 18, 21, 24];

export function paginate(items, requestedPage = 1, requestedSize = 6) {
  const pageSize = PAGE_SIZES.includes(Number(requestedSize)) ? Number(requestedSize) : 6;
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(pageCount, Math.max(1, Math.floor(Number(requestedPage)) || 1));
  const offset = (page - 1) * pageSize;
  return { items: items.slice(offset, offset + pageSize), page, pageSize, pageCount,
    total: items.length, start: items.length ? offset + 1 : 0, end: Math.min(offset + pageSize, items.length) };
}
export function tagColor(color, name = '') {
  if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
  const hash = [...tagNameKey(name)].reduce((sum, char) => (sum * 31 + char.codePointAt(0)) >>> 0, 0);
  return TAG_COLORS[hash % TAG_COLORS.length];
}

function optionalId(value) { return typeof value === 'string' && value ? value : null; }
function artistIdsOf(entity) {
  if (entity.artistIds !== undefined && !Array.isArray(entity.artistIds)) throw Error('Некорректный список исполнителей');
  const ids = entity.artistIds ?? [entity.artistId];
  return [...new Set(ids.filter(id => typeof id === 'string' && id))];
}
function entityName(name, max = 160) {
  name = String(name || '').trim();
  if (!name || name.length > max) throw Error(`Название должно содержать от 1 до ${max} символов`);
  return name;
}
function webUrl(value, label) {
  const url = String(value || '').trim();
  if (url) {
    try { if (!['https:', 'http:'].includes(new URL(url).protocol)) throw Error(); }
    catch { throw Error(`Некорректная ссылка на ${label}`); }
  }
  return url;
}
function releaseYear(value) {
  const year = value === undefined || value === null || String(value).trim() === '' ? null : Number(value);
  if (year !== null && (!Number.isInteger(year) || year < 1 || year > 9999)) throw Error('Год должен быть целым числом от 1 до 9999');
  return year;
}
export function normalizeTrack(t, library) {
  if (!t || typeof t.title !== 'string' || !t.title.trim()) throw Error('У трека должно быть название');
  const track = {
    id: typeof t.id === 'string' && t.id ? t.id : crypto.randomUUID(),
    title: t.title.trim().slice(0, 120), artistIds: artistIdsOf(t), releaseId: optionalId(t.releaseId),
    url: webUrl(t.url, 'трек'),
    tagIds: [...new Set(Array.isArray(t.tagIds) ? t.tagIds.filter(id => typeof id === 'string') : [])],
    notes: String(t.notes || '').slice(0, 10000), collection: String(t.collection || '').slice(0, 50),
    favorite: !!t.favorite, demo: !!t.demo, art: Math.min(6, Math.max(1, Number(t.art) || 1)),
    createdAt: Number(t.createdAt) || Date.now()
  };
  if (library) {
    if (track.artistIds.some(id => !library.artists.some(a => a.id === id))) throw Error('Артист не найден');
    if (track.releaseId && !library.releases.some(r => r.id === track.releaseId)) throw Error('Релиз не найден');
    if (track.tagIds.some(id => !library.tags.some(tag => tag.id === id))) throw Error('Тег не найден');
  }
  return track;
}

export function trackCoverUrl(state, track) {
  return state.releases.find(release => release.id === track.releaseId)?.coverUrl || '';
}

export function trackArtistIds(state, track) {
  return track.artistIds.length ? track.artistIds : state.releases.find(release => release.id === track.releaseId)?.artistIds || [];
}

export function filterTracks(state, {query = '', artistId = '', tagIds = [], favorites = false, collection = ''} = {}) {
  const q = query.trim().toLocaleLowerCase('ru');
  const artists = new Map(state.artists.map(artist => [artist.id, artist.name]));
  const releases = new Map(state.releases.map(release => [release.id, release]));
  const tags = new Map(state.tags.map(tag => [tag.id, tag.name]));
  return state.tracks.filter(track => {
    const release = releases.get(track.releaseId);
    const effectiveArtistIds = track.artistIds.length ? track.artistIds : release?.artistIds || [];
    return (!favorites || track.favorite)
      && (!collection || track.collection === collection)
      && (!artistId || effectiveArtistIds.includes(artistId))
      && tagIds.every(id => track.tagIds.includes(id))
      && (!q || [track.title, ...effectiveArtistIds.map(id => artists.get(id)), release?.name, release?.year, ...track.tagIds.map(id => tags.get(id))].join(' ').toLocaleLowerCase('ru').includes(q));
  });
}

export function saveArtist(state, input, id = null) {
  const name = entityName(input.name, 100);
  if (!['artist', 'group'].includes(input.type)) throw Error('Выбери тип: артист или группа');
  if (id && !state.artists.some(a => a.id === id)) throw Error('Артист не найден');
  if (state.artists.some(a => a.id !== id && tagNameKey(a.name) === tagNameKey(name))) throw Error('Артист или группа с таким названием уже есть');
  const previous = state.artists.find(a => a.id === id);
  const artist = { id: id || crypto.randomUUID(), name, type: input.type,
    photoUrl: webUrl(input.photoUrl ?? previous?.photoUrl, 'фото исполнителя') };
  if (id) state.artists[state.artists.findIndex(a => a.id === id)] = artist;
  else state.artists.push(artist);
  return artist;
}
export function deleteArtist(state, id) {
  state.artists = state.artists.filter(a => a.id !== id);
  state.tracks.forEach(t => { t.artistIds = t.artistIds.filter(artistId => artistId !== id); });
  state.releases.forEach(r => { r.artistIds = r.artistIds.filter(artistId => artistId !== id); });
}
function releaseIdentity(release) {
  return JSON.stringify([tagNameKey(release.name), [...release.artistIds].sort(), release.year]);
}
export function saveRelease(state, input, id = null) {
  const release = { id: id || crypto.randomUUID(), name: entityName(input.name), artistIds: artistIdsOf(input), year: releaseYear(input.year), coverUrl: webUrl(input.coverUrl, 'обложку') };
  if (id && !state.releases.some(r => r.id === id)) throw Error('Релиз не найден');
  if (release.artistIds.some(id => !state.artists.some(a => a.id === id))) throw Error('Артист релиза не найден');
  if (state.releases.some(r => r.id !== id && releaseIdentity(r) === releaseIdentity(release))) throw Error('Такой релиз уже есть у выбранных исполнителей');
  if (id) state.releases[state.releases.findIndex(r => r.id === id)] = release;
  else state.releases.push(release);
  return release;
}
export function deleteRelease(state, id) {
  state.releases = state.releases.filter(r => r.id !== id);
  state.tracks.forEach(t => { if (t.releaseId === id) t.releaseId = null; });
}

export function saveCollection(state, name, previousName = null) {
  name = entityName(name, 50);
  if (previousName !== null && !state.collections.includes(previousName)) throw Error('Коллекция не найдена');
  if (state.collections.some(existing => existing !== previousName && tagNameKey(existing) === tagNameKey(name))) throw Error('Коллекция с таким названием уже есть');
  if (previousName === null) state.collections.push(name);
  else {
    state.collections[state.collections.indexOf(previousName)] = name;
    state.tracks.forEach(track => { if (track.collection === previousName) track.collection = name; });
  }
  return name;
}

export function deleteCollection(state, name) {
  if (!state.collections.includes(name)) throw Error('Коллекция не найдена');
  state.collections = state.collections.filter(collection => collection !== name);
  state.tracks.forEach(track => { if (track.collection === name) track.collection = ''; });
}

export function createTag(state, name, color) {
  name = String(name).trim();
  if (!name || name.length > 50) throw Error('Название тега должно содержать от 1 до 50 символов');
  if (state.tags.some(t => tagNameKey(t.name) === tagNameKey(name))) throw Error('Тег с таким названием уже есть');
  const tag = { id: crypto.randomUUID(), name, color: tagColor(color, name) };
  state.tags.push(tag);
  return tag;
}

export function renameTag(state, id, name, color) {
  name = String(name).trim();
  if (!name || name.length > 50) throw Error('Название тега должно содержать от 1 до 50 символов');
  const tag = state.tags.find(t => t.id === id);
  if (!tag) throw Error('Тег не найден');
  if (state.tags.some(t => t.id !== id && tagNameKey(t.name) === tagNameKey(name))) throw Error('Тег с таким названием уже есть');
  tag.name = name;
  tag.color = tagColor(color ?? tag.color, name);
}

export function deleteTag(state, id) {
  state.tags = state.tags.filter(t => t.id !== id);
  state.tracks.forEach(t => { t.tagIds = t.tagIds.filter(tagId => tagId !== id); });
}

// Old exports contain tag names in tracks; new exports reference the tag catalog by ID.
export function normalizeLibrary(data) {
  if (!data || !Array.isArray(data.tracks)) throw Error('Нужен JSON с массивом tracks');
  const library = { tracks: [], tags: [], artists: [], releases: [], collections: [...new Set((Array.isArray(data.collections) ? data.collections : []).filter(c => typeof c === 'string' && c.trim()).map(c => c.slice(0, 50)))] };
  if (data.tags !== undefined && !Array.isArray(data.tags)) throw Error('Некорректный справочник тегов');
  const idMap = new Map();
  for (const tag of data.tags || []) {
    if (!tag || typeof tag.id !== 'string' || !tag.id || typeof tag.name !== 'string' || !tag.name.trim() || tag.name.trim().length > 50 || idMap.has(tag.id)) throw Error('Некорректный справочник тегов');
    const existing = library.tags.find(t => tagNameKey(t.name) === tagNameKey(tag.name));
    const canonical = existing || { id: tag.id, name: tag.name.trim(), color: tagColor(tag.color, tag.name) };
    if (!existing) library.tags.push(canonical);
    idMap.set(tag.id, canonical.id);
  }
  const artistMap = new Map(), releaseMap = new Map();
  for (const key of ['artists', 'releases']) if (data[key] !== undefined && !Array.isArray(data[key])) throw Error('Некорректный справочник исполнителей или релизов');
  for (const raw of data.artists || []) {
    if (!raw || typeof raw.id !== 'string' || !raw.id || artistMap.has(raw.id)) throw Error('Некорректный ID исполнителя');
    const name = entityName(raw.name, 100);
    if (!['artist', 'group'].includes(raw.type)) throw Error('Некорректный тип исполнителя');
    let artist = library.artists.find(a => tagNameKey(a.name) === tagNameKey(name));
    const photoUrl = webUrl(raw.photoUrl, 'фото исполнителя');
    if (!artist) { artist = saveArtist(library, {name, type:raw.type, photoUrl}); artist.id = raw.id; }
    else if (!artist.photoUrl && photoUrl) artist.photoUrl = photoUrl;
    artistMap.set(raw.id, artist.id);
  }
  for (const raw of data.releases || []) {
    if (!raw || typeof raw.id !== 'string' || !raw.id || releaseMap.has(raw.id)) throw Error('Некорректный ID релиза');
    const artistIds = artistIdsOf(raw);
    if (artistIds.some(id => !artistMap.has(id))) throw Error('Релиз ссылается на отсутствующего исполнителя');
    const input = {name:entityName(raw.name), artistIds:[...new Set(artistIds.map(id=>artistMap.get(id)))], year:releaseYear(raw.year), coverUrl:webUrl(raw.coverUrl, 'обложку')};
    let release = library.releases.find(r => releaseIdentity(r) === releaseIdentity(input));
    if (!release) { release = saveRelease(library, input); release.id = raw.id; }
    releaseMap.set(raw.id, release.id);
  }
  library.tracks = data.tracks.map(raw => {
    const track = normalizeTrack(raw);
    if (track.artistIds.length) {
      if (track.artistIds.some(id => !artistMap.has(id))) throw Error('Трек ссылается на отсутствующего исполнителя');
      track.artistIds = [...new Set(track.artistIds.map(id=>artistMap.get(id)))];
    } else if (typeof raw.artist === 'string' && raw.artist.trim()) {
      const name = raw.artist.trim().slice(0,100);
      track.artistIds = [(library.artists.find(a => tagNameKey(a.name) === tagNameKey(name)) || saveArtist(library, {name,type:'artist'})).id];
    }
    if (track.releaseId) {
      if (!releaseMap.has(track.releaseId)) throw Error('Трек ссылается на отсутствующий релиз');
      track.releaseId = releaseMap.get(track.releaseId);
    } else if ((typeof raw.release === 'string' && raw.release.trim()) || raw.year) {
      const input = {name: String(raw.release || '').trim().slice(0,160) || track.title, artistIds: track.artistIds, year:releaseYear(raw.year),coverUrl:webUrl(raw.coverUrl, 'обложку')};
      const existing = library.releases.find(r=>releaseIdentity(r)===releaseIdentity(input));
      const release = existing || saveRelease(library,input);
      if (!release.coverUrl && input.coverUrl) release.coverUrl = input.coverUrl;
      track.releaseId = release.id;
    }
    track.tagIds = track.tagIds.map(id => {
      if (!idMap.has(id)) throw Error('Трек ссылается на отсутствующий тег');
      return idMap.get(id);
    });
    for (const name of Array.isArray(raw.tags) ? raw.tags : []) {
      if (typeof name !== 'string' || !name.trim()) continue;
      const clean = name.trim().slice(0, 50);
      const tag = library.tags.find(t => tagNameKey(t.name) === tagNameKey(clean)) || createTag(library, clean);
      track.tagIds.push(tag.id);
    }
    track.tagIds = [...new Set(track.tagIds)];
    return track;
  });
  return library;
}

export function mergeLibrary(current, incoming) {
  const result = normalizeLibrary(current);
  const artistMap = new Map(), releaseMap = new Map();
  for (const artist of incoming.artists || []) {
    const existing = result.artists.find(a=>tagNameKey(a.name)===tagNameKey(artist.name));
    const canonical = existing || saveArtist(result,artist);
    if (!canonical.photoUrl && artist.photoUrl) canonical.photoUrl = artist.photoUrl;
    artistMap.set(artist.id,canonical.id);
  }
  for (const release of incoming.releases || []) {
    const input = {...release,artistIds:release.artistIds.map(id=>artistMap.get(id))};
    const existing = result.releases.find(r=>releaseIdentity(r)===releaseIdentity(input));
    const canonical = existing || saveRelease(result,input);
    releaseMap.set(release.id,canonical.id);
  }
  const tagMap = new Map();
  for (const tag of incoming.tags) {
    const canonical = result.tags.find(t => tagNameKey(t.name) === tagNameKey(tag.name)) || createTag(result, tag.name, tag.color);
    tagMap.set(tag.id, canonical.id);
  }
  const ids = new Set(result.tracks.map(t => t.id));
  let count = 0;
  for (const track of incoming.tracks) {
    if (ids.has(track.id)) continue;
    result.tracks.push({ ...track, artistIds: track.artistIds.map(id=>artistMap.get(id)), releaseId: track.releaseId ? releaseMap.get(track.releaseId) : null, tagIds: track.tagIds.map(id => tagMap.get(id)) });
    ids.add(track.id);
    count++;
  }
  result.collections = [...new Set([...result.collections, ...incoming.collections, ...incoming.tracks.map(t => t.collection).filter(Boolean)])];
  return { state: result, count };
}
