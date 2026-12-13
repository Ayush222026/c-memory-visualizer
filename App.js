const EXAMPLES = {
  "1. Pointer basics": "int x = 5;\nint *p = &x;\n*p = 10;\nx = x + 1;\nprintf(\"%d\\n\", x);",
  "2. Array + pointer arithmetic": "int a[3] = {10, 20, 30};\nint *p = a;\nprintf(\"%d\\n\", *p);\np = p + 1;\n*p = 99;\nprintf(\"%d\\n\", a[1]);",
  "3. Swap using pointers": "int a = 1;\nint b = 2;\nint *p = &a;\nint *q = &b;\nint t = *p;\n*p = *q;\n*q = t;\nprintf(\"%d %d\\n\", a, b);",
  "4. BUG: wild pointer": "int *q;\n*q = 5;",
  "5. BUG: out of bounds": "int a[3] = {1, 2, 3};\nprintf(\"%d\\n\", a[2]);\na[5] = 9;"
};

let lines = [], pc = 0, mem = [], arrays = Object.create(null), nextAddr = 0x1000, out = '', history = [], timer = null;

function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function hex(n){ return '0x' + n.toString(16); }
function fail(msg, tip){ const e = new Error(msg); e.tip = tip || ''; throw e; }

function snapshot(){ return JSON.stringify({pc:pc, mem:mem, arrays:arrays, nextAddr:nextAddr, out:out}); }
function restore(s){
  const o = JSON.parse(s);
  pc = o.pc; mem = o.mem; arrays = Object.assign(Object.create(null), o.arrays); nextAddr = o.nextAddr; out = o.out;
}

function pick(){
  document.getElementById('src').value = EXAMPLES[document.getElementById('ex').value];
  load();
}

function load(){
  stop();
  lines = document.getElementById('src').value.split('\n')
    .map(l => l.replace(/\/\/.*$/,'').trim().replace(/;$/,''))
    .filter(l => l.length);
  pc = 0; mem = []; arrays = Object.create(null); nextAddr = 0x1000; out = ''; history = [];
  render('Start karne ke liye "Next" dabao.');
}

function find(n){
  const v = mem.find(m => m.name === n);
  if(!v) fail('Variable "' + n + '" pehle declare nahi hua.');
  return v;
}
function cellAt(a){
  const v = mem.find(m => m.addr === a);
  if(!v) fail(hex(a) + ' address par koi variable nahi hai. Ye galat memory access hai!',
    '💡 Kyun? Aise address par padhna ya likhna "undefined behaviour" hai. Asli C me program crash ho sakta hai ya chupchap galat data de sakta hai.');
  return v;
}
function val(c){
  if(c.value === null) fail(c.name + ' me abhi koi value nahi hai (garbage value)!',
    '💡 Kyun? C variable ko apne aap 0 nahi karta. Declare karte hi usme purana random data hota hai, isliye hamesha value do.');
  return c.value;
}
function elem(n, i){
  const a = arrays[n];
  if(!a) fail('"' + n + '" array nahi hai.');
  if(i < 0 || i >= a.len) fail(n + '[' + i + '] array ke bahar hai (out of bounds)!',
    '💡 Kyun? C array ki limit check nahi karta. Bahar likhne se doosre variables kharab ho sakte hain. Buffer overflow attacks isi bug se hote hain.');
  return mem.find(c => c.name === n + '[' + i + ']');
}
function ptrBase(n){
  if(arrays[n]) return arrays[n].start;
  const p = find(n);
  if(p.type !== 'int*') fail(n + ' pointer ya array nahi hai, uspar * nahi laga sakte.');
  if(p.value === null) fail(n + ' me abhi koi address nahi hai (wild pointer). Asli C me crash ho jata!',
    '💡 Kyun? Bina value wale pointer me random address hota hai. Us par likhna kisi aur ki memory kharab kar sakta hai. Pointer ko hamesha valid address ya NULL do.');
  return p.value;
}
function ptrAdd(n, op, k){ return ptrBase(n) + (op === '+' ? 1 : -1) * k * 4; }
function deref(n){ return cellAt(ptrBase(n)); }

