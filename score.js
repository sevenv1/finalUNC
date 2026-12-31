// The same rules as Scores.Summarize in src/Report/Scores.luau. Links from before version 1.1 have the tiers Extended and Optional.
export const SCORED = ["Standard", "Extended"];
export const isExtra = (f) => f.tier === "Extra" || f.tier === "Optional";

export function creditOf(f) {
  const coreRan = f.cases.some((c) => c.core && (c.state === "Passed" || c.state === "Failed"));
  return f.status === "Broken" || !coreRan ? 0 : f.passed / (f.passed + f.failed);
}

const counts = (f) => creditOf(f) > 0 || f.status === "Broken" || f.status === "Missing";
const percent = (part, all) => (all ? `${Math.floor((part / all) * 1000 + 1e-6) / 10}%` : "-");

export function scoreOf(functions, tiers) {
  const counted = functions.filter((f) => tiers.includes(f.tier) && counts(f));
  return percent(counted.reduce((total, f) => total + creditOf(f), 0), counted.length);
}

export function lenientScoreOf(functions) {
  const counted = functions.filter((f) => SCORED.includes(f.tier) && counts(f));
  return percent(counted.filter((f) => creditOf(f) > 0).length, counted.length);
}
