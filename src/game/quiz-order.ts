import type { Step } from "./types";

/** 檢查一串正解位置：同一個位置最多連 2 題、至少 3 種位置、單一位置不超過一半。 */
export function positionsOk(positions: number[], choiceCount: number) {
  const n = positions.length;
  if (n === 0) return true;
  let run = 1;
  for (let i = 1; i < n; i += 1) {
    run = positions[i] === positions[i - 1] ? run + 1 : 1;
    if (run > 2) return false;
  }
  const counts = new Map<number, number>();
  for (const p of positions) counts.set(p, (counts.get(p) ?? 0) + 1);
  if (n >= 3 && counts.size < Math.min(3, choiceCount)) return false;
  return Math.max(...counts.values()) <= Math.ceil(n / 2);
}

/**
 * 替整關的選擇題排好選項順序。回傳「step 編號 → 選項 id 順序」。
 * 判斷對錯一律用 id，不用位置。
 */
export function arrangeQuiz(steps: Step[], rng: () => number): Record<number, string[]> {
  const quizIndexes = steps.flatMap((step, index) => (step.kind === "quiz" ? [index] : []));
  const sizes = quizIndexes.map((index) => {
    const step = steps[index];
    return step.kind === "quiz" ? step.choices.length : 0;
  });
  const minSize = sizes.length ? Math.min(...sizes) : 0;
  const pick = (k: number) => Math.floor(rng() * k);
  let positions: number[] = [];
  let found = false;
  for (let attempt = 0; attempt < 400 && !found; attempt += 1) {
    positions = sizes.map((k) => pick(k));
    found = positionsOk(positions, minSize);
  }
  if (!found) {
    const start = pick(Math.max(1, minSize));
    positions = sizes.map((k, i) => (start + i) % Math.max(1, Math.min(k, minSize || k)));
  }
  const out: Record<number, string[]> = {};
  quizIndexes.forEach((stepIndex, q) => {
    const step = steps[stepIndex];
    if (step.kind !== "quiz") return;
    const right = step.choices.find((choice) => choice.correct);
    const others = step.choices.filter((choice) => choice !== right).map((choice) => choice.id);
    for (let i = others.length - 1; i > 0; i -= 1) {
      const j = pick(i + 1);
      [others[i], others[j]] = [others[j], others[i]];
    }
    if (right) others.splice(Math.min(positions[q], others.length), 0, right.id);
    out[stepIndex] = others;
  });
  return out;
}
