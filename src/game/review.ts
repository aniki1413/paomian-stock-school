import { LEVELS } from "./content";
import { missesOf } from "./save";
import type { QuizLevel, QuizStep, SaveV1 } from "./types";

export const MAX_STARS = LEVELS.length * 3;

export function playableMisses(save: SaveV1) {
  return missesOf(save).filter((miss) => {
    const level = LEVELS.find((item) => item.id === miss.levelId);
    const step = level && "steps" in level ? level.steps[miss.step] : undefined;
    return step?.kind === "quiz";
  });
}

export function reviewLevel(save: SaveV1): QuizLevel {
  const steps = playableMisses(save).map((miss) => {
    const level = LEVELS.find((item) => item.id === miss.levelId) as QuizLevel;
    return level.steps[miss.step] as QuizStep;
  });
  return {
    id: "review",
    chapter: "k",
    title: "錯題複習",
    blurb: "把答錯的再看一次",
    notes: ["答對的題目會從錯題裡拿掉。", "答錯的會留著，可以再練。", "錯題複習不另外加學分。"],
    steps,
  };
}
