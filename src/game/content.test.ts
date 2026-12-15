import { test } from "node:test";
import assert from "node:assert/strict";
import { CHAPTERS, LEVELS, levelById, levelsIn, nextLevelId } from "./content";
import { JUICE_REST_DAYS, STICKER_BREAK_DAY } from "./logic";
import { chartWindow, maAt } from "./sim-engine";
import type { MultiSimLevel, QuizStep, SingleSimLevel } from "./types";

const SIM_IDS = ["s1", "s2", "s3", "ma5", "stop5", "mix5"];

test("六個模擬交易關卡都是 10 天", () => {
  for (const id of SIM_IDS) {
    const level = levelById(id);
    assert.ok("days" in level, id);
    assert.equal(level.days.length, 10, id);
  }
});

test("模擬關卡的文字不再寫「六天」", () => {
  for (const id of SIM_IDS) {
    const level = levelById(id) as SingleSimLevel | MultiSimLevel;
    const text = [level.story, ...(level.beats ?? []), ...level.notes, ...level.days.flatMap((d) => [d.coach, d.lesson])].join("");
    assert.ok(!/(?<!第)六天/.test(text), id);
    assert.ok(!/（沿用|這是第 \d 個休息日/.test(text), `${id} 不該留下稿子的備註`);
  }
});

test("K 棒資料合理：最高 ≥ 開收、最低 ≤ 開收", () => {
  for (const level of LEVELS) {
    if (!("days" in level)) continue;
    const bars = level.simKind === "multi" ? level.days.flatMap((d) => Object.values(d.markets).map((m) => m.candle)) : level.days.map((d) => d.candle);
    for (const c of bars) {
      assert.ok(c.h >= Math.max(c.o, c.c) && c.l <= Math.min(c.o, c.c), `${level.id} ${JSON.stringify(c)}`);
    }
  }
});

test("甜甜果汁的休息日是綠 K、柱子比前一天矮", () => {
  const level = levelById("s1") as SingleSimLevel;
  for (const day of JUICE_REST_DAYS) {
    const bar = level.days[day];
    assert.ok(bar.candle.c < bar.candle.o, `第 ${day + 1} 天要是綠 K`);
    assert.ok(bar.volume < level.days[day - 1].volume, `第 ${day + 1} 天量要縮`);
  }
});

test("貼紙小攤在第 6 天才第一次收在停損 8.5 下面", () => {
  const level = levelById("stop5") as SingleSimLevel;
  const firstBreak = level.days.findIndex((d) => d.candle.c < 8.5);
  assert.equal(firstBreak, STICKER_BREAK_DAY);
});

test("週末市集只有第 5 天的天氣寫「變天」", () => {
  const level = levelById("mix5") as MultiSimLevel;
  const idx = level.days.flatMap((d, i) => (d.weather.includes("變天") ? [i] : []));
  assert.deepEqual(idx, [4]);
});

test("早餐車文字裡的「五日線大約」跟程式算的一致", () => {
  const level = levelById("ma5") as SingleSimLevel;
  const history = level.history ?? [];
  assert.equal(history.length, 22);
  const closes = [...history, ...level.days].map((b) => b.candle.c);
  level.days.forEach((day, i) => {
    const at = history.length + i;
    const text = day.coach + day.lesson;
    const m5 = /五日線(?:（)?大約 ([\d.]+)/.exec(text);
    const m20 = /二十日線(?:（)?大約 ([\d.]+)/.exec(text);
    if (m5) assert.ok(Math.abs(Number(m5[1]) - (maAt(closes, at, 5) ?? 0)) <= 0.15, `第 ${i + 1} 天五日線 ${m5[1]} vs ${maAt(closes, at, 5)}`);
    if (m20) assert.ok(Math.abs(Number(m20[1]) - (maAt(closes, at, 20) ?? 0)) <= 0.15, `第 ${i + 1} 天二十日線 ${m20[1]} vs ${maAt(closes, at, 20)}`);
  });
  // 第 8 天收盤跌到五日線下面，第 10 天跌到二十日線下面。
  assert.ok(closes[29] < (maAt(closes, 29, 5) ?? 0));
  assert.ok(closes[31] < (maAt(closes, 31, 20) ?? 0));
});

