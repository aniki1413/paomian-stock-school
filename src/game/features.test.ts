import { test } from "node:test";
import assert from "node:assert/strict";
import { levelById } from "./content";
import { gradeRedEnvelope, redEnvelopeGoals, redEnvelopeYear } from "./logic";
import { arrangeQuiz, positionsOk } from "./quiz-order";
import { arrangeReasons, reasonOptions, reviewReason } from "./reasons";
import { newYearSeason } from "./season";
import { multiAct, multiStart, replaySingle, singleAct, singleEnterDay, singleStart, type SimAction } from "./sim-engine";
import type { BudgetLevel, MultiSimLevel, QuizLevel, SingleSimLevel } from "./types";

const at = (moves: Record<number, SimAction>): SimAction[] => Array.from({ length: 10 }, (_, i) => moves[i + 1] ?? "hold");
const tofu = () => levelById("div5") as SingleSimLevel;

test("股利：除息日開盤 = 前一天收盤 − 股利", () => {
  const level = tofu();
  const ex = level.days.findIndex((d) => d.dividend);
  assert.equal(ex, 4);
  assert.equal(Math.round((level.days[ex - 1].candle.c - level.days[ex].dividend!) * 10) / 10, level.days[ex].candle.o);
});

test("股利：除息前拿著才領得到，股利直接進現金", () => {
  const level = tofu();
  let s = singleStart();
  s = singleAct(level, s, 0, "buy").state; // 20.4 買 2 份
  assert.equal(s.port.shares, 2);
  const cash = s.port.cash;
  const entered = singleEnterDay(level, s, 4);
  assert.equal(entered.state.dividendCash, 2.4);
  assert.equal(entered.state.port.cash, Math.round((cash + 2.4) * 100) / 100);
  assert.ok(entered.note?.includes("2.4"));
  const none = singleEnterDay(level, singleStart(), 4);
  assert.equal(none.state.dividendCash, 0);
  assert.equal(none.note, null);
});

const TOFU_ROWS: Array<{ play: string; plan: SimAction[]; stars: number; title: string; worth?: number }> = [
  { play: "第1天買，抱到底", plan: at({ 1: "buy" }), stars: 3, title: "領到股利的股東", worth: 104.2 },
  { play: "第4天買，抱到底", plan: at({ 4: "buy" }), stars: 3, title: "領到股利的股東" },
  { play: "第1天買，除息日全賣", plan: at({ 1: "buy", 5: "sellAll" }), stars: 2, title: "被除息嚇到" },
  { play: "第1天買，第3天全賣", plan: at({ 1: "buy", 3: "sellAll" }), stars: 2, title: "提早下車" },
  { play: "除息後第6天才買", plan: at({ 6: "buy" }), stars: 2, title: "晚了一步" },
  { play: "完全不買", plan: at({}), stars: 1, title: "還沒當股東", worth: 100 },
];

for (const row of TOFU_ROWS) {
  test(`豆花舖除息：${row.play}`, () => {
    const out = replaySingle(tofu(), row.plan);
    assert.equal(out.grade.stars, row.stars);
    assert.equal(out.grade.title, row.title);
    if (row.worth !== undefined) assert.equal(Math.round(out.worth * 10) / 10, row.worth);
  });
}

test("股利：一直拿著的人，總資產比除息日賣掉的人多", () => {
  const hold = replaySingle(tofu(), at({ 1: "buy" })).worth;
  const panic = replaySingle(tofu(), at({ 1: "buy", 5: "sellAll" })).worth;
  assert.ok(hold > panic);
});

test("紅包分配：四個目標全做到是 3 星", () => {
  const g = gradeRedEnvelope({ save: 1200, spend: 800, share: 200, practice: 800 });
  assert.equal(g.stars, 3);
  assert.deepEqual(redEnvelopeGoals({ save: 1200, spend: 800, share: 200, practice: 800 }), {
    puzzle: true,
    half: true,
    careful: true,
    share: true,
  });
});

test("紅包分配：少一個目標 2 星，而且說出少了什麼", () => {
  const g = gradeRedEnvelope({ save: 1500, spend: 1500, share: 0, practice: 0 });
  assert.equal(g.stars, 2);
  assert.ok(g.comment.includes("分享罐"));
  const g2 = gradeRedEnvelope({ save: 600, spend: 600, share: 100, practice: 1700 });
  assert.equal(g2.stars, 2);
  assert.ok(g2.comment.includes("練習罐比存錢罐多"));
});

test("紅包分配：全部花掉是 1 星", () => {
  const g = gradeRedEnvelope({ save: 0, spend: 3000, share: 0, practice: 0 });
  assert.equal(g.stars, 1);
});

test("紅包分配：每個罐子都會影響一年後的樣子", () => {
  const y = redEnvelopeYear({ save: 1000, spend: 700, share: 100, practice: 1000 });
  assert.equal(y.save, 1020);
  assert.equal(y.practiceGood, 1100);
  assert.equal(y.practiceNormal, 1030);
  assert.equal(y.practiceBad, 850);
  assert.equal(y.puzzle, true);
  assert.equal(y.pocket, 100);
  assert.equal(redEnvelopeYear({ spend: 500 }).puzzle, false);
});

test("紅包分配關：總額 3,000、一次 100、四個罐子", () => {
  const level = levelById("hb4") as BudgetLevel;
  assert.equal(level.budget.total, 3000);
  assert.equal(level.budget.step, 100);
  assert.deepEqual(level.budget.jars.map((j) => j.id), ["save", "spend", "share", "practice"]);
});

