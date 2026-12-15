import { gradeStickerStall } from "./logic";
import { STOP5_DAYS } from "./sim-days-10";
import type { Level } from "./types";

export const LEVEL_STOP5: Level = {
  id: "stop5",
  chapter: "stop",
  title: "貼紙小攤",
  blurb: "說好就照著做",
  notes: [
    "停利 12 元：可以先賣一部分，或全部賣掉。",
    "第六天收盤就跌破 8.5，還拿著就全部離開。",
    "跌破以後還加碼或一直抱著，會比停損虧得更多。"
  ],
  stock: "里幹事貼紙小攤",
  story: "里幹事把撲滿裡的假錢拿出來，擺一個貼紙小攤。出發前，全家圍著桌子說好：如果要買一點，停損設在 8.5 元，停利設在 12 元。漲到 12 可以先賣一部分，或全部賣掉；如果還拿著、又跌破 8.5，就按全部賣掉離開。泡麵爸爸有時想衝，邪仔把規則輕輕按在桌上：這兩句是寫給心跳很快的自己看的。I-Goose 在大家遵守約定時會揮翅膀；有人想把停損偷偷往下改，OHRU 就把眼睛閉上。這是假錢，不是叫你真的去擺攤。",
  beats: [
    "里幹事把撲滿裡的假錢拿出來，擺一個貼紙小攤。出發前全家說好：停損 8.5 元，停利 12 元。",
    "漲到 12 可以先賣一部分，或全部賣掉。如果還拿著、又跌破 8.5，就按全部賣掉離開。",
    "這兩句是寫給心跳很快的自己看的。I-Goose 守約時會揮翅膀。有人想把停損往下改，OHRU 就把眼睛閉上。這是假錢。"
  ],
  lines: [
    {
      price: 8.5,
      label: "停損 8.5"
    },
    {
      price: 12,
      label: "停利 12"
    }
  ],
  simKind: "single",
  days: STOP5_DAYS,
  grade: gradeStickerStall
}
