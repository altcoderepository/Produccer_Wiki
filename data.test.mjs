import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_SIZES, paginate, normalizeTrack, normalizeLibrary, createTag, renameTag, deleteTag, mergeLibrary, saveArtist, deleteArtist, saveRelease, deleteRelease, saveCollection, deleteCollection, trackCoverUrl, filterTracks, trackArtistIds } from './data.mjs';

test('legacy tag names migrate to shared entities and survive export/reload', () => {
  const state = normalizeLibrary({ tracks: [
    { id: 'a', title: 'A', artist: 'Artist', tags: ['808', '  Атмосфера '] },
    { id: 'b', title: 'B', artist: 'Artist', tags: ['808', 'атмосфера'] }
  ] });
  assert.equal(state.tags.length, 2);
  assert.deepEqual(state.tracks[0].tagIds, state.tracks[1].tagIds);
  assert.equal('tags' in state.tracks[0], false);
  assert.deepEqual(normalizeLibrary(JSON.parse(JSON.stringify(state))), state);
  const id = state.tags[0].id;
  renameTag(state, id, 'Саб-бас');
  assert.equal(state.tags[0].name, 'Саб-бас');
  assert.ok(state.tracks.every(t => t.tagIds.includes(id)));
  assert.throws(() => createTag(state, ' САБ-БАС '), /уже есть/);
  assert.throws(() => renameTag(state, id, '   '), /от 1 до 50/);
  deleteTag(state, id);
  assert.equal(state.tracks.length, 2);
  assert.ok(state.tracks.every(t => !t.tagIds.includes(id)));
});

test('import merges names, remaps colliding IDs and preserves unused tags', () => {
  const current = normalizeLibrary({tags:[{id:'one',name:'808'}],tracks:[{id:'a',title:'A',artist:'Artist',tagIds:['one']}]});
  const incoming = normalizeLibrary({tags:[{id:'one',name:'Вокал'},{id:'two',name:'808'},{id:'three',name:'Неиспользованный'}],tracks:[{id:'b',title:'B',artist:'Artist',tagIds:['one','two']}]});
  const merged = mergeLibrary(current,incoming);
  assert.equal(merged.count,1);
  assert.equal(merged.state.tags.length,3);
  assert.deepEqual(merged.state.tracks[1].tagIds.map(id=>merged.state.tags.find(t=>t.id===id).name),['Вокал','808']);
  assert.equal(mergeLibrary(merged.state,incoming).count,0);
  assert.equal(current.tags.length,1);
  assert.throws(()=>normalizeLibrary({tracks:[{title:'A',artist:'B',tagIds:['missing']}]}), /отсутствующий/);
});

