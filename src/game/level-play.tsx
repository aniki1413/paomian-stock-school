import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { ArrowLeft, RotateCcw, Star } from "lucide-react";
import { MarketChart } from "./charts";
import { CHAPTERS, levelById, nextLevelId } from "./content";
import { START_CASH, equity, quizPoints, redEnvelopeGoals, redEnvelopeYear, starsForQuiz, yuan } from "./logic";
import { arrangeQuiz } from "./quiz-order";
import { REASON_LABEL, arrangeReasons, reasonOptions, type ReasonId } from "./reasons";
import {
  chartWindow,
  multiAct,
  multiEndDay,
  multiFinish,
  multiStart,
  multiWorth,
  singleAct,
  singleEnterDay,
  singleFinish,
  singleStart,
  type MultiState,
  type SimAction,
  type SingleState,
} from "./sim-engine";
import { levelOpen, sumPoints } from "./save";
import { playTone, unlockAudio } from "./sfx";
import type { AttemptResult, Headline, Screen } from "./screens";
import type { ReasonEntry } from "./reasons";
import type { BudgetLevel, Level, MultiSimLevel, QuizLevel, SaveV1, SingleSimLevel, Step } from "./types";

function starHelp(total: number) {
  const two = Math.ceil(total * 0.6);
  return `全對 ${total} 題是 3 顆星，答對至少 ${two} 題是 2 顆星，再少也有 1 顆星。`;
}