function lval(s){
  s = s.trim(); let m;
  if(m = s.match(/^\*\s*\(\s*(\w+)\s*([+-])\s*(.+)\)$/)) return cellAt(ptrAdd(m[1], m[2], ev(m[3])));
  if(m = s.match(/^\*\s*(\w+)$/)) return deref(m[1]);
  if(m = s.match(/^(\w+)\s*\[(.+)\]$/)) return elem(m[1], ev(m[2]));
  return find(s);
}

function ev(e){
  e = e.trim(); let m;
  if(m = e.match(/^&\s*(\w+)\s*\[(.+)\]$/)) return elem(m[1], ev(m[2])).addr;
  if(m = e.match(/^&\s*(\w+)$/)) return find(m[1]).addr;
  if(arrays[e]) return arrays[e].start;
  if(m = e.match(/^(\w+)\s*([+-])\s*(.+)$/)){
    const isPtr = arrays[m[1]] || mem.some(c => c.name === m[1] && c.type === 'int*');
    if(isPtr) return ptrAdd(m[1], m[2], ev(m[3]));
  }
  e = e.replace(/(\w+)\s*\[([^\]]+)\]/g, (_, n, i) => '(' + val(elem(n, ev(i))) + ')');
  e = e.replace(/\*\s*\(\s*(\w+)\s*([+-])\s*([^)]+)\)/g, (_, n, op, k) => '(' + val(cellAt(ptrAdd(n, op, ev(k)))) + ')');
  e = e.replace(/(^|[+\-*(]\s*)\*\s*([A-Za-z_]\w*)/g, (_, pre, n) => pre + '(' + val(deref(n)) + ')');
  e = e.replace(/[A-Za-z_]\w*/g, n => '(' + val(find(n)) + ')');
  if(!/^[\d\s+\-*()]+$/.test(e)) fail('Ye expression abhi support nahi hai: ' + e);
  return Function('"use strict";return (' + e + ')')();
}

