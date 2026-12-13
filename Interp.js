/* C Memory Visualizer - mini C interpreter (Phase 1)
   lexer -> parser (AST) -> evaluator. Har step ka snapshot "trace" me jata hai. */
const KW = new Set(['int','char','float','double','void','if','else','while','for','do','return','break','continue','sizeof']);
const TYPES = ['int','char','float','double','void'];
const I = {b:'int',p:0}, F = {b:'float',p:0};

function perr(m, line){ const e = new Error(m); e.line = line; throw e; }
function hx(n){ return '0x' + (n >>> 0).toString(16); }
function ts(t){ return t.b + '*'.repeat(t.p); }
function size(t){ return t.p ? 8 : (t.b === 'char' ? 1 : 4); }
function fmt(v, ty){
  if(v === null) return '?';
  if(ty.endsWith('*')) return hx(v);
  if(ty === 'char') return (v >= 32 && v < 127) ? "'" + String.fromCharCode(v) + "'" : String(v);
  if(ty === 'float') return String(+v.toFixed(4));
  return String(v);
}

/* ---------- Lexer ---------- */
function lex(src){
  const T = []; let i = 0, line = 1, m;
  const add = (k, v, s, e, x) => T.push(Object.assign({k, v, line, pos:s, end:e}, x));
  while(i < src.length){
    const c = src[i], r = src.slice(i);
    if(c === '\n'){ line++; i++; }
    else if(/\s/.test(c)) i++;
    else if(c === '#' || r.startsWith('//')){ while(i < src.length && src[i] !== '\n') i++; }
    else if(r.startsWith('/*')){ const e = src.indexOf('*/', i + 2), j = e < 0 ? src.length : e + 2; line += (src.slice(i, j).match(/\n/g) || []).length; i = j; }
    else if(m = /^(\d+\.\d*|\.\d+|\d+)[fF]?/.exec(r)){ add('num', parseFloat(m[1]), i, i + m[0].length, {f:m[1].includes('.')}); i += m[0].length; }
    else if(m = /^[A-Za-z_]\w*/.exec(r)){ add(KW.has(m[0]) ? 'kw' : 'id', m[0], i, i + m[0].length); i += m[0].length; }
    else if(c === '"' || c === "'"){
      const s = i; i++; let v = '';
      while(i < src.length && src[i] !== c && src[i] !== '\n'){
        if(src[i] === '\\'){ i++; v += ({n:'\n', t:'\t', r:'\r', 0:'\0'})[src[i]] ?? src[i]; } else v += src[i];
        i++;
      }
      if(src[i] !== c) perr('String/char band nahi hua (closing quote chahiye)', line);
      i++;
      if(c === '"') add('str', v, s, i); else add('chr', v.charCodeAt(0) || 0, s, i);
    } else {
      const o = ['++','--','+=','-=','*=','/=','%=','==','!=','<=','>=','&&','||'].find(x => r.startsWith(x)) || c;
      if(!/[-+*\/%=<>!&|(){}\[\];,?:]/.test(o[0])) perr('Ye character samajh nahi aaya: ' + c, line);
      add('op', o, i, i + o.length); i += o.length;
    }
  }
  return T;
}

