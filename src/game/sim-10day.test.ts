import { test } from "node:test";
import assert from "node:assert/strict";
import { levelById } from "./content";
import { replayMulti, replaySingle, type MultiMove, type SimAction } from "./sim-engine";
import type { MultiSimLevel, SingleSimLevel } from "./types";

// 泡麵勲核准的 10 天稿裡的「預期結果表」：玩法 → 最後總資產、星星、標題。
type Row = { id: string; play: string; plan: SimAction[]; worth: number; stars: number; title: string };

const at = (moves: Record<number, SimAction>): SimAction[] =>
  Array.from({ length: 10 }, (_, index) => moves[index + 1] ?? "hold");

const SINGLE: Row[] = [
  { id: "s1", play: "第1天買一點，一路抱到第10天", plan: at({ 1: "buy" }), worth: 124.8, stars: 3, title: "跟上漲勢" },
  { id: "s1", play: "第1天買，第3天賣一半", plan: at({ 1: "buy", 3: "sell" }), worth: 113.2, stars: 3, title: "跟上漲勢" },
  { id: "s1", play: "第1天買，第3天全賣", plan: at({ 1: "buy", 3: "sellAll" }), worth: 101.6, stars: 1, title: "果汁跑掉了" },
  { id: "s1", play: "第1天買，第6天全賣", plan: at({ 1: "buy", 6: "sellAll" }), worth: 110.8, stars: 2, title: "有甜到一點" },
  { id: "s1", play: "第1天買，第9天全賣", plan: at({ 1: "buy", 9: "sellAll" }), worth: 119.2, stars: 2, title: "有甜到一點" },
  { id: "s1", play: "第2天才買，抱到底", plan: at({ 2: "buy" }), worth: 113.8, stars: 3, title: "跟上漲勢" },
  { id: "s1", play: "完全不買", plan: at({}), worth: 100, stars: 1, title: "果汁跑掉了" },
  { id: "s2", play: "完全不買", plan: at({}), worth: 100, stars: 3, title: "傘先收著" },
  { id: "s2", play: "第1天買一點，抱到底", plan: at({ 1: "buy" }), worth: 82.4, stars: 1, title: "雨有點大" },
  { id: "s2", play: "第3天買一點，抱到底", plan: at({ 3: "buy" }), worth: 83.5, stars: 1, title: "雨有點大" },
  { id: "s2", play: "第8天才買一點，抱到底", plan: at({ 8: "buy" }), worth: 94, stars: 2, title: "只淋到小雨" },
  { id: "s2", play: "第1天買、第4天全賣", plan: at({ 1: "buy", 4: "sellAll" }), worth: 91.2, stars: 1, title: "雨有點大" },
  { id: "s2", play: "第1天買、第3天再加碼", plan: at({ 1: "buy", 3: "buy" }), worth: 71.4, stars: 1, title: "雨有點大" },
  { id: "s3", play: "完全不買", plan: at({}), worth: 100, stars: 3, title: "彈珠看久一點" },
  { id: "s3", play: "第1天買一點，抱到底", plan: at({ 1: "buy" }), worth: 99.4, stars: 3, title: "彈珠看久一點" },
  { id: "s3", play: "第2天買、第3天全賣", plan: at({ 2: "buy", 3: "sellAll" }), worth: 97.6, stars: 3, title: "彈珠看久一點" },
  {
    id: "s3",
    play: "紅K日買、綠K日賣（每天都動）",
    plan: ["buy", "buy", "sell", "buy", "sell", "buy", "buy", "sell", "buy", "sell"],
    worth: 95,
    stars: 1,
    title: "追著彈珠跑",
  },
  {
    id: "s3",
    play: "第2買、3賣、4買、5賣、7買、8全賣",
    plan: at({ 2: "buy", 3: "sell", 4: "buy", 5: "sell", 7: "buy", 8: "sellAll" }),
    worth: 94.6,
    stars: 1,
    title: "追著彈珠跑",
  },
  { id: "ma5", play: "第1天買，第8天全賣", plan: at({ 1: "buy", 8: "sellAll" }), worth: 108, stars: 3, title: "跟著路線走" },
  { id: "ma5", play: "第1天買，第8天賣一半、第9天全賣", plan: at({ 1: "buy", 8: "sell", 9: "sellAll" }), worth: 105.6, stars: 3, title: "跟著路線走" },
  { id: "ma5", play: "第1天買，抱到第10天", plan: at({ 1: "buy" }), worth: 98.4, stars: 1, title: "轉弱時沒出場" },
  { id: "ma5", play: "第1、2、3天都買，抱到底", plan: at({ 1: "buy", 2: "buy", 3: "buy" }), worth: 94.2, stars: 1, title: "轉弱時沒出場" },
  { id: "ma5", play: "第1、2、3天都買，第8天全賣", plan: at({ 1: "buy", 2: "buy", 3: "buy", 8: "sellAll" }), worth: 111, stars: 2, title: "有上車，但錢放太滿" },
  { id: "ma5", play: "第1天買，第5天賣一半，第8天全賣", plan: at({ 1: "buy", 5: "sell", 8: "sellAll" }), worth: 106.4, stars: 2, title: "有吃到蛋餅" },
  { id: "ma5", play: "第7天才買，抱到底", plan: at({ 7: "buy" }), worth: 86.8, stars: 1, title: "追高被套" },
  { id: "ma5", play: "完全不買", plan: at({}), worth: 100, stars: 1, title: "車推走了" },
  { id: "stop5", play: "第1天買，第6天全賣", plan: at({ 1: "buy", 6: "sellAll" }), worth: 92, stars: 3, title: "說好就照著做" },
  { id: "stop5", play: "第1天買，第3天全賣", plan: at({ 1: "buy", 3: "sellAll" }), worth: 111, stars: 3, title: "說好就照著做" },
  { id: "stop5", play: "第1天買，第3天賣一半，第6天全賣", plan: at({ 1: "buy", 3: "sell", 6: "sellAll" }), worth: 103.4, stars: 3, title: "說好就照著做" },
  { id: "stop5", play: "第1天買，第6天只賣一半，第7天全賣", plan: at({ 1: "buy", 6: "sell", 7: "sellAll" }), worth: 91, stars: 2, title: "有用到離開的方法" },
  { id: "stop5", play: "第1天買，第8天才全賣", plan: at({ 1: "buy", 8: "sellAll" }), worth: 86, stars: 2, title: "有用到離開的方法" },
  { id: "stop5", play: "第1天買，一直抱到第10天", plan: at({ 1: "buy" }), worth: 80.5, stars: 1, title: "一直抱到最後" },
  { id: "stop5", play: "第1天買，第6天跌破後再加碼", plan: at({ 1: "buy", 6: "buy" }), worth: 75.9, stars: 1, title: "跌破還加碼" },
  { id: "stop5", play: "完全不買", plan: at({}), worth: 100, stars: 2, title: "假錢還在口袋" },
];