function step(){
  if(pc >= lines.length){ stop(); render('Program khatam ho gaya. 🎉'); return false; }
  const snap = snapshot(); const l = lines[pc]; let say = '', tip = '', m;
  try {
    if(m = l.match(/^int\s*\*\s*(\w+)(?:\s*=\s*(.+))?$/)){
      const v = m[2] ? ev(m[2]) : null;
      mem.push({name:m[1], type:'int*', addr:nextAddr, value:v}); nextAddr += 8;
      say = 'Memory me pointer "' + m[1] + '" bana (8 byte). ' +
        (v !== null ? 'Isme address ' + hex(v) + ' store hua, yaani ye us jagah ko "point" karta hai.' : 'Abhi isme koi address nahi hai.');
      tip = '💡 Pointer ek aisa variable hai jisme value nahi, kisi aur cheez ka address hota hai.';
    } else if(m = l.match(/^int\s+(\w+)\s*\[\s*(\d+)\s*\](?:\s*=\s*\{(.*)\})?$/)){
      const name = m[1], len = +m[2];
      if(len < 1 || len > 8) fail('Array ka size 1 se 8 ke beech rakho.');
      let init = null;
      if(m[3] !== undefined){
        init = m[3].split(',').map(s => s.trim()).filter(s => s.length).map(ev);
        if(init.length > len) fail('Initial values array ke size se zyada hain!');
      }
      arrays[name] = {start:nextAddr, len:len};
      for(let i = 0; i < len; i++){
        mem.push({name:name + '[' + i + ']', group:name, type:'int', addr:nextAddr, value: init ? (i < init.length ? init[i] : 0) : null});
        nextAddr += 4;
      }
      say = 'Array "' + name + '" bana: ' + len + ' int ek ke baad ek, saath-saath memory me (har ek 4 byte). Addresses 4-4 ke gap se badh rahe hain.';
      tip = '💡 Kyun? Array ka naam asal me pehle element ka address hota hai. Elements saath-saath hote hain, isliye pointer + 1 se agle element tak pahunch sakte hain.';
    } else if(m = l.match(/^int\s+(\w+)(?:\s*=\s*(.+))?$/)){
      const v = m[2] ? ev(m[2]) : null;
      mem.push({name:m[1], type:'int', addr:nextAddr, value:v}); nextAddr += 4;
      say = 'Memory me int variable "' + m[1] + '" bana (4 byte). ' +
        (v !== null ? 'Value ' + v + ' rakhi gayi.' : 'Abhi isme garbage value hai, kuch bhi ho sakta hai.');
    } else if(m = l.match(/^printf\s*\(\s*"(.*?)"\s*(?:,\s*(.+))?\)$/)){
      const args = m[2] ? m[2].split(',').map(s => s.trim()) : [];
      let k = 0;
      const text = m[1].replace(/%[dp]/g, f => {
        if(k >= args.length) fail('printf me values kam hain!');
        const v = ev(args[k++]);
        return f === '%p' ? hex(v) : v;
      }).replace(/\\n/g, '\n');
      out += text;
      say = 'printf ne screen par likha. Neeche Output box dekho.';
    } else if(m = l.match(/^(\w+)\s*(\+\+|--)$/)){
      const v = find(m[1]);
      if(v.type === 'int*'){
        v.value = ptrAdd(m[1], m[2] === '++' ? '+' : '-', 1);
        say = 'Pointer "' + v.name + '" 4 byte ' + (m[2] === '++' ? 'aage' : 'peeche') + ' gaya. Ab address ' + hex(v.value) + ' hai.';
        tip = '💡 Kyun 4 byte? Pointer apne type ke size ke hisaab se chalta hai. int 4 byte ka hai, to ++ se 4 byte aage jata hai.';
      } else {
        v.value = val(v) + (m[2] === '++' ? 1 : -1);
        say = '"' + v.name + '" ki nayi value ' + v.value + ' ho gayi.';
      }
    } else if(m = l.match(/^([^=]+?)\s*=\s*(.+)$/)){
      const target = lval(m[1]);
      const v = ev(m[2]);
      target.value = v;
      if(target.type === 'int*'){
        say = '"' + target.name + '" ab address ' + hex(v) + ' ko point karta hai.';
        if(/^\w+\s*[+-]/.test(m[2].trim())) tip = '💡 Kyun? p + 1 ka matlab 1 byte nahi, 1 int aage, yaani 4 byte aage. Compiler type ka size khud multiply karta hai.';
      } else {
        say = '"' + target.name + '" ki nayi value ' + v + ' ho gayi.';
        if(/^\*/.test(m[1].trim())) tip = '💡 Pointer ke through asli variable badal gaya! Isi wajah se function me pointer bhej kar asli variable badalte hain.';
      }
    } else {
      fail('Ye line abhi support nahi hai: ' + l);
    }
    pc++;
    history.push(snap);
    render(say, false, tip);
    return true;
  } catch(err){
    restore(snap);
    stop();
    render('❌ ' + err.message, true, err.tip || '');
    return false;
  }
}

function back(){
  stop();
  if(!history.length){ render('Aur peeche nahi ja sakte, ye shuruat hai.'); return; }
  restore(history.pop());
  render('Ek step peeche aaye.');
}
function runAll(){ stop(); while(pc < lines.length && step()); }
function toggle(){
  if(timer){ stop(); return; }
  if(pc >= lines.length) load();
  document.getElementById('play').textContent = '⏸ Pause';
  timer = setInterval(() => { step(); }, 1000);
}
function stop(){
  if(timer){ clearInterval(timer); timer = null; }
  document.getElementById('play').textContent = '▶ Auto Play';
}
function share(){
  const url = location.origin + location.pathname + '#c=' + encodeURIComponent(document.getElementById('src').value);
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(url).then(() => alert('Link copy ho gaya! Kisi ko bhi bhej do.'), () => prompt('Ye link copy karo:', url));
  } else { prompt('Ye link copy karo:', url); }
}