/* ---------- Parser ---------- */
function parse(T, src){
  let p = 0; const funcs = {};
  const pk = () => T[p] || {k:'eof', v:'', line:T.length ? T[T.length - 1].line : 1};
  const isv = v => { const t = pk(); return (t.k === 'op' || t.k === 'kw') && t.v === v; };
  const eat = v => isv(v) ? T[p++] : null;
  const need = v => eat(v) || perr('"' + v + '" chahiye tha, par "' + (pk().v || 'code ka end') + '" mila', pk().line);
  const isTy = i => T[i] && T[i].k === 'kw' && TYPES.includes(T[i].v);
  const txt = a => src.slice(T[a].pos, T[p - 1].end);
  const tn = () => { const t = pk(); if(!isTy(p)) perr('Yahan type (int/char/float/void) chahiye', t.line); p++; return t.v === 'double' ? 'float' : t.v; };
  const typ = () => { const b = tn(); let q = 0; while(eat('*')) q++; return {b, p:q}; };

  function block(){
    const line = need('{').line, body = [];
    while(!isv('}')){ if(pk().k === 'eof') perr('"}" band karna bhul gaye', line); body.push(stmt()); }
    p++; return {k:'block', body, line};
  }
  function stmt(){ const a = p, s = stmt1(); s.txt = s.txt || txt(a); return s; }
  function stmt1(){
    const line = pk().line;
    if(isv('{')) return block();
    if(isTy(p)) return decl();
    if(eat('if')){ need('('); const a = p, c = expr(), ct = txt(a); need(')'); const x = stmt(), y = eat('else') ? stmt() : null; return {k:'if', c, ct, a:x, b:y, line}; }
    if(eat('while')){ need('('); const a = p, c = expr(), ct = txt(a); need(')'); return {k:'while', c, ct, body:stmt(), line}; }
    if(eat('do')){ const body = stmt(); need('while'); need('('); const a = p, c = expr(), ct = txt(a); need(')'); need(';'); return {k:'do', c, ct, body, line}; }
    if(eat('for')){
      need('('); let init = null; const a0 = p;
      if(isTy(p)){ init = decl(); init.txt = txt(a0); }
      else { if(!isv(';')){ const e = expr(); init = {k:'expr', e, line, txt:txt(a0) + ';'}; } need(';'); }
      const a1 = p, c = isv(';') ? null : expr(), ct = c ? txt(a1) : ''; need(';');
      const a2 = p, st = isv(')') ? null : expr(), stt = st ? txt(a2) : ''; need(')');
      return {k:'for', init, c, ct, step:st, st:stt, body:stmt(), line};
    }
    if(eat('return')){ const e = isv(';') ? null : expr(); need(';'); return {k:'ret', e, line}; }
    if(eat('break')){ need(';'); return {k:'brk', line}; }
    if(eat('continue')){ need(';'); return {k:'cont', line}; }
    if(eat(';')) return {k:'empty', line};
    const e = expr(); need(';'); return {k:'expr', e, line};
  }
  function decl(){
    const line = pk().line, b = tn(), items = [];
    do {
      let q = 0; while(eat('*')) q++;
      const nt = pk(); if(nt.k !== 'id') perr('Variable ka naam chahiye', nt.line); p++;
      let len = null; if(eat('[')){ len = isv(']') ? -1 : expr(); need(']'); }
      let init = null; if(eat('=')) init = isv('{') ? initList() : assign();
      items.push({name:nt.v, t:{b, p:q}, len, init});
    } while(eat(','));
    need(';'); return {k:'decl', items, line};
  }
  function initList(){ need('{'); const l = []; while(!isv('}')){ l.push(assign()); if(!eat(',')) break; } need('}'); return {k:'list', items:l}; }

  const expr = () => assign();
  function assign(){
    const l = cond(), t = pk();
    if(t.k === 'op' && ['=','+=','-=','*=','/=','%='].includes(t.v)){ p++; return {k:'asg', op:t.v, l, r:assign(), line:t.line}; }
    return l;
  }
  function cond(){ const c = bin(0); if(eat('?')){ const a = assign(); need(':'); return {k:'tern', c, a, b:cond()}; } return c; }
  const LV = [['||'],['&&'],['==','!='],['<','>','<=','>='],['+','-'],['*','/','%']];
  function bin(lv){
    if(lv >= LV.length) return unary();
    let l = bin(lv + 1);
    for(;;){ const t = pk(); if(t.k === 'op' && LV[lv].includes(t.v)){ p++; l = {k:'bin', op:t.v, l, r:bin(lv + 1), line:t.line}; } else return l; }
  }
  function unary(){
    const t = pk();
    if(t.k === 'op' && ['-','+','!','*','&','++','--'].includes(t.v)){ p++; return {k:'un', op:t.v, e:unary(), line:t.line}; }
    if(isv('sizeof')){
      p++;
      if(isv('(') && isTy(p + 1)){ p++; const ty = typ(); need(')'); return {k:'num', v:size(ty), line:t.line}; }
      return {k:'un', op:'sizeof', e:unary(), line:t.line};
    }
    if(isv('(') && isTy(p + 1)){ p++; const ty = typ(); need(')'); return {k:'cast', t:ty, e:unary(), line:t.line}; }
    return post();
  }
  function post(){
    let e = prim();
    for(;;){
      const t = pk();
      if(eat('[')){ const i = expr(); need(']'); e = {k:'idx', a:e, i, line:t.line}; }
      else if(isv('(')){
        if(e.k !== 'id') perr('Sirf function ka naam call ho sakta hai', t.line);
        p++; const args = []; if(!isv(')')){ do args.push(assign()); while(eat(',')); } need(')');
        e = {k:'call', name:e.name, args, line:t.line};
      }
      else if(isv('++') || isv('--')){ p++; e = {k:'post', op:t.v, e, line:t.line}; }
      else return e;
    }
  }
  function prim(){
    const t = pk(); p++;
    if(t.k === 'num') return {k:'num', v:t.v, f:t.f, line:t.line};
    if(t.k === 'chr') return {k:'chr', v:t.v, line:t.line};
    if(t.k === 'str') return {k:'str', v:t.v, line:t.line};
    if(t.k === 'id') return {k:'id', name:t.v, line:t.line};
    if(t.k === 'op' && t.v === '('){ const e = expr(); need(')'); return e; }
    perr('Yahan "' + (t.v || 'code ka end') + '" samajh nahi aaya', t.line);
  }

  while(pk().k !== 'eof'){
    const line = pk().line, ret = typ(), nt = pk();
    if(nt.k !== 'id') perr('Function ka naam chahiye', nt.line);
    p++;
    if(!isv('(')) perr('Global variables abhi support nahi hain. Variables ko main() ke andar likho.', nt.line);
    p++; const params = [];
    if(isv('void') && T[p + 1] && T[p + 1].v === ')') p++;
    else if(!isv(')')) do {
      const t = typ(), pn = pk(); if(pn.k !== 'id') perr('Parameter ka naam chahiye', pn.line);
      p++; if(eat('[')){ need(']'); t.p++; }
      params.push({name:pn.v, t});
    } while(eat(','));
    need(')');
    funcs[nt.v] = {name:nt.v, ret, params, body:block(), line};
  }
  return funcs;
}

