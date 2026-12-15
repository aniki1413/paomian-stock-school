import { START_CASH, equity, trade, type Portfolio } from "./logic";
import { REASON_LABEL, reviewReason, type ReasonEntry, type ReasonId } from "./reasons";
import type { Candle, Grade, MultiSimLevel, SimGradeInput, SingleSimLevel } from "./types";

/**
 * 模擬交易的純邏輯。畫面（level-play.tsx）和測試都走這裡，避免兩邊算法不一樣。
 */
export type SimAction = "buy" | "hold" | "sell" | "sellAll";
type Logged = "buy" | "hold" | "sell";

export type SingleState = {
  port: Portfolio;
  actions: Logged[];
  buyCount: number;
  sellCount: number;
  minCash: number;
  fullExit: boolean[];
  /** 手上股票的總成本，用來回顧「先收一點」的理由。 */
  cost: number;
  dividendCash: number;
  heldIntoDividend: boolean;
  journal: ReasonEntry[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function singleStart(): SingleState {
  return {
    port: { cash: START_CASH, shares: 0 },
    actions: [],
    buyCount: 0,
    sellCount: 0,
    minCash: START_CASH,
    fullExit: [],
    cost: 0,
    dividendCash: 0,
    heldIntoDividend: false,
    journal: [],
  };
}

/** 進入某一天：如果是除息日，開盤前還拿著的每一份先領股利。 */
export function singleEnterDay(level: SingleSimLevel, state: SingleState, dayIndex: number) {
  const per = level.days[dayIndex]?.dividend;
  if (!per || state.port.shares <= 0) return { state, note: null as string | null };
  const got = round2(per * state.port.shares);
  return {
    state: {
      ...state,
      port: { ...state.port, cash: round2(state.port.cash + got) },
      dividendCash: round2(state.dividendCash + got),
      heldIntoDividend: true,
    },
    note: `今天除息。你手上 ${state.port.shares} 份，每份領到 ${per} 元股利，一共 ${got} 元放進現金。`,
  };
}

export function avgCostOf(cost: number, shares: number) {
  return shares > 0 ? cost / shares : undefined;
}

export function maAt(closes: number[], index: number, days: number) {
  if (index + 1 < days) return null;
  let sum = 0;
  for (let i = index - days + 1; i <= index; i += 1) sum += closes[i];
  return sum / days;
}

/** 把歷史 + 已經走過的天數接起來，先算好均線，再只留最後 windowSize 根。 */
export function chartWindow(bars: Array<{ candle: Candle; volume: number }>, windowSize: number, withMa: boolean) {
  const closes = bars.map((bar) => bar.candle.c);
  const ma5 = closes.map((_, index) => maAt(closes, index, 5));
  const ma20 = closes.map((_, index) => maAt(closes, index, 20));
  const from = Math.max(0, bars.length - windowSize);
  return {
    candles: bars.slice(from).map((bar) => bar.candle),
    volumes: bars.slice(from).map((bar) => bar.volume),
    ma5: withMa ? ma5.slice(from) : undefined,
    ma20: withMa ? ma20.slice(from) : undefined,
  };
}

export function singleReasonCtx(level: SingleSimLevel, state: SingleState, dayIndex: number) {
  const day = level.days[dayIndex];
  const history = level.history ?? [];
  const bars = [...history, ...level.days.slice(0, dayIndex + 1)];
  const closes = bars.map((bar) => bar.candle.c);
  const prev = dayIndex > 0 ? level.days[dayIndex - 1].volume : history[history.length - 1]?.volume;
  return {
    candle: day.candle,
    volume: day.volume,
    prevVolume: prev,
    lines: level.lines,
    ma5: history.length ? maAt(closes, closes.length - 1, 5) : undefined,
    avgCost: avgCostOf(state.cost, state.port.shares),
    dividendAhead: level.days.slice(dayIndex + 1).some((item) => Boolean(item.dividend)),
  };
}

export function singleAct(
  level: SingleSimLevel,
  state: SingleState,
  dayIndex: number,
  action: SimAction,
  reason?: ReasonId,
) {
  const day = level.days[dayIndex];
  const ctx = singleReasonCtx(level, state, dayIndex);
  const result = trade(state.port, action, day.candle.c);
  const didBuy = result.bought > 0;
  const didSell = result.sold > 0;
  let cost = state.cost;
  if (didBuy) cost = round2(cost + result.bought * day.candle.c);
  if (didSell) cost = state.port.shares > 0 ? round2(cost * (result.shares / state.port.shares)) : 0;
  const journal = [...state.journal];
  if (reason && (didBuy || didSell)) {
    const review = reviewReason(reason, ctx);
    journal.push({ day: dayIndex, action: didBuy ? "buy" : "sell", reasonId: reason, label: REASON_LABEL[reason], ...review });
  }
  const next: SingleState = {
    ...state,
    port: { cash: result.cash, shares: result.shares },
    minCash: Math.min(state.minCash, result.cash),
    fullExit: [...state.fullExit, result.shares === 0],
    actions: [...state.actions, didBuy ? "buy" : didSell ? "sell" : "hold"],
    buyCount: state.buyCount + (didBuy ? 1 : 0),
    sellCount: state.sellCount + (didSell ? 1 : 0),
    cost,
    journal,
  };
  return { state: next, note: result.note, didTrade: didBuy || didSell };
}

export function singleFinish(level: SingleSimLevel, state: SingleState) {
  const last = level.days[level.days.length - 1].candle.c;
  const worth = equity(state.port, last);
  const input: SimGradeInput = {
    start: START_CASH,
    equity: worth,
    buyCount: state.buyCount,
    sellCount: state.sellCount,
    sharesLeft: state.port.shares,
    actions: state.actions,
    minCash: state.minCash,
    cashLeft: state.port.cash,
    fullExit: state.fullExit,
    dividendCash: state.dividendCash,
    heldIntoDividend: state.heldIntoDividend,
  };
  const grade: Grade = level.grade(input);
  return { input, worth, grade, pnl: round2(worth - START_CASH) };
}

/** 測試用：照一份「每天做什麼」的清單把整關跑完。 */
export function replaySingle(level: SingleSimLevel, plan: SimAction[]) {
  let state = singleStart();
  level.days.forEach((_, dayIndex) => {
    state = singleEnterDay(level, state, dayIndex).state;
    state = singleAct(level, state, dayIndex, plan[dayIndex] ?? "hold").state;
  });
  return { ...singleFinish(level, state), state };
}

export type MultiState = {
  cash: number;
  shares: Record<string, number>;
  cost: Record<string, number>;
  actions: Logged[];
  buyCount: number;
  sellCount: number;
  boughtTypes: string[];
  firstBuy: Record<string, number>;
  heldBoth: boolean;
  moved: boolean;
  journal: ReasonEntry[];
};

export function multiStart(): MultiState {
  return {
    cash: START_CASH,
    shares: {},
    cost: {},
    actions: [],
    buyCount: 0,
    sellCount: 0,
    boughtTypes: [],
    firstBuy: {},
    heldBoth: false,
    moved: false,
    journal: [],
  };
}

export function changeDayOf(level: MultiSimLevel) {
  return level.days.findIndex((item) => item.weather.includes("變天"));
}

export function multiReasonCtx(level: MultiSimLevel, state: MultiState, dayIndex: number, marketId: string) {
  const bar = level.days[dayIndex].markets[marketId];
  return {
    candle: bar.candle,
    volume: bar.volume,
    prevVolume: dayIndex > 0 ? level.days[dayIndex - 1].markets[marketId].volume : undefined,
    avgCost: avgCostOf(state.cost[marketId] ?? 0, state.shares[marketId] ?? 0),
  };
}

export function multiAct(
  level: MultiSimLevel,
  state: MultiState,
  dayIndex: number,
  action: "buy" | "sell" | "sellAll",
  marketId: string,
  reason?: ReasonId,
) {
  const market = level.markets.find((item) => item.id === marketId);
  const price = level.days[dayIndex].markets[marketId].candle.c;
  const held = state.shares[marketId] ?? 0;
  const ctx = multiReasonCtx(level, state, dayIndex, marketId);
  const result = trade({ cash: state.cash, shares: held }, action, price);
  const didBuy = result.bought > 0;
  const didSell = result.sold > 0;
  let cost = state.cost[marketId] ?? 0;
  if (didBuy) cost = round2(cost + result.bought * price);
  if (didSell) cost = held > 0 ? round2(cost * (result.shares / held)) : 0;
  const journal = [...state.journal];
  if (reason && (didBuy || didSell)) {
    journal.push({
      day: dayIndex,
      action: didBuy ? "buy" : "sell",
      market: market?.short,
      reasonId: reason,
      label: REASON_LABEL[reason],
      ...reviewReason(reason, ctx),
    });
  }
  const next: MultiState = {
    ...state,
    cash: result.cash,
    shares: { ...state.shares, [marketId]: result.shares },
    cost: { ...state.cost, [marketId]: cost },
    buyCount: state.buyCount + (didBuy ? 1 : 0),
    sellCount: state.sellCount + (didSell ? 1 : 0),
    boughtTypes: didBuy && !state.boughtTypes.includes(marketId) ? [...state.boughtTypes, marketId] : state.boughtTypes,
    firstBuy: didBuy && state.firstBuy[marketId] === undefined ? { ...state.firstBuy, [marketId]: dayIndex } : state.firstBuy,
    moved: state.moved || didBuy || didSell,
    journal,
  };
  return { state: next, note: `${market?.short ?? ""}：${result.note}`, didTrade: didBuy || didSell };
}

export function multiEndDay(level: MultiSimLevel, state: MultiState, dayIndex: number) {
  const changeAt = changeDayOf(level);
  const heldBoth =
    changeAt > 0 && dayIndex === changeAt - 1
      ? level.markets.every((market) => (state.shares[market.id] ?? 0) > 0)
      : state.heldBoth;
  return {
    state: { ...state, heldBoth, actions: [...state.actions, state.moved ? "buy" : "hold"] as Logged[], moved: false },
    note: state.moved ? null : "今天先這樣，兩個攤都沒有動。",
  };
}

export function multiWorth(level: MultiSimLevel, state: MultiState, dayIndex: number) {
  const day = level.days[dayIndex];
  if (!day) return state.cash;
  const total = level.markets.reduce((sum, market) => sum + (state.shares[market.id] ?? 0) * day.markets[market.id].candle.c, state.cash);
  return round2(total);
}

export function multiFinish(level: MultiSimLevel, state: MultiState) {
  const worth = multiWorth(level, state, level.days.length - 1);
  const changeAt = changeDayOf(level);
  const late = (id: string) => state.firstBuy[id] !== undefined && changeAt >= 0 && state.firstBuy[id] >= changeAt;
  const ids = level.markets.map((market) => market.id);
  const chasedWeather = Boolean(
    ids.every((id) => state.firstBuy[id] !== undefined) && !state.heldBoth && ids.some((id) => late(id)),
  );
  const input: SimGradeInput = {
    start: START_CASH,
    equity: worth,
    buyCount: state.buyCount,
    sellCount: state.sellCount,
    sharesLeft: ids.reduce((sum, id) => sum + (state.shares[id] ?? 0), 0),
    actions: state.actions,
    boughtTypes: state.boughtTypes,
    cashLeft: state.cash,
    heldBothBeforeChange: state.heldBoth,
    chasedWeather,
  };
  return { input, worth, grade: level.grade(input), pnl: round2(worth - START_CASH) };
}

export type MultiMove = { action: "buy" | "sell" | "sellAll"; market: string };

export function replayMulti(level: MultiSimLevel, plan: MultiMove[][]) {
  let state = multiStart();
  level.days.forEach((_, dayIndex) => {
    for (const move of plan[dayIndex] ?? []) state = multiAct(level, state, dayIndex, move.action, move.market).state;
    state = multiEndDay(level, state, dayIndex).state;
  });
  return { ...multiFinish(level, state), state };
}