test("早餐車只畫最後 20 根，最左邊的均線也是用完整資料算的", () => {
  const level = levelById("ma5") as SingleSimLevel;
  const bars = [...(level.history ?? []), ...level.days];
  const view = chartWindow(bars, 20, true);
  assert.equal(view.candles.length, 20);
  assert.equal(view.ma5?.length, 20);
  const closes = bars.map((b) => b.candle.c);
  assert.equal(view.ma20?.[0], maAt(closes, bars.length - 20, 20));
  assert.notEqual(view.ma5?.[0], null);
  assert.equal(view.ma20?.[view.ma20.length - 1], maAt(closes, bars.length - 1, 20));
});

test("章節順序與關卡數", () => {
  assert.deepEqual(
    CHAPTERS.map((c) => c.id),
    ["k", "v", "s", "ma", "stop", "mix", "div", "hb"],
  );
  const counts = Object.fromEntries(CHAPTERS.map((c) => [c.id, levelsIn(c.id).length]));
  assert.deepEqual(counts, { k: 4, v: 4, s: 3, ma: 5, stop: 5, mix: 5, div: 5, hb: 5 });
  assert.equal(LEVELS.length, 36);
  assert.equal(nextLevelId("mix5"), "div1");
  assert.equal(nextLevelId("div5"), "hb1");
  assert.equal(nextLevelId("hb5"), null);
});

test("關卡 id 不重複，每題剛好一個正解、選項 id 不重複", () => {
  const ids = new Set<string>();
  for (const level of LEVELS) {
    assert.ok(!ids.has(level.id), level.id);
    ids.add(level.id);
    if (!("steps" in level)) continue;
    for (const step of level.steps) {
      if (step.kind !== "quiz") continue;
      assert.equal(step.choices.filter((c) => c.correct).length, 1, `${level.id} ${step.prompt}`);
      assert.equal(new Set(step.choices.map((c) => c.id)).size, step.choices.length);
    }
  }
});

const newQuizzes = (): QuizStep[] =>
  [...levelsIn("div"), ...levelsIn("hb")].flatMap((level) =>
    "steps" in level ? level.steps.filter((s): s is QuizStep => s.kind === "quiz") : [],
  );

test("新章節的正解不能常常是最長的選項", () => {
  const quizzes = newQuizzes();
  const longest = quizzes.filter((q) => {
    const right = q.choices.find((c) => c.correct)!;
    return q.choices.every((c) => c === right || [...c.label].length < [...right.label].length);
  }).length;
  assert.ok(quizzes.length >= 30, `新題目 ${quizzes.length}`);
  assert.ok(longest / quizzes.length <= 0.5, `正解最長 ${longest}/${quizzes.length}`);
});

test("新章節的錯誤選項沒有固定句型（不老是「只有…」「一定…」開頭）", () => {
  const wrong = newQuizzes().flatMap((q) => q.choices.filter((c) => !c.correct).map((c) => c.label));
  for (const head of ["只有", "一定", "永遠"]) {
    const n = wrong.filter((label) => label.startsWith(head)).length;
    assert.ok(n / wrong.length < 0.2, `錯誤選項用「${head}」開頭 ${n}/${wrong.length}`);
  }
});

function allText(): string {
  return LEVELS.map((level) => JSON.stringify(level)).join("\n");
}

test("全站沒有注音符號、沒有開發備註外露", () => {
  const text = allText();
  assert.ok(!/[\u3105-\u312f\u31a0-\u31bf]/.test(text), "不放注音");
  for (const bad of ["TODO", "FIXME", "沒有配音", "lorem", "蒐集"]) assert.ok(!text.includes(bad), bad);
});

test("新章節只用編的公司名稱，不提真實個股", () => {
  const text = [...levelsIn("div"), ...levelsIn("hb")].map((l) => JSON.stringify(l)).join("");
  for (const real of ["台積電", "鴻海", "聯發科", "0050", "TSMC", "元大"]) assert.ok(!text.includes(real), real);
});

test("每個模擬關卡都提醒這是假錢", () => {
  for (const level of LEVELS) {
    if (!("days" in level)) continue;
    const lessons = level.days.map((d) => d.lesson).join("");
    assert.ok((level.story + level.notes.join("") + lessons).includes("假錢"), level.id);
  }
});