test("過年提示：2027 年除夕前後才出現，平常不出現", () => {
  assert.equal(newYearSeason(new Date(2026, 11, 15)).active, false);
  const before = newYearSeason(new Date(2027, 0, 20));
  assert.equal(before.active, true);
  assert.equal(before.daysToNewYear, 17);
  assert.equal(newYearSeason(new Date(2027, 1, 6)).daysToNewYear, 0);
  assert.equal(newYearSeason(new Date(2027, 1, 20)).active, true);
  assert.equal(newYearSeason(new Date(2027, 1, 21)).active, false);
  assert.equal(newYearSeason(new Date(2028, 0, 10)).active, true);
});

test("選項排列：規則檢查", () => {
  assert.equal(positionsOk([0, 0, 0], 3), false);
  assert.equal(positionsOk([0, 1, 1, 2], 3), true);
  assert.equal(positionsOk([0, 0, 1, 1, 0], 3), false);
  assert.equal(positionsOk([0, 1, 0, 1], 3), false);
});

test("選項排列：每一關跑 300 次都符合分布規則，而且選項沒有少", () => {
  let seed = 7;
  const rng = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const ids = ["k1", "div1", "div3", "div4", "hb1", "hb3", "hb5"];
  const firstPositions = new Map<number, number>();
  for (const id of ids) {
    const level = levelById(id) as QuizLevel;
    for (let run = 0; run < 300; run += 1) {
      const order = arrangeQuiz(level.steps, rng);
      const positions: number[] = [];
      level.steps.forEach((step, index) => {
        if (step.kind !== "quiz") return;
        const list = order[index];
        assert.deepEqual([...list].sort(), step.choices.map((c) => c.id).sort());
        const pos = list.indexOf(step.choices.find((c) => c.correct)!.id);
        positions.push(pos);
        if (positions.length === 1) firstPositions.set(pos, (firstPositions.get(pos) ?? 0) + 1);
      });
      assert.ok(positionsOk(positions, 3), `${id} ${positions.join(",")}`);
    }
  }
  assert.equal(firstPositions.size, 3, "第一題的正解三個位置都會出現");
});

test("交易理由：看圖對得上才算有根據", () => {
  const red = { o: 10, h: 11.5, l: 9.9, c: 11 };
  const green = { o: 11, h: 11.2, l: 9.8, c: 10 };
  assert.equal(reviewReason("trend", { candle: red, volume: 80, prevVolume: 50 }).ok, true);
  assert.equal(reviewReason("trend", { candle: green, volume: 80, prevVolume: 50 }).ok, false);
  assert.equal(reviewReason("cheap", { candle: green, volume: 90, prevVolume: 60 }).ok, false);
  assert.equal(reviewReason("cheap", { candle: green, volume: 30, prevVolume: 60 }).ok, true);
  assert.equal(reviewReason("fomo", { candle: red, volume: 80 }).ok, false);
  assert.equal(reviewReason("weak", { candle: green, volume: 96, prevVolume: 66 }).ok, true);
  assert.equal(reviewReason("profit", { candle: red, volume: 50, avgCost: 10 }).ok, true);
  assert.equal(reviewReason("profit", { candle: green, volume: 50, avgCost: 12 }).ok, false);
  const lines = [{ price: 8.5, label: "停損" }, { price: 12, label: "停利" }];
  assert.equal(reviewReason("rule", { candle: { o: 10, h: 10.1, l: 8.1, c: 8.4 }, volume: 96, lines }).ok, true);
  assert.equal(reviewReason("rule", { candle: { o: 10, h: 11, l: 9.8, c: 10.2 }, volume: 66, lines }).ok, false);
  assert.equal(reviewReason("line", { candle: red, volume: 80, ma5: 10.5 }).ok, true);
  assert.equal(reviewReason("dividend", { candle: red, volume: 50, dividendAhead: false }).ok, false);
});

test("交易理由：選項依關卡加上停損停利、均線、股利，排列每天不同但不缺", () => {
  assert.deepEqual(reasonOptions("sell", { hasLines: true, hasMa: false, hasDividend: false }), ["weak", "scared", "profit", "rule"]);
  assert.ok(reasonOptions("buy", { hasLines: false, hasMa: true, hasDividend: false }).includes("line"));
  assert.ok(reasonOptions("buy", { hasLines: false, hasMa: false, hasDividend: true }).includes("dividend"));
  const base = reasonOptions("buy", { hasLines: false, hasMa: false, hasDividend: false });
  const orders = new Set<string>();
  for (let seed = 1; seed <= 10; seed += 1) {
    const list = arrangeReasons(base, seed);
    assert.deepEqual([...list].sort(), [...base].sort());
    orders.add(list.join(","));
  }
  assert.ok(orders.size >= 3);
});

test("交易理由：只有真的買賣才寫進筆記，回顧對照當天的圖", () => {
  const level = levelById("stop5") as SingleSimLevel;
  let s = singleStart();
  s = singleAct(level, s, 0, "buy", "trend").state;
  s = singleAct(level, s, 1, "hold").state;
  s = singleAct(level, s, 5, "sellAll", "rule").state;
  assert.equal(s.journal.length, 2);
  assert.equal(s.journal[1].ok, true);
  const empty = singleAct(level, singleStart(), 0, "sell", "weak").state;
  assert.equal(empty.journal.length, 0);
  const mix = levelById("mix5") as MultiSimLevel;
  const m = multiAct(mix, multiStart(), 0, "buy", "ice", "fomo").state;
  assert.equal(m.journal[0].market, "冰品");
  assert.equal(m.journal[0].ok, false);
});
