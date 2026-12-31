// Reads the result that is inside a link. src/Report/ShareLink.luau and src/Report/Packer.luau write it.
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const CODES = ["Working", "Missing", "Skipped", "Absent", "Partial", "Broken"];
const KINDS = ["Lower", "Digit", "Dot", "End", "Upper", "Other"];
const CUT_OFF = "This link is not complete. Copy all of it.";

// The first three letters are the number of the names file
export function numberOf(text) {
  return [...text.slice(0, 3)].reduce((total, letter) => total * 64 + ALPHABET.indexOf(letter), 0);
}

// The other side of the range coder in Packer.luau, step by step.
class Unpacker {
  constructor(text) {
    this.bytes = [];
    let value = 0, bits = 0;
    for (const letter of text) {
      value = value * 64 + ALPHABET.indexOf(letter);
      bits += 6;
      if (bits < 8) continue;
      bits -= 8;
      this.bytes.push(Math.floor(value / 2 ** bits));
      value %= 2 ** bits;
    }
    if (bits) this.bytes.push(value * 2 ** (8 - bits));
    this.at = 4;
    this.code = [0, 1, 2, 3].reduce((total, i) => total * 256 + (this.bytes[i] || 0), 0);
    this.range = 2 ** 32 - 1;
    this.sum = 0;
    this.counters = {};
  }

  settle() {
    while (this.range < 2 ** 24) {
      this.range *= 256;
      this.code = this.code * 256 + (this.bytes[this.at++] || 0);
    }
  }

  number(count) {
    this.range = Math.floor(this.range / count);
    const value = Math.min(Math.floor(this.code / this.range), count - 1);
    this.code -= value * this.range;
    this.sum = (this.sum * 31 + value + 1) % 4093;
    this.settle();
    return value;
  }

  bit(name, start) {
    const counter = this.counters[name] ??= [start, start];
    const share = Math.floor((65536 * counter[0]) / (counter[0] + counter[1]));
    const bound = Math.floor(this.range / 65536) * Math.min(Math.max(share, 32), 65504);
    const value = this.code >= bound;
    if (value) {
      this.code -= bound;
      this.range -= bound;
    } else this.range = bound;
    counter[value ? 1 : 0] += 10;
    this.sum = (this.sum * 31 + (value ? 2 : 1)) % 4093;
    this.settle();
    return value;
  }

  choice(name, order, start) {
    for (let i = 1; i < order.length; i++) if (this.bit(`${name}${i}`, start)) return order[i - 1];
    return order[order.length - 1];
  }

  text() {
    const bytes = [];
    for (let last = "Start"; bytes.length <= 40;) {
      const kind = this.choice(`Text${last}`, KINDS, 4);
      if (kind === "End") break;
      bytes.push({ Lower: () => 97 + this.number(26), Digit: () => 48 + this.number(10), Dot: () => 46 + this.number(1),
        Upper: () => 65 + this.number(26), Other: () => this.number(256) }[kind]());
      last = kind;
    }
    return new TextDecoder().decode(new Uint8Array(bytes));
  }

  isComplete() {
    const sum = this.sum;
    return this.number(4093) === sum;
  }
}

function countOf(cases) {
  return { passed: cases.filter((c) => c.state === "Passed").length, failed: cases.filter((c) => c.state === "Failed").length };
}

function readChecks(from, code, levels, checks, classes, lenient) {
  let wasSkipped = false;
  const cases = checks.map((name, i) => {
    const core = levels[i] === "C", kind = classes[i], follows = kind === "A" || kind === "S";
    if (lenient && !core) return { name, core, state: null };
    const skipped = from.bit(`Skip${code === "Skipped" ? 1 : 0}${kind}${follows && wasSkipped ? 1 : 0}`, 2);
    if (follows) wasSkipped = skipped;
    if (!skipped) return { name, core, state: code !== "Working" && from.bit(`Fail${code}${core ? "Core" : "Strict"}`, 3) ? "Failed" : "Passed" };
    const notRun = code !== "Working" && code !== "Partial" && from.bit("NotRun", 1);
    return { name, core, state: notRun ? "NotRun" : "Skipped" };
  });
  const rest = cases.every((c) => c.state === null || c.state === "NotRun") ? "NotRun" : "Skipped";
  return cases.map((c) => ({ ...c, state: c.state ?? rest }));
}

