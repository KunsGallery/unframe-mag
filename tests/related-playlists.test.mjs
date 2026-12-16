import test from 'node:test';
import assert from 'node:assert/strict';
import { relatedPlaylistLink, normalizeRelatedCards, playlistCard } from '../src/lib/relatedPlaylist.js';
import upCatalog, { publicUpCatalog } from '../netlify/functions/up-catalog.mjs';

test('footer cards canonicalize HTTPS playlist links but not standalone media or spoofed providers', () => {
  assert.deepEqual(relatedPlaylistLink('https://up.unframe.kr/?playlist=JWhDJW7furOExgoMma7W&ref=src'), {
    provider:'up', id:'JWhDJW7furOExgoMma7W', url:'https://up.unframe.kr/?playlist=JWhDJW7furOExgoMma7W',
  });
  assert.equal(relatedPlaylistLink('up.unframe.kr/playlist/shared_123').url,'https://up.unframe.kr/playlist/shared_123');
  assert.equal(relatedPlaylistLink('https://open.spotify.com/intl-ko/playlist/Abc123?si=spam').url,'https://open.spotify.com/playlist/Abc123');
  assert.equal(relatedPlaylistLink('https://music.youtube.com/watch?v=sampleVideo&list=Pl-001').url,'https://music.youtube.com/playlist?list=Pl-001');
  assert.equal(relatedPlaylistLink('https://www.youtube.com/playlist?list=Pl-001').url,'https://www.youtube.com/playlist?list=Pl-001');
  for (const rejected of ['javascript:alert(1)','https://up.unframe.kr@elsewhere.test/?playlist=a','https://open.spotify.com.evil.test/playlist/abc','https://open.spotify.com/track/abc','https://www.youtube.com/watch?v=x','https://up.unframe.kr:554/?playlist=x']) {
    assert.equal(relatedPlaylistLink(rejected),null);
  }
});

test('footer card defaults are legacy-compatible and layout and label values are bounded', () => {
    assert.deepEqual(normalizeRelatedCards(),{ url:'',title:'',size:'standard',align:'start' });
    assert.equal(normalizeRelatedCards({ size:'gigantic', align:'constructor' }).align,'start');
    assert.equal(playlistCard({ url:'https://example.test' }),null);
    assert.equal(playlistCard({ url:'https://music.youtube.com/playlist?list=Pl-001' }).title,'YouTube Music 플레이리스트');
});

test('same-origin catalog returns only visible public media and removes unplayable references', async (t) => {
  const track = { id:'ok', title:'An OST', artist:'Artist', audioUrl:'https://archive.org/download/demo/demo.wav', image:'/media/file', authorEmail:'private@example.test' };
  const fixture = { tracks:[track,{...track,id:'draft',status:'draft'}, {...track,id:'invalid',audioUrl:'https://archive.org.evil.test/a.mp3'}],
    playlists:[{id:'safe',title:'Selection',trackIds:['ok','draft','ok']},{id:'wrong',title:'Hidden',trackIds:['ok'],isPublished:false}] };
  const projected = publicUpCatalog(fixture);
  assert.deepEqual(projected.playlists,[{id:'safe',title:'Selection',trackIds:['ok'],image:''}]);
  assert.deepEqual(Object.keys(projected.tracks[0]).sort(),['artist','audioUrl','id','image','title']);
  const mock = t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'https://up.unframe.kr/api/catalog');
    assert.equal(options.redirect,'error');
    return Response.json(fixture);
  });
  const okay = await upCatalog(new Request('https://magazine.invalid/api/up-catalog?destination=ignored'));
  assert.equal(okay.status,200);
  assert.deepEqual(await okay.json(),projected);
  assert.equal((await upCatalog(new Request('https://magazine.invalid/api/up-catalog',{method:'POST'}))).status,405);
  assert.equal(mock.mock.callCount(),1);
});
