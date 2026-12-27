// Procesor Ósemki: rejestry 8-bitowe A B C D, wskaźniki 16-bitowe X Y, 64 KB pamięci.

// Rodzaje operandów: r = A..D, x = X/Y, i = liczba 8 bit, w = liczba 16 bit,
// m = [adres], p = [X+n]. Numer formy na liście jest kodem rozkazu.
const alu = m => ['r,r', 'r,i', 'r,m', 'r,p'].map(f => [m, f]);
export const FORMS = [
  ['NOP', ''], ['HLT', ''], ['WAIT', ''], ['RET', ''],
  ['MOV', 'r,r'], ['MOV', 'r,i'], ['MOV', 'r,m'], ['MOV', 'r,p'], ['MOV', 'm,r'], ['MOV', 'p,r'], ['MOV', 'm,i'], ['MOV', 'p,i'],
  ['MOV', 'x,x'], ['MOV', 'x,w'], ['MOV', 'x,m'], ['MOV', 'm,x'],
  ...['ADD', 'ADC', 'SUB', 'SBC', 'CMP', 'AND', 'OR', 'XOR', 'MUL', 'DIV', 'MOD'].flatMap(alu),
  ['ADD', 'x,r'], ['ADD', 'x,w'], ['SUB', 'x,r'], ['SUB', 'x,w'], ['CMP', 'x,w'], ['CMP', 'x,x'],
  ['INC', 'r'], ['DEC', 'r'], ['INC', 'x'], ['DEC', 'x'], ['NOT', 'r'], ['SHL', 'r'], ['SHR', 'r'], ['RND', 'r'],
  ['PUSH', 'r'], ['POP', 'r'], ['PUSH', 'x'], ['POP', 'x'],
  ['OUT', 'r'], ['OUT', 'i'],
  ...['JMP', 'CALL', 'JZ', 'JNZ', 'JC', 'JNC', 'JN', 'JNN'].map(m => [m, 'w']),
].map(([m, f], code) => ({ m, kinds: f ? f.split(',') : [], code }));
export const SIZE = { r: 1, x: 1, i: 1, w: 2, m: 2, p: 2 };
for (const f of FORMS) f.size = 1 + f.kinds.reduce((s, k) => s + SIZE[k], 0);

export const VIDEO = 0xF000, KEY = 0xFF00, STACK = 0xEFFF;

export class CPU {
  constructor(random = Math.random) { this.random = random; this.load(new Uint8Array(0)); }

  load(bytes) {
    this.mem = new Uint8Array(65536); this.mem.set(bytes);
    this.r = new Uint8Array(4); this.x = new Uint16Array(2);
    this.pc = 0; this.sp = STACK; this.z = this.c = this.n = false;
    this.halted = this.waiting = false; this.error = null; this.out = ''; this.count = 0;
  }

  push(v) { this.mem[this.sp] = v; this.sp = (this.sp - 1) & 0xFFFF; }
  pop() { this.sp = (this.sp + 1) & 0xFFFF; return this.mem[this.sp]; }
  push16(v) { this.push(v >> 8); this.push(v & 255); }
  pop16() { const lo = this.pop(); return lo | (this.pop() << 8); }
  zn(v) { v &= 255; this.z = v === 0; this.n = v > 127; return v; }
  fail(msg) { this.error = msg; this.halted = true; }

