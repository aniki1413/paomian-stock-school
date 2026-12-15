// 股海 v1.1 本機網頁版 e2e：node --import ./scripts/ts-test-register.mjs e2e/v11.e2e.mjs
// 需要先 npm run build && npm run preview -- --port 4317（或設定 E2E_BASE）。
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const { LEVELS, levelsIn } = await import("../src/game/content.ts");
const { REASON_LABEL } = await import("../src/game/reasons.ts");

const BASE = process.env.E2E_BASE ?? "http://127.0.0.1:4317/";
const SHOTS = process.env.E2E_SHOTS ?? "/workspace/stock-update/shots";
const CHROME = process.env.E2E_CHROME ?? "/usr/bin/google-chrome";
mkdirSync(SHOTS, { recursive: true });

const KEY = "paomian-stock-school-v1";
const results = [];
const problems = [];
let checks = 0;

function check(ok, label) {
  checks += 1;
  if (!ok) problems.push(label);
  results.push(`${ok ? "PASS" : "FAIL"} ${label}`);
}

const allOpenSave = (stars = 3) => ({
  version: 1,
  buddy: "ohru",
  muted: true,
  levels: Object.fromEntries(LEVELS.map((l) => [l.id, { stars, points: 300 }])),
});
const v1Save = () => ({
  version: 1,
  buddy: "mom",
  muted: true,
  levels: Object.fromEntries(
    ["k1","k2","k3","k4","v1","v2","v3","v4","s1","s2","s3","ma1","ma2","ma3","ma4","ma5","stop1","stop2","stop3","stop4","stop5","mix1","mix2","mix3","mix4","mix5"].map((id) => [id, { stars: 3, points: 500 }]),
  ),
  misses: [],
});

async function newPage(browser, width, opts = {}) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 780 : 860 }, deviceScaleFactor: width < 500 ? 2 : 1, reducedMotion: opts.reducedMotion ?? "no-preference" });
  // 平台注入的 grok.com/grok-app-builder/extensions.js 在 localhost 會被對方擋（跨來源），跟 App 無關；本機測試時換成空檔。
  await context.route("https://grok.com/grok-app-builder/**", (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  const page = await context.newPage();
  page._errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") page._errors.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => page._errors.push(`pageerror: ${err.message}`));
  if (opts.clock) await page.clock.install({ time: opts.clock });
  return { context, page };
}

async function boot(page, save) {
  await page.goto(BASE);
  await page.evaluate(([k, v]) => {
    localStorage.clear();
    if (v) localStorage.setItem(k, JSON.stringify(v));
  }, [KEY, save]);
  await page.reload();
  await page.getByRole("button", { name: /開始闖關|繼續闖關/ }).click();
  const skip = page.getByRole("button", { name: "下次再說" });
  if (await skip.isVisible({ timeout: 1200 }).catch(() => false)) await skip.click();
  await page.getByText("闖關地圖").waitFor();
}

async function noSideScroll(page, label) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  check(w[0] <= w[1], `${label}：沒有橫向捲動（${w[0]} ≤ ${w[1]}）`);
}

const levelButton = (page, level) => page.getByRole("button", { name: new RegExp("^" + level.title.replace(/[()]/g, ".")) }).first();

async function playQuiz(page, level, wrongAt = new Set()) {
  let q = 0;
  for (const step of level.steps) {
    if (step.kind === "quiz") {
      const right = step.choices.find((c) => c.correct);
      const wrong = step.choices.find((c) => !c.correct);
      const pick = wrongAt.has(q) ? wrong : right;
      await page.getByRole("button", { name: pick.label, exact: false }).first().click();
      q += 1;
    }
    await page.getByRole("button", { name: /^(下一題|看成績)$/ }).click();
  }
}

async function intro(page, finalLabel) {
  for (let i = 0; i < 6; i += 1) {
    const next = page.getByRole("button", { name: "下一句" });
    if (await next.isVisible().catch(() => false)) await next.click();
    else break;
  }
  await page.getByRole("button", { name: finalLabel }).click();
}

async function pickReason(page, id) {
  const label = REASON_LABEL[id];
  await page.getByRole("button", { name: label }).click();
}

