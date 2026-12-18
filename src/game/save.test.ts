import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// save.ts 用 localStorage；測試裡給一個記憶體版本。
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

const { chapterOpen, levelOpen, loadSave, sumPoints, sumStars, writeSave } = await import("./save");
const { levelById } = await import("./content");
const { MAX_STARS, playableMisses } = await import("./review");

// v1.0 的 26 個關卡 id（上架版）。
const V1_IDS = [
  "k1", "k2", "k3", "k4", "v1", "v2", "v3", "v4", "s1", "s2", "s3",
  "ma1", "ma2", "ma3", "ma4", "ma5", "stop1", "stop2", "stop3", "stop4", "stop5",
  "mix1", "mix2", "mix3", "mix4", "mix5",
];

beforeEach(() => store.clear());

test("v1.0 的存檔原封不動讀得回來：星星、學分、錯題、學伴都在", () => {
  const levels = Object.fromEntries(V1_IDS.map((id, i) => [id, { stars: (i % 3) + 1, points: 300 + i }]));
  const v1 = { version: 1, buddy: "ohru", muted: true, levels, misses: [{ levelId: "k2", step: 1 }] };
  store.set("paomian-stock-school-v1", JSON.stringify(v1));
  const save = loadSave();
  assert.equal(save.buddy, "ohru");
  assert.equal(save.muted, true);
  assert.deepEqual(save.levels, levels);
  assert.equal(sumStars(save), V1_IDS.reduce((s, _, i) => s + (i % 3) + 1, 0));
  assert.equal(sumPoints(save), V1_IDS.reduce((s, _, i) => s + 300 + i, 0));
  assert.equal(playableMisses(save).length, 1);
});

test("v1.0 的每個關卡 id 都還在", () => {
  for (const id of V1_IDS) assert.ok(levelById(id), id);
  assert.equal(MAX_STARS, 36 * 3);
});

test("v1.0 已經全破的玩家，股利章直接打開", () => {
  const levels = Object.fromEntries(V1_IDS.map((id) => [id, { stars: 3, points: 500 }]));
  store.set("paomian-stock-school-v1", JSON.stringify({ version: 1, buddy: "dad", muted: false, levels }));
  const save = loadSave();
  assert.equal(chapterOpen(save, "div"), true);
  assert.equal(levelOpen(save, levelById("div1")), true);
  assert.equal(levelOpen(save, levelById("div2")), false);
});

test("還沒破分散投資的玩家，股利章維持上鎖；過年紅包隨時都能玩", () => {
  const save = loadSave();
  assert.equal(chapterOpen(save, "div"), false);
  assert.equal(chapterOpen(save, "hb"), true);
  assert.equal(levelOpen(save, levelById("hb1")), true);
  assert.equal(levelOpen(save, levelById("hb2")), false);
  assert.equal(chapterOpen(save, "v"), false);
});

test("寫回去還是同一個 key、同一個版本，舊版 App 也讀得懂", () => {
  const save = loadSave();
  writeSave({ ...save, levels: { ...save.levels, hb1: { stars: 2, points: 520 } } });
  const raw = JSON.parse(store.get("paomian-stock-school-v1")!);
  assert.equal(raw.version, 1);
  // 沒有新增最上層欄位，舊版讀得懂。
  for (const key of Object.keys(raw)) assert.ok(["buddy", "levels", "misses", "muted", "version"].includes(key), key);
  assert.deepEqual(raw.levels.hb1, { stars: 2, points: 520 });
});

test("壞掉的存檔不會讓 App 當掉", () => {
  store.set("paomian-stock-school-v1", "{not json");
  assert.deepEqual(loadSave().levels, {});
});