export function LevelScreen({
  level,
  buddyName,
  buddyImg,
  muted,
  onExit,
  onDone,
}: {
  level: Level;
  buddyName: string;
  buddyImg: string;
  muted: boolean;
  onExit: () => void;
  onDone: (result: AttemptResult) => void;
}) {
  const [showHint, setShowHint] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState(false);
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-4">
      <header className="flex items-center gap-2">
        <button className="btn-ghost px-3" onClick={() => setLeaveAsk(true)} aria-label="回到地圖">
          <ArrowLeft className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black text-maroon">{CHAPTERS.find((item) => item.id === level.chapter)?.title}</p>
          <h2 className="truncate text-xl font-black">{level.title}</h2>
        </div>
        <button className="btn-ghost" onClick={() => setShowHint((value) => !value)}>
          {showHint ? "收起" : "重點整理"}
        </button>
      </header>
      {leaveAsk ? (
        <div className="sticker p-4">
          <p className="text-base font-black leading-snug">現在離開，這次的作答不會保存，確定嗎？</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button className="btn-ghost" onClick={() => setLeaveAsk(false)}>
              繼續作答
            </button>
            <button className="btn-main" onClick={onExit}>
              確定離開
            </button>
          </div>
        </div>
      ) : null}
      {showHint ? (
        <div className="sticker p-4">
          <p className="font-black text-maroon">重點整理</p>
          <ul className="mt-2 grid gap-2">
            {level.notes.map((line) => (
              <li key={line} className="text-base font-bold leading-snug">
                · {line}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {"days" in level ? (
        level.simKind === "multi" ? (
          <MultiSimRunner level={level} buddyName={buddyName} buddyImg={buddyImg} muted={muted} onDone={onDone} />
        ) : (
          <SimRunner level={level} buddyName={buddyName} buddyImg={buddyImg} muted={muted} onDone={onDone} />
        )
      ) : "budget" in level ? (
        <BudgetRunner level={level} buddyName={buddyName} buddyImg={buddyImg} muted={muted} onDone={onDone} />
      ) : (
        <QuizRunner level={level} buddyName={buddyName} buddyImg={buddyImg} muted={muted} onDone={onDone} />
      )}
    </section>
  );
}

function Speech({ name, img, text }: { name: string; img: string; text: string }) {
  return (
    <div className="flex items-end gap-2 overflow-visible">
      <img src={img} alt="" key={text} className="talk h-24 w-[4.5rem] shrink-0 object-contain object-bottom" />
      <div className="sticker rounded-bl-md px-3 py-2">
        <p className="text-sm font-black text-maroon">{name}</p>
        <p className="text-base font-bold leading-snug">{text}</p>
      </div>
    </div>
  );
}

function StepVisual({ step }: { step: Step }) {
  if (step.panels?.length) {
    const cols = step.panels.length >= 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2";
    return (
      <div className={`grid gap-2 ${cols}`}>
        {step.panels.map((panel) => (
          <div key={panel.title} className="min-w-0">
            <p className="mb-1 text-center text-base font-black">{panel.title}</p>
            <MarketChart candles={panel.candles} volumes={panel.volumes} />
          </div>
        ))}
      </div>
    );
  }
  if (!step.candles) return null;
  return (
    <MarketChart
      candles={step.candles}
      volumes={step.volumes}
      guide={step.kind === "teach" && step.guide}
      caption={step.kind === "quiz" ? step.caption : undefined}
      ma5={step.ma5}
      ma20={step.ma20}
      lines={step.lines}
    />
  );
}

function QuizRunner({
  level,
  buddyName,
  buddyImg,
  muted,
  onDone,
}: {
  level: QuizLevel;
  buddyName: string;
  buddyImg: string;
  muted: boolean;
  onDone: (result: AttemptResult) => void;
}) {
  const quizzes = useMemo(() => level.steps.filter((step) => step.kind === "quiz"), [level]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [flags, setFlags] = useState<boolean[]>([]);
  const [combo, setCombo] = useState(0);
  const [shake, setShake] = useState(false);
  const [order, setOrder] = useState<Record<number, string[]> | null>(null);
  const step = level.steps[index];
  useLayoutEffect(() => {
    // 整關一起排：正解位置打散，同一個位置不會連續超過 2 題。
    setOrder(arrangeQuiz(level.steps, Math.random));
  }, [level]);
  const choiceIds = order?.[index] ?? null;
  const choices =
    step?.kind === "quiz" && choiceIds
      ? choiceIds.flatMap((id) => {
          const choice = step.choices.find((item) => item.id === id);
          return choice ? [choice] : [];
        })
      : [];
  const quizOrder = step?.kind === "quiz" ? flags.length + (picked ? 0 : 1) : flags.length;

  function choose(id: string) {
    if (step.kind !== "quiz" || picked) return;
    unlockAudio();
    const ok = step.choices.find((choice) => choice.id === id)?.correct === true;
    setPicked(id);
    setFlags((prev) => [...prev, ok]);
    if (ok) {
      setCombo((value) => value + 1);
      playTone("ok", muted);
    } else {
      setCombo(0);
      setShake(true);
      playTone("no", muted);
    }
  }

  function next() {
    unlockAudio();
    if (index + 1 >= level.steps.length) {
      const correct = flags.filter(Boolean).length;
      const stars = starsForQuiz(correct, quizzes.length);
      const scored = quizPoints(flags);
      const need = Math.ceil(quizzes.length * 0.6);
      const quizIndexes = level.steps.flatMap((item, stepIndex) => (item.kind === "quiz" ? [stepIndex] : []));
      const wrongSteps = flags.flatMap((ok, flagIndex) => (ok ? [] : [quizIndexes[flagIndex]]));
      const headline: Headline = correct === 0 || (level.boss && stars < 2) ? "再練一次" : "過關";
      const comment =
        correct === 0
          ? level.boss
            ? `這次一題都還沒對。再練一次。答對至少 ${need} 題，下一章才會打開。`
            : "這次一題都還沒對。再練一次，看圖的時候慢一點就好。"
          : level.boss && stars < 2
            ? `小考再練一次。答對至少 ${need} 題，下一章才會打開。`
            : stars === 3
              ? "全部答對。這關的重點已經在你手上了。"
              : stars === 2
                ? "大多看懂了。錯的題目可以再玩一次，把星星補滿。"
                : "你把故事走完了。再挑戰一次，星星會變多。";
      onDone({
        stars,
        points: scored.points + stars * 80,
        comment,
        detail: `答對 ${correct}/${quizzes.length} · 最高連擊 ${scored.best}`,
        headline,
        correct,
        total: quizzes.length,
        wrongSteps,
      });
      return;
    }
    setIndex((value) => value + 1);
    setPicked(null);
    setShake(false);
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (step.kind === "quiz" && !picked && ["1", "2", "3"].includes(event.key)) {
        const choice = choices[Number(event.key) - 1];
        if (choice) choose(choice.id);
      } else if (event.key === "Enter" && (step.kind === "teach" || picked)) {
        next();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // choose/next close over latest state via render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, picked, index, flags, combo, choices]);

  const answered = step.kind === "quiz" && picked;
  const correctChoice = step.kind === "quiz" ? step.choices.find((choice) => choice.correct) : undefined;

  return (
    <div className={shake ? "shake" : "pop"}>
      <p className="mb-2 text-sm font-black text-muted">
        {step.kind === "quiz" ? `題目 ${Math.min(quizOrder, quizzes.length)}/${quizzes.length}` : "先看故事"}
        {combo >= 2 ? ` · 連擊 ${combo}` : ""}
      </p>
      <Speech name={buddyName} img={buddyImg} text={step.speech} />
      <div className="sticker mt-3 p-4">
        <StepVisual step={step} />
        <p className="mt-3 text-lg font-black leading-snug">{step.kind === "teach" ? step.body : step.prompt}</p>
      </div>
      {step.kind === "quiz" ? (
        <div className="mt-3 grid gap-2">
          {choices.map((choice, choiceIndex) => {
            const show = Boolean(picked);
            const good = show && choice.correct;
            const bad = show && picked === choice.id && !choice.correct;
            const dim = show && !choice.correct && picked !== choice.id;
            const mark = show && choice.correct ? "✓" : show && picked === choice.id ? "✗" : String(choiceIndex + 1);
            return (
              <button
                key={choice.id}
                className={`choice text-base ${good ? "choice-good" : ""} ${bad ? "choice-bad" : ""} ${dim ? "choice-dim" : ""}`}
                disabled={Boolean(picked)}
                onClick={() => choose(choice.id)}
              >
                <span className="mr-2 font-black">{mark}</span>
                {choice.label}
              </button>
            );
          })}
        </div>
      ) : null}
      {answered ? (
        <p className="sticker mt-3 px-4 py-3 text-base font-bold leading-snug" role="status">
          {picked === correctChoice?.id ? "答對了。" : "這次不對，記住這句就好。"} {step.explain}
        </p>
      ) : null}
      {step.kind === "teach" || picked ? (
        <button className="btn-main mt-3 w-full" onClick={next}>
          {index + 1 >= level.steps.length ? "看成績" : "下一題"}
        </button>
      ) : null}
    </div>
  );
}

function ReasonPicker({
  action,
  options,
  seed,
  onPick,
  onCancel,
}: {
  action: "buy" | "sell" | "sellAll";
  options: ReasonId[];
  seed: number;
  onPick: (id: ReasonId) => void;
  onCancel: () => void;
}) {
  const list = useMemo(() => arrangeReasons(options, seed), [options, seed]);
  return (
    <div className="sticker mt-3 p-4">
      <p className="text-lg font-black leading-snug">{action === "buy" ? "為什麼要買？" : "為什麼要賣？"}</p>
      <p className="mt-1 text-base font-bold leading-snug text-muted">選一個最像你的理由。結算時，會對照當天的圖一起回顧。</p>
      <div className="mt-3 grid gap-2">
        {list.map((id, index) => (
          <button key={id} className="choice text-base" onClick={() => onPick(id)}>
            <span className="mr-2 font-black">{index + 1}</span>
            {REASON_LABEL[id]}
          </button>
        ))}
        <button className="btn-ghost" onClick={onCancel}>
          先不要，回去再想想
        </button>
      </div>
    </div>
  );
}

function StatusNote({ text }: { text: string }) {
  return (
    <p className="sticker mt-3 px-4 py-3 text-base font-bold leading-snug" role="status">
      {text}
    </p>
  );
}

function SimRunner({
  level,
  buddyName,
  buddyImg,
  muted,
  onDone,
}: {
  level: SingleSimLevel;
  buddyName: string;
  buddyImg: string;
  muted: boolean;
  onDone: (result: AttemptResult) => void;
}) {
  const [dayIndex, setDayIndex] = useState(0);
  const [phase, setPhase] = useState<"intro" | "choose" | "reason" | "review">("intro");
  const [beat, setBeat] = useState(0);
  const [sim, setSim] = useState<SingleState>(singleStart);
  const [note, setNote] = useState("");
  const [dayNote, setDayNote] = useState<string | null>(null);
  const [pending, setPending] = useState<"buy" | "sell" | "sellAll" | null>(null);

  const beats = level.beats?.length ? level.beats : [level.story];
  const history = level.history ?? [];
  const seen = level.days.slice(0, dayIndex + (phase === "intro" ? 0 : 1));
  const day = level.days[dayIndex];
  const chart = chartWindow([...history, ...seen], history.length ? 20 : level.days.length, history.length > 0);
  const port = sim.port;
  const mark = seen.length ? equity(port, seen[seen.length - 1].candle.c) : START_CASH;
  const hasDividend = level.days.some((item) => Boolean(item.dividend));
  const reasonList = useMemo(
    () => ({
      buy: reasonOptions("buy", { hasLines: Boolean(level.lines?.length), hasMa: history.length > 0, hasDividend }),
      sell: reasonOptions("sell", { hasLines: Boolean(level.lines?.length), hasMa: history.length > 0, hasDividend }),
    }),
    [level, history.length, hasDividend],
  );

  function enter(index: number, from: SingleState) {
    const entered = singleEnterDay(level, from, index);
    setSim(entered.state);
    setDayNote(entered.note);
  }

  function ask(action: "buy" | "sell" | "sellAll") {
    unlockAudio();
    setPending(action);
    setPhase("reason");
  }

  function act(action: SimAction, reason?: ReasonId) {
    unlockAudio();
    const out = singleAct(level, sim, dayIndex, action, reason);
    setSim(out.state);
    setNote(out.note);
    setPending(null);
    playTone(out.didTrade || action === "hold" ? "ok" : "no", muted);
    setPhase("review");
  }

  function advance() {
    unlockAudio();
    if (dayIndex + 1 >= level.days.length) {
      const done = singleFinish(level, sim);
      const dividendText = sim.dividendCash > 0 ? ` · 領到股利 ${yuan(sim.dividendCash)} 元` : "";
      onDone({
        stars: done.grade.stars,
        points: done.grade.stars * 220 + (done.grade.stars === 3 ? 80 : 0),
        comment: `${done.grade.title}。${done.grade.comment}`,
        detail: `現金 ${yuan(port.cash)} 元 · 股票 ${port.shares} 份 · 總資產 ${yuan(done.worth)} 元${dividendText}`,
        headline: done.grade.stars === 3 ? "過關" : "再試試看",
        pnl: done.pnl,
        wrongSteps: [],
        journal: sim.journal,
      });
      return;
    }
    enter(dayIndex + 1, sim);
    setDayIndex((value) => value + 1);
    setPhase("choose");
  }

  function begin() {
    unlockAudio();
    if (beat + 1 < beats.length) {
      setBeat((value) => value + 1);
      return;
    }
    enter(0, sim);
    setPhase("choose");
  }

  const sellAllLabel = level.lines?.length ? "全部賣掉／照停損離開" : "全部賣掉";

  return (
    <div className="pop">
      <Speech
        name={buddyName}
        img={buddyImg}
        text={phase === "intro" ? beats[Math.min(beat, beats.length - 1)] : phase === "review" ? day.lesson : day.coach}
      />
      <div className="sticker mt-3 p-4">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h3 className="text-lg font-black">{level.stock}</h3>
          <p className="text-sm font-black text-muted">
            {phase === "intro" ? "開始前" : `第 ${dayIndex + 1} / ${level.days.length} 天`}
          </p>
        </div>
        {chart.candles.length ? (
          <>
            <MarketChart candles={chart.candles} volumes={chart.volumes} ma5={chart.ma5} ma20={chart.ma20} lines={level.lines} />
            {phase === "intro" ? (
              <p className="mt-2 text-center text-base font-bold leading-snug text-muted">
                前面 {history.length} 天已經走完。接下來還有 {level.days.length} 天。
              </p>
            ) : null}
          </>
        ) : (
          <p className="py-6 text-center font-bold text-muted">{level.days.length} 天的圖會一天天長出來。</p>
        )}
        <dl className="mt-3 grid grid-cols-2 gap-2 text-center text-base">
          <div className="rounded-xl bg-bg px-2 py-2">
            <dt className="text-muted">當天價格</dt>
            <dd className="font-black">{phase === "intro" ? "—" : `${yuan(day.candle.c)} 元`}</dd>
          </div>
          <div className="rounded-xl bg-bg px-2 py-2">
            <dt className="text-muted">持有份數</dt>
            <dd className="font-black">{port.shares} 份</dd>
          </div>
          <div className="rounded-xl bg-bg px-2 py-2">
            <dt className="text-muted">現金</dt>
            <dd className="font-black">{yuan(port.cash)} 元</dd>
          </div>
          <div className="rounded-xl bg-bg px-2 py-2">
            <dt className="text-muted">損益</dt>
            <dd className={`font-black ${mark > START_CASH ? "text-up" : mark < START_CASH ? "text-down" : "text-muted"}`}>
              {mark > START_CASH ? "+" : ""}
              {yuan(Math.round((mark - START_CASH) * 100) / 100)} 元
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-center text-base font-black">
          總資產 {yuan(mark)} 元
          <span className={`mt-0.5 block text-base ${mark > START_CASH ? "text-up" : mark < START_CASH ? "text-down" : "text-muted"}`}>
            {mark > START_CASH ? "比開始多" : mark < START_CASH ? "比開始少" : "跟開始一樣"}
          </span>
        </p>
      </div>
      {dayNote && phase === "choose" ? <StatusNote text={dayNote} /> : null}
      {phase === "review" ? <StatusNote text={note} /> : null}
      {phase === "intro" ? (
        <button className="btn-main mt-3 w-full" onClick={begin}>
          {beat + 1 < beats.length ? "下一句" : "從第一天開始"}
        </button>
      ) : null}
      {phase === "reason" && pending ? (
        <ReasonPicker
          action={pending}
          options={pending === "buy" ? reasonList.buy : reasonList.sell}
          seed={dayIndex + 1}
          onPick={(id) => act(pending, id)}
          onCancel={() => {
            setPending(null);
            setPhase("choose");
          }}
        />
      ) : null}
      {phase === "choose" ? (
        <div className="mt-3 grid gap-2">
          <button className="choice" onClick={() => ask("buy")} disabled={port.cash < day.candle.c}>
            買一點
            <span className="mt-0.5 block text-base font-medium text-muted">
              {port.cash < day.candle.c ? "現金不夠買 1 份了" : "先用一半現金。一半不夠 1 份、但現金夠，就買 1 份"}
            </span>
          </button>
          <button className="choice" onClick={() => act("hold")}>
            先看看
            <span className="mt-0.5 block text-base font-medium text-muted">今天不買也不賣</span>
          </button>
          <button className="choice" onClick={() => ask("sell")} disabled={port.shares <= 0}>
            賣掉一些
            <span className="mt-0.5 block text-base font-medium text-muted">
              {port.shares > 0 ? "賣掉大約一半；只剩 1 份就全部賣掉" : "現在沒有股票"}
            </span>
          </button>
          <button className="choice" onClick={() => ask("sellAll")} disabled={port.shares <= 0}>
            {sellAllLabel}
            <span className="mt-0.5 block text-base font-medium text-muted">
              {port.shares > 0 ? "一次把剩下的全部賣掉" : "現在沒有股票"}
            </span>
          </button>
        </div>
      ) : null}
      {phase === "review" ? (
        <button className="btn-main mt-3 w-full" onClick={advance}>
          {dayIndex + 1 >= level.days.length ? "結算假錢" : "下一天"}
        </button>
      ) : null}
    </div>
  );
}

function MultiSimRunner({
  level,
  buddyName,
  buddyImg,
  muted,
  onDone,
}: {
  level: MultiSimLevel;
  buddyName: string;
  buddyImg: string;
  muted: boolean;
  onDone: (result: AttemptResult) => void;
}) {
  const [dayIndex, setDayIndex] = useState(0);
  const [phase, setPhase] = useState<"intro" | "choose" | "reason" | "review">("intro");
  const [beat, setBeat] = useState(0);
  const [tab, setTab] = useState(0);
  const [sim, setSim] = useState<MultiState>(multiStart);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState<{ action: "buy" | "sell" | "sellAll"; market: string } | null>(null);

  const beats = level.beats?.length ? level.beats : [level.story];
  const seen = level.days.slice(0, dayIndex + (phase === "intro" ? 0 : 1));
  const day = level.days[dayIndex];
  const mark = seen.length ? multiWorth(level, sim, seen.length - 1) : sim.cash;
  const shares = sim.shares;
  const buyReasons = useMemo(() => reasonOptions("buy", { hasLines: false, hasMa: false, hasDividend: false }), []);
  const sellReasons = useMemo(() => reasonOptions("sell", { hasLines: false, hasMa: false, hasDividend: false }), []);

  function ask(action: "buy" | "sell" | "sellAll", market: string) {
    unlockAudio();
    setPending({ action, market });
    setPhase("reason");
  }

  function act(action: "buy" | "sell" | "sellAll", market: string, reason: ReasonId) {
    unlockAudio();
    const out = multiAct(level, sim, dayIndex, action, market, reason);
    setSim(out.state);
    setNote(out.note);
    setPending(null);
    setPhase("choose");
    playTone(out.didTrade ? "ok" : "no", muted);
  }

  function endDay() {
    unlockAudio();
    const out = multiEndDay(level, sim, dayIndex);
    setSim(out.state);
    if (out.note) setNote(out.note);
    setPhase("review");
  }

  function advance() {
    unlockAudio();
    if (dayIndex + 1 >= level.days.length) {
      const done = multiFinish(level, sim);
      const held = level.markets.map((market) => `${market.short} ${shares[market.id] ?? 0} 份`).join(" · ");
      onDone({
        stars: done.grade.stars,
        points: done.grade.stars * 220 + (done.grade.stars === 3 ? 80 : 0),
        comment: `${done.grade.title}。${done.grade.comment}`,
        detail: `現金 ${yuan(sim.cash)} 元 · ${held} · 總資產 ${yuan(done.worth)} 元`,
        headline: done.grade.stars === 3 ? "過關" : "再試試看",
        pnl: done.pnl,
        wrongSteps: [],
        journal: sim.journal,
      });
      return;
    }
    setDayIndex((value) => value + 1);
    setNote("");
    setPhase("choose");
  }

  function begin() {
    unlockAudio();
    if (beat + 1 < beats.length) {
      setBeat((value) => value + 1);
      return;
    }
    setPhase("choose");
  }

  const tone = mark > START_CASH ? "text-up" : mark < START_CASH ? "text-down" : "text-muted";
  const active = level.markets[Math.min(tab, level.markets.length - 1)];

  return (
    <div className="pop">
      <Speech
        name={buddyName}
        img={buddyImg}
        text={phase === "intro" ? beats[Math.min(beat, beats.length - 1)] : phase === "review" ? day.lesson : day.coach}
      />
      <div className="sticker mt-3 p-4">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h3 className="text-lg font-black">{level.stock}</h3>
          <p className="text-right text-sm font-black text-muted">
            {phase === "intro" ? "開始前" : `第 ${dayIndex + 1} / ${level.days.length} 天`}
          </p>
        </div>
        {phase === "intro" ? null : <p className="mb-2 text-base font-black">天氣：{day.weather}</p>}
        {seen.length && active ? (
          <>
            <div className="mb-2 grid grid-cols-2 gap-2 sm:hidden">
              {level.markets.map((market, index) => (
                <button
                  key={market.id}
                  className={index === tab ? "btn-main" : "btn-ghost"}
                  aria-pressed={index === tab}
                  onClick={() => setTab(index)}
                >
                  {market.short}
                  <span className="mt-0.5 block text-base font-bold">持有 {shares[market.id] ?? 0} 份</span>
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {level.markets.map((market, index) => (
                <div key={market.id} className={index === tab ? "block" : "hidden sm:block"}>
                  <p className="mb-1 text-base font-black">
                    {market.name}
                    <span className="ml-2 font-bold text-muted">持有 {shares[market.id] ?? 0} 份</span>
                  </p>
                  <MarketChart
                    candles={seen.map((item) => item.markets[market.id].candle)}
                    volumes={seen.map((item) => item.markets[market.id].volume)}
                  />
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="py-6 text-center font-bold text-muted">{level.days.length} 天的圖會一天天長出來。</p>
        )}
        <dl className="mt-3 grid grid-cols-2 gap-2 text-center text-base">
          {level.markets.map((market) => (
            <div key={market.id} className="rounded-xl bg-bg px-2 py-2">
              <dt className="text-muted">{market.short}價格</dt>
              <dd className="font-black">{phase === "intro" ? "—" : `${yuan(day.markets[market.id].candle.c)} 元`}</dd>
            </div>
          ))}
          <div className="rounded-xl bg-bg px-2 py-2">
            <dt className="text-muted">現金</dt>
            <dd className="font-black">{yuan(sim.cash)} 元</dd>
          </div>
          <div className="rounded-xl bg-bg px-2 py-2">
            <dt className="text-muted">損益</dt>
            <dd className={`font-black ${tone}`}>
              {mark > START_CASH ? "+" : ""}
              {yuan(Math.round((mark - START_CASH) * 100) / 100)} 元
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-center text-base font-black">
          總資產 {yuan(mark)} 元
          <span className={`mt-0.5 block text-base ${tone}`}>
            {mark > START_CASH ? "比開始多" : mark < START_CASH ? "比開始少" : "跟開始一樣"}
          </span>
        </p>
      </div>
      {note && phase !== "intro" && phase !== "reason" ? <StatusNote text={note} /> : null}
      {phase === "intro" ? (
        <button className="btn-main mt-3 w-full" onClick={begin}>
          {beat + 1 < beats.length ? "下一句" : "從第一天開始"}
        </button>
      ) : null}
      {phase === "reason" && pending ? (
        <ReasonPicker
          action={pending.action}
          options={pending.action === "buy" ? buyReasons : sellReasons}
          seed={dayIndex * 3 + (pending.market === level.markets[0]?.id ? 1 : 2)}
          onPick={(id) => act(pending.action, pending.market, id)}
          onCancel={() => {
            setPending(null);
            setPhase("choose");
          }}
        />
      ) : null}
      {phase === "choose" ? (
        <div className="mt-3 grid gap-2">
          {level.markets.map((market) => (
            <button
              key={`buy-${market.id}`}
              className="choice"
              onClick={() => ask("buy", market.id)}
              disabled={sim.cash < day.markets[market.id].candle.c}
            >
              買一點{market.short}
              <span className="mt-0.5 block text-base font-medium text-muted">
                {sim.cash < day.markets[market.id].candle.c
                  ? "現金不夠買 1 份了"
                  : "先用一半現金。一半不夠 1 份、但現金夠，就買 1 份"}
              </span>
            </button>
          ))}
          {level.markets.map((market) => (
            <button
              key={`sell-${market.id}`}
              className="choice"
              onClick={() => ask("sell", market.id)}
              disabled={(shares[market.id] ?? 0) <= 0}
            >
              賣掉一些{market.short}
              <span className="mt-0.5 block text-base font-medium text-muted">
                {(shares[market.id] ?? 0) > 0 ? "賣掉大約一半；只剩 1 份就全部賣掉" : "現在沒有這個攤"}
              </span>
            </button>
          ))}
          {level.markets.map((market) => (
            <button
              key={`sellall-${market.id}`}
              className="choice"
              onClick={() => ask("sellAll", market.id)}
              disabled={(shares[market.id] ?? 0) <= 0}
            >
              全部賣掉{market.short}
              <span className="mt-0.5 block text-base font-medium text-muted">
                {(shares[market.id] ?? 0) > 0 ? "一次把這個攤剩下的全部賣掉" : "現在沒有這個攤"}
              </span>
            </button>
          ))}
          <button className="btn-main" onClick={endDay}>
            今天先這樣
            <span className="mt-0.5 block text-base font-bold">兩個攤都看過，就進入今天的說明</span>
          </button>
        </div>
      ) : null}
      {phase === "review" ? (
        <button className="btn-main mt-3 w-full" onClick={advance}>
          {dayIndex + 1 >= level.days.length ? "結算假錢" : "下一天"}
        </button>
      ) : null}
    </div>
  );
}

function BudgetRunner({
  level,
  buddyName,
  buddyImg,
  muted,
  onDone,
}: {
  level: BudgetLevel;
  buddyName: string;
  buddyImg: string;
  muted: boolean;
  onDone: (result: AttemptResult) => void;
}) {
  const { total, step, story, jars } = level.budget;
  const [beat, setBeat] = useState(0);
  const [phase, setPhase] = useState<"intro" | "plan">("intro");
  const [alloc, setAlloc] = useState<Record<string, number>>(() => Object.fromEntries(jars.map((jar) => [jar.id, 0])));
  const used = Object.values(alloc).reduce((sum, value) => sum + value, 0);
  const left = total - used;
  const goals = redEnvelopeGoals(alloc);

  function change(id: string, delta: number) {
    unlockAudio();
    setAlloc((prev) => {
      const next = Math.max(0, (prev[id] ?? 0) + delta);
      const others = used - (prev[id] ?? 0);
      if (others + next > total) return prev;
      return { ...prev, [id]: next };
    });
  }

  function finish() {
    unlockAudio();
    const grade = level.grade(alloc);
    const year = redEnvelopeYear(alloc);
    playTone(grade.stars >= 2 ? "ok" : "no", muted);
    const parts = jars.map((jar) => `${jar.name} ${yuan(alloc[jar.id] ?? 0)} 元`).join(" · ");
    onDone({
      stars: grade.stars,
      points: grade.stars * 220 + (grade.stars === 3 ? 80 : 0),
      comment: `${grade.title}。${grade.comment}`,
      detail: parts,
      headline: grade.stars === 3 ? "過關" : "再試試看",
      wrongSteps: [],
      outlook: [
        `存錢罐：${yuan(alloc.save ?? 0)} 元，一年後大約 ${yuan(year.save)} 元（這裡用每年多 2% 來算）。`,
        (alloc.practice ?? 0) > 0
          ? `練習罐：${yuan(alloc.practice ?? 0)} 元，一年後可能是 ${yuan(year.practiceGood)} 元（好年）、${yuan(year.practiceNormal)} 元（普通年），也可能只剩 ${yuan(year.practiceBad)} 元（壞年）。`
          : "練習罐：這次沒有放錢，不會漲也不會跌。",
        year.puzzle
          ? `花用罐：買到 600 元的拼圖${year.pocket > 0 ? `，還剩 ${yuan(year.pocket)} 元可以慢慢用` : ""}。`
          : `花用罐：${yuan(alloc.spend ?? 0)} 元，還不夠買 600 元的拼圖。`,
        (alloc.share ?? 0) > 0 ? `分享罐：送出 ${yuan(alloc.share ?? 0)} 元的心意。` : "分享罐：這次是空的。",
      ],
    });
  }

  const goalRows: Array<[boolean, string]> = [
    [goals.puzzle, "花用罐至少 600 元（買拼圖）"],
    [goals.half, "存錢罐＋練習罐至少 1,500 元"],
    [goals.careful, "練習罐不比存錢罐多"],
    [goals.share, "分享罐至少 100 元"],
  ];

  return (
    <div className="pop">
      <Speech
        name={buddyName}
        img={buddyImg}
        text={phase === "intro" ? story[Math.min(beat, story.length - 1)] : "一次加減 100 元。全部分完，才能按完成。"}
      />
      {phase === "intro" ? (
        <button
          className="btn-main mt-3 w-full"
          onClick={() => {
            unlockAudio();
            if (beat + 1 < story.length) setBeat((value) => value + 1);
            else setPhase("plan");
          }}
        >
          {beat + 1 < story.length ? "下一句" : "開始分紅包"}
        </button>
      ) : (
        <>
          <div className="sticker mt-3 p-4">
            <p className="text-center text-lg font-black" role="status" aria-live="polite">
              紅包 {yuan(total)} 元 · 還沒分 <span className={left === 0 ? "text-down" : "text-maroon"}>{yuan(left)}</span> 元
            </p>
            <ul className="mt-3 grid gap-2">
              {jars.map((jar) => (
                <li key={jar.id} className="rounded-xl bg-bg px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-base font-black">{jar.name}</p>
                      <p className="text-sm font-bold leading-snug text-muted">{jar.hint}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        className="btn-ghost min-h-11 px-3"
                        aria-label={`${jar.name}少 ${step} 元`}
                        disabled={(alloc[jar.id] ?? 0) <= 0}
                        onClick={() => change(jar.id, -step)}
                      >
                        −
                      </button>
                      <span className="w-16 text-center text-base font-black">{yuan(alloc[jar.id] ?? 0)}</span>
                      <button
                        className="btn-ghost min-h-11 px-3"
                        aria-label={`${jar.name}多 ${step} 元`}
                        disabled={left < step}
                        onClick={() => change(jar.id, step)}
                      >
                        ＋
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div className="sticker mt-3 p-4">
            <p className="font-black text-maroon">目標檢查</p>
            <ul className="mt-2 grid gap-1">
              {goalRows.map(([ok, text]) => (
                <li key={text} className={`flex items-start gap-2 text-base font-bold leading-snug ${ok ? "text-down" : "text-muted"}`}>
                  <span aria-hidden className="w-4 shrink-0 font-black">{ok ? "✓" : "○"}</span>
                  <span className="min-w-0 flex-1">{text}</span>
                  <span className="shrink-0 text-sm font-black">{ok ? "做到了" : "還沒"}</span>
                </li>
              ))}
            </ul>
          </div>
          <button className="btn-main mt-3 w-full" disabled={left !== 0} onClick={finish}>
            {left === 0 ? "完成分配，看一年後" : `還有 ${yuan(left)} 元沒分完`}
          </button>
        </>
      )}
    </div>
  );
}

export function ResultScreen({
  save,
  result,
  onMap,
  onReplay,
  onNext,
}: {
  save: SaveV1;
  result: Extract<Screen, { name: "result" }>;
  onMap: () => void;
  onReplay: () => void;
  onNext: (id: string) => void;
}) {
  const review = result.id === "review";
  const level = review ? null : levelById(result.id);
  const next = review ? null : nextLevelId(result.id);
  const bossBlocked = level && "boss" in level && level.boss && result.stars < 2;
  const nextOpen = next && level ? levelOpen(save, levelById(next)) && !bossBlocked : false;
  const best = review ? 0 : (save.levels[result.id]?.points ?? result.points);
  const pnlClass =
    result.pnl === undefined ? "" : result.pnl > 0 ? "text-up" : result.pnl < 0 ? "text-down" : "text-muted";
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <section className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 px-4 pb-40 pt-8" style={{ overflowAnchor: "none" }}>
      <h2 className="text-4xl font-black">{result.headline}</h2>
      <p className="text-lg font-black text-maroon">{review ? "錯題複習" : level?.title}</p>
      <p className="text-lg font-black">這次拿到 {result.stars} 顆星</p>
      <div className="flex gap-2" aria-label={`${result.stars} 顆星`}>
        {[0, 1, 2].map((index) => (
          <Star
            key={index}
            className={`star-in size-12 ${index < result.stars ? "fill-maroon text-maroon" : "text-ink"}`}
            style={{ animationDelay: `${index * 80}ms` }}
          />
        ))}
      </div>
      <div className="sticker p-4 text-base">
        <p className="font-black leading-snug">{result.comment}</p>
        <p className="mt-2 font-bold text-muted">{result.detail}</p>
        {result.pnl !== undefined ? (
          <p className={`mt-2 font-black ${pnlClass}`}>
            {result.pnl > 0 ? `這次賺了 ${yuan(result.pnl)} 元` : result.pnl < 0 ? `這次賠了 ${yuan(Math.abs(result.pnl))} 元` : "這次沒有賺也沒有賠"}
          </p>
        ) : null}
        {result.total ? <p className="mt-2 font-bold leading-snug">{starHelp(result.total)}</p> : null}
        {result.pnl !== undefined ? (
          <p className="mt-2 font-bold leading-snug">
            這關沒有選擇題。星星看你有沒有做到這關要學的事，不看賺賠。做到會顯示「過關」，還沒做到會顯示「再試試看」。
          </p>
        ) : null}
        {result.outlook?.length ? (
          <p className="mt-2 font-bold leading-snug">
            這關沒有選擇題。星星看你的分配有沒有做到四個目標。全部做到會顯示「過關」。
          </p>
        ) : null}
        {review ? (
          <p className="mt-2 font-bold leading-snug">錯題複習不加學分。總學分仍是每一關最好的一次加起來。</p>
        ) : (
          <p className="mt-2 font-bold leading-snug">
            學分只留每一關最好的一次，重玩不會累加。這關這次 {result.points} 分，這關最佳 {best} 分。總學分 {sumPoints(save)} 是各關最佳加起來。
          </p>
        )}
        {level && "days" in level ? (
          <p className="mt-2 text-muted">還沒賣掉的股票，用最後一天的收盤價算進總資產。這仍是假錢。</p>
        ) : null}
      </div>
      {result.outlook?.length ? (
        <div className="sticker p-4 text-base">
          <p className="font-black text-maroon">一年後可能的樣子</p>
          <ul className="mt-2 grid gap-2">
            {result.outlook.map((line) => (
              <li key={line} className="font-bold leading-snug">
                · {line}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm font-bold text-muted">數字是為了好懂而簡化的，真實的利息和漲跌會不一樣。仍是假錢。</p>
        </div>
      ) : null}
      {result.journal !== undefined ? <JournalReview journal={result.journal} /> : null}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t-[3px] border-ink bg-bg px-4 py-3">
        <div className="mx-auto grid max-w-xl gap-2 sm:grid-cols-2">
          {nextOpen && next ? (
            <button className="btn-main" onClick={() => onNext(next)}>
              下一關
            </button>
          ) : (
            <button className="btn-main" onClick={onMap}>
              回地圖
            </button>
          )}
          {review ? null : (
            <button className="btn-ghost" onClick={onReplay}>
              <span className="inline-flex items-center justify-center gap-2">
                <RotateCcw className="size-4" />
                再挑戰
              </span>
            </button>
          )}
          {nextOpen ? (
            <button className="text-base font-bold text-muted underline sm:col-span-2" onClick={onMap}>
              回地圖
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function JournalReview({ journal }: { journal: ReasonEntry[] }) {
  const good = journal.filter((entry) => entry.ok).length;
  return (
    <div className="sticker p-4 text-base">
      <p className="font-black text-maroon">交易筆記回顧</p>
      {journal.length === 0 ? (
        <p className="mt-2 font-bold leading-snug">這次沒有買賣，筆記本是空的。先看看，也是一種決定。</p>
      ) : (
        <>
          <p className="mt-1 font-bold text-muted">
            {journal.length} 次買賣裡，有 {good} 次的理由跟圖對得上。
          </p>
          <ul className="mt-2 grid gap-2">
            {journal.map((entry, index) => (
              <li key={`${entry.day}-${index}`} className={`rounded-xl border-2 px-3 py-2 ${entry.ok ? "note-good" : "note-bad"}`}>
                <p className="font-black leading-snug">
                  <span aria-hidden className="mr-1">{entry.ok ? "✓" : "✗"}</span>
                  第 {entry.day + 1} 天 · {entry.action === "buy" ? "買" : "賣"}
                  {entry.market ?? ""}：「{entry.label}」
                  <span className="ml-1">{entry.ok ? "（有根據）" : "（再想想）"}</span>
                </p>
                <p className="mt-0.5 font-bold leading-snug">{entry.feedback}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