function pointedBy(addr){ return mem.filter(c => c.type === 'int*' && c.value === addr).map(c => c.name); }
function cellHTML(c){
  const shown = c.value === null ? '?' : (c.type === 'int*' ? hex(c.value) : c.value);
  const by = pointedBy(c.addr);
  return '<div class="cell' + (by.length ? ' hit' : '') + '">' +
    '<div class="addr">' + esc(c.name) + '</div><div class="val">' + shown + '</div>' +
    '<div class="addr">' + hex(c.addr) + '</div>' +
    (by.length ? '<div class="ptr">◀ ' + esc(by.join(', ')) + '</div>' : '') + '</div>';
}

function render(msg, isErr, tip){
  document.getElementById('code').innerHTML = lines.map((l, i) =>
    '<div class="' + (i === pc ? 'on' : i < pc ? 'done' : '') + '">' + esc(l) + ';</div>').join('');
  const box = document.getElementById('msg');
  box.textContent = msg; box.className = isErr ? 'err' : '';
  const t = document.getElementById('tip');
  t.textContent = tip || ''; t.style.display = tip ? 'block' : 'none';

  const done = {}; let html = '';
  mem.forEach(c => {
    if(c.group){
      if(done[c.group]) return;
      done[c.group] = 1;
      html += '<div class="card"><b>int ' + esc(c.group) + '[' + arrays[c.group].len + ']</b><div class="row">' +
        mem.filter(x => x.group === c.group).map(cellHTML).join('') + '</div></div>';
    } else {
      let extra = '';
      if(c.type === 'int*' && c.value !== null){
        const tg = mem.find(x => x.addr === c.value);
        extra = '<div class="ptr">→ points to ' + (tg ? esc(tg.name) : 'kuch nahi (galat address)') + '</div>';
      }
      html += '<div class="card"><b>' + esc(c.type) + ' ' + esc(c.name) + '</b><div class="row">' + cellHTML(c) + '</div>' + extra + '</div>';
    }
  });
  document.getElementById('mem').innerHTML = html || '<div class="addr">Abhi memory khali hai.</div>';

  const sorted = mem.slice().sort((a, b) => a.addr - b.addr);
  document.getElementById('ram').innerHTML = sorted.length
    ? '<table><tr><th>Address</th><th>Naam</th><th>Value</th><th></th></tr>' + sorted.map(c => {
        const shown = c.value === null ? '?' : (c.type === 'int*' ? hex(c.value) : c.value);
        const by = pointedBy(c.addr);
        return '<tr><td>' + hex(c.addr) + '</td><td>' + esc(c.name) + '</td><td>' + shown + '</td><td class="ptr">' +
          (by.length ? '◀ ' + esc(by.join(', ')) : '') + '</td></tr>';
      }).join('') + '</table>'
    : '<div class="addr">Abhi memory khali hai.</div>';

  document.getElementById('out').textContent = out || '(abhi kuch print nahi hua)';
}

(function init(){
  const sel = document.getElementById('ex');
  Object.keys(EXAMPLES).forEach(k => { const o = document.createElement('option'); o.textContent = k; sel.appendChild(o); });
  const h = location.hash;
  if(h.indexOf('#c=') === 0){
    try { document.getElementById('src').value = decodeURIComponent(h.slice(3)); } catch(e) {}
  }
  if(!document.getElementById('src').value) document.getElementById('src').value = EXAMPLES[Object.keys(EXAMPLES)[0]];
  load();
})();
