import test from 'node:test';
import assert from 'node:assert/strict';
import { CPU, FORMS, KEY, VIDEO } from '../js/cpu.js';
import { assemble } from '../js/asm.js';
import { PROGRAMS } from '../js/programs.js';

const rng = (s = 1) => () => ((s = (s * 48271) % 2147483647) / 2147483647);
const boot = src => {
  const p = assemble(src);
  assert.deepEqual(p.errors, []);
  const cpu = new CPU(rng()); cpu.load(p.bytes); cpu.sym = p.symbols; return cpu;
};
const prog = id => boot(PROGRAMS.find(p => p.id === id).src);
const screen = c => c.mem.slice(VIDEO, VIDEO + 1024);

test('kody rozkazów mieszczą się w bajcie', () => assert.ok(FORMS.length <= 256));

test('dodawanie 16-bitowe z przeniesieniem', () => {
  const c = boot('MOV A, 200\nMOV B, 1\nADD A, 100\nADC B, 2\nHLT'); c.run(99);
  assert.deepEqual([...c.r.slice(0, 2)], [44, 4]);
});
test('flagi po porównaniu i odejmowaniu', () => {
  const c = boot('MOV A, 3\nCMP A, 5\nHLT'); c.run(9);
  assert.deepEqual([c.z, c.c, c.n], [false, true, true]);
});
test('stos i podprogramy', () => {
  const c = boot('MOV A, 7\nMOV X, 0x1234\nPUSH A\nPUSH X\nMOV A, 0\nMOV X, 0\nCALL f\nPOP X\nPOP A\nHLT\nf: MOV B, 9\nRET'); c.run(99);
  assert.deepEqual([c.r[0], c.r[1], c.x[0], c.sp], [7, 9, 0x1234, 0xEFFF]);
});
test('ujemne przesunięcie i słowo w pamięci', () => {
  const c = boot('MOV X, 0x2002\nMOV [0x2000], X\nMOV A, [X-1]\nMOV Y, [0x2000]\nHLT'); c.run(99);
  assert.deepEqual([c.r[0], c.x[1]], [0x20, 0x2002]);
});
test('dzielenie przez zero zatrzymuje program', () => {
  const c = boot('MOV A, 1\nDIV A, 0'); c.run(9); assert.match(c.error, /zero/);
});
test('błędy wskazują wiersz', () => {
  const e = assemble('NOP\nMOV A, 300\nBLA\nJMP nigdzie\nMOV 5, A\nx1: NOP\nx1: NOP').errors;
  assert.deepEqual(e.map(x => x.line), [1, 2, 3, 4, 6]);
});
test('przecinek i średnik w tekście', () => {
  const p = assemble(`DB "a,b;c", ';', ','`);
  assert.equal(String.fromCharCode(...p.bytes), 'a,b;c;,');
});

test('Witaj wypisuje tekst', () => { const c = prog('witaj'); assert.equal(c.run(9999), 'halt'); assert.match(c.out, /^Witaj w Osemce!\n/); });
test('sito znajduje wszystkie liczby pierwsze do 255', () => {
  const c = prog('pierwsze'); assert.equal(c.run(1e6), 'halt');
  const want = []; for (let n = 2; n < 256; n++) if (!want.some(p => n % p === 0)) want.push(n);
  assert.deepEqual(c.out.trim().split(' ').map(Number), want);
});
test('Plazma rysuje cały ekran w jednej klatce', () => {
  const c = prog('plazma'); assert.equal(c.run(5e4), 'wait');
  screen(c).forEach((v, i) => assert.equal(v, ((i >> 5) ^ (i & 31)) >> 2));
});
test('Gra w życie zgadza się z niezależną implementacją', () => {
  const c = prog('zycie'); c.run(1e5);
  for (let g = 0; g < 20; g++) {
    const old = [...screen(c)].map(v => v ? 1 : 0);
    for (let k = 0; k < 5; k++) assert.equal(c.run(1e5), 'wait');
    const want = old.map((v, i) => { const n = [-33, -32, -31, -1, 1, 31, 32, 33].reduce((s, d) => s + (old[i + d] ?? 0), 0); return +(n === 3 || (n === 2 && v)); });
    assert.deepEqual([...screen(c)].map(v => v ? 1 : 0), want);
  }
});
test('Wąż: bot zjada jabłka, a wąż rośnie o 2 za każde', () => {
  const c = prog('waz'); const at = n => c.mem[c.sym.get(n)];
  let eaten = 0, last = -1;
  for (let f = 0; f < 12000 && !c.out && eaten < 20; f++) {
    assert.equal(c.run(1e5), 'wait');
    const s = screen(c), apples = s.reduce((a, v, i) => v === 8 ? [...a, i] : a, []);
    assert.equal(apples.length, 1);
    if (last !== -1 && last !== apples[0]) eaten++;
    last = apples[0];
    const x = at('GX'), y = at('GY'), ax = last & 31, ay = last >> 5, dir = at('KIER');
    const cell = (i, j) => s[((j & 31) << 5) | (i & 31)] !== 5;
    const free = { 1: cell(x, y - 1), 2: cell(x + 1, y), 3: cell(x, y + 1), 4: cell(x - 1, y) };
    const wish = [...(x !== ax ? [x < ax ? 2 : 4] : []), ...(y !== ay ? [y < ay ? 3 : 1] : []), 1, 2, 3, 4];
    c.mem[KEY] = wish.find(k => free[k] && Math.abs(k - dir) !== 2) ?? dir;
  }
  assert.ok(eaten >= 10, `zjedzone: ${eaten}`);
  assert.equal(((at('GLOWA') - at('OGON')) & 255) + at('ROSNIJ') , 3 + eaten * 2);
});
test('Wąż: zawrócenie jest ignorowane', () => {
  const c = prog('waz'); c.mem[KEY] = 4;
  for (let i = 0; i < 100; i++) { c.run(1e5); if (i > 0) c.mem[KEY] = 4; }
  assert.equal(c.out, ''); assert.equal(c.mem[c.sym.get('KIER')], 2);
});
test('Piasek nie gubi ziaren', () => {
  const c = prog('piasek');
  for (let i = 1; i <= 200; i++) { assert.equal(c.run(1e5), 'wait'); assert.equal(screen(c).filter(Boolean).length, i); }
});
