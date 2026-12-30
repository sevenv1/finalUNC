"use strict";

// The format is written by src/Report/ShareLink.luau.
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const STATES = ["NotRun", "Passed", "Failed", "Skipped"];
const STATUSES = ["Working", "Partial", "Broken", "Missing", "Skipped"];
const PAGES = "https://github.com/sevenv1/finalUNC/blob/main/";
const SHAPES = {
  Working: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm3.3 5.2-4 4.1a.8.8 0 0 1-1.1 0L4.6 8.6a.8.8 0 1 1 1.1-1.1l1.1 1 3.4-3.4a.8.8 0 0 1 1.1 1.1Z",
  Partial: "M8 1.5a1 1 0 0 1 .9.5l6 10.8a1 1 0 0 1-.9 1.5H2a1 1 0 0 1-.9-1.5L7.1 2a1 1 0 0 1 .9-.5Zm0 4a.8.8 0 0 0-.8.8v3a.8.8 0 0 0 1.6 0v-3A.8.8 0 0 0 8 5.500Zm0 5.200a.9.9 0 1 0 0 1.800.9.9 0 0 0 0-1.800Z",
  Broken: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm2.700 8.600a.8.8 0 1 1-1.100 1.100L8 9.100l-1.600 1.600a.8.8 0 1 1-1.100-1.100L6.900 8 5.300 6.400a.8.8 0 1 1 1.100-1.100L8 6.900l1.600-1.600a.8.8 0 1 1 1.100 1.100L9.100 8l1.600 1.600Z",
  Missing: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm0 1.500a5.500 5.500 0 1 1 0 11 5.500 5.500 0 0 1 0-11Zm-2.500 4.700h5v1.600h-5V7.200Z",
  Skipped: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1ZM5 7.200h6v1.600H5V7.200Z",
};
Object.assign(SHAPES, { Passed: SHAPES.Working, Failed: SHAPES.Broken, NotRun: SHAPES.Missing });

const $ = (id) => document.getElementById(id);

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function icon(state) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("class", state);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", state);
  path.setAttribute("d", SHAPES[state]);
  path.setAttribute("fill", "var(--tone)");
  path.setAttribute("fill-rule", "evenodd");
  svg.append(path);
  return svg;
}

function reader(text) {
  let at = 0;
  return (bits) => {
    let value = 0;
    for (let i = 0; i < bits; i++, at++) {
      const letter = ALPHABET.indexOf(text[Math.floor(at / 6)]);
      if (letter < 0) throw new Error("The link is cut off. Copy all of it.");
      value = value * 2 + ((letter >> (5 - (at % 6))) & 1);
    }
    return value;
  };
}

function decodeText(text) {
  const read = reader(text);
  const bytes = Uint8Array.from({ length: Math.floor((text.length * 6) / 8) }, () => read(8));
  return new TextDecoder().decode(bytes);
}

function readFunctions(bits, names) {
  const read = reader(bits);
  const found = [];
  for (const [name, category, tier, levels, checks] of names.functions) {
    const code = read(3);
    if (code === 0) continue;
    const all = [null, "Passed", "Skipped", "NotRun"][code];
    const cases = checks.map((check, i) => ({ name: check, core: levels[i] === "C", state: all || STATES[read(2)] }));
    const status = code < 4 ? ["", "Working", "Skipped", "Missing"][code] : ["Working", "Partial", "Broken", "Skipped"][code - 4];
    const passed = cases.filter((c) => c.state === "Passed").length;
    const failed = cases.filter((c) => c.state === "Failed").length;
    found.push({ name, category, tier, status, cases, passed, failed });
  }
  return found;
}

// The same rules as Scores.Summarize in src/Report/Scores.luau. Links from before version 1.1 have the tiers Extended and Optional.
const SCORED = ["Standard", "Extended"];
const isExtra = (f) => f.tier === "Extra" || f.tier === "Optional";

