import test from "node:test";
import assert from "node:assert/strict";
import { countsOf, dayKey, pickBaseline, popularity } from "../netlify/lib/popularity.js";
import { popularItems } from "../src/lib/homeEditorial.js";

const NOW = new Date("2027-01-20T03:00:00Z");
const row = (editionNo, views, likes = 0, createdAt = "2026-05-01T00:00:00Z") => ({ editionNo, views: String(views), likes: String(likes), createdAt });
const list = (board) => board.map(({ editionNo, count }) => `${editionNo}:${count}`);

test("days follow Korean time", () => {
  assert.equal(dayKey(new Date("2026-12-22T14:59:00Z")), "2026-12-22");
  assert.equal(dayKey(new Date("2026-12-22T15:05:00Z")), "2026-12-23");
});

test("the baseline is the recorded day nearest to the start of the window", () => {
  const days = ["2026-12-22", "2027-01-12", "2027-01-14", "2027-01-20"];
  assert.equal(pickBaseline(days, "2027-01-14"), "2027-01-14");
  assert.equal(pickBaseline(days, "2027-01-11"), "2027-01-12");
  assert.equal(pickBaseline(days, "2026-12-01"), "2026-12-22");
  assert.equal(pickBaseline([], "2027-01-14"), null);
});

test("a ranking counts only what was read inside the window, most read first", () => {
  const result = popularity({
    articles: [row("001", 54, 1), row("002", 30, 3), row("003", 20)],
    baseline: { day: "2027-01-13", counts: { "001": [50, 1], "002": [10, 1], "003": [20, 0] } },
    days: 7, now: NOW,
  });
  assert.deepEqual(list(result.views), ["002:20", "001:4"]);
  assert.deepEqual(list(result.likes), ["002:2"]);
  assert.equal(result.since, null);
});

test("an article published inside the window counts from zero, even without any record", () => {
  const articles = [row("001", 54), row("026", 10, 1, "2027-01-18T09:00:00Z")];
  const first = popularity({ articles, baseline: null, days: 7, now: NOW });
  assert.deepEqual(list(first.views), ["026:10"]);
  assert.equal(first.since, "2027-01-20");
  // Its first record was taken after publication; those earlier reads still belong to the window.
  const later = popularity({ articles, baseline: { day: "2027-01-19", counts: { "001": [53, 0], "026": [8, 0] } }, days: 7, now: NOW });
  assert.deepEqual(list(later.views), ["026:10", "001:1"]);
});

test("while records are younger than the window, the start of counting is reported", () => {
  const baseline = { day: "2026-12-22", counts: { "001": [50, 0] } };
  assert.equal(popularity({ articles: [row("001", 54)], baseline, days: 30, now: NOW }).since, "2026-12-22");
  assert.equal(popularity({ articles: [row("001", 54)], baseline, days: 29, now: NOW }).since, null);
});

test("an old article missing from the baseline is left out instead of getting its lifetime total", () => {
  const result = popularity({ articles: [row("001", 54)], baseline: { day: "2027-01-13", counts: {} }, days: 7, now: NOW });
  assert.deepEqual(result.views, []);
});

test("counts that fell or are broken never rank, ties go to the newer edition, and the list is short", () => {
  const baseline = { day: "2027-01-13", counts: { "001": [60, 0], "002": [1, 0], "003": [1, 0] } };
  const result = popularity({ articles: [row("001", 54), row("002", 3), row("003", 3), { editionNo: "004", views: null }], baseline, days: 7, now: NOW });
  assert.deepEqual(list(result.views), ["003:2", "002:2"]);
  const many = Array.from({ length: 30 }, (_, i) => row(String(100 + i), i + 1, 0, "2027-01-19T00:00:00Z"));
  assert.equal(popularity({ articles: many, baseline: null, days: 7, now: NOW }).views.length, 10);
});

test("a daily record keeps only views and likes per edition", () => {
  assert.deepEqual(countsOf([row("001", 54, 1), { editionNo: "002" }, { views: "9" }]), { "001": [54, 1], "002": [0, 0] });
});

test("the board shows titles from the loaded archive and skips articles no longer there", () => {
  const board = [{ editionNo: "026", count: 9 }, { editionNo: "099", count: 5 }, { editionNo: "001", count: 2 }];
  const articles = [{ editionNo: "001", title: "A" }, { editionNo: "026", title: "B" }];
  assert.deepEqual(popularItems(board, articles, 5).map((item) => [item.title, item.count]), [["B", 9], ["A", 2]]);
  assert.equal(popularItems(board, articles, 1).length, 1);
  assert.deepEqual(popularItems(undefined, articles, 5), []);
});