  step() {
    if (this.halted) return;
    const { mem, r, x } = this, op = FORMS[mem[this.pc]];
    if (!op) return this.fail(`Nieznany rozkaz ${mem[this.pc]} pod adresem ${hex(this.pc, 4)}`);
    let at = this.pc + 1;
    const v = [0, 0]; // numer rejestru, liczba albo adres
    for (let i = 0; i < op.kinds.length; i++) {
      const lo = mem[at++ & 0xFFFF];
      switch (op.kinds[i]) {
        case 'r': v[i] = lo & 3; break;
        case 'x': v[i] = lo & 1; break;
        case 'i': v[i] = lo; break;
        case 'p': v[i] = (x[lo & 1] + (mem[at++ & 0xFFFF] << 24 >> 24)) & 0xFFFF; break;
        default: v[i] = lo | (mem[at++ & 0xFFFF] << 8);
      }
    }
    this.pc = at & 0xFFFF; this.count++;
    const [k1, k2] = op.kinds, [a, b] = v;
    const src = k2 === 'r' ? r[b] : k2 === 'm' || k2 === 'p' ? mem[b] : b;

    switch (op.m) {
      case 'NOP': break;
      case 'HLT': this.halted = true; break;
      case 'WAIT': this.waiting = true; break;
      case 'MOV':
        if (k1 === 'r') r[a] = src;
        else if (k1 === 'x') x[a] = k2 === 'x' ? x[b] : k2 === 'm' ? mem[b] | (mem[(b + 1) & 0xFFFF] << 8) : b;
        else if (k2 === 'x') { mem[a] = x[b] & 255; mem[(a + 1) & 0xFFFF] = x[b] >> 8; }
        else mem[a] = src;
        break;
      case 'ADD':
        if (k1 === 'x') { const s = x[a] + src; this.c = s > 0xFFFF; x[a] = s; this.z = x[a] === 0; break; }
      // falls through
      case 'ADC': { const s = r[a] + src + (op.m === 'ADC' && this.c ? 1 : 0); this.c = s > 255; r[a] = this.zn(s); break; }
      case 'SUB':
        if (k1 === 'x') { const s = x[a] - src; this.c = s < 0; x[a] = s; this.z = x[a] === 0; break; }
      // falls through
      case 'SBC': { const s = r[a] - src - (op.m === 'SBC' && this.c ? 1 : 0); this.c = s < 0; r[a] = this.zn(s); break; }
      case 'CMP':
        if (k1 === 'x') { const s = x[a] - (k2 === 'x' ? x[b] : b); this.c = s < 0; this.z = s === 0; this.n = s < 0; }
        else { const s = r[a] - src; this.c = s < 0; this.zn(s); }
        break;
      case 'AND': r[a] = this.zn(r[a] & src); this.c = false; break;
      case 'OR': r[a] = this.zn(r[a] | src); this.c = false; break;
      case 'XOR': r[a] = this.zn(r[a] ^ src); this.c = false; break;
      case 'MUL': { const s = r[a] * src; this.c = s > 255; r[a] = this.zn(s); break; }
      case 'DIV': case 'MOD':
        if (!src) return this.fail('Dzielenie przez zero');
        r[a] = this.zn(op.m === 'DIV' ? r[a] / src | 0 : r[a] % src); break;
      case 'INC': if (k1 === 'x') { x[a]++; this.z = x[a] === 0; } else r[a] = this.zn(r[a] + 1); break;
      case 'DEC': if (k1 === 'x') { x[a]--; this.z = x[a] === 0; } else r[a] = this.zn(r[a] - 1); break;
      case 'NOT': r[a] = this.zn(~r[a]); break;
      case 'SHL': this.c = r[a] > 127; r[a] = this.zn(r[a] << 1); break;
      case 'SHR': this.c = (r[a] & 1) === 1; r[a] = this.zn(r[a] >> 1); break;
      case 'RND': r[a] = this.random() * 256; break;
      case 'PUSH': k1 === 'x' ? this.push16(x[a]) : this.push(r[a]); break;
      case 'POP': if (k1 === 'x') x[a] = this.pop16(); else r[a] = this.pop(); break;
      case 'OUT': this.out = (this.out + String.fromCharCode(k1 === 'r' ? r[a] : a)).slice(-4000); break;
      case 'JMP': this.pc = a; break;
      case 'CALL': this.push16(this.pc); this.pc = a; break;
      case 'RET': this.pc = this.pop16(); break;
      case 'JZ': if (this.z) this.pc = a; break;
      case 'JNZ': if (!this.z) this.pc = a; break;
      case 'JC': if (this.c) this.pc = a; break;
      case 'JNC': if (!this.c) this.pc = a; break;
      case 'JN': if (this.n) this.pc = a; break;
      case 'JNN': if (!this.n) this.pc = a; break;
    }
  }

  /** Wykonuje do `max` rozkazów. Kończy wcześniej na WAIT, HLT albo pułapce. */
  run(max, breaks = null) {
    this.waiting = false;
    for (let i = 0; i < max && !this.halted && !this.waiting; i++) {
      if (breaks?.size && i > 0 && breaks.has(this.pc)) return 'break';
      this.step();
    }
    return this.halted ? 'halt' : this.waiting ? 'wait' : breaks?.has(this.pc) ? 'break' : 'limit';
  }
}

export const hex = (v, n = 2) => v.toString(16).toUpperCase().padStart(n, '0');
