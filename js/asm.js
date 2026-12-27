import { FORMS, SIZE } from './cpu.js';

const REG = { A: 0, B: 1, C: 2, D: 3 }, IDX = { X: 0, Y: 1 };
const MNEMONICS = new Set(FORMS.map(f => f.m));
const NAME = /^[\p{L}_][\p{L}\d_]*$/u;
class AsmError extends Error {}

/** Usuwa komentarz i dzieli po przecinkach, nie ruszając tekstów w cudzysłowach. */
function split(text) {
  const parts = ['']; let q = null;
  for (const ch of text) {
    if (q) { if (ch === q) q = null; }
    else if (ch === '"' || ch === "'") q = ch;
    else if (ch === ';') break;
    else if (ch === ',') { parts.push(''); continue; }
    parts[parts.length - 1] += ch;
  }
  if (q) throw new AsmError('Brakuje zamykającego cudzysłowu');
  return parts.map(p => p.trim());
}
const strip = line => { let q = null; for (let i = 0; i < line.length; i++) { const c = line[i]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === ';') return line.slice(0, i); } return line; };

function code(ch) {
  const c = ch.charCodeAt(0);
  if (c > 126) throw new AsmError(`Znak „${ch}” nie mieści się w ASCII`);
  return c;
}

function evaluate(expr, symbols) {
  const tokens = expr.match(/'.'|0x[\da-f]+|%[01]+|\d+|[\p{L}_][\p{L}\d_]*|[+-]|\S/giu);
  if (!tokens) throw new AsmError('Brakuje wartości');
  let sum = 0, sign = 1, want = true;
  for (const t of tokens) {
    if (t === '+' || t === '-') { if (t === '-') sign = -sign; want = true; continue; }
    if (!want) throw new AsmError(`Nie rozumiem „${expr}”`);
    let v;
    if (/^'.'$/u.test(t)) v = code(t[1]);
    else if (/^0x/i.test(t)) v = parseInt(t, 16);
    else if (t[0] === '%' && t.length > 1) v = parseInt(t.slice(1), 2);
    else if (/^\d+$/.test(t)) v = +t;
    else if (NAME.test(t)) { v = symbols.get(t.toUpperCase()); if (v === undefined) throw new AsmError(`Nieznana nazwa „${t}”`); }
    else throw new AsmError(`Nie rozumiem „${t}”`);
    sum += sign * v; sign = 1; want = false;
  }
  if (want) throw new AsmError(`Niedokończone wyrażenie „${expr}”`);
  return sum;
}

function operand(text) {
  const up = text.toUpperCase();
  if (up in REG) return { kinds: ['r'], reg: REG[up] };
  if (up in IDX) return { kinds: ['x'], reg: IDX[up] };
  if (text.startsWith('[')) {
    if (!text.endsWith(']')) throw new AsmError('Brakuje nawiasu ]');
    const inner = text.slice(1, -1).trim(), m = inner.match(/^([XY])\s*([+-].*)?$/i);
    if (m) return { kinds: ['p'], reg: IDX[m[1].toUpperCase()], expr: m[2] ?? '0' };
    return { kinds: ['m'], expr: inner };
  }
  return { kinds: ['i', 'w'], expr: text };
}

const range = (v, lo, hi) => { if (v < lo || v > hi) throw new AsmError(`Liczba ${v} jest poza zakresem ${lo}..${hi}`); return v; };

/** Dwa przebiegi: najpierw adresy etykiet, potem kod. */
export function assemble(source) {
  const symbols = new Map(), items = [], errors = [], lines = new Map();
  let pc = 0;
  const guard = (line, fn) => { try { fn(); } catch (e) { if (!(e instanceof AsmError)) throw e; errors.push({ line, msg: e.message }); } };
  const define = (name, v) => {
    const n = name.toUpperCase();
    if (n in REG || n in IDX || MNEMONICS.has(n)) throw new AsmError(`„${name}” to nazwa zastrzeżona`);
    if (symbols.has(n)) throw new AsmError(`„${name}” jest już zdefiniowane`);
    symbols.set(n, v);
  };

  source.split(/\r?\n/).forEach((raw, line) => guard(line, () => {
    let text = strip(raw).trim();
    const lab = text.match(/^([\p{L}_][\p{L}\d_]*)\s*:/u);
    if (lab) { define(lab[1], pc); text = text.slice(lab[0].length).trim(); }
    if (!text) return;
    const eq = text.match(/^([\p{L}_][\p{L}\d_]*)\s*=\s*(.+)$/u);
    if (eq) return define(eq[1], evaluate(eq[2], symbols));
    const [, word, rest] = text.match(/^(\S+)\s*(.*)$/s), m = word.toUpperCase();
    const args = rest ? split(rest) : [];
    if (m === 'ORG') { pc = range(evaluate(rest, symbols), 0, 0xFFFF); return; }
    if (m === 'DS') { pc += range(evaluate(rest, symbols), 0, 0xFFFF); return; }
    if (m === 'DB') {
      if (!args.length) throw new AsmError('DB wymaga danych');
      const data = args.flatMap(a => /^".*"$/s.test(a) ? [...a.slice(1, -1)].map(code) : [a]);
      items.push({ line, pc, data }); pc += data.length; return;
    }
    if (!MNEMONICS.has(m)) throw new AsmError(`Nieznany rozkaz „${word}”`);
    const ops = args.map(operand);
    const form = FORMS.find(f => f.m === m && f.kinds.length === ops.length && f.kinds.every((k, i) => ops[i].kinds.includes(k)));
    if (!form) throw new AsmError(`${m} nie przyjmuje takich argumentów`);
    items.push({ line, pc, form, ops }); lines.set(pc, line); pc += form.size;
  }));

  const bytes = new Uint8Array(65536); let end = 0;
  for (const it of items) guard(it.line, () => {
    const out = [];
    if (it.data) for (const d of it.data) out.push(typeof d === 'number' ? d : range(evaluate(d, symbols), -128, 255) & 255);
    else {
      out.push(it.form.code);
      it.form.kinds.forEach((k, i) => {
        const o = it.ops[i];
        if (k === 'r' || k === 'x') out.push(o.reg);
        else if (k === 'p') out.push(o.reg, range(evaluate(o.expr, symbols), -128, 127) & 255);
        else if (SIZE[k] === 2) { const v = range(evaluate(o.expr, symbols), 0, 0xFFFF); out.push(v & 255, v >> 8); }
        else out.push(range(evaluate(o.expr, symbols), -128, 255) & 255);
      });
    }
    if (it.pc + out.length > 0xF000) throw new AsmError('Program wchodzi na pamięć ekranu');
    bytes.set(out, it.pc); end = Math.max(end, it.pc + out.length);
  });
  return { bytes: bytes.slice(0, end), errors: errors.sort((a, b) => a.line - b.line), lines, symbols, size: end };
}
