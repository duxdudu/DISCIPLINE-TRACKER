/**
 * XP & Level System
 *
 * XP sources:
 *   +10  per habit completion
 *   +25  bonus when daily streak reaches 7
 *   +100 bonus when daily streak reaches 30
 *   +5   per unique habit (having it = passive XP at account level)
 *
 * Level formula (square-root curve so early levels feel fast):
 *   XP needed for level N = N² × 80
 *   Level 1 → 80 XP  | Level 5 → 2,000 XP | Level 10 → 8,000 XP
 */

// ── XP calculation ──────────────────────────────────────────────────────────

export function calcXP(habits) {
  let xp = 0;

  habits.forEach(habit => {
    const completions = habit.completions || {};
    const dates = Object.entries(completions)
      .filter(([, v]) => v === true)
      .map(([d]) => d)
      .sort();

    // +10 per completion
    xp += dates.length * 10;

    // Streak bonuses (scan consecutive runs)
    let run = 0;
    let prev = null;
    dates.forEach(ds => {
      if (prev) {
        const gap = dateDiffDays(prev, ds);
        if (gap === 1) { run++; }
        else            { run = 1; }
      } else {
        run = 1;
      }
      if (run === 7)  xp += 25;
      if (run === 30) xp += 100;
      prev = ds;
    });
  });

  // +5 per habit created
  xp += habits.length * 5;

  return Math.max(0, xp);
}

// ── Level helpers ────────────────────────────────────────────────────────────

/** XP required to reach a given level from 0 */
export function xpForLevel(level) {
  return level * level * 80;
}

/** Current level from total XP (level 1 = 0 XP) */
export function levelFromXP(xp) {
  // level = floor(sqrt(xp / 80))  then +1 so level starts at 1
  return Math.max(1, Math.floor(Math.sqrt(xp / 80)) + 1);
}

/** XP within the current level (progress bar numerator) */
export function xpIntoLevel(xp) {
  const level  = levelFromXP(xp);
  const needed = xpForLevel(level - 1);
  return xp - needed;
}

/** XP needed to complete the current level (progress bar denominator) */
export function xpForCurrentLevel(xp) {
  const level = levelFromXP(xp);
  return xpForLevel(level) - xpForLevel(level - 1);
}

/** 0–1 progress fraction through the current level */
export function levelProgress(xp) {
  const top  = xpForCurrentLevel(xp);
  return top > 0 ? xpIntoLevel(xp) / top : 0;
}

/** Human-readable title per level band */
export function levelTitle(level) {
  if (level < 3)  return 'Beginner';
  if (level < 6)  return 'Consistent';
  if (level < 10) return 'Dedicated';
  if (level < 15) return 'Expert';
  if (level < 20) return 'Master';
  return 'Legend';
}

// ── Utility ──────────────────────────────────────────────────────────────────

function dateDiffDays(a, b) {
  const da = new Date(a);
  const db = new Date(b);
  return Math.round((db - da) / 86400000);
}
