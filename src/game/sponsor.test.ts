import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { sponsorConfig } from "../config/sponsors";
import { decideSponsor, emptySponsorMemory, offerSponsor } from "./sponsor";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

test("贊助推播已關閉，設定裡沒有 facebook.com", () => {
  assert.equal(sponsorConfig.cadence.kind, "off");
  assert.equal(sponsorConfig.ads.length, 0);
  const serialized = JSON.stringify(sponsorConfig);
  assert.equal(serialized.includes("facebook.com"), false);
  assert.equal(serialized.includes("aniki1313"), false);
});

test("開始闖關不會跳出贊助畫面，即使網址加了 adtest", () => {
  const decision = decideSponsor({
    config: sponsorConfig,
    memory: emptySponsorMemory(),
    now: new Date("2026-12-24T00:00:00Z"),
    force: true,
  });
  assert.equal(decision.show, false);
  assert.equal(decision.ad, null);
  assert.equal(offerSponsor(""), null);
  assert.equal(offerSponsor("?adtest=1"), null);
});

test("贊助設定與闖關流程原始碼都不含 facebook.com", () => {
  const files = [
    "src/config/sponsors.ts",
    "src/game/sponsor.ts",
    "src/game/SponsorGate.tsx",
    "src/game/Game.tsx",
  ];
  for (const rel of files) {
    const text = readFileSync(join(root, rel), "utf8");
    assert.equal(text.includes("facebook.com"), false, rel);
  }
});