for (const row of SINGLE) {
  test(`10 天預期結果：${row.id} ${row.play}`, () => {
    const out = replaySingle(levelById(row.id) as SingleSimLevel, row.plan);
    assert.equal(Math.round(out.worth * 10) / 10, row.worth, "最後總資產");
    assert.equal(out.grade.stars, row.stars, "星星");
    assert.equal(out.grade.title, row.title, "標題");
  });
}

const ice = (action: MultiMove["action"] = "buy"): MultiMove => ({ action, market: "ice" });
const soup = (action: MultiMove["action"] = "buy"): MultiMove => ({ action, market: "soup" });
const days = (moves: Record<number, MultiMove[]>) => Array.from({ length: 10 }, (_, index) => moves[index + 1] ?? []);

const MULTI: Array<{ play: string; plan: MultiMove[][]; worth: number; stars: number; title: string }> = [
  { play: "第1天兩攤各買一點，抱到底", plan: days({ 1: [ice(), soup()] }), worth: 95.2, stars: 3, title: "兩個攤都顧到了" },
  { play: "第4天才兩攤都買", plan: days({ 4: [ice(), soup()] }), worth: 99.7, stars: 3, title: "兩個攤都顧到了" },
  { play: "只買冰品（第1天）", plan: days({ 1: [ice()] }), worth: 86.8, stars: 1, title: "I-Goose 被大太陽曬得直搧翅膀" },
  { play: "只買冰品，第2、3天加碼", plan: days({ 1: [ice()], 2: [ice()], 3: [ice()] }), worth: 73.5, stars: 1, title: "I-Goose 被大太陽曬得直搧翅膀" },
  { play: "只買熱湯（第1天）", plan: days({ 1: [soup()] }), worth: 121, stars: 2, title: "這次剛好是熱湯" },
  { play: "第1天冰品，第5天才補熱湯", plan: days({ 1: [ice()], 5: [soup()] }), worth: 94, stars: 2, title: "等天氣揭曉才換邊" },
  { play: "第1天冰品，第5天全賣冰品換熱湯", plan: days({ 1: [ice()], 5: [ice("sellAll"), soup()] }), worth: 114.4, stars: 2, title: "等天氣揭曉才換邊" },
  { play: "完全不買", plan: days({}), worth: 100, stars: 2, title: "現金小籃子還在" },
];

for (const row of MULTI) {
  test(`10 天預期結果：mix5 ${row.play}`, () => {
    const out = replayMulti(levelById("mix5") as MultiSimLevel, row.plan);
    assert.equal(Math.round(out.worth * 10) / 10, row.worth, "最後總資產");
    assert.equal(out.grade.stars, row.stars, "星星");
    assert.equal(out.grade.title, row.title, "標題");
  });
}
