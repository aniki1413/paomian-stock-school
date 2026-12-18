import type { Candle, Grade, SimGradeInput } from "./types";

export const START_CASH = 100;

export function isUp(c: Candle) {
  return c.c > c.o;
}

export function isDown(c: Candle) {
  return c.c < c.o;
}

export function yuan(n: number) {
  return n.toLocaleString("zh-TW", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
}

export function starsForQuiz(correct: number, total: number): 1 | 2 | 3 {
  if (total <= 0) return 3;
  const ratio = correct / total;
  if (ratio >= 0.999) return 3;
  if (ratio >= 0.6) return 2;
  return 1;
}

export function quizPoints(correctFlags: boolean[]) {
  let combo = 0;
  let points = 0;
  let best = 0;
  for (const ok of correctFlags) {
    if (ok) {
      combo += 1;
      best = Math.max(best, combo);
      points += 100 + (combo - 1) * 40;
    } else {
      combo = 0;
    }
  }
  return { points, best };
}

export type Portfolio = {
  cash: number;
  shares: number;
};

export type TradeResult = Portfolio & {
  bought: number;
  sold: number;
  note: string;
};

function money(n: number) {
  return Math.round(n * 100) / 100;
}

export function trade(
  state: Portfolio,
  action: "buy" | "hold" | "sell" | "sellAll",
  price: number,
): TradeResult {
  if (action === "buy") {
    const half = Math.floor((state.cash * 0.5) / price);
    const n = half >= 1 ? half : state.cash >= price ? 1 : 0;
    if (n < 1) {
      return {
        ...state,
        bought: 0,
        sold: 0,
        note: `一份要 ${yuan(price)} 元，你現在只有 ${yuan(state.cash)} 元，所以今天買不了。`,
      };
    }
    const cost = money(n * price);
    const cash = money(state.cash - cost);
    return {
      cash,
      shares: state.shares + n,
      bought: n,
      sold: 0,
      note: `買進 ${n} 份，花了 ${yuan(cost)} 元。還剩下 ${yuan(cash)} 元。`,
    };
  }
  if (action === "sell" || action === "sellAll") {
    if (state.shares <= 0) {
      return { ...state, bought: 0, sold: 0, note: "還沒有股票可以賣，就先看看。" };
    }
    const n = action === "sellAll" ? state.shares : Math.max(1, Math.ceil(state.shares / 2));
    const got = money(n * price);
    const left = state.shares - n;
    return {
      cash: money(state.cash + got),
      shares: left,
      bought: 0,
      sold: n,
      note:
        left === 0
          ? `全部賣掉 ${n} 份，拿回 ${yuan(got)} 元。`
          : `賣掉一部分，${n} 份，拿回 ${yuan(got)} 元。還留著 ${left} 份。`,
    };
  }
  return { ...state, bought: 0, sold: 0, note: "今天先看看，現金和股票都沒有動。" };
}

export function equity(state: Portfolio, price: number) {
  return money(state.cash + state.shares * price);
}

function sellPhrase(input: SimGradeInput) {
  if (input.sellCount <= 0) return "none" as const;
  if (input.sharesLeft <= 0) return "all" as const;
  return "part" as const;
}

/** 甜甜果汁的休息日（第 3、6、9 天）：綠 K、柱子變矮。 */
export const JUICE_REST_DAYS = [2, 5, 8];

export function gradeJuice(input: SimGradeInput): Grade {
  const gain = input.equity / input.start;
  const exits = input.fullExit ?? [];
  const dumpedOnRest = JUICE_REST_DAYS.some((day) => input.actions[day] === "sell" && exits[day] === true);
  const dumpText = "你在休息日把股票全部賣掉，少吃到後面的上漲。價跌但量縮，常常只是休息。";
  if (input.buyCount === 0) {
    return {
      stars: 1,
      title: "果汁跑掉了",
      comment: "這段故事整體是上漲。你都沒有買，也很安全，但也會錯過果汁店漲上去。可以試著先買一點點。",
    };
  }
  if (gain >= 1.1 && !dumpedOnRest) {
    return {
      stars: 3,
      title: "跟上漲勢",
      comment: "甜甜果汁整體往上。休息日那幾根小綠 K 沒有把你嚇跑，這就是價跌量縮時可以先抱著看看。",
    };
  }
  if (gain >= 1.03) {
    return {
      stars: 2,
      title: "有甜到一點",
      comment: dumpedOnRest ? dumpText : "有賺到一些。上漲的路上會休息，休息時成交量常常變小，不一定要全部賣掉。",
    };
  }
  const sold = sellPhrase(input);
  const restTip = "休息日（第 3、6、9 天）綠 K 但柱子矮，常常只是休息，不要全賣光。";
  return {
    stars: 1,
    title: "果汁跑掉了",
    comment:
      sold === "all"
        ? `你把買過的股票全部賣掉了。${restTip}`
        : sold === "part"
          ? `你有賣掉一部分，手上還留著一些。${restTip}`
          : `這段如果沒跟上漲勢，可以再看看那幾根小綠 K。${restTip}`,
  };
}

export function gradeRain(input: SimGradeInput): Grade {
  const gain = input.equity / input.start;
  const sold = sellPhrase(input);
  if (input.buyCount === 0) {
    return {
      stars: 3,
      title: "傘先收著",
      comment: "一路綠 K 又大量，是很多人急著賣。你沒有買，把現金留著，不買也是正確答案。",
    };
  }
  if (gain >= 0.92) {
    return {
      stars: 2,
      title: "只淋到小雨",
      comment:
        sold === "all"
          ? "你有買，後來又全部賣掉。下跌又大量時，少買、或先不買，會比較穩。"
          : sold === "part"
            ? "你有買一點，也賣掉一部分，手上還留著一些。下跌又大量時，先少買、或先不買。"
            : "你有買一點，而且都沒有賣。沒有把假錢全部投進去。下跌又大量時，先少買、或先不買。",
    };
  }
  return {
    stars: 1,
    title: "雨有點大",
    comment:
      sold === "none"
        ? "你只買沒有賣。連續下跌而且柱子很高，代表很多人在賣。下次可以多按「先看看」，現金也是一種持有。"
        : sold === "part"
          ? "你賣掉一部分，手上還留著一些。連續下跌而且柱子很高，代表很多人在賣。下次可以多按「先看看」。"
          : "你後來把買過的股票全部賣掉了。連續下跌而且柱子很高，代表很多人在賣。下次可以先不要買。",
  };
}

export function gradeMarble(input: SimGradeInput): Grade {
  const gain = input.equity / input.start;
  const busy = input.buyCount + input.sellCount;
  const sold = sellPhrase(input);
  const roundTrip = input.buyCount > 0 && input.sellCount > 0;
  const cashLeft = input.cashLeft;
  const cashThin =
    input.buyCount > 0 && sold === "none" && cashLeft !== undefined && cashLeft <= input.start * 0.3;
  if (busy <= 3 && gain >= 0.97 && !roundTrip) {
    return {
      stars: 3,
      title: "彈珠看久一點",
      comment: cashThin
        ? `價錢在小區間跳、看不出明確的方向。你只買沒有賣，可是口袋只剩 ${yuan(cashLeft ?? 0)} 元，幾乎都換成彈珠了。`
        : input.buyCount === 0
          ? "價錢在小區間跳、看不出明確的方向。你幾乎沒有買賣，這就是橫盤時的好習慣。"
          : "價錢在小區間跳、看不出明確的方向。你只買沒有賣，沒有進進出出。",
    };
  }
  if (busy <= 3 && gain >= 0.97 && roundTrip) {
    return {
      stars: 3,
      title: "彈珠看久一點",
      comment:
        sold === "part"
          ? "價錢在小區間跳。你有賣掉一部分，手上還留著一些，沒有忙著全部進出。"
          : "價錢在小區間跳。你最後把股票全部賣掉了。動作還不多，橫盤時可以再更少動一點。",
    };
  }
  if (gain >= 0.97) {
    if (cashThin) {
      return {
        stars: 2,
        title: "現金快見底了",
        comment: `你只買沒有賣，不是進進出出。可是口袋只剩 ${yuan(cashLeft ?? 0)} 元，假錢幾乎都換成彈珠了。橫盤時少買一點，現金也可以留著。`,
      };
    }
    return {
      stars: 2,
      title: "錢還在口袋",
      comment: roundTrip
        ? sold === "part"
          ? "資產差不多守住了。你有賣掉一部分，還留著一些。橫盤時這樣來回，真實世界還有手續費，更不划算。"
          : "資產差不多守住了。你把買過的股票全部賣掉了。橫盤時進進出出很忙，真實世界還有手續費。"
        : "資產差不多守住了。你只買沒有賣，不是進進出出。橫盤時少買一點也很好。",
    };
  }
  return {
    stars: 1,
    title: "追著彈珠跑",
    comment: cashThin
      ? `你只買沒有賣，口袋只剩 ${yuan(cashLeft ?? 0)} 元。價錢上下晃、看不出方向時，一直買很容易把現金用完。下次多按「先看看」。`
      : sold === "none"
        ? "你只買沒有賣。價錢上下晃、看不出方向時，一直買很容易把錢買少。下次多按「先看看」。"
        : sold === "part"
          ? "你賣掉一部分，手上還留著一些。看不出方向時來回做，容易把錢晃少。下次多按「先看看」。"
          : "你買了又全部賣掉。看不出方向時忙著進出，容易把錢晃少。下次多按「先看看」。",
  };
}

const BREAKFAST_TIP = "不要一次把錢全部買完。";

export function gradeMaBreakfast(input: SimGradeInput): Grade {
  const grade = gradeBreakfastPath(input);
  if (input.minCash === undefined || input.minCash >= input.start * 0.3) return grade;
  if (grade.stars === 3) {
    return { stars: 2, title: "有上車，但錢放太滿", comment: `${grade.comment}${BREAKFAST_TIP}` };
  }
  return {
    stars: grade.stars,
    title: grade.title,
    comment: grade.comment.includes(BREAKFAST_TIP) ? grade.comment : `${grade.comment}${BREAKFAST_TIP}`,
  };
}

function gradeBreakfastPath(input: SimGradeInput): Grade {
  const t = input.equity / input.start;
  if (input.buyCount === 0) {
    return {
      stars: 1,
      title: "車推走了",
      comment: "早餐車後面這段有漲也有跌。一直觀望很安全，也可以在收盤站上均線、路線轉強時，試著先買一點點，轉弱時再離開。",
    };
  }
  const boughtEarly = input.actions.slice(0, 3).includes("buy");
  const soldOnCross = input.actions[2] === "sell";
  const soldOnRest = input.actions[4] === "sell";
  const leftOnWeak = input.actions[7] === "sell" || input.actions[8] === "sell";
  if (boughtEarly && !soldOnCross && !soldOnRest && leftOnWeak && t >= 1.03) {
    return {
      stars: 3,
      title: "跟著路線走",
      comment:
        "你在路線轉強時上車，第五天那根小綠 K 沒有把你嚇跑；第八天大綠 K 收盤跌到五日線下面，你又懂得先減碼離開。這就是跟著路線走。提示，不是保證。",
    };
  }
  if (t >= 1) {
    return {
      stars: 2,
      title: "有吃到蛋餅",
      comment:
        soldOnCross || soldOnRest
          ? "有賺到一些，可是在交叉或休息的那天賣掉，少吃了後面那一截。第八天跌破五日線再離開，會更漂亮。"
          : !leftOnWeak
            ? "有賺到，但第八、九天跌到五日線下面時沒有減碼，賺的差一點又吐回去。"
            : "有跟上一部分。路線轉強時愈早練習買一點，愈容易吃到蛋餅的香味。",
    };
  }
  const firstBuy = input.actions.indexOf("buy");
  if (firstBuy >= 5) {
    return {
      stars: 1,
      title: "追高被套",
      comment: "第七天最熱鬧才買，後面三天一路往下。看到熱鬧就買，容易買在最高。",
    };
  }
  return {
    stars: 1,
    title: "轉弱時沒出場",
    comment: "一路拿到最後。第八天大綠 K 配大量、收盤跌到五日線下面，是提醒，可以先賣一部分。拿到最後，賺的又吐回去。",
  };
}

/** 貼紙小攤：第 6 天（index 5）收盤 8.4 跌破停損 8.5。 */
export const STICKER_BREAK_DAY = 5;

export function gradeStickerStall(input: SimGradeInput): Grade {
  const exits = input.fullExit ?? [];
  const buysAfterBreak = input.actions.slice(STICKER_BREAK_DAY).includes("buy");
  // 跌破那天結束時手上已經沒有股票，才算照約定離開。
  const leftInTime = input.sellCount > 0 && exits[STICKER_BREAK_DAY] === true;
  if (input.buyCount > 0 && leftInTime && !buysAfterBreak) {
    const lead = input.equity >= input.start ? "你照約定收下甜頭，守住了假錢。" : "你照約定離開，小虧比大虧好。";
    return {
      stars: 3,
      title: "說好就照著做",
      comment: `${lead}停損 8.5、停利 12 是出發前就說好的。跌破以後沒有再加碼，假錢的傷被停在比較小的地方。這仍是假錢，不是保證每次都這樣。`,
    };
  }
  if (input.buyCount === 0) {
    return {
      stars: 2,
      title: "假錢還在口袋",
      comment: "現金留著很安全，撲滿沒有受傷。不過這次想練習的是離開的方法，下次可以買一點點，漲到 12 先收、跌破 8.5 就全部離開。",
    };
  }
  if (buysAfterBreak) {
    return {
      stars: 1,
      title: "跌破還加碼",
      comment:
        "第六天已經跌破 8.5 還繼續買，小傷容易變大傷。照約定離開的人，虧得比一直抱著、或跌破還加碼的人少。下次看到停損就按「全部賣掉」。",
    };
  }
  if (input.sellCount === 0) {
    return {
      stars: 1,
      title: "一直抱到最後",
      comment: "一路拿到最後都沒有離開，跌破 8.5 之後還在往下。照約定在跌破時全部賣掉，虧得會少一截。小虧比大虧好。",
    };
  }
  const leftLate = exits.slice(STICKER_BREAK_DAY + 1).some(Boolean);
  return {
    stars: 2,
    title: "有用到離開的方法",
    comment: leftLate
      ? "你後來有把剩下的賣掉，方向對了。如果在剛跌破 8.5 的那天就全部離開，傷會更小。小虧比大虧好。"
      : "你有賣掉一部分。如果還留著、又跌破 8.5，可以按「全部賣掉」一次離開，不必只賣一半。",
  };
}

export function gradeWeekendMarket(input: SimGradeInput): Grade {
  const types = new Set(input.boughtTypes ?? []);
  const boughtBoth = types.has("ice") && types.has("soup");
  const onlyIce = types.has("ice") && !types.has("soup");
  const onlySoup = types.has("soup") && !types.has("ice");
  const heldEarly = input.heldBothBeforeChange === true;
  return withMarketEnding(gradeWeekendBody(input, { boughtBoth, onlyIce, onlySoup, heldEarly }));
}

function withMarketEnding(grade: Grade): Grade {
  const ending = "分散投資這章走完了，下一章「股利」在等你。";
  if (grade.comment.includes(ending)) return grade;
  return { ...grade, comment: `${grade.comment}${ending}` };
}

function gradeWeekendBody(
  input: SimGradeInput,
  flags: { boughtBoth: boolean; onlyIce: boolean; onlySoup: boolean; heldEarly: boolean },
): Grade {
  if (input.buyCount === 0) {
    return {
      stars: 2,
      title: "現金小籃子還在",
      comment: "假錢都留在口袋，沒有被天氣晃到，這也是一種答案。不過這次想練習的是變天前兩個攤都先顧一點。",
    };
  }
  if (flags.heldEarly) {
    return {
      stars: 3,
      title: "兩個攤都顧到了",
      comment:
        "變天以前，冰品和熱湯你都有拿著。這才是分散，不是等天氣揭曉再換邊。這次熱湯後來比較甜、冰品比較淡，出發前沒有人能先知道。假錢練習，不是保證每次分散都賺最多。OHRU 會睜一眼。",
    };
  }
  if (input.chasedWeather) {
    return {
      stars: 2,
      title: "等天氣揭曉才換邊",
      comment: "這是猜天氣，不是分散。變天以後才把兩個攤都補上，是追著天氣跑。要在變天前就兩邊都有一點，才算把雞蛋分開放。",
    };
  }
  if (flags.onlyIce) {
    return {
      stars: 1,
      title: "I-Goose 被大太陽曬得直搧翅膀",
      comment: "大太陽時只顧著冰品，變天以後假錢會一起被晃到。下次兩個攤都看過再決定，現金也可以留一點。",
    };
  }
  if (flags.onlySoup) {
    return {
      stars: 2,
      title: "這次剛好是熱湯",
      comment: "熱湯這次漲了，假錢有變多或守得還可以。可是如果天氣一直熱下去，只顧熱湯會跟這次的冰品一樣難過。下次變天前兩個攤都練看看。",
    };
  }
  if (flags.boughtBoth) {
    return {
      stars: 2,
      title: "有試著分開放",
      comment: "兩個攤都碰過，可是變天前沒有同時拿在手上。要在天氣揭曉前兩邊都還在，才算這次要練的分散。現金也可以留一點。",
    };
  }
  return {
    stars: 1,
    title: "籃子還有點斜",
    comment: "分散不是為了追今天最亮的那個攤。下次可以在變天前一邊買一點、一邊留一點現金。",
  };
}

/** 豆花舖除息：第 5 天（index 4）除息。 */
export const TOFU_EX_DAY = 4;

export function gradeTofuDividend(input: SimGradeInput): Grade {
  const got = input.dividendCash ?? 0;
  if (input.buyCount === 0) {
    return {
      stars: 1,
      title: "還沒當股東",
      comment: "這關想練的是領股利。一股都沒有，就領不到。可以在除息前先買一點點，當一次小小股東。",
    };
  }
  if (input.heldIntoDividend) {
    if (input.actions[TOFU_EX_DAY] === "sell") {
      return {
        stars: 2,
        title: "被除息嚇到",
        comment: `你領到 ${yuan(got)} 元股利，可是除息那天看到價錢變低就賣了。價錢少掉的部分，其實已經變成股利放進現金，不用急著跑。`,
      };
    }
    return {
      stars: 3,
      title: "領到股利的股東",
      comment: `你在除息前就是股東，領到 ${yuan(got)} 元股利。除息那天價錢變低，你沒有被嚇跑。這次剛好有填息，真實世界不一定會填回來。`,
    };
  }
  const firstBuy = input.actions.indexOf("buy");
  if (firstBuy >= 0 && firstBuy < TOFU_EX_DAY) {
    return {
      stars: 2,
      title: "提早下車",
      comment: "你在除息前就把股票賣光了，這次的股利沒有領到。想領股利，第四天收盤時要還拿著。",
    };
  }
  return {
    stars: 2,
    title: "晚了一步",
    comment: "你是在除息以後才買，這次的股利領不到。想領股利，最晚要在除息前一天收盤時拿著。",
  };
}

/** 紅包分配挑戰的四個目標。 */
export function redEnvelopeGoals(alloc: Record<string, number>) {
  const save = alloc.save ?? 0;
  const spend = alloc.spend ?? 0;
  const share = alloc.share ?? 0;
  const practice = alloc.practice ?? 0;
  return {
    puzzle: spend >= 600,
    half: save + practice >= 1500,
    careful: practice <= save,
    share: share >= 100,
  };
}

/** 一年後的樣子：存錢罐每年多 2%；練習罐好年 +10%、普通年 +3%、壞年 −15%。 */
export function redEnvelopeYear(alloc: Record<string, number>) {
  const save = alloc.save ?? 0;
  const practice = alloc.practice ?? 0;
  const spend = alloc.spend ?? 0;
  return {
    save: Math.round(save * 1.02),
    practiceGood: Math.round(practice * 1.1),
    practiceNormal: Math.round(practice * 1.03),
    practiceBad: Math.round(practice * 0.85),
    puzzle: spend >= 600,
    pocket: Math.max(0, spend - 600),
  };
}

export function gradeRedEnvelope(alloc: Record<string, number>): Grade {
  const goals = redEnvelopeGoals(alloc);
  const met = Object.values(goals).filter(Boolean).length;
  const missing: string[] = [];
  if (!goals.puzzle) missing.push("拼圖要 600 元，花用罐不夠，這次買不到。");
  if (!goals.half) missing.push("存錢罐加練習罐不到 1,500 元，開學要用的錢可能不夠。");
  if (!goals.careful) missing.push("練習罐比存錢罐多，假錢練習會上上下下，放太多會晃得很厲害。");
  if (!goals.share) missing.push("分享罐空空的，放一點點給身邊的人也很好。");
  if (met === 4) {
    return {
      stars: 3,
      title: "紅包分得剛剛好",
      comment: "拼圖買得到，一半以上留下來，練習罐沒有放太滿，也記得分享。這就是先想目標、再分錢。",
    };
  }
  if (met === 3) {
    return { stars: 2, title: "差一點點", comment: `大部分目標都做到了。${missing.join("")}` };
  }
  return { stars: 1, title: "再分一次看看", comment: `先把目標一個一個對好。${missing.join("")}` };
}