export function unpack(text, names) {
  const from = new Unpacker(text), absent = { true: false, false: false }, functions = [];
  const executor = from.text(), version = from.text(), release = from.number(4096);
  const date = new Date(Date.UTC(2026 + from.number(64), from.number(12), 1 + from.number(31)));
  const seconds = from.number(1024), lenient = from.number(2) === 1;
  for (const [name, category, tier, levels, checks, classes, popularity] of names.functions) {
    const extra = tier === "Extra";
    const code = from.choice(`Status${popularity}${extra ? 1 : 0}${absent[extra] ? 1 : 0}`, CODES, 4);
    absent[extra] = code === "Absent";
    if (code === "Absent") continue;
    const cases = code === "Missing" ? checks.map((check, i) => ({ name: check, core: levels[i] === "C", state: "NotRun" }))
      : readChecks(from, code, levels, checks, classes, lenient);
    functions.push({ name, category, tier, status: code, cases, ...countOf(cases) });
  }
  if (!from.isComplete()) throw new Error(CUT_OFF);
  return { executor, version, test: names.version, roblox: release ? `0.${release}` : "", date, seconds, lenient, functions };
}

// Links of finalUNC 1.0 and 1.1 look like #1.number.facts.states

function decodeText(text) {
  let value = 0, bits = 0;
  const bytes = [];
  for (const letter of text) {
    value = ((value << 6) | ALPHABET.indexOf(letter)) & 0xffff;
    bits += 6;
    if (bits >= 8) bytes.push((value >> (bits -= 8)) & 255);
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

function unpackOld(facts, bits, names) {
  let at = 0;
  const read = (count) => {
    let value = 0;
    while (count--) {
      const letter = ALPHABET.indexOf(bits[Math.floor(at / 6)] ?? "?");
      if (letter < 0) throw new Error(CUT_OFF);
      value = value * 2 + ((letter >> (5 - (at++ % 6))) & 1);
    }
    return value;
  };
  const functions = [];
  for (const [name, category, tier, levels, checks] of names.functions) {
    const code = read(3);
    if (code === 0) continue;
    const all = [null, "Passed", "Skipped", "NotRun"][code];
    const cases = checks.map((check, i) => ({ name: check, core: levels[i] === "C", state: all || ["NotRun", "Passed", "Failed", "Skipped"][read(2)] }));
    const status = code < 4 ? ["", "Working", "Skipped", "Missing"][code] : ["Working", "Partial", "Broken", "Skipped"][code - 4];
    functions.push({ name, category, tier, status, cases, ...countOf(cases) });
  }
  const [executor, version, test, roblox, date, seconds, mode] = decodeText(facts).split("\n");
  return { executor, version, test, roblox: roblox.split(".").slice(0, 2).join("."), date: new Date(`${date.slice(0, 10)}T00:00:00Z`),
    seconds: Math.ceil(Number(seconds)), lenient: mode === "lenient", functions };
}

async function namesOf(number) {
  const answer = await fetch(`data/${number}.json`);
  if (!answer.ok) throw new Error("This page does not know the version of finalUNC that made the link. Run the newest finalUNC and share it again.");
  return answer.json();
}

export async function readLink(hash) {
  const text = hash.replace(/^#/, "");
  const [, number, facts, bits] = text.match(/^1\.([0-9a-f]{8})\.([\w-]*)\.([\w-]+)$/) || [];
  if (!number && !/^[\w-]{8,}$/.test(text)) throw new Error(CUT_OFF);
  const names = await namesOf(number || numberOf(text));
  return { names, result: number ? unpackOld(facts, bits, names) : unpack(text.slice(3), names) };
}