/* ---------- Interpreter ---------- */
const TIPS = {
  W: '💡 Kyun? Galat ya khali pointer par padhna/likhna "undefined behaviour" hai. Asli C me crash (segmentation fault) ho sakta hai. Pointer ko hamesha valid address do.',
  G: '💡 Kyun? C variable ko apne aap 0 nahi karta. Declare karte hi usme purana random data hota hai, isliye hamesha value do.',
  B: '💡 Kyun? C array ki limit check nahi karta. Bahar likhne se doosre variables kharab ho sakte hain. Buffer overflow attacks isi bug se hote hain.',
  ptr: '💡 Kyun? p + 1 ka matlab 1 byte nahi, 1 element aage. Compiler type ka size (int = 4 byte) khud multiply karta hai.',
  deref: '💡 Pointer ke through asli variable badal gaya! Isi wajah se function me pointer bhej kar asli value badalte hain.',
  pdecl: '💡 Pointer ek aisa variable hai jisme value nahi, kisi aur cheez ka address hota hai.',
  arr: '💡 Array ke elements ek ke baad ek saath-saath memory me hote hain. Array ka naam pehle element ka address hota hai.',
  fn: '💡 Har function call par stack par naya frame banta hai. Parameters ki copy milti hai, isliye asli variable nahi badalta (jab tak pointer na do).',
  rec: '💡 Recursion: function khud ko call karta hai aur har baar naya stack frame banta hai. Base case par frames ek-ek karke wapas hat-te hain.'
};