function creditOf(f) {
  const coreRan = f.cases.some((c) => c.core && (c.state === "Passed" || c.state === "Failed"));
  return f.status === "Broken" || !coreRan ? 0 : f.passed / (f.passed + f.failed);
}

function scoreOf(functions, tiers) {
  const counted = functions.filter((f) => tiers.includes(f.tier) && (creditOf(f) > 0 || f.status === "Broken" || f.status === "Missing"));
  const earned = counted.reduce((total, f) => total + creditOf(f), 0), possible = counted.length;
  return possible ? `${Math.floor((earned / possible) * 1000 + 1e-6) / 10}%` : "-";
}

function lenientScoreOf(functions) {
  const counted = functions.filter((f) => SCORED.includes(f.tier) && (creditOf(f) > 0 || f.status === "Broken" || f.status === "Missing"));
  return counted.length ? `${Math.floor((counted.filter((f) => creditOf(f) > 0).length / counted.length) * 1000 + 1e-6) / 10}%` : "-";
}

function shownStatus(f) {
  return f.status === "Missing" && isExtra(f) ? "Skipped" : f.status;
}

const RANKS = { Broken: 0, Partial: 1, Missing: 2, Skipped: 3, Working: 4 };

let texts = null;

function loadTexts() {
  texts ??= fetch("data/texts.json").then((answer) => answer.json()).catch(() => ({}));
  return texts;
}

async function fillBody(body, f) {
  const known = (await loadTexts())[f.name] || { c: {} };
  if (known.p) body.append(make("p", "purpose", `${known.p}.`));
  if (known.s) body.append(make("code", "signature", known.s));
  if (f.status === "Missing") {
    const reason = isExtra(f) ? "An extra, and this executor does not have it. That does not change the score." : "This executor does not have this function.";
    body.append(make("p", "", reason));
  }
  const order = { Failed: 0, NotRun: 1, Skipped: 2, Passed: 3 };
  for (const c of [...f.cases].sort((a, b) => order[a.state] - order[b.state])) {
    const row = make("div", `check ${c.state}`);
    const title = make("span", "title", c.name);
    if (!c.core && c.state === "Failed") title.append(make("span", "edge", "  edge case"));
    row.append(icon(c.state), title);
    const [expected, fix] = known.c[c.name] || [];
    if (c.state === "Failed" || c.state === "NotRun") {
      for (const [label, text] of [["Expected: ", expected], [c.state === "Failed" ? "How to fix: " : "How to build it: ", fix]]) {
        if (!text) continue;
        const line = make("p");
        line.append(make("b", "", label), text);
        row.append(line);
      }
    }
    body.append(row);
  }
  if (known.f) {
    const link = make("a", "", "Documentation of this function");
    link.href = `${PAGES}Documentation/${known.f}`;
    const line = make("p");
    line.append(link);
    body.append(line);
  }
}

function functionRow(f) {
  const row = make("details", "function");
  const head = make("summary");
  const ran = f.passed + f.failed;
  head.append(icon(shownStatus(f)), make("span", "name", f.name), make("span", "tier", f.tier), make("span", "count", ran ? `${f.passed}/${ran}` : shownStatus(f)));
  row.append(head);
  row.addEventListener("toggle", () => {
    if (!row.open || row.children.length > 1) return;
    const body = make("div", "body");
    row.append(body);
    fillBody(body, f);
  });
  return row;
}

