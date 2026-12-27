import { CPU, FORMS, KEY, VIDEO, hex } from './cpu.js';
import { assemble } from './asm.js';
import { PROGRAMS } from './programs.js';

const $ = id => document.getElementById(id);
const PALETTE = ['#0b0f14', '#1d2b6b', '#2a5bd7', '#31a8e0', '#3fd0b8', '#4fd15a', '#f2d43a', '#f59a2c', '#ea4335', '#e0499b', '#9a55e0', '#7be04f', '#c9cdd2', '#8a929b', '#c98f5a', '#ffffff'];
const RGB = PALETTE.map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
const save = (k, v) => { try { v === null ? localStorage.removeItem('osemka.' + k) : localStorage.setItem('osemka.' + k, v); } catch { /* tryb prywatny */ } };
const load = k => { try { return localStorage.getItem('osemka.' + k); } catch { return null; } };

const cpu = new CPU(), src = $('src'), ctx = $('screen').getContext('2d'), img = ctx.createImageData(32, 32);
let build = null, running = false, dirty = true, breaks = new Set(), current = 'witaj', prevRegs = [];

/* ---------- edytor ---------- */
const WORDS = new Set([...FORMS.map(f => f.m), 'DB', 'DS', 'ORG']);
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const RX = /(;.*$)|("[^"]*"?|'[^']*'?)|([\p{L}_][\p{L}\d_]*\s*[:=])|(0x[\da-f]+|%[01]+|\b\d+)|([\p{L}_][\p{L}\d_]*)/giu;
const paint = line => {
  let out = '', at = 0;
  for (const m of line.matchAll(RX)) {
    out += esc(line.slice(at, m.index)); at = m.index + m[0].length;
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'l' : m[4] ? 'n' : WORDS.has(m[0].toUpperCase()) ? 'k' : /^[ABCDXY]$/i.test(m[0]) ? 'r' : '';
    out += cls ? `<span class="${cls}">${esc(m[0])}</span>` : esc(m[0]);
  }
  return out + esc(line.slice(at));
};
function highlight() {
  const pc = build && !dirty && !running ? build.lines.get(cpu.pc) : -1;
  const bad = new Map((build?.errors ?? []).map(e => [e.line, e.msg]));
  const lines = src.value.split('\n');
  $('hl').innerHTML = lines.map((l, i) => `<span class="ln${i === pc ? ' pc' : ''}${bad.has(i) ? ' err' : ''}">${paint(l) || ' '}</span>`).join('') + '<span class="ln"> </span>';
  $('gutter').innerHTML = lines.map((_, i) => `<div class="${breaks.has(i) ? 'bp' : ''}${i === pc ? ' pc' : ''}" data-i="${i}">${i + 1}</div>`).join('') + '<div style="height:60px"></div>';
  sync(); return pc;
}
const sync = () => { $('hl').scrollTop = $('gutter').scrollTop = src.scrollTop; $('hl').scrollLeft = src.scrollLeft; };
src.addEventListener('scroll', sync);
src.addEventListener('input', () => { dirty = true; running = false; save('src.' + current, src.value); build = assemble(src.value); report(); highlight(); buttons(); });
src.addEventListener('keydown', e => {
  if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); const col = src.selectionStart - src.value.lastIndexOf('\n', src.selectionStart - 1) - 1; document.execCommand('insertText', false, ' '.repeat(8 - col % 8)); }
  if (e.key === 'Escape') $('run').focus(); // wyjście z edytora bez myszy
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); toggle(); }
});
$('gutter').addEventListener('click', e => { const i = e.target.dataset.i; if (i === undefined) return; breaks.has(+i) ? breaks.delete(+i) : breaks.add(+i); highlight(); });
const breakAddrs = () => new Set([...build.lines].filter(([, l]) => breaks.has(l)).map(([a]) => a));

function report(text) {
  const e = build?.errors[0];
  $('msg').className = e || cpu.error && !dirty ? 'bad' : '';
  $('msg').textContent = e ? `Wiersz ${e.line + 1}: ${e.msg}${build.errors.length > 1 ? ` (i ${build.errors.length - 1} więcej)` : ''}` : text ?? `Program zajmuje ${build.size} B`;
}

/* ---------- maszyna ---------- */
function reset() {
  build = assemble(src.value); running = false;
  if (build.errors.length) { dirty = true; report(); highlight(); buttons(); return false; }
  cpu.load(build.bytes); dirty = false; prevRegs = []; report('Gotowy do uruchomienia'); refresh(true); return true;
}
function toggle() {
  if (running) { running = false; return stopped('Wstrzymany'); }
  if ((dirty || cpu.halted) && !reset()) return;
  running = true; acc = 0; report('Program działa'); highlight(); buttons();
  if (matchMedia('(min-width:761px)').matches) $('screen').focus({ preventScroll: true });
}
function stopped(text) {
  running = false; refresh(true);
  report(cpu.error ?? text);
}
function buttons() { $('run').textContent = running ? 'Wstrzymaj' : 'Uruchom'; }
$('run').onclick = toggle;
$('reset').onclick = reset;
$('step').onclick = () => {
  if (running) return toggle();
  if (dirty && !reset()) return;
  cpu.waiting = false; cpu.step(); stopped(cpu.halted ? 'Program zakończony' : `Wykonano rozkazów: ${cpu.count}`);
};

