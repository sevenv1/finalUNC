import { readLink } from "./unpack.js";
import { SCORED, creditOf, isExtra, lenientScoreOf, scoreOf } from "./score.js";

const STATUSES = ["Working", "Partial", "Broken", "Missing", "Skipped"];
const PAGES = "https://github.com/sevenv1/finalUNC/blob/main/";
// A result of a test executor with a few broken functions. Its names file stays in data/, so this link keeps working
const EXAMPLE = "#RGLD5_p0TK4o9wthILOtT310FA-RjWXhyulpTimug6rDD70sPuXdutFwst56DK9RZZlInv-SVSYL23nzXEYPpN20lxaf7OgMA18NKw";
const SHAPES = {
  Working: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm3.3 5.2-4 4.1a.8.8 0 0 1-1.1 0L4.6 8.6a.8.8 0 1 1 1.1-1.1l1.1 1 3.4-3.4a.8.8 0 0 1 1.1 1.1Z",
  Partial: "M8 1.5a1 1 0 0 1 .9.5l6 10.8a1 1 0 0 1-.9 1.5H2a1 1 0 0 1-.9-1.5L7.1 2a1 1 0 0 1 .9-.5Zm0 4a.8.8 0 0 0-.8.8v3a.8.8 0 0 0 1.6 0v-3A.8.8 0 0 0 8 5.500Zm0 5.200a.9.9 0 1 0 0 1.800.9.9 0 0 0 0-1.800Z",
  Broken: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm2.700 8.600a.8.8 0 1 1-1.100 1.100L8 9.100l-1.600 1.600a.8.8 0 1 1-1.100-1.100L6.900 8 5.300 6.400a.8.8 0 1 1 1.100-1.100L8 6.900l1.600-1.600a.8.8 0 1 1 1.100 1.100L9.100 8l1.600 1.600Z",
  Missing: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm0 1.500a5.500 5.500 0 1 1 0 11 5.500 5.500 0 0 1 0-11Zm-2.500 4.700h5v1.600h-5V7.200Z",
  Skipped: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1ZM5 7.200h6v1.600H5V7.200Z",
};
Object.assign(SHAPES, { Passed: SHAPES.Working, Failed: SHAPES.Broken, NotRun: SHAPES.Missing });

const $ = (id) => document.getElementById(id);
const NOTE = $("note").textContent;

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

function shownStatus(f) {
  return f.status === "Missing" && isExtra(f) ? "Skipped" : f.status;
}

const RANKS = { Broken: 0, Partial: 1, Missing: 2, Skipped: 3, Working: 4 };
const isProblem = (f) => RANKS[shownStatus(f)] < 3;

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
  head.append(icon(shownStatus(f)), make("span", "name", f.name), make("span", "tier", f.tier), ...(f.isProven ? [make("span", "proven", "Proven")] : []), make("span", "count", ran ? `${f.passed}/${ran}` : shownStatus(f)));
  row.append(head);
  row.addEventListener("toggle", () => {
    if (!row.open || row.children.length > 1) return;
    const body = make("div", "body");
    row.append(body);
    fillBody(body, f);
  });
  return row;
}

function countStatuses(functions) {
  return Object.fromEntries(STATUSES.map((s) => [s, functions.filter((f) => shownStatus(f) === s).length]));
}

function drawBar(bar, list, counts) {
  const used = STATUSES.filter((s) => counts[s]);
  bar.replaceChildren(...used.map((s) => {
    const piece = make("i", s);
    piece.style.flexGrow = counts[s];
    return piece;
  }));
  list.replaceChildren(...used.map((s) => {
    const item = make("span");
    item.append(icon(s), `${counts[s]} ${s.toLowerCase()}`);
    return item;
  }));
}

// A result from server/worker.js. The page then has the packed result and what the lobby server saw
function showVerified({ seen, saved }, functions) {
  const proven = new Set(JSON.parse(seen));
  for (const f of functions) f.isProven = proven.has(f.name);
  const day = new Date(saved * 1000).toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric" });
  $("verified").hidden = false;
  $("verified").replaceChildren(icon("Working"), `Verified in the lobby on ${day}`);
  $("note").textContent = `The lobby server saved this, not the player, so nobody can edit it. It watched ${proven.size} of these functions work, and they are marked Proven. The rest and the name of the executor are what the script reported.`;
}