test('tag colors migrate, update and survive reload and import', () => {
  const state = normalizeLibrary({tags:[{id:'old',name:'Бас'}],tracks:[]});
  assert.match(state.tags[0].color, /^#[0-9a-f]{6}$/);
  const tag = createTag(state, 'Вокал', '#539FD2');
  assert.equal(tag.color, '#539fd2');
  renameTag(state, tag.id, 'Вокальные чопы', '#d475a8');
  assert.equal(tag.color, '#d475a8');
  renameTag(state, tag.id, 'Чопы');
  assert.equal(tag.color, '#d475a8');
  const restored = normalizeLibrary(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(restored.tags, state.tags);
  const merged = mergeLibrary({tracks:[],tags:[],collections:[]}, restored);
  assert.equal(merged.state.tags.find(t=>t.name==='Чопы').color, '#d475a8');
  const unsafe = normalizeLibrary({tags:[{id:'bad',name:'Тест',color:'red;display:none'}],tracks:[]});
  assert.match(unsafe.tags[0].color, /^#[0-9a-f]{6}$/);
});

test('legacy performers and releases migrate without losing metadata', () => {
  const state = normalizeLibrary({tracks:[
    {id:'one',title:'Track',artist:' Artist ',release:' Album ',year:2026,coverUrl:'https://example.com/cover.jpg'},
    {id:'two',title:'Second',artist:'ARTIST',release:'Album',year:'2026'},
    {id:'three',title:'Single',artist:'Other',year:2025}
  ]});
  assert.equal(state.artists.length,2);
  assert.equal(state.releases.length,2);
  assert.deepEqual(state.tracks[0].artistIds,state.tracks[1].artistIds);
  assert.equal(state.tracks[0].releaseId,state.tracks[1].releaseId);
  assert.equal(state.releases[0].name,'Album');
  assert.equal(state.releases[0].year,2026);
  assert.equal(state.releases[0].coverUrl,'https://example.com/cover.jpg');
  assert.equal(state.releases[1].name,'Single');
  assert.equal('artist' in state.tracks[0],false);
  assert.equal('release' in state.tracks[0],false);
  assert.equal('year' in state.tracks[0],false);
  assert.deepEqual(normalizeLibrary(JSON.parse(JSON.stringify(state))),state);
});

test('artist/group and release editing keeps relations; deletions preserve tracks', () => {
  const state=normalizeLibrary({tracks:[]});
  const artist=saveArtist(state,{name:'Band',type:'group'});
  const release=saveRelease(state,{name:'EP',artistId:artist.id,year:2026,coverUrl:'https://example.com/a.jpg'});
  state.tracks.push(normalizeTrack({title:'Track',artistId:artist.id,releaseId:release.id},state));
  saveArtist(state,{name:'New Band',type:'group'},artist.id);
  saveRelease(state,{name:'New EP',artistId:artist.id,year:2027,coverUrl:'https://example.com/b.jpg'},release.id);
  assert.equal(state.artists[0].name,'New Band');
  assert.equal(state.releases[0].name,'New EP');
  assert.deepEqual(state.tracks[0].artistIds,[artist.id]);
  assert.equal(state.tracks[0].releaseId,release.id);
  deleteArtist(state,artist.id);
  assert.deepEqual(state.tracks[0].artistIds,[]);
  assert.deepEqual(state.releases[0].artistIds,[]);
  assert.equal(state.tracks.length,1);
  deleteRelease(state,release.id);
  assert.equal(state.tracks.length,1);
  assert.equal(state.tracks[0].releaseId,null);
  assert.deepEqual(normalizeLibrary(JSON.parse(JSON.stringify(state))),state);
});

test('catalog validation rejects duplicates, invalid years and dangling relations', () => {
  const state=normalizeLibrary({tracks:[]});
  const artist=saveArtist(state,{name:'Artist',type:'artist'});
  assert.throws(()=>saveArtist(state,{name:' ARTIST ',type:'group'}), /уже есть/);
  assert.throws(()=>saveArtist(state,{name:'Artist2',type:'invalid'}), /тип/);
  saveRelease(state,{name:'Album',artistId:artist.id,year:2026});
  assert.throws(()=>saveRelease(state,{name:' ALBUM ',artistId:artist.id,year:2026}), /уже есть/);
  for (const year of ['abc',2026.5,0,-1,10000]) assert.throws(()=>saveRelease(state,{name:'Other',year}), /Год/);
  for (const coverUrl of ['not-a-url','javascript:alert(1)','data:image/svg+xml,test']) assert.throws(()=>saveRelease(state,{name:'Other',coverUrl}), /обложку/);
  assert.throws(()=>normalizeTrack({title:'Track',artistId:'missing'},state), /не найден/);
  assert.throws(()=>normalizeLibrary({tracks:[{title:'Track',releaseId:'missing'}]}), /отсутствующий релиз/);
  assert.throws(()=>normalizeLibrary({tracks:[],releases:[{id:'one',name:'Album',artistId:'missing'}]}), /отсутствующего исполнителя/);
  assert.equal(state.releases.length,1);
});

test('import remaps colliding performer/release IDs and keeps shared references', () => {
  const current=normalizeLibrary({artists:[{id:'a',name:'First',type:'artist'}],releases:[{id:'r',name:'First Album',artistId:'a',year:2025}],tracks:[{id:'one',title:'First Track',artistId:'a',releaseId:'r'}]});
  const incoming=normalizeLibrary({artists:[{id:'a',name:'Band',type:'group'}],releases:[{id:'r',name:'EP',artistId:'a',year:2026,coverUrl:'https://example.com/ep.jpg'}],tracks:[{id:'two',title:'New Track',artistId:'a',releaseId:'r'}]});
  const merged=mergeLibrary(current,incoming);
  assert.equal(merged.count,1);
  assert.equal(merged.state.artists.length,2);
  assert.equal(merged.state.releases.length,2);
  const imported=merged.state.tracks.find(t=>t.id==='two');
  const artist=merged.state.artists.find(a=>a.id===imported.artistIds[0]);
  const release=merged.state.releases.find(r=>r.id===imported.releaseId);
  assert.equal(artist.name,'Band');
  assert.equal(artist.type,'group');
  assert.deepEqual(release.artistIds,[artist.id]);
  assert.equal(release.coverUrl,'https://example.com/ep.jpg');
  assert.deepEqual(normalizeLibrary(JSON.parse(JSON.stringify(merged.state))),merged.state);
  const repeated=mergeLibrary(merged.state,incoming);
  assert.equal(repeated.count,0);
  assert.equal(repeated.state.artists.length,2);
  assert.equal(repeated.state.releases.length,2);
  assert.equal(current.artists.length,1);
});

test('track artwork comes exclusively from its current release', () => {
  const state=normalizeLibrary({artists:[],releases:[
    {id:'a',name:'First',coverUrl:'https://example.com/first.jpg'},
    {id:'b',name:'Second',coverUrl:'https://example.com/second.jpg'}
  ],tracks:[{id:'one',title:'Track',releaseId:'a',coverUrl:'https://example.com/old-override.jpg'}]});
  const track=state.tracks[0];
  assert.equal('coverUrl' in track,false);
  assert.equal(trackCoverUrl(state,track),'https://example.com/first.jpg');
  saveRelease(state,{...state.releases[0],coverUrl:'https://example.com/new.jpg'},'a');
  assert.equal(trackCoverUrl(state,track),'https://example.com/new.jpg');
  track.releaseId='b';
  assert.equal(trackCoverUrl(state,track),'https://example.com/second.jpg');
  deleteRelease(state,'b');
  assert.equal(trackCoverUrl(state,track),'');
  assert.equal(trackCoverUrl(state,{coverUrl:'https://example.com/ignored.jpg'}),'');
});

test('artist and all-selected-tag filters combine with search, favorites and collections', () => {
  const state=normalizeLibrary({
    artists:[{id:'a',name:'Artist',type:'artist'},{id:'g',name:'Band',type:'group'}],
    releases:[{id:'r',name:'Night EP',artistId:'g',year:2026}],
    tags:[{id:'bass',name:'Бас'},{id:'swing',name:'Свинг'}],
    tracks:[
      {id:'one',title:'Night Groove',artistId:'a',tagIds:['bass','swing'],favorite:true,collection:'Ideas'},
      {id:'two',title:'Day Groove',artistId:'a',tagIds:['bass']},
      {id:'three',title:'Night Beat',releaseId:'r',tagIds:['bass','swing'],favorite:true,collection:'Ideas'}
    ]
  });
  const ids = filters => filterTracks(state,filters).map(t=>t.id);
  assert.deepEqual(ids({}),['one','two','three']);
  assert.deepEqual(ids({artistId:'a'}),['one','two']);
  assert.deepEqual(ids({artistId:'g'}),['three']);
  assert.deepEqual(ids({tagIds:['bass','swing']}),['one','three']);
  assert.deepEqual(ids({artistId:'a',tagIds:['bass','swing'],query:' NIGHT ',favorites:true,collection:'Ideas'}),['one']);
  assert.deepEqual(ids({artistId:'g',query:'2026',tagIds:['swing']}),['three']);
  assert.deepEqual(ids({query:'Night EP',artistId:'g'}),['three']);
  assert.deepEqual(ids({query:'day',tagIds:['swing']}),[]);
  assert.deepEqual(ids({artistId:'missing'}),[]);
  renameTag(state,'bass','Саб');
  assert.deepEqual(ids({query:'саб',tagIds:['bass']}),['one','two','three']);
  assert.equal(state.tracks.length,3);
});

test('multiple performers survive reload and import, match filters and delete independently', () => {
  const state=normalizeLibrary({
    artists:[{id:'a',name:'Artist',type:'artist'},{id:'b',name:'Band',type:'group'}],
    releases:[{id:'r',name:'Collab',artistIds:['a','b','a'],year:2026}],
    tracks:[{id:'one',title:'Collab Track',artistIds:['a','b','a'],releaseId:'r'},
      {id:'two',title:'Inherited',releaseId:'r'}]
  });
  assert.deepEqual(state.tracks[0].artistIds,['a','b']);
  assert.deepEqual(state.releases[0].artistIds,['a','b']);
  assert.deepEqual(trackArtistIds(state,state.tracks[1]),['a','b']);
  assert.equal('artistId' in state.tracks[0],false);
  assert.deepEqual(normalizeLibrary(JSON.parse(JSON.stringify(state))),state);
  assert.equal(filterTracks(state,{artistId:'b'}).length,2);
  assert.equal(filterTracks(state,{query:'band'}).length,2);
  assert.throws(()=>saveRelease(state,{name:'Collab',artistIds:['b','a'],year:2026}), /уже есть/);
  assert.throws(()=>saveRelease(state,{name:'Bad',artistIds:['a','missing']}), /не найден/);
  assert.throws(()=>normalizeTrack({title:'Bad',artistIds:['a','missing']},state), /не найден/);
  const merged=mergeLibrary(normalizeLibrary({tracks:[]}),state).state;
  const imported=merged.tracks.find(t=>t.id==='one');
  const names=ids=>ids.map(id=>merged.artists.find(a=>a.id===id).name);
  assert.deepEqual(names(imported.artistIds),['Artist','Band']);
  assert.deepEqual(names(merged.releases[0].artistIds),['Artist','Band']);
  deleteArtist(state,'a');
  assert.deepEqual(state.tracks[0].artistIds,['b']);
  assert.deepEqual(state.releases[0].artistIds,['b']);
  assert.deepEqual(trackArtistIds(state,state.tracks[1]),['b']);
  assert.equal(state.tracks.length,2);
});

test('old single artist IDs migrate to lists and explicit track credits override release credits', () => {
  const state=normalizeLibrary({artists:[{id:'a',name:'A',type:'artist'},{id:'b',name:'B',type:'artist'}],
    releases:[{id:'r',name:'Old Release',artistId:'a'}],
    tracks:[{title:'Old Track',artistId:'b',releaseId:'r'}]});
  assert.deepEqual(state.releases[0].artistIds,['a']);
  assert.deepEqual(state.tracks[0].artistIds,['b']);
  assert.deepEqual(trackArtistIds(state,state.tracks[0]),['b']);
  assert.equal(filterTracks(state,{artistId:'a'}).length,0);
  assert.equal(filterTracks(state,{artistId:'b'}).length,1);
});

test('pagination covers every item exactly once at each supported page size', () => {
  const items=Array.from({length:53},(_,id)=>({id}));
  for(const size of PAGE_SIZES) {
    const first=paginate(items,1,size);
    assert.equal(first.pageSize,size);
    assert.equal(first.start,1);
    assert.equal(first.end,size);
    const combined=[];
    for(let page=1;page<=first.pageCount;page++) combined.push(...paginate(items,page,size).items);
    assert.deepEqual(combined,items);
    const last=paginate(items,999,size);
    assert.equal(last.page,first.pageCount);
    assert.equal(last.end,53);
    assert.ok(last.items.length<=size);
  }
  const empty=paginate([],5,6);
  assert.deepEqual(empty.items,[]);
  assert.equal(empty.start,0);
  assert.equal(empty.end,0);
  assert.equal(empty.page,1);
  assert.equal(paginate(items,-1,6).page,1);
  assert.equal(paginate(items,1,7).pageSize,6);
  assert.equal(paginate(items.slice(0,6),2,6).page,1);
});

test('artist photos validate and survive editing, reload and import', () => {
  const state=normalizeLibrary({tracks:[],artists:[{id:'old',name:'Artist',type:'artist'}]});
  assert.equal(state.artists[0].photoUrl,'');
  const artist=saveArtist(state,{name:'Band',type:'group',photoUrl:' https://example.com/photo.jpg '});
  assert.equal(artist.photoUrl,'https://example.com/photo.jpg');
  saveArtist(state,{name:'New Band',type:'group'},artist.id);
  assert.equal(state.artists[1].photoUrl,'https://example.com/photo.jpg');
  assert.deepEqual(normalizeLibrary(JSON.parse(JSON.stringify(state))),state);
  const merged=mergeLibrary(normalizeLibrary({tracks:[]}),state).state;
  assert.equal(merged.artists.find(a=>a.name==='New Band').photoUrl,'https://example.com/photo.jpg');
  for(const photoUrl of ['invalid','javascript:alert(1)','data:image/svg+xml,test']) {
    assert.throws(()=>saveArtist(state,{name:'Bad',type:'artist',photoUrl}), /фото исполнителя/);
  }
  assert.equal(state.artists.length,2);
  saveArtist(state,{name:'New Band',type:'group',photoUrl:''},artist.id);
  assert.equal(state.artists[1].photoUrl,'');
});

test('collection renaming updates linked tracks and prevents duplicates without partial changes', () => {
  const state=normalizeLibrary({collections:['Ideas','Other'],tracks:[{title:'One',collection:'Ideas'},{title:'Two',collection:'Ideas'},{title:'Three',collection:'Other'}]});
  const name=saveCollection(state,' New Ideas ','Ideas');
  assert.equal(name,'New Ideas');
  assert.deepEqual(state.collections,['New Ideas','Other']);
  assert.deepEqual(state.tracks.map(t=>t.collection),['New Ideas','New Ideas','Other']);
  assert.equal(filterTracks(state,{collection:'New Ideas'}).length,2);
  assert.deepEqual(normalizeLibrary(JSON.parse(JSON.stringify(state))),state);
  const before=structuredClone(state);
  assert.throws(()=>saveCollection(state,' OTHER ','New Ideas'),/уже есть/);
  assert.throws(()=>saveCollection(state,' ','New Ideas'),/Название/);
  assert.throws(()=>saveCollection(state,'New','Missing'),/не найдена/);
  assert.deepEqual(state,before);
  saveCollection(state,'Fresh');
  assert.ok(state.collections.includes('Fresh'));
});

test('deleting a collection removes only its membership and preserves every track', () => {
  const state=normalizeLibrary({collections:['Ideas','Other','Empty'],tracks:[{title:'One',collection:'Ideas',favorite:true},{title:'Two',collection:'Ideas'},{title:'Three',collection:'Other'}]});
  const expected=state.tracks.map(track=>({...track,collection:track.collection==='Ideas'?'':track.collection}));
  deleteCollection(state,'Ideas');
  assert.deepEqual(state.collections,['Other','Empty']);
  assert.deepEqual(state.tracks,expected);
  assert.equal(filterTracks(state,{collection:'Other'}).length,1);
  assert.deepEqual(normalizeLibrary(JSON.parse(JSON.stringify(state))),state);
  deleteCollection(state,'Empty');
  assert.deepEqual(state.collections,['Other']);
  assert.equal(state.tracks.length,3);
  assert.throws(()=>deleteCollection(state,'Missing'),/не найдена/);
});
