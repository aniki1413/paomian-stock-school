import type { Candle, PriceLine } from "./types";

/** 交易理由筆記：按下買或賣之前先選一個理由，結算時對照當天的圖回顧。 */
export type ReasonId = "trend" | "cheap" | "fomo" | "line" | "dividend" | "weak" | "scared" | "profit" | "rule";

export type ReasonCtx = {
  candle: Candle;
  volume: number;
  prevVolume?: number;
  lines?: PriceLine[];
  ma5?: number | null;
  /** 手上這檔的平均成本（還沒有股票時是 undefined）。 */
  avgCost?: number;
  /** 後面還有除息日。 */
  dividendAhead?: boolean;
};

export type ReasonEntry = {
  day: number;
  action: "buy" | "sell";
  market?: string;
  reasonId: ReasonId;
  label: string;
  ok: boolean;
  feedback: string;
};

export const REASON_LABEL: Record<ReasonId, string> = {
  trend: "紅 K，柱子也變高了",
  cheap: "跌了一段，想撿便宜",
  fomo: "大家都在買，怕來不及",
  line: "收盤站在五日線上面",
  dividend: "想在除息前當股東，領股利",
  weak: "綠 K，柱子又高，想賣的人變多",
  scared: "看到綠 K 就有點怕",
  profit: "比買的時候貴，先收一點",
  rule: "碰到出發前說好的價錢",
};

const isUpCandle = (c: Candle) => c.c > c.o;
const isDownCandle = (c: Candle) => c.c < c.o;

function busier(ctx: ReasonCtx) {
  return ctx.prevVolume === undefined ? ctx.volume >= 60 : ctx.volume >= ctx.prevVolume;
}

export function reasonOptions(
  action: "buy" | "sell",
  level: { hasLines: boolean; hasMa: boolean; hasDividend: boolean },
): ReasonId[] {
  if (action === "buy") {
    const list: ReasonId[] = ["trend", "cheap", "fomo"];
    if (level.hasMa) list.push("line");
    if (level.hasDividend) list.push("dividend");
    return list;
  }
  const list: ReasonId[] = ["weak", "scared", "profit"];
  if (level.hasLines) list.push("rule");
  return list;
}

/** 每天換一種排列，避免孩子記位置。 */
export function arrangeReasons(list: ReasonId[], seed: number): ReasonId[] {
  const out = [...list];
  let x = (seed * 9301 + 49297) % 233280;
  for (let i = out.length - 1; i > 0; i -= 1) {
    x = (x * 9301 + 49297) % 233280;
    const j = x % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function reviewReason(id: ReasonId, ctx: ReasonCtx): { ok: boolean; feedback: string } {
  const up = isUpCandle(ctx.candle);
  const down = isDownCandle(ctx.candle);
  switch (id) {
    case "trend":
      if (up && busier(ctx)) return { ok: true, feedback: "圖上真的是紅 K，柱子也變高，這是看圖做的決定。" };
      if (up) return { ok: false, feedback: "這天是紅 K，可是柱子沒有變高，熱鬧程度還要再看看。" };
      return { ok: false, feedback: "這天其實不是紅 K。下次先看清楚顏色，再說理由。" };
    case "cheap":
      if (up) return { ok: false, feedback: "這天是紅 K，價錢其實在漲，不是變便宜。" };
      if (busier(ctx)) return { ok: false, feedback: "綠 K 配上高柱子，想賣的人還很多。跌一段就撿，常常還會再跌。" };
      return { ok: true, feedback: "價跌但柱子變矮，比較像休息。不過要先確定原本是往上的路，不是一路往下。" };
    case "fomo":
      return { ok: false, feedback: "「怕來不及」是心情，不是圖上看到的東西。下次說說看，圖上看到了什麼。" };
    case "line":
      if (ctx.ma5 != null && ctx.candle.c > ctx.ma5) return { ok: true, feedback: "收盤真的在五日線上面，這是跟著路線的理由。提示，不是保證。" };
      return { ok: false, feedback: "這天收盤其實在五日線下面，路線還沒轉強。" };
    case "dividend":
      if (ctx.dividendAhead) return { ok: true, feedback: "後面還有除息日，現在當股東就領得到。不過價錢也會在除息那天扣掉股利。" };
      return { ok: false, feedback: "除息日已經過了，這時候買，這次的股利領不到。" };
    case "weak":
      if (down && busier(ctx)) return { ok: true, feedback: "圖上真的是綠 K 配高柱子，想賣的人變多，這是看圖做的決定。" };
      if (down) return { ok: false, feedback: "是綠 K 沒錯，可是柱子變矮了，比較像休息。" };
      return { ok: false, feedback: "這天其實不是綠 K。下次先看清楚顏色，再說理由。" };
    case "scared":
      if (down && !busier(ctx)) return { ok: false, feedback: "價跌量縮常常只是休息。會怕很正常，但先看柱子再決定。" };
      if (down) return { ok: false, feedback: "會怕很正常。這天是綠 K 配高柱子，下次可以直接說「想賣的人變多」，那才是看到的理由。" };
      return { ok: false, feedback: "這天不是綠 K。是心裡的怕在說話，不是圖在說話。" };
    case "profit":
      if (ctx.avgCost !== undefined && ctx.candle.c > ctx.avgCost) return { ok: true, feedback: "收盤比你買的平均價錢高，先收一點放進口袋，是一種方法。" };
      return { ok: false, feedback: "現在的價錢沒有比你買的時候高，這不是賺到，是賠著賣。" };
    case "rule": {
      const prices = (ctx.lines ?? []).map((line) => line.price);
      const hit = prices.length > 0 && (ctx.candle.c >= Math.max(...prices) || ctx.candle.c <= Math.min(...prices));
      if (hit) return { ok: true, feedback: "收盤真的碰到說好的價錢，照約定做，是很好的習慣。" };
      return { ok: false, feedback: "這天收盤還在兩條線中間，還沒碰到說好的價錢。" };
    }
  }
}
