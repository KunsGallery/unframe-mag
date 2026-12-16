import test from "node:test";
import assert from "node:assert/strict";
import { legacyMusicBlock, parseMusicLink, playableMusicLink, playerLayout, upAudioSources } from "../src/lib/ufEmbed.js";
import { tryMutedYouTube } from "../src/lib/musicPlayback.js";
import { publicationChecks } from "../src/lib/publicationChecks.js";

test("allowlisted links canonicalize into controlled player URLs, stripping unsafe provider settings", () => {
  const spotify = parseMusicLink("open.spotify.com/intl-ko/playlist/MyList?si=abc&autoplay=1");
  assert.equal(spotify.url, "https://open.spotify.com/playlist/MyList");
  assert.equal(spotify.embedUrl, "https://open.spotify.com/embed/playlist/MyList?utm_source=generator&theme=0");
  for (const type of ["show", "episode", "track", "album", "artist"]) {
    assert.equal(parseMusicLink("https://open.spotify.com/embed/" + type + "/abc?x=1").kind, type);
  }
  const list = parseMusicLink("https://music.youtube.com/playlist?list=PL_123-abc&si=test&autoplay=1");
  assert.equal(list.embedUrl, "https://www.youtube.com/embed/videoseries?list=PL_123-abc");
  assert.equal(list.url, "https://music.youtube.com/playlist?list=PL_123-abc");
  const queued = parseMusicLink("https://music.youtube.com/watch?v=FIRST&list=PL123&si=share");
  assert.equal(parseMusicLink(queued.url).embedUrl, "https://www.youtube.com/embed/FIRST?list=PL123");
  for (const input of ["youtu.be/a-B3", "www.youtube.com/embed/a-B3?autoplay=1", "music.youtube.com/watch?v=a-B3"]) {
    assert.equal(parseMusicLink(input).embedUrl, "https://www.youtube.com/embed/a-B3");
  }
});

test("provider confusion, arbitrary frames, parameters, credentials and malformed identifiers fail closed", () => {
  for (const input of ["javascript:alert(1)", "//youtu.be/abc", "https://user@open.spotify.com/playlist/a",
    "https://open.spotify.com.evil.me/playlist/a", "https://youtu.be/a/b", "https://youtube.com/embed/abc%2Fd",
    "https://youtube.com/watch?v=1%26autoplay%3D1", "https://open.spotify.com/embed/admin/123", "https://open.spotify.com:444/playlist/a",
    "https://up.unframe.kr/tracks/a.b", "https://up.unframe.kr.evil/tracks/a", "https://youtube.com/random?list=123", "https://example.com/embed/song"]) {
    assert.equal(parseMusicLink(input), null, input);
  }
});

test("UP share and catalog links: private shared-list ids never resolve to official playlists", () => {
  for (const path of ["tracks/Ab_cd1", "share/track/Ab_cd1", "og/track/Ab_cd1", "?track=Ab_cd1", "library?track=Ab_cd1"]) {
    const url = "https://up.unframe.kr/" + path;
    assert.equal(playableMusicLink(url).url, "https://up.unframe.kr/tracks/Ab_cd1");
    assert.equal(publicationChecks({ title: "OST", content: { type: "doc", content: [{ type: "ufPlaylist", attrs: { url } }] } }).canPublish, true);
  }
  assert.equal(playableMusicLink("up.unframe.kr/?playlist=Ab_cd1").kind, "playlist");
  assert.equal(parseMusicLink("up.unframe.kr/playlist/Ab_cd1").shared, true);
  assert.equal(playableMusicLink("up.unframe.kr/playlist/Ab_cd1"), null);
  const wav = "https://ia800403.us.archive.org/12/items/holiday/OST%203.wav";
  assert.deepEqual(upAudioSources(wav), [wav.replace(".wav", ".mp3"), wav]);
  assert.deepEqual(upAudioSources("https://archive.org.other.test/song.mp3"), []);
  assert.deepEqual(upAudioSources("http://archive.org/song.mp3"), []);
});

test("only standalone paragraphs and music link cards upgrade, preserving editorial captions", () => {
  const url = "https://up.unframe.kr/tracks/Ab_cd1";
  const song = { type: "text", text: "우리의 겨울", marks: [{ type: "link", attrs: { href: url } }] };
  const paragraph = (...content) => ({ type: "paragraph", content });
  assert.equal(legacyMusicBlock(paragraph(song)).caption, "우리의 겨울");
  assert.equal(legacyMusicBlock(paragraph({ type: "text", text: url })).url, url);
  assert.equal(legacyMusicBlock({ type: "ufLinkCard", attrs: { url, title: "Winter" } }).caption, "Winter");
  assert.equal(legacyMusicBlock(paragraph({ type: "text", text: "문장 " }, song)), null);
  assert.equal(legacyMusicBlock(paragraph({ type: "text", text: "https://example.com" })), null);
});

test("autoplay is opt-in, never for Spotify; an unverified or invisible YouTube player never starts", () => {
  const youtube = { provider: "youtube" };
  assert.deepEqual(playerLayout({ height: -1, size: "huge", align: "up" }, youtube), { size: "full", align: "center", height: 200, autoplay: false });
  assert.equal(playerLayout({ autoplay: true }, { provider: "spotify" }).autoplay, false);
  assert.equal(playerLayout({ autoplay: "false" }, youtube).autoplay, false);
  assert.equal(playerLayout({ autoplay: true }, { provider: "up" }).autoplay, true);
  const log = [];
  const player = { getPlayerState: () => 5, mute: () => log.push("mute"), isMuted: () => true, playVideo: () => log.push("play") };
  tryMutedYouTube(player, () => false);
  tryMutedYouTube({ ...player, isMuted: () => false }, () => true, 12);
  assert.deepEqual(log, []);
  tryMutedYouTube(player, () => true);
  assert.deepEqual(log, ["mute", "play"]);
});
