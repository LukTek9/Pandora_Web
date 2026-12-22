// naga (Firefox) refuse en argument de fonction les pointeurs « storage » et les textures de stockage : chaque fonction qui en reçoit est réécrite
// pour lire directement la variable globale du module, avec une copie par jeu de tampons différent.
const close = (s, i, o, c) => { let d = 0; for (; i < s.length; i++) { if (s[i] === o) d++; else if (s[i] === c && !--d) return i; } throw new Error('WGSL mal parenthésé'); };
const split = (s) => { const r = []; let d = 0, cur = ''; for (const c of s) { if ('(<['.includes(c)) d++; else if (')>]'.includes(c)) d--; if (c === ',' && d === 0) { r.push(cur.trim()); cur = ''; } else cur += c; } if (cur.trim()) r.push(cur.trim()); return r; };
// Arguments d'un appel : « < » et « > » peuvent y être des comparaisons, seules les parenthèses et crochets comptent
const args = (s) => { const r = []; let d = 0, cur = ''; for (const c of s) { if ('(['.includes(c)) d++; else if (')]'.includes(c)) d--; if (c === ',' && !d) { r.push(cur.trim()); cur = ''; } else cur += c; } if (cur.trim()) r.push(cur.trim()); return r; };

export function globals(code) {
  code = code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  const al = [...code.matchAll(/alias\s+(\w+)\s*=\s*ptr\s*<\s*storage[^;]*;/g)].map((m) => m[1]); if (!al.length && !/ptr\s*<\s*storage|texture_storage_/.test(code)) return code;
  const isTex = (t) => /^texture_storage_/.test(t), isPtr = (t) => /^ptr\s*<\s*storage/.test(t) || al.includes(t) || isTex(t), fns = new Map(), re = /\bfn\s+(\w+)\s*\(/g; let m;
  while ((m = re.exec(code))) {
    const a = re.lastIndex - 1, b = close(code, a, '(', ')'), o = code.indexOf('{', b), end = close(code, o, '{', '}'), ps = split(code.slice(a + 1, b)).map((p) => { const k = p.lastIndexOf(':', p.search(/:\s*[\w]/)); return { src: p, name: p.slice(0, k).trim(), ptr: isPtr(p.slice(k + 1).trim()), tex: isTex(p.slice(k + 1).trim()) }; });
    fns.set(m[1], { name: m[1], at: m.index, end: end + 1, ps, ret: code.slice(b + 1, o), body: code.slice(o, end + 1), ptr: ps.some((p) => p.ptr) }); re.lastIndex = end;
  }
  const made = new Map(), count = {}, out = {};
  const calls = (body, map) => {
    const rx = /(?<![\w.])(\w+)\s*\(/g; let r = '', i = 0, c;
    while ((c = rx.exec(body))) {
      const f = fns.get(c[1]); if (!f?.ptr) continue;
      const o = rx.lastIndex - 1, e = close(body, o, '(', ')'), keep = [], bind = {};
      args(body.slice(o + 1, e)).forEach((x, k) => {
        if (!f.ps[k].ptr) return keep.push(calls(x, map));
        const v = x.replace(/^\(([\s\S]*)\)$/, '$1').trim(), g = v[0] === '&' ? v.slice(1).trim() : map[v] ?? (f.ps[k].tex ? v : undefined); if (!g) throw new Error(`pointeur non résolu : ${x} dans ${c[1]}`); bind[f.ps[k].name] = g;
      });
      r += body.slice(i, c.index) + special(f, bind) + '(' + keep.join(', ') + ')'; i = rx.lastIndex = e + 1;
    }
    return r + body.slice(i);
  };
  const special = (f, bind) => {
    const key = f.name + '|' + Object.values(bind).join('|'); if (made.has(key)) return made.get(key);
    const n = (count[f.name] = (count[f.name] ?? 0) + 1), name = n > 1 ? `${f.name}_g${n}` : f.name; made.set(key, name);
    let b = calls(f.body, bind);
    for (const [p, g] of Object.entries(bind)) {
      if (new RegExp(`\\b(let|var|const)\\s+${p}\\b`).test(b)) throw new Error(`${f.name} : « ${p} » masque un tampon`);
      if (f.ps.find((q) => q.name === p).tex) { b = b.replace(new RegExp(`(?<![\\w.])${p}(?!\\w)`, 'g'), () => g); continue; }
      b = b.replace(new RegExp(`\\(\\s*\\*\\s*${p}\\s*\\)`, 'g'), () => g).replace(new RegExp(`arrayLength\\(\\s*${p}\\s*\\)`, 'g'), () => `arrayLength(&${g})`).replace(new RegExp(`(?<![\\w.])${p}(?=\\s*\\[)`, 'g'), () => g);
    }
    (out[f.name] ??= []).push(`fn ${name}(${f.ps.filter((p) => !p.ptr).map((p) => p.src).join(', ')})${f.ret}${b}`); return name;
  };
  for (const f of fns.values()) if (!f.ptr) f.body = calls(f.body, {});
  let r = '', i = 0; for (const f of fns.values()) { r += code.slice(i, f.at); r += f.ptr ? (out[f.name] ?? []).join('\n') : code.slice(f.at, f.end - (0)).replace(/\{[\s\S]*$/, () => f.body); i = f.end; } r += code.slice(i);
  return r.replace(/alias\s+\w+\s*=\s*ptr\s*<\s*storage[^;]*;/g, '');
}