let last = 0, acc = 0, credit = 0;
function frame(t) {
  requestAnimationFrame(frame);
  acc = Math.min(acc + t - last, 100); last = t;
  if (!running) return;
  const speed = +$('speed').value, stops = breaks.size ? breakAddrs() : null;
  while (acc >= 1000 / 60 && running) {
    acc -= 1000 / 60; credit += speed;
    const n = Math.floor(credit); credit -= n;
    if (!n) continue;
    const why = cpu.run(n, stops);
    if (why === 'halt') stopped('Program zakończony');
    else if (why === 'break') stopped(`Pułapka w wierszu ${build.lines.get(cpu.pc) + 1}`);
  }
  if (running) refresh(false);
}

let slow = 0;
function refresh(full) {
  for (let i = 0; i < 1024; i++) { const c = RGB[cpu.mem[VIDEO + i] & 15]; img.data.set([c[0], c[1], c[2], 255], i * 4); }
  ctx.putImageData(img, 0, 0);
  if ($('out').textContent !== cpu.out) { $('out').textContent = cpu.out; $('out').scrollTop = 1e6; }
  if (!full && slow++ % 6) return;
  const f = b => (b ? '1' : '0');
  const regs = [...['A', 'B', 'C', 'D'].map((n, i) => [n, hex(cpu.r[i]), cpu.r[i]]), ['X', hex(cpu.x[0], 4), cpu.x[0], 1], ['Y', hex(cpu.x[1], 4), cpu.x[1], 1],
    ['PC', hex(cpu.pc, 4), '', 1], ['SP', hex(cpu.sp, 4), '', 1], ['Z', f(cpu.z), 'zero'], ['C', f(cpu.c), 'przen'], ['N', f(cpu.n), 'minus']];
  $('regs').innerHTML = regs.map(([n, v, d, w], i) => `<div class="${w ? 'wide' : ''}${full && prevRegs[i] !== undefined && prevRegs[i] !== v ? ' ch' : ''}"><dt>${n}</dt><dd>${v} <small>${d}</small></dd></div>`).join('');
  prevRegs = regs.map(r => r[1]);
  memory();
  if (full) {
    const pc = highlight(); buttons();
    if (pc > 0) { const y = pc * 21; if (y < src.scrollTop || y > src.scrollTop + src.clientHeight - 60) src.scrollTop = y - src.clientHeight / 2; }
  }
}
function memory() {
  const start = (parseInt($('addr').value, 16) || 0) & 0xFFF8; let out = '';
  for (let r = 0; r < 16; r++) {
    const a = (start + r * 8) & 0xFFFF; out += `<i>${hex(a, 4)}</i> `;
    for (let i = 0; i < 8; i++) { const v = hex(cpu.mem[a + i]); out += a + i === cpu.pc ? ` <b>${v}</b>` : ' ' + v; }
    out += '\n';
  }
  $('mem').innerHTML = out;
}
$('addr').addEventListener('input', memory);
document.querySelector('.quick').addEventListener('click', e => { if (e.target.dataset.a) { $('addr').value = e.target.dataset.a; memory(); } });

/* ---------- klawiatura ---------- */
const ARROWS = { ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, ArrowLeft: 4 };
addEventListener('keydown', e => {
  if (!running || /TEXTAREA|SELECT|INPUT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = ARROWS[e.key] ?? (e.key.length === 1 && e.key.charCodeAt(0) < 127 && document.activeElement === $('screen') ? e.key.charCodeAt(0) : 0);
  if (k) { e.preventDefault(); cpu.mem[KEY] = k; }
});
document.querySelector('.pad').addEventListener('pointerdown', e => { if (e.target.dataset.k) cpu.mem[KEY] = +e.target.dataset.k; });

/* ---------- programy i linki ---------- */
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
function choose(id, text) {
  current = id; $('prog').value = id; breaks.clear(); save('last', id);
  src.value = text ?? load('src.' + id) ?? PROGRAMS.find(p => p.id === id)?.src ?? '';
  src.scrollTop = 0; $('restore').disabled = id === 'moj'; reset();
}
$('prog').innerHTML = PROGRAMS.map(p => `<option value="${p.id}">${p.title}</option>`).join('') + '<option value="moj">Mój program</option>';
$('prog').onchange = e => choose(e.target.value);
$('restore').onclick = () => { save('src.' + current, null); choose(current); };
$('share').onclick = async () => {
  const url = `${location.origin}${location.pathname}#p=${b64(src.value)}`;
  try { await navigator.clipboard.writeText(url); $('share').textContent = 'Skopiowano'; } catch { prompt('Skopiuj link do programu:', url); }
  setTimeout(() => ($('share').textContent = 'Kopiuj link'), 1800);
};
$('helpBtn').onclick = () => $('help').showModal();
$('colors').innerHTML = PALETTE.map((c, i) => `<span style="background:${c};color:${[3, 4, 5, 6, 7, 11, 12, 13, 14, 15].includes(i) ? '#000' : '#fff'}">${i}</span>`).join('');

let shared = null;
if (location.hash.startsWith('#p=')) { try { shared = unb64(location.hash.slice(3)); } catch { /* uszkodzony link */ } history.replaceState(null, '', location.pathname); }
const lastId = load('last');
shared !== null ? choose('moj', shared) : choose([...$('prog').options].some(o => o.value === lastId) ? lastId : 'waz');
requestAnimationFrame(frame);