function runC(src){
  let funcs;
  try { funcs = parse(lex(src), src); } catch(e){ return {steps:[], error:{msg:e.message, line:e.line || 1}}; }
  if(!funcs.main) return {steps:[], error:{msg:'main() function nahi mila. Code me int main() { ... } likho.', line:1}};

  const steps = [], mem = new Map(), statics = new Map(), frames = [];
  let sp = 0x1000, spS = 0x4000, out = '', prevOut = '', prev = new Map(), cl = 1, ticks = 0, note = '';

  function fail(msg, tip){ const e = new Error(msg); e.line = cl; e.tip = tip || ''; throw e; }
  const cur = () => frames[frames.length - 1];

  function emit(line, lead, tip, err){
    if(!err && steps.length >= 1500) fail('1500 steps ho gaye, lagta hai infinite loop hai! Loop ki condition check karo.');
    const cells = [...mem.entries()].sort((a, b) => a[0] - b[0]).map(([a, c]) => ({a, n:c.n, v:c.v, ty:ts(c.t)}));
    const parts = lead ? [lead] : [];
    if(!err){
      const grp = {};
      for(const c of cells){
        const o = prev.get(c.a);
        if(!o || o.n !== c.n){ if(c.a < 0x4000) (grp[c.n.split('[')[0]] = grp[c.n.split('[')[0]] || []).push(c); }
        else if(o.v !== c.v) parts.push(c.n + ': ' + fmt(o.v, c.ty) + ' → ' + fmt(c.v, c.ty));
      }
      for(const b in grp) parts.push(b + ' bana' + (grp[b].length === 1 ? ' (value ' + fmt(grp[b][0].v, grp[b][0].ty) + ')' : ' (' + grp[b].length + ' elements)'));
      if(out !== prevOut) parts.push('Output me likha: ' + JSON.stringify(out.slice(prevOut.length)).slice(1, -1));
      if(!parts.length) parts.push('Is step se memory me koi badlav nahi hua.');
    }
    const fr = frames.map(f => ({fn:f.fn, vars:f.scopes.flatMap(sc => Object.entries(sc).map(([nm, x]) => ({nm, a:x.addr, ty:ts(x.t), len:x.len, es:size(x.t)})))}));
    steps.push({line:line || cl, msg:parts.slice(0, 5).join(' • '), tip:tip || TIPS[note] || '', cells, fr, out, err:!!err});
    note = ''; prev = new Map(cells.map(c => [c.a, {n:c.n, v:c.v}])); prevOut = out;
  }

  function look(name){
    const f = cur();
    for(let i = f.scopes.length - 1; i >= 0; i--) if(f.scopes[i][name]) return f.scopes[i][name];
    fail('Variable "' + name + '" declare nahi hua (ya is jagah dikhta nahi).');
  }
  function declare(name, t, len){
    const f = cur(), sc = f.scopes[f.scopes.length - 1];
    if(sc[name]) fail('"' + name + '" pehle se declare hai.');
    const es = size(t), n = len == null ? 1 : len, addr = sp;
    for(let i = 0; i < n; i++) mem.set(addr + i * es, {v:null, t, n:len == null ? name : name + '[' + i + ']'});
    sp += es * n;
    return sc[name] = {addr, t, len};
  }
  function popScope(){
    const sc = cur().scopes.pop();
    for(const k in sc){ const x = sc[k], es = size(x.t); for(let i = 0; i < (x.len == null ? 1 : x.len); i++) mem.delete(x.addr + i * es); }
  }
  function conv(v, t){
    if(t.p) return v;
    if(t.b === 'float') return Math.fround(+v);
    v = Math.trunc(v); return t.b === 'char' ? (v << 24) >> 24 : v | 0;
  }
  function read(addr){
    const c = mem.get(addr);
    if(!c) fail('Address ' + hx(addr) + ' par koi variable nahi hai (galat pointer ya array ke bahar).', TIPS.W);
    if(c.v === null) c.t.p ? fail(c.n + ' me abhi koi address nahi hai (wild pointer)!', TIPS.W) : fail(c.n + ' me abhi koi value nahi hai (garbage value)!', TIPS.G);
    return c.v;
  }
  function write(addr, v){
    const c = mem.get(addr);
    if(!c) fail('Address ' + hx(addr) + ' par likh nahi sakte, wahan koi variable nahi hai (galat pointer ya array ke bahar).', TIPS.W);
    c.v = conv(v, c.t);
  }
  function strAddr(s){
    if(statics.has(s)) return statics.get(s);
    const a = spS; statics.set(s, a);
    for(let i = 0; i <= s.length; i++) mem.set(a + i, {v:i < s.length ? s.charCodeAt(i) : 0, t:{b:'char', p:0}, n:'"' + s.slice(0, 6) + '"[' + i + ']'});
    spS += s.length + 1; return a;
  }
  function readStr(a){
    let s = '';
    for(let i = 0; i < 300; i++){ const c = mem.get(a + i); if(!c) fail('String padhte waqt galat address mila.', TIPS.W); if(!c.v) break; s += String.fromCharCode(c.v); }
    return s;
  }

  function lv(n){
    if(n.line) cl = n.line;
    if(n.k === 'id'){ const x = look(n.name); if(x.len != null) fail('"' + n.name + '" array hai, usme seedha value assign nahi ho sakti.'); return {addr:x.addr, t:x.t}; }
    if(n.k === 'un' && n.op === '*'){
      const a = ev(n.e); if(!a.t.p) fail('* sirf pointer par lagta hai.');
      if(a.v === 0) fail('NULL pointer par * lagaya! Asli C me crash (segmentation fault).', TIPS.W);
      return {addr:a.v, t:{b:a.t.b, p:a.t.p - 1}};
    }
    if(n.k === 'idx'){
      const a = ev(n.a), i = ev(n.i); if(!a.t.p) fail('[ ] sirf array ya pointer par lagta hai.');
      const et = {b:a.t.b, p:a.t.p - 1};
      if(n.a.k === 'id'){ const x = look(n.a.name); if(x.len != null && (i.v < 0 || i.v >= x.len)) fail(n.a.name + '[' + i.v + '] array ke bahar hai (out of bounds)! Array ka size ' + x.len + ' hai.', TIPS.B); }
      return {addr:a.v + i.v * size(et), t:et};
    }
    fail('Ye expression assign nahi ho sakta (variable chahiye).');
  }
  function arith(op, a, b){
    const pa = a.t.p > 0, pb = b.t.p > 0;
    if((op === '+' || op === '-') && (pa || pb)){
      if(pa && pb && op === '-') return {v:(a.v - b.v) / size({b:a.t.b, p:a.t.p - 1}), t:I};
      if(!pa && op === '-') fail('int - pointer allowed nahi hai.');
      const q = pa ? a : b, k = pa ? b : a; note = 'ptr';
      return {v:q.v + (op === '+' ? 1 : -1) * k.v * size({b:q.t.b, p:q.t.p - 1}), t:q.t};
    }
    const fl = (a.t.b === 'float' && !pa) || (b.t.b === 'float' && !pb), x = a.v, y = b.v;
    switch(op){
      case '==': return {v:x === y ? 1 : 0, t:I};
      case '!=': return {v:x !== y ? 1 : 0, t:I};
      case '<': return {v:x < y ? 1 : 0, t:I};
      case '>': return {v:x > y ? 1 : 0, t:I};
      case '<=': return {v:x <= y ? 1 : 0, t:I};
      case '>=': return {v:x >= y ? 1 : 0, t:I};
    }
    let r;
    if(op === '+') r = x + y; else if(op === '-') r = x - y;
    else if(op === '*') r = fl ? x * y : Math.imul(x, y);
    else if(op === '/'){ if(y === 0 && !fl) fail('Zero se divide nahi kar sakte (division by zero)! Asli C me crash.'); r = fl ? x / y : Math.trunc(x / y); }
    else { if(y === 0) fail('Zero se modulo (%) nahi ho sakta!'); r = x % y; }
    return fl ? {v:r, t:F} : {v:r | 0, t:I};
  }
  function ev(n){
    if(n.line) cl = n.line;
    switch(n.k){
      case 'num': return {v:n.v, t:n.f ? F : I};
      case 'chr': return {v:n.v, t:I};
      case 'str': return {v:strAddr(n.v), t:{b:'char', p:1}};
      case 'id': { const x = look(n.name); return x.len != null ? {v:x.addr, t:{b:x.t.b, p:x.t.p + 1}} : {v:read(x.addr), t:x.t}; }
      case 'idx': { const l = lv(n); return {v:read(l.addr), t:l.t}; }
      case 'cast': { const a = ev(n.e); return {v:conv(a.v, n.t), t:n.t}; }
      case 'tern': return ev(n.c).v ? ev(n.a) : ev(n.b);
      case 'un': {
        if(n.op === '*'){ const l = lv(n); return {v:read(l.addr), t:l.t}; }
        if(n.op === '&'){ const l = lv(n.e); return {v:l.addr, t:{b:l.t.b, p:l.t.p + 1}}; }
        if(n.op === 'sizeof'){ if(n.e.k === 'id'){ const x = look(n.e.name); return {v:(x.len != null ? x.len : 1) * size(x.t), t:I}; } return {v:size(ev(n.e).t), t:I}; }
        if(n.op === '++' || n.op === '--'){ const l = lv(n.e), o = read(l.addr), nv = o + (n.op === '++' ? 1 : -1) * (l.t.p ? size({b:l.t.b, p:l.t.p - 1}) : 1); write(l.addr, nv); if(l.t.p) note = 'ptr'; return {v:nv, t:l.t}; }
        const a = ev(n.e);
        if(n.op === '-') return {v:-a.v, t:a.t};
        if(n.op === '+') return a;
        return {v:a.v ? 0 : 1, t:I};
      }
      case 'post': { const l = lv(n.e), o = read(l.addr); write(l.addr, o + (n.op === '++' ? 1 : -1) * (l.t.p ? size({b:l.t.b, p:l.t.p - 1}) : 1)); if(l.t.p) note = 'ptr'; return {v:o, t:l.t}; }
      case 'bin': {
        if(n.op === '&&'){ if(!ev(n.l).v) return {v:0, t:I}; return {v:ev(n.r).v ? 1 : 0, t:I}; }
        if(n.op === '||'){ if(ev(n.l).v) return {v:1, t:I}; return {v:ev(n.r).v ? 1 : 0, t:I}; }
        const a = ev(n.l), b = ev(n.r); return arith(n.op, a, b);
      }
      case 'asg': {
        const l = lv(n.l); let r = ev(n.r);
        if(n.op !== '=') r = arith(n.op[0], {v:read(l.addr), t:l.t}, r);
        write(l.addr, r.v);
        if(n.l.k === 'un' || n.l.k === 'idx') note = n.l.k === 'un' ? 'deref' : note;
        return {v:r.v, t:l.t};
      }
      case 'call': {
        if(n.name === 'printf') return doPrintf(n);
        if(n.name === 'scanf') fail('scanf abhi support nahi hai (Phase 2 me aayega). Values code me hi likho.');
        const f = funcs[n.name]; if(!f) fail('Function "' + n.name + '" define nahi hai (ya abhi support nahi).');
        if(n.args.length !== f.params.length) fail(n.name + '() ko ' + f.params.length + ' arguments chahiye, ' + n.args.length + ' diye.');
        return callFn(f, n.args.map(ev), n);
      }
    }
    fail('Ye expression abhi support nahi hai.');
  }
  function doPrintf(n){
    const a0 = n.args[0];
    if(!a0 || a0.k !== 'str') fail('printf ka pehla argument "format string" hona chahiye.');
    let k = 1;
    const s = a0.v.replace(/%(\.\d+)?l?([dicfsxpu%])/g, (m, pr, c) => {
      if(c === '%') return '%';
      if(k >= n.args.length) fail('printf me format ke hisaab se values kam hain!');
      const a = ev(n.args[k++]);
      if(c === 'd' || c === 'i' || c === 'u') return String(Math.trunc(a.v));
      if(c === 'c') return String.fromCharCode(a.v);
      if(c === 'f') return a.v.toFixed(pr ? +pr.slice(1) : 6);
      if(c === 'x') return (a.v >>> 0).toString(16);
      if(c === 'p') return hx(a.v);
      return readStr(a.v);
    });
    out += s; return {v:s.length, t:I};
  }
  function callFn(f, args, n){
    if(frames.length >= 60) fail('Stack overflow! Recursion bahut gehri ho gayi (base case check karo).');
    const rec = frames.some(fr => fr.fn === f.name), save = sp;
    frames.push({fn:f.name, scopes:[{}]});
    f.params.forEach((pm, i) => { const x = declare(pm.name, pm.t, null); write(x.addr, args[i].v); });
    emit(n ? n.line : f.line, n ? f.name + '() call hua, naya stack frame bana.' : 'Program main() se shuru hota hai.', rec ? TIPS.rec : TIPS.fn);
    const r = execList(f.body.body);
    let 