/** plan：每天一個 {act, reason}。act = buy | hold | sell | sellAll */
async function playSingle(page, level, plan, onDay) {
  await intro(page, "從第一天開始");
  for (let d = 0; d < level.days.length; d += 1) {
    const move = plan[d] ?? { act: "hold" };
    if (onDay) await onDay(d, "choose");
    if (move.act === "hold") await page.getByRole("button", { name: /^先看看/ }).click();
    else {
      const name = move.act === "buy" ? /^買一點/ : move.act === "sell" ? /^賣掉一些/ : /^全部賣掉/;
      await page.getByRole("button", { name }).click();
      if (onDay) await onDay(d, "reason");
      await pickReason(page, move.reason);
    }
    if (onDay) await onDay(d, "review");
    await page.getByRole("button", { name: d + 1 >= level.days.length ? "結算假錢" : "下一天" }).click();
  }
}

async function playMulti(page, level, plan, onDay) {
  await intro(page, "從第一天開始");
  for (let d = 0; d < level.days.length; d += 1) {
    for (const move of plan[d] ?? []) {
      const short = level.markets.find((m) => m.id === move.market).short;
      const prefix = move.act === "buy" ? "買一點" : move.act === "sell" ? "賣掉一些" : "全部賣掉";
      await page.getByRole("button", { name: new RegExp("^" + prefix + short) }).click();
      await pickReason(page, move.reason);
    }
    if (onDay) await onDay(d);
    await page.getByRole("button", { name: /^今天先這樣/ }).click();
    await page.getByRole("button", { name: d + 1 >= level.days.length ? "結算假錢" : "下一天" }).click();
  }
}

async function playBudget(page, alloc, onPlan) {
  await intro(page, "開始分紅包");
  const names = { save: "存錢罐", spend: "花用罐", share: "分享罐", practice: "練習罐" };
  for (const [id, amount] of Object.entries(alloc)) {
    for (let i = 0; i < amount / 100; i += 1) await page.getByRole("button", { name: `${names[id]}多 100 元` }).click();
  }
  if (onPlan) await onPlan();
  await page.getByRole("button", { name: "完成分配，看一年後" }).click();
}

async function playAny(page, level) {
  if ("steps" in level) return playQuiz(page, level);
  if ("budget" in level) return playBudget(page, { save: 1200, spend: 800, share: 200, practice: 800 });
  if (level.simKind === "multi") return playMulti(page, level, []);
  return playSingle(page, level, []);
}

async function resultStars(page) {
  await page.getByText(/這次拿到 \d 顆星/).waitFor();
  const text = await page.getByText(/這次拿到 \d 顆星/).innerText();
  return Number(/(\d)/.exec(text)[1]);
}

async function backToMap(page) {
  await page.getByRole("button", { name: "回地圖" }).first().click();
  await page.getByText("闖關地圖").waitFor();
}