function show(names, facts, functions) {
  const [executor, version, test, roblox, date, seconds, mode = "strict"] = facts;
  const counts = Object.fromEntries(STATUSES.map((s) => [s, functions.filter((f) => shownStatus(f) === s).length]));
  const sum = (key) => functions.reduce((total, f) => total + f[key], 0);
  const extras = functions.filter((f) => isExtra(f) && (creditOf(f) > 0 || f.status === "Broken"));
  const problems = counts.Broken + counts.Partial + counts.Missing;
  let filter = problems ? "Problems" : "All";

  document.title = `${executor}: ${scoreOf(functions, SCORED)} on finalUNC`;
  $("executor").textContent = `${executor} ${version}`.trim();
  $("about").textContent = `finalUNC ${test}, Roblox ${roblox}, ${date}`;
  $("score").textContent = scoreOf(functions, SCORED);
  $("mode").textContent = mode;
  $("facts").replaceChildren(...[
    ["Lenient", lenientScoreOf(functions)],
    ["Security", scoreOf(functions, ["Security"])],
    ["Extras", extras.length ? `${extras.filter((f) => f.status === "Working").length}/${extras.length}` : "-"],
    ["Checks", `${sum("passed")}/${sum("passed") + sum("failed")}`],
    ["Time", `${seconds} s`],
  ].map(([label, value]) => {
    const fact = make("div");
    fact.append(make("dt", "", label), make("dd", "", value));
    return fact;
  }));
  $("bar").replaceChildren(...STATUSES.filter((s) => counts[s]).map((s) => {
    const piece = make("i", s);
    piece.style.flexGrow = counts[s];
    piece.style.background = "var(--tone)";
    return piece;
  }));
  const standard = names.functions.filter(([, , tier]) => SCORED.includes(tier)).length;
  const tested = functions.filter((f) => SCORED.includes(f.tier)).length;
  $("partial").hidden = tested === standard;
  $("partial").textContent = `This run tested ${tested} of ${standard} standard functions, so the score is only for those.`;

  const matches = (f) => {
    const status = shownStatus(f);
    const fits = filter === "All" || filter === status || (filter === "Problems" && RANKS[status] < 3);
    return fits && f.name.toLowerCase().includes($("search").value.trim().toLowerCase());
  };
  const paint = () => {
    for (const button of $("filters").children) button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
    const parts = [];
    for (const category of names.categories) {
      const own = functions.filter((f) => f.category === category && matches(f)).sort((a, b) => RANKS[shownStatus(a)] - RANKS[shownStatus(b)]);
      if (own.length) parts.push(make("h2", "", category), ...own.map(functionRow));
    }
    $("list").replaceChildren(...(parts.length ? parts : [make("p", "note", "No function fits.")]));
  };
  const filters = [["Problems", problems], ["All", functions.length], ...STATUSES.map((s) => [s, counts[s]])];
  $("filters").replaceChildren(...filters.filter(([, count]) => count).map(([name, count]) => {
    const button = make("button", "", `${name} ${count}`);
    button.dataset.filter = name;
    button.addEventListener("click", () => { filter = name; paint(); });
    return button;
  }));
  $("search").value = "";
  $("search").oninput = paint;
  paint();
}

async function open() {
  const [format, number, facts, bits] = location.hash.slice(1).split(".");
  $("start").hidden = Boolean(format);
  $("result").hidden = true;
  $("problem").textContent = "";
  if (!format) return;
  try {
    if (format !== "1" || !/^[0-9a-f]{8}$/.test(number) || !bits) throw new Error("This is not a complete finalUNC link. Copy all of it.");
    const answer = await fetch(`data/${number}.json`);
    if (!answer.ok) throw new Error("This page does not know the version of finalUNC that made the link. Run the newest finalUNC and share it again.");
    const names = await answer.json();
    show(names, decodeText(facts).split("\n"), readFunctions(bits, names));
    $("result").hidden = false;
  } catch (problem) {
    $("start").hidden = false;
    $("problem").textContent = problem.message;
  }
}

$("paste").addEventListener("input", (event) => {
  const at = event.target.value.indexOf("#");
  if (at >= 0) location.hash = event.target.value.slice(at).trim();
});
$("copy-run").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("run").textContent);
  $("copy-run").textContent = "Copied";
  setTimeout(() => { $("copy-run").textContent = "Copy"; }, 1500);
});
addEventListener("hashchange", open);
open();