function show(names, result) {
  const { functions } = result;
  const counts = countStatuses(functions);
  const sum = (key) => functions.reduce((total, f) => total + f[key], 0);
  const extras = functions.filter((f) => isExtra(f) && (creditOf(f) > 0 || f.status === "Broken"));
  const problems = functions.filter(isProblem).length;
  const score = scoreOf(functions, SCORED);
  let filter = problems ? "Problems" : "All";

  document.title = `${result.executor}: ${score} on finalUNC`;
  $("executor").textContent = result.executor;
  $("about").textContent = [result.version && `Version ${result.version}`, result.roblox && `Roblox ${result.roblox}`, `finalUNC ${result.test}`,
    result.date.toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })].filter(Boolean).join(", ");
  $("score").textContent = score;
  $("mode").textContent = result.lenient ? "lenient" : "strict";
  drawBar($("bar"), $("counts"), counts);
  $("facts").replaceChildren(...[
    ["Lenient", lenientScoreOf(functions)],
    ["Security", scoreOf(functions, ["Security"])],
    ["Extras", extras.length ? `${extras.filter((f) => f.status === "Working").length}/${extras.length}` : "-"],
    ["Checks", `${sum("passed")}/${sum("passed") + sum("failed")}`],
    ["Time", `${result.seconds} s`],
  ].map(([label, value]) => {
    const fact = make("div");
    fact.append(make("dt", "", label), make("dd", "", value));
    return fact;
  }));

  const standard = names.functions.filter(([, , tier]) => SCORED.includes(tier)).length;
  const tested = functions.filter((f) => SCORED.includes(f.tier)).length;
  $("partial").hidden = tested === standard;
  $("partial").textContent = `This run tested ${tested} of ${standard} standard functions, so the score is only for those.`;

  const matches = (f) => {
    const fits = filter === "All" || filter === shownStatus(f) || (filter === "Problems" && isProblem(f));
    return fits && f.name.toLowerCase().includes($("search").value.trim().toLowerCase());
  };
  const paint = () => {
    for (const button of $("filters").children) button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
    const parts = [];
    for (const category of names.categories) {
      const all = functions.filter((f) => f.category === category);
      const own = all.filter(matches).sort((a, b) => RANKS[shownStatus(a)] - RANKS[shownStatus(b)]);
      if (!own.length) continue;
      const head = make("h2", "", category);
      head.append(make("span", "", `${all.filter((f) => f.status === "Working").length} of ${all.length} work`));
      parts.push(head, ...own.map(functionRow));
    }
    $("list").replaceChildren(...(parts.length ? parts : [make("p", "empty", "No function fits. Try another tab or a shorter name.")]));
  };
  const filters = [["Problems", problems], ["All", functions.length], ...STATUSES.map((s) => [s, counts[s]])];
  $("filters").replaceChildren(...filters.filter(([, count]) => count).map(([name, count]) => {
    const button = make("button", "", name);
    button.append(make("span", "", count));
    button.dataset.filter = name;
    button.addEventListener("click", () => { filter = name; paint(); });
    return button;
  }));
  $("search").value = "";
  $("search").oninput = paint;
  paint();
}

async function showExample() {
  const card = $("example");
  if (!card.hidden) return;
  const { functions } = (await readLink(EXAMPLE)).result;
  card.href = EXAMPLE;
  card.querySelector("strong").textContent = scoreOf(functions, SCORED);
  drawBar(card.querySelector(".bar"), card.querySelector(".counts"), countStatuses(functions));
  card.hidden = false;
}

async function open() {
  const saved = document.documentElement.dataset, isSaved = Boolean(saved.result) && location.hash.length < 2;
  const hasLink = isSaved || location.hash.length > 1;
  $("start").hidden = hasLink;
  $("result").hidden = true;
  $("problem").textContent = (!hasLink && saved.missing) || "";
  $("verified").hidden = true;
  $("note").textContent = NOTE;
  try {
    if (hasLink) {
      const { names, result } = await readLink(isSaved ? saved.result : location.hash);
      if (isSaved) showVerified(saved, result.functions);
      show(names, result);
      $("result").hidden = false;
      scrollTo(0, 0);
      return;
    }
  } catch (problem) {
    $("start").hidden = false;
    $("problem").textContent = problem.message;
  }
  document.title = "finalUNC result";
  showExample().catch(() => {});
}

function copies(button, read) {
  const label = button.textContent;
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(read());
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = label; }, 1500);
  });
}

$("paste").addEventListener("input", (event) => {
  const text = event.target.value.trim(), at = text.indexOf("#");
  if (at >= 0) location.hash = text.slice(at);
  else if (/^https:\/\/finalunc\.sevenv1\.workers\.dev\/\w{7}$/.test(text)) location.href = text;
});
copies($("copy-run"), () => $("run").textContent);
copies($("copy-link"), () => location.href);
addEventListener("hashchange", open);
open();
