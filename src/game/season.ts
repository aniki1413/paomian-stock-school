/** 過年紅包特別關：用手機日期判斷是不是過年期間。只影響地圖上的提示，關卡本身隨時都能玩。 */
export const LUNAR_NEW_YEAR = ["2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03"];

const DAY = 24 * 60 * 60 * 1000;

function localDay(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

/** 大年初一前三週，到元宵（初一後 14 天）都算過年期間。 */
export function newYearSeason(now: Date) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  for (const iso of LUNAR_NEW_YEAR) {
    const day = localDay(iso);
    if (today >= day - 21 * DAY && today <= day + 14 * DAY) {
      return { active: true as const, daysToNewYear: Math.round((day - today) / DAY) };
    }
  }
  return { active: false as const, daysToNewYear: null };
}
