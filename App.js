const EXAMPLES = {
  "1. Pointer basics": String.raw`int main() {
  int x = 5;
  int *p = &x;
  *p = 10;
  printf("%d\n", x);
  return 0;
}`,
  "2. Loop: sum 1 se 5": String.raw`int main() {
  int sum = 0;
  for (int i = 1; i <= 5; i++) {
    sum = sum + i;
  }
  printf("Sum = %d\n", sum);
  return 0;
}`,
  "3. Recursion: factorial": String.raw`int fact(int n) {
  if (n <= 1) return 1;
  return n * fact(n - 1);
}
int main() {
  int r = fact(4);
  printf("%d\n", r);
  return 0;
}`,
  "4. Swap with pointers": String.raw`void swap(int *a, int *b) {
  int t = *a;
  *a = *b;
  *b = t;
}
int main() {
  int x = 1, y = 2;
  swap(&x, &y);
  printf("%d %d\n", x, y);
  return 0;
}`,
  "5. Array: maximum": String.raw`int main() {
  int a[4] = {3, 9, 2, 7};
  int max = a[0];
  for (int i = 1; i < 4; i++) {
    if (a[i] > max) max = a[i];
  }
  printf("Max = %d\n", max);
  return 0;
}`,
  "6. String aur pointer": String.raw`int main() {
  char s[] = "Hi";
  char *p = s;
  printf("%s %c\n", s, *p);
  p++;
  printf("%c\n", *p);
  return 0;
}`,
  "7. BUG: wild pointer": String.raw`int main() {
  int a[3] = {1, 2, 3};
  int *q;
  printf("%d\n", a[2]);
  *q = 5;
  return 0;
}`
};

const $ = id => document.getElementById(id);
function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

let tr = [], idx = -1, errInfo = null, timer = null, lines = [];

function pick(){ $('src').value = EXAMPLES[$('ex').value]; load(); }

function load(){
  stop();
  const src = $('src').value;
  lines = src.split('\n');
  const r = runC(src);
  tr = r.steps; errInfo = r.error || null; idx = -1;
  render();
}
function next(){ if(errInfo) return; if(idx < tr.length - 1){ idx++; render(); } else stop(); }
function back(){ stop(); if(idx >= 0){ idx--; render(); } }
function runAll(){ stop(); idx = tr.length - 1; render(); }
function toggle(){
  if(timer){ stop(); return; }
  if(idx >= tr.length - 1) idx = -1;
  $('play').textContent = '⏸ Pause';
  timer = setInterval(next, 900);
}
function stop(){ if(timer){ clearInterval(timer); timer = null; } $('play').textContent = '▶ Auto Play'; }
function share(){
  const url = location.origin + location.pathname + '#c=' + encodeURIComponent($('src').value);
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(url).then(() => alert('Link copy ho gaya! Kisi ko bhi bhej do.'), () => prompt('Ye link copy karo:', url));
  } else prompt('Ye link copy karo:', url);
}

function cellHTML(c, s){
  const by = s.cells.filter(x => x.ty.endsWith('*') && x.v === c.a).map(x => x.n);
  return '<div class="cell' + (by.length ? ' hit' : '') + '"><div class="addr">' + esc(c.n) + '</div><div class="val">' + esc(fmt(c.v, c.ty)) +
    '</div><div class="addr">' + hx(c.a) + '</div>' + (by.length ? '<div class="ptr">◀ ' + esc(by.join(', ')) + '</div>' : '') + '</div>';
}
function varHTML(v, cm, s){
  const n = v.len == null ? 1 : v.len, cs = [];
  for(let i = 0; i < n; i++){ const c = cm.get(v.a + i * v.es); if(c) cs.push(c); }
  let extra = '';
  if(v.len == null && v.ty.endsWith('*') && cs[0] && cs[0].v !== null){
    const t = cm.get(cs[0].v);
    extra = '<div class="ptr">→ points to ' + (t ? esc(t.n) : '(koi variable nahi)') + '</div>';
  }
  return '<div class="var"><div class="addr">' + esc(v.ty) + ' ' + esc(v.nm) + (v.len != null ? '[' + v.len + ']' : '') + '</div><div class="row">' +
    cs.map(c => cellHTML(c, s)).join('') + '</div>' + extra + '</div>';
}
function framesHTML(s){
  if(!s || !s.fr.length) return '<div class="addr">Abhi koi stack frame nahi.</div>';
  const cm = new Map(s.cells.map(c => [c.a, c]));
  return s.fr.slice().reverse().map((f, k) => '<div class="card"><b>' + esc(f.fn) + '()</b>' + (k === 0 ? ' <span class="addr">(abhi yahan)</span>' : '') +
    f.vars.map(v => varHTML(v, cm, s)).join('') + '</div>').join('');
}
function ramHTML(s){
  if(!s) return '<div class="addr">Abhi memory khali hai.</div>';
  const st = s.cells.filter(c => c.a < 0x4000), sc = s.cells.length - st.length;
  if(!st.length && !sc) return '<div class="addr">Abhi memory khali hai.</div>';
  return '<table><tr><th>Address</th><th>Naam</th><th>Value</th></tr>' +
    st.map(c => '<tr><td>' + hx(c.a) + '</td><td>' + esc(c.n) + '</td><td>' + esc(fmt(c.v, c.ty)) + '</td></tr>').join('') +
    (sc ? '<tr><td>0x4000+</td><td colspan="2">static strings (' + sc + ' bytes)</td></tr>' : '') + '</table>';
}

function render(){
  const s = idx >= 0 ? tr[idx] : null;
  const bad = errInfo || (s && s.err);
  const hl = errInfo ? errInfo.line : (s ? s.line : 0);
  $('code').innerHTML = lines.map((t, i) => '<div class="ln' + (i + 1 === hl ? (bad ? ' bad' : ' on') : '') + '"><span>' + (i + 1) + '</span>' + (esc(t) || ' ') + '</div>').join('');
  $('cnt').textContent = errInfo ? '' : 'Step ' + (idx + 1) + ' / ' + tr.length;
  const box = $('msg'), tip = $('tip');
  let m = 'Start karne ke liye "Next" dabao.', tp = '';
  if(errInfo){ m = '❌ Code me galti (line ' + errInfo.line + '): ' + errInfo.msg; }
  else if(s){ m = s.msg; tp = s.tip; }
  box.textContent = m; box.className = bad ? 'err' : '';
  tip.textContent = tp; tip.style.display = tp ? 'block' : 'none';
  $('stack').innerHTML = framesHTML(s);
  $('ram').innerHTML = ramHTML(s);
  $('out').textContent = (s && s.out) || '(abhi kuch print nahi hua)';
}

(function init(){
  const sel = $('ex');
  Object.keys(EXAMPLES).forEach(k => { const o = document.createElement('option'); o.textContent = k; sel.appendChild(o); });
  if(location.hash.indexOf('#c=') === 0){ try { $('src').value = decodeURIComponent(location.hash.slice(3)); } catch(e) {} }
  if(!$('src').value) $('src').value = EXAMPLES[Object.keys(EXAMPLES)[0]];
  load();
})();
