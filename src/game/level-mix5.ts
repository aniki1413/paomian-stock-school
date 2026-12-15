import { gradeWeekendMarket } from "./logic";
import { MIX5_DAYS } from "./sim-days-10";
import type { Level } from "./types";

export const LEVEL_MIX5: Level = {
  id: "mix5",
  chapter: "mix",
  title: "週末市集",
  blurb: "兩個攤一起顧",
  notes: [
    "兩個攤都顧一點，比把假錢全押在今天最熱鬧的那一個穩。",
    "現金也是小籃子。",
    "天氣會變，沒有人能先保證哪一邊贏。"
  ],
  stock: "週末市集",
  story: "週末市集開張了。一邊是邪仔的冰品攤，一邊是泡麵的熱湯攤。里長伯幫忙顧帳，里幹事負責看天氣牌子。I-Goose 一看到大太陽，就只想買冰；OHRU 卻說，兩個攤都看過，本貓才睜眼。接下來十天，天氣可能會變。同一天可以兩個攤都操作。這是假錢，不是叫你真的去擺兩個攤。",
  beats: [
    "週末市集開張了。一邊是邪仔的冰品攤，一邊是泡麵的熱湯攤。里長伯幫忙顧帳，里幹事負責看天氣牌子。",
    "I-Goose 一看到大太陽，就只想買冰。OHRU 卻說，兩個攤都看過，本貓才睜眼。",
    "接下來十天，天氣可能會變。同一天可以兩個攤都操作，也可以把現金留著。這是假錢。"
  ],
  simKind: "multi",
  markets: [
    {
      id: "ice",
      name: "邪仔冰品",
      short: "冰品"
    },
    {
      id: "soup",
      name: "泡麵熱湯",
      short: "熱湯"
    }
  ],
  days: MIX5_DAYS,
  grade: gradeWeekendMarket
}