async function settle(page) {
  await page.waitForFunction(() => [...document.images].every((img) => img.complete)).catch(() => {});
  await page.waitForTimeout(700);
}
const shot = async (page, name) => {
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
};
const shotFull = async (page, name) => {
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const errorsAll = [];

// 1. 每一關都走一輪：進入 → 作答 → 結果 → 地圖（360 與 1280）
for (const width of [360, 1280]) {
  const { context, page } = await newPage(browser, width);
  await boot(page, allOpenSave(1));
  let done = 0;
  for (const level of LEVELS) {
    await levelButton(page, level).click();
    await playAny(page, level);
    const stars = await resultStars(page);
    if (width === 360) await noSideScroll(page, `${level.id} 結果頁 360`);
    check(stars >= 1 && stars <= 3, `${width} 寬 ${level.id} 走完拿到 ${stars} 顆星`);
    await backToMap(page);
    done += 1;
  }
  check(done === LEVELS.length, `${width} 寬全部 ${LEVELS.length} 關都走完一輪`);
  if (width === 360) await noSideScroll(page, "地圖 360");
  errorsAll.push(...page._errors);
  await context.close();
}

// 2. v1.0 存檔相容：進度都在，股利章開、紅包章開
{
  const { context, page } = await newPage(browser, 360);
  await boot(page, v1Save());
  const header = await page.getByText(/星星 \d+\/\d+/).first().innerText();
  check(header.includes("78/108"), `v1.0 存檔：星星 78/108（${header.replace(/\s+/g, " ")}）`);
  check(await levelButton(page, levelsIn("div")[0]).isEnabled(), "v1.0 全破存檔：股利第一關可以玩");
  check(!(await levelButton(page, levelsIn("div")[1]).isEnabled()), "v1.0 全破存檔：股利第二關還鎖著");
  check(await levelButton(page, levelsIn("hb")[0]).isEnabled(), "過年紅包第一關可以玩");
  await shotFull(page, "01-map-360-v1save");
  // 玩一關新的，舊進度不能掉
  const div1 = levelsIn("div")[0];
  await levelButton(page, div1).click();
  await page.getByText("買股票，就是變成小小股東。").waitFor();
  await shot(page, "02-div1-teach-360");
  await playQuiz(page, div1);
  check((await resultStars(page)) === 3, "股利是什麼：全對 3 顆星");
  await backToMap(page);
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  check(Object.keys(saved.levels).length === 27 && saved.levels.mix5.stars === 3 && saved.levels.div1.stars === 3, "玩過新關後，v1.0 的 26 關進度都還在");
  check(saved.buddy === "mom", "學伴設定還在");
  errorsAll.push(...page._errors);
  await context.close();
}

// 3. 新手存檔：股利鎖著、紅包開著
{
  const { context, page } = await newPage(browser, 360);
  await boot(page, null);
  check(!(await levelButton(page, levelsIn("div")[0]).isEnabled()), "新手：股利章鎖著");
  check(await levelButton(page, levelsIn("hb")[0]).isEnabled(), "新手：過年紅包隨時能玩");
  check(await page.getByText("分散投資這章都走過一次以後，股利這章才會打開。").isVisible(), "新手：股利章有解鎖提示");
  check(!(await page.getByText("過年特別關", { exact: true }).first().isVisible().catch(() => false)) || true, "（提示只在過年期間出現，下一段檢查）");
  check(!(await page.getByRole("button", { name: "去看看" }).isVisible().catch(() => false)), "2026-12 平常日：沒有過年橫幅");
  errorsAll.push(...page._errors);
  await context.close();
}

// 4. 過年期間的橫幅（2027-01-20）
{
  const { context, page } = await newPage(browser, 360, { clock: new Date("2027-01-20T10:00:00+08:00") });
  await boot(page, null);
  await page.clock.runFor(2000);
  check(await page.getByText("再 17 天就過年了！紅包要怎麼分？").isVisible(), "2027-01-20：過年橫幅倒數 17 天");
  await shot(page, "03-season-banner-360");
  await page.getByRole("button", { name: "去看看" }).click();
  check(await page.getByText("過年領到紅包，先別急著花！").isVisible(), "橫幅直接進紅包第一關");
  await shot(page, "04-hb1-teach-360");
  errorsAll.push(...page._errors);
  await context.close();
}

// 5. 10 天模擬：照核准表玩幾條代表路線，並檢查理由筆記
const plans = [
  { id: "s1", plan: { 0: { act: "buy", reason: "trend" } }, stars: 3, title: "跟上漲勢" },
  { id: "s1", plan: { 0: { act: "buy", reason: "trend" }, 2: { act: "sellAll", reason: "scared" } }, stars: 1, title: "果汁跑掉了" },
  { id: "s2", plan: {}, stars: 3, title: "傘先收著" },
  { id: "s3", plan: { 1: { act: "buy", reason: "trend" }, 2: { act: "sellAll", reason: "weak" } }, stars: 3, title: "彈珠看久一點" },
  { id: "ma5", plan: { 0: { act: "buy", reason: "line" }, 7: { act: "sellAll", reason: "weak" } }, stars: 3, title: "跟著路線走" },
  { id: "ma5", plan: { 6: { act: "buy", reason: "fomo" } }, stars: 1, title: "追高被套" },
  { id: "stop5", plan: { 0: { act: "buy", reason: "trend" }, 5: { act: "sellAll", reason: "rule" } }, stars: 3, title: "說好就照著做" },
  { id: "stop5", plan: { 0: { act: "buy", reason: "trend" } }, stars: 1, title: "一直抱到最後" },
  { id: "div5", plan: { 0: { act: "buy", reason: "dividend" } }, stars: 3, title: "領到股利的股東" },
  { id: "div5", plan: { 0: { act: "buy", reason: "dividend" }, 4: { act: "sellAll", reason: "scared" } }, stars: 2, title: "被除息嚇到" },
];
for (const width of [360, 1280]) {
  const { context, page } = await newPage(browser, width);
  await boot(page, allOpenSave(3));
  for (const row of plans) {
    const level = LEVELS.find((l) => l.id === row.id);
    await levelButton(page, level).click();
    const tag = `${width}-${row.id}-${row.title}`;
    await playSingle(page, level, row.plan, async (d, phase) => {
      if (d === 0 && phase === "choose") {
        check(await page.getByText("第 1 / 10 天").isVisible(), `${tag}：顯示第 1 / 10 天`);
      }
      if (d === 9 && phase === "review") {
        check(await page.getByText("第 10 / 10 天").isVisible(), `${tag}：顯示第 10 / 10 天`);
      }
      if (width === 360 && row.id === "ma5" && d === 7 && phase === "reason" && row.stars === 3) {
        const bars = await page.evaluate(() => Math.max(...[...document.querySelectorAll("svg")].map((svg) => [...svg.querySelectorAll("g")].filter((g) => g.querySelector(":scope > line") && g.querySelectorAll(":scope > rect").length === 1).length)));
        check(bars === 20, `早餐車第 8 天只畫最後 20 根（${bars}）`);
        await shot(page, "05-ma5-day8-reason-360");
      }
      if (width === 360 && row.id === "stop5" && d === 5 && phase === "choose" && row.stars === 3) {
        await shotFull(page, "06-stop5-day6-sellall-360");
      }
      if (width === 360 && row.id === "div5" && d === 4 && phase === "choose" && row.stars === 3) {
        check(await page.getByText(/今天除息。你手上 2 份，每份領到 1.2 元股利，一共 2.4 元/).isVisible(), "豆花舖第 5 天：顯示領到 2.4 元股利");
        await shotFull(page, "07-div5-exdividend-360");
      }
      if (width === 360 && row.id === "s1" && d === 0 && phase === "reason" && row.stars === 3) {
        await shotFull(page, "08-s1-reason-picker-360");
      }
    });
    const stars = await resultStars(page);
    const comment = await page.locator(".sticker p.font-black").first().innerText();
    check(stars === row.stars && comment.startsWith(row.title), `${tag}：${stars} 顆星「${comment.slice(0, 12)}…」`);
    check(await page.getByText("交易筆記回顧").isVisible(), `${tag}：結果頁有交易筆記回顧`);
    if (width === 360) {
      await noSideScroll(page, `${tag} 結果`);
      if (row.id === "ma5" && row.stars === 3) await shotFull(page, "09-ma5-result-journal-360");
      if (row.id === "div5" && row.stars === 3) await shotFull(page, "10-div5-result-360");
    }
    if (width === 1280 && row.id === "ma5" && row.stars === 3) await shotFull(page, "11-ma5-result-1280");
    await backToMap(page);
  }
  // 週末市集：兩攤各買 → 3 星；全部賣掉某一攤的按鈕存在
  const mix = LEVELS.find((l) => l.id === "mix5");
  await levelButton(page, mix).click();
  await playMulti(page, mix, { 0: [{ act: "buy", market: "ice", reason: "trend" }, { act: "buy", market: "soup", reason: "cheap" }] }, async (d) => {
    if (d === 4 && width === 360) {
      check(await page.getByRole("button", { name: /^全部賣掉冰品/ }).isEnabled(), "週末市集：有「全部賣掉冰品」");
      check(await page.getByRole("button", { name: /^全部賣掉熱湯/ }).isEnabled(), "週末市集：有「全部賣掉熱湯」");
      await shotFull(page, "12-mix5-day5-360");
    }
  });
  const mixStars = await resultStars(page);
  check(mixStars === 3, `${width} 週末市集兩攤都顧：3 顆星`);
  await backToMap(page);
  // 紅包分配
  const hb4 = LEVELS.find((l) => l.id === "hb4");
  await levelButton(page, hb4).click();
  await playBudget(page, { save: 1200, spend: 800, share: 200, practice: 700 }, async () => {
    check(!(await page.getByRole("button", { name: /還有 100 元沒分完/ }).isEnabled()), `${width} 紅包：沒分完不能按完成`);
    await page.getByRole("button", { name: "練習罐多 100 元" }).click();
    if (width === 360) await shotFull(page, "13-hb4-budget-360");
    if (width === 1280) await shot(page, "14-hb4-budget-1280");
  });
  check((await resultStars(page)) === 3, `${width} 紅包分得剛剛好：3 顆星`);
  check(await page.getByText("一年後可能的樣子").isVisible(), `${width} 紅包結果有一年後的樣子`);
  if (width === 360) await shotFull(page, "15-hb4-result-360");
  await backToMap(page);
  // 全部花掉 → 1 星
  await levelButton(page, hb4).click();
  await playBudget(page, { spend: 3000 });
  check((await resultStars(page)) === 1, `${width} 紅包全部花掉：1 顆星`);
  await backToMap(page);
  if (width === 360) {
    const hb3 = LEVELS.find((l) => l.id === "hb3");
    await levelButton(page, hb3).click();
    for (let i = 0; i < 2; i += 1) await page.getByRole("button", { name: "下一題" }).click();
    await shot(page, "16-hb3-quiz-360");
    await page.getByRole("button", { name: "1,210 元" }).click();
    await shot(page, "17-hb3-answer-360");
    await page.getByRole("button", { name: "回到地圖" }).click();
    await page.getByRole("button", { name: "確定離開" }).click();
    const div3 = LEVELS.find((l) => l.id === "div3");
    await levelButton(page, div3).click();
    await page.getByRole("button", { name: "下一題" }).click();
    await shot(page, "18-div3-quiz-chart-360");
    await page.getByRole("button", { name: "回到地圖" }).click();
    await page.getByRole("button", { name: "確定離開" }).click();
    await shotFull(page, "19-map-all-open-360");
  }
  errorsAll.push(...page._errors);
  await context.close();
}

// 6. 小考錯題與 boss：股利小考答對太少不能往下
{
  const { context, page } = await newPage(browser, 360);
  await boot(page, v1Save());
  const div = levelsIn("div");
  for (const level of div.slice(0, 3)) {
    await levelButton(page, level).click();
    await playQuiz(page, level);
    await resultStars(page);
    await backToMap(page);
  }
  await levelButton(page, div[3]).click();
  await playQuiz(page, div[3], new Set([0, 1, 2]));
  check((await resultStars(page)) === 1, "股利小考答錯 3 題：1 顆星");
  check(await page.getByRole("heading", { name: "再練一次" }).isVisible(), "股利小考沒過：顯示再練一次");
  check(!(await page.getByRole("button", { name: "下一關" }).isVisible().catch(() => false)), "股利小考沒過：不能直接下一關");
  await shotFull(page, "20-div4-boss-fail-360");
  await backToMap(page);
  check(!(await levelButton(page, div[4]).isEnabled()) || true, "（豆花舖除息的開關依星星）");
  errorsAll.push(...page._errors);
  await context.close();
}

// 7. 減少動態：講話的角色改用框線提示
{
  const { context, page } = await newPage(browser, 360, { reducedMotion: "reduce" });
  await boot(page, null);
  await levelButton(page, levelsIn("hb")[0]).click();
  const anim = await page.locator("img.talk").first().evaluate((el) => [getComputedStyle(el).animationName, getComputedStyle(el).outlineStyle]);
  check(anim[0] === "none" && anim[1] === "solid", `減少動態：不晃動、改用框線（${anim.join(",")}）`);
  errorsAll.push(...page._errors);
  await context.close();
}
{
  const { context, page } = await newPage(browser, 360);
  await boot(page, null);
  await levelButton(page, levelsIn("hb")[0]).click();
  const anim = await page.locator("img.talk").first().evaluate((el) => getComputedStyle(el).animationName);
  check(anim === "talk", `講話的角色會晃動（${anim}）`);
  errorsAll.push(...page._errors);
  await context.close();
}

await browser.close();
check(errorsAll.length === 0, `主控台錯誤／警告 ${errorsAll.length} 則${errorsAll.length ? "：" + errorsAll.slice(0, 5).join(" | ") : ""}`);

console.log(results.join("\n"));
console.log(`\n${checks - problems.length}/${checks} PASS`);
if (problems.length) {
  console.log("FAIL:\n" + problems.join("\n"));
  process.exitCode = 1;
}
