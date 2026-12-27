/* Interfaz, almacenamiento en el dispositivo y sincronización cifrada con tu repositorio privado de GitHub. */
'use strict';
const $ = s => document.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const nf = d => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' });
const f0 = nf(0), f2 = nf(2), eur = v => f0.format(Math.round(v) || 0), eur2 = v => f2.format(v);
const dt = (d, o) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', ...o }).format(new Date(d + 'T00:00:00Z'));
const mName = m => dt(m + '-01', { month: 'long', year: 'numeric' }).replace(' de ', ' '), mShort = m => dt(m + '-01', { month: 'short' }).slice(0, 3);
const cap = s => s[0].toUpperCase() + s.slice(1);
const addM = (m, n) => { const [y, k] = m.split('-').map(Number), t = y * 12 + k - 1 + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); };
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const live = o => Object.values(o).filter(x => !x.del);

/* ---------- almacenamiento ---------- */
let db;
const idb = () => new Promise((ok, no) => { const r = indexedDB.open('cuentas', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const kv = (mode, fn) => new Promise((ok, no) => { if (!db) return ok(); const t = db.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); });
const get = k => kv('readonly', s => s.get(k)), put = (k, v) => kv('readwrite', s => s.put(v, k));

let span = 'mes', S = L.empty(), cfg = {}, demo = null, C, view = 'resumen', month = null, open = new Set(), metric = 'out', pick = null, filt = { q: '', cat: '' }, syncMsg = '', syncBad = false;
const calc = () => { C = L.months(S); };
let saving = Promise.resolve();
function commit(toast, undo) {
  calc(); render();
  if (!demo) { cfg.rev = (cfg.rev || 0) + 1; const s = JSON.parse(L.dump(S)); saving = saving.then(() => put('state', s)).then(() => put('cfg', cfg)).catch(() => say('No se ha podido guardar en este dispositivo.')); clearTimeout(commit.t); commit.t = setTimeout(sync, 2000); }
  if (toast) say(toast, undo);
}
let undoFn = null;
function say(m, undo) { const t = $('#toast'); undoFn = undo || null; t.innerHTML = '<span>' + esc(m) + '</span>' + (undo ? '<button data-act="undo">Deshacer</button>' : ''); (dlg.open ? dlg : document.body).append(t); t.className = 'on'; clearTimeout(say.t); say.t = setTimeout(() => t.className = '', undo ? 7000 : 4500); }

/* ---------- cifrado y sincronización ---------- */
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
const un64 = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
const pipe = async (u, T) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(T)).arrayBuffer());
async function mkKey(pass, salt) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
async function seal(key, salt, text) { const iv = crypto.getRandomValues(new Uint8Array(12)), z = await pipe(new TextEncoder().encode(text), new CompressionStream('gzip'));
  return JSON.stringify({ app: 'cuentas', v: 1, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, z))) }); }
async function unseal(key, o) { let z; try { z = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(o.iv) }, key, un64(o.data))); } catch (e) { throw Error('La contraseña no es la correcta.'); } return new TextDecoder().decode(await pipe(z, new DecompressionStream('gzip'))); }
class GH extends Error { constructor(s, m) { super(m); this.status = s; } }
async function gh(c, path, opt = {}) {
  let r; try { r = await fetch('https://api.github.com/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) + path, { ...opt, cache: 'no-store', headers: { Authorization: 'Bearer ' + c.token, Accept: opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } }); } catch (e) { throw new GH(0, 'Sin conexión con GitHub.'); }
  if (!r.ok) throw new GH(r.status, r.status === 401 ? 'GitHub rechaza el token: ha caducado o está mal copiado.' : r.status === 403 ? 'El token no tiene permiso, o GitHub ha limitado las peticiones.' : r.status === 404 ? 'No encuentro el repositorio, o el token no tiene acceso a él.' : 'GitHub ha respondido con el error ' + r.status + '.');
  return opt.raw ? r.text() : r.json();
}
const FILE = '/contents/datos.json';
async function pull(c) { let f; try { f = await gh(c, FILE); } catch (e) { if (e.status === 404) return null; throw e; }
  const t = f.content ? new TextDecoder().decode(un64(f.content)) : await gh(c, '/git/blobs/' + f.sha, { raw: true }); return { sha: f.sha, box: JSON.parse(t) }; }
let busy = false, again = false;
async function sync() {
  if (demo || !cfg.gh) return status(); if (busy) { again = true; return; } busy = true; status('Sincronizando…');
  try {
    for (let i = 0; ; i++) {
      const rem = await pull(cfg.gh); if (!cfg.gh || demo) { busy = false; return; } const rev = cfg.rev || 0;
      if (rem) { if (rem.box.salt !== cfg.gh.salt) throw Error('Los datos se han cifrado con otra contraseña. Vuelve a conectar este dispositivo.');
        if (rem.sha !== cfg.sha) { const R = JSON.parse(await unseal(cfg.gh.key, rem.box)); const before = L.dump(S); S = L.merge(S, R); const now = L.dump(S); if (now !== before) { await put('state', JSON.parse(now)); calc(); if (!dlg.open && !/INPUT|SELECT/.test(document.activeElement.tagName)) render(); } if (now !== L.dump(L.merge(L.empty(), R))) cfg.pushed = -1; else if (now === before) cfg.pushed = rev; cfg.sha = rem.sha; } }
      if (!rem || cfg.pushed !== rev) {
        const body = { message: 'Datos actualizados', content: b64(new TextEncoder().encode(await seal(cfg.gh.key, un64(cfg.gh.salt), L.dump(S)))) }; if (rem) body.sha = rem.sha;
        try { cfg.sha = (await gh(cfg.gh, FILE, { method: 'PUT', body: JSON.stringify(body) })).content.sha; cfg.pushed = rev; } catch (e) { if ((e.status === 409 || e.status === 422) && i < 3) continue; throw e; }
      }
      break;
    }
    cfg.at = Date.now(); await put('cfg', cfg); status();
  } catch (e) { status(e.status === 0 ? 'Sin conexión; se subirá luego' : e.message, e.status !== 0); }
  busy = false; if (again) { again = false; sync(); }
}
function status(m, bad) { const b = $('#sync'); syncMsg = m || ''; syncBad = !!bad;
  const st = demo ? 'Datos de ejemplo' : bad ? 'Error al sincronizar' : m || (cfg.gh ? (cfg.at ? 'Sincronizado ' + new Date(cfg.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : 'Conectado') : ''); b.innerHTML = (st ? '<span class="st">' + esc(st) + '</span>' : '') + '<u>Ajustes</u>'; b.className = 'sync' + (bad ? ' bad' : ''); }
async function connect(c, pass) {
  if (demo) demoOff();
  const r = await gh(c, ''); if (!r.private) throw Error('Ese repositorio es público. Usa uno privado para los datos.');
  if (r.permissions && r.permissions.push === false) throw Error('El token no puede escribir. Dale permiso «Contents: Read and write».');
  const rem = await pull(c), salt = rem ? un64(rem.box.salt) : crypto.getRandomValues(new Uint8Array(16)), key = await mkKey(pass, salt);
  if (rem) await unseal(key, rem.box);
  cfg.gh = { ...c, key, salt: b64(salt) }; cfg.sha = null; cfg.pushed = -1; await put('cfg', cfg); await sync(); if (syncBad) throw Error(syncMsg);
}

/* ---------- vistas ---------- */
const VIEWS = { resumen: 'Resumen', movs: 'Movimientos', evo: 'Evolución', metas: 'Metas' };
const col = g => 'var(--' + g + ')', sw = g => `<span class="sw" style="background:${col(g)}"></span>`;
const opts = sel => { const by = {}; for (const c of Object.values(C.cats)) if (c.id !== 'sin') (by[c.g] = by[c.g] || []).push(c);
  return Object.keys(L.GROUPS).filter(g => by[g]).map(g => `<optgroup label="${esc(L.GROUPS[g])}">${by[g].map(c => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(c.n)}</option>`).join('')}</optgroup>`).join(''); };
const mean = (m, c) => { let s = 0, n = 0; for (let i = 1; i <= 3; i++) { const x = C.M[addM(m, -i)]; if (x) { s += x.c[c] || 0; n++; } } return n ? s / n : null; };
function render() {
  $('#nav').innerHTML = Object.entries(VIEWS).map(([k, n]) => `<button data-act="go" data-v="${k}"${k === view ? ' aria-current="page"' : ''}>${n}</button>`).join('');
  const ms = Object.keys(C.M).sort(); if (!month || (!C.M[month] && ms.length && (month < ms[0] || month > ms[ms.length - 1]))) month = ms[ms.length - 1] || today().slice(0, 7);
  main.innerHTML = (demo ? '<div class="alert"><span>Estás viendo datos de ejemplo. Nada se guarda.</span><button class="btn alt" data-act="demoOff">Salir</button></div>' : '') + ({ resumen, movs, evo, metas, ajustes, revisar })[view](); status(syncMsg, syncBad);
}
function monthBar(extra) { const ms = Object.keys(C.M).sort(); return `<div class="month"><button data-act="mes" data-n="-1" aria-label="Mes anterior"${month <= ms[0] ? ' disabled' : ''}>‹</button><h1>${cap(mName(month))}</h1><button data-act="mes" data-n="1" aria-label="Mes siguiente"${month >= ms[ms.length - 1] ? ' disabled' : ''}>›</button><span class="grow"></span>${extra || ''}</div>`; }
/* Periodo del resumen: un mes, un año natural o todo. El año es el del mes elegido. */
const per = () => span === 'mes' ? month : span === 'año' ? month.slice(0, 4) : '';
const perKeys = () => Object.keys(C.M).filter(k => k.startsWith(per())).sort();
const perName = () => span === 'mes' ? cap(mName(month)) : span === 'año' ? month.slice(0, 4) : 'Todo';
function total(ks) { const T = { inc: 0, out: 0, sav: 0, g: {}, c: {} }, add = (o, k, v) => { o[k] = Math.round(((o[k] || 0) + v) * 100) / 100; };
  for (const k of ks) { const m = C.M[k]; for (const x of ['inc', 'out', 'sav']) add(T, x, m[x]); for (const x of ['g', 'c']) for (const i in m[x]) add(T[x], i, m[x][i]); }
  T.left = Math.round((T.inc - T.out - T.sav) * 100) / 100; return T; }
/* Media mensual sin contar el mes en curso, igual que en Evolución. */
const avgM = (ks, f) => { const d = ks.filter(k => k !== today().slice(0, 7)); return d.length ? d.reduce((s, k) => s + (f(C.M[k]) || 0), 0) / d.length : null; };
function perBar() { const tabs = `<div class="chips" role="group" aria-label="Periodo" style="margin:2px 0 8px">${[['mes', 'Mes'], ['año', 'Año'], ['todo', 'Todo']].map(([k, n]) => `<button data-act="span" data-k="${k}" aria-pressed="${span === k}">${n}</button>`).join('')}</div>`;
  if (span === 'mes') return tabs + monthBar(impBtn); const ks = Object.keys(C.M).sort(), y = per();
  return tabs + (span === 'todo' ? '' : `<div class="month"><button data-act="anyo" data-n="-1" aria-label="Año anterior"${y <= ks[0].slice(0, 4) ? ' disabled' : ''}>‹</button><h1>${y}</h1><button data-act="anyo" data-n="1" aria-label="Año siguiente"${y >= ks[ks.length - 1].slice(0, 4) ? ' disabled' : ''}>›</button></div>`); }
/* Filas: [clave, etiqueta, totales]. Con tot, añade la suma al final. */
const tabla = (rows, h, tot) => { const tr = (a, x, b) => { const w = v => b ? `<b>${v}</b>` : v; return `<tr><td>${a}</td><td>${w(eur(x.inc))}</td><td>${w(eur(x.out))}</td><td>${w(eur(x.sav))}</td><td class="${x.left < 0 ? 'warnt' : ''}">${w(eur(x.left))}</td></tr>`; };
  return `<div class="scroll"><table><thead><tr><th>${h}</th><th>Ingresos</th><th>Gastos</th><th>Ahorro</th><th>Queda</th></tr></thead><tbody>${rows.map(([k, n, x]) => tr(`<button data-act="verMes" data-k="${k}" style="font-weight:700;text-decoration:underline">${n}</button>`, x)).join('')}${tot ? tr('<b>Total</b>', tot, 1) : ''}</tbody></table></div>`; };
const mRow = k => [k, cap(mShort(k)) + ' ' + k.slice(2, 4), C.M[k] || { inc: 0, out: 0, sav: 0, left: 0 }];
const impBtn = '<button class="btn" data-act="importar">Importar<span class="wide">&nbsp;extracto</span></button>';
function vacio() { return `<section class="sheet"><h1 class="hero">Sube tu primer extracto</h1><p>Descárgalo de Banco Sabadell en Excel, TXT o Norma 43 y elígelo aquí. Puedes subir varios meses de golpe: los movimientos repetidos no se duplican.</p>
<div class="row" style="margin-top:20px">${impBtn}${cfg.gh ? '' : '<button class="btn alt" data-act="demo">Ver con datos de ejemplo</button>'}</div>${cfg.gh ? '' : '<p class="mut" style="margin-top:20px">¿Ya usas la app en otro dispositivo? <button data-act="ajustes" style="text-decoration:underline;font-weight:700;min-height:32px">Conéctalo aquí</button></p>'}</section>`; }
function resumen() {
  if (!C.all.length) return vacio();
  const mes = span === 'mes', ks = perKeys(), m = total(ks), all = C.all.filter(t => t._k === 'sin').length;
  const cur = span !== 'todo' && today().startsWith(per()), base = Math.max(m.inc, L.SPEND.concat('ahorro').reduce((s, g) => s + Math.max(0, m.g[g] || 0), 0)) || 1;
  const pc = v => Math.round(v / base * 100), last = C.all.find(t => t.s != null);
  const segs = L.SPEND.concat('ahorro').filter(g => (m.g[g] || 0) > 0);
  const grp = g => { const v = m.g[g] || 0, cs = Object.keys(m.c).filter(c => C.cats[c] && C.cats[c].g === g && Math.abs(m.c[c]) > 0.004).sort((a, b) => m.c[b] - m.c[a]); if (!cs.length) return ''; const o = open.has(g), mx = Math.max(...cs.map(c => m.c[c]), 1);
    return `<button class="g" data-act="abrir" data-g="${g}" aria-expanded="${o}">${sw(g)}<span class="grow">${L.GROUPS[g]}</span><span class="pc">${v > 0 ? pc(v) + ' %' : ''}</span><span class="am">${eur(v)}</span><span class="chev" aria-hidden="true">›</span></button>` + (o ? cs.map(c => { const x = m.c[c], a = mes ? mean(month, c) : avgM(ks, k => k.c[c]), tope = mes && S.caps[c] && !S.caps[c].del ? S.caps[c].v : 0, up = mes && a !== null && g !== 'ahorro' && x - a > 30 && x > a * 1.2;
      return `<button class="c" data-act="${c === 'sin' ? 'revisar' : 'cat'}" data-c="${esc(c)}"><span class="t"><span>${esc(C.cats[c].n)}</span><b>${eur(x)}</b></span><span class="bar" style="display:block"><i style="width:${Math.max(0, tope ? Math.min(100, x / tope * 100) : x / mx * 100)}%;background:${col(g)}"></i></span><span class="sm mut">${tope ? (x > tope ? `<span class="warnt">Tope de ${eur(tope)} superado en ${eur(x - tope)}</span>` : `Tope ${eur(tope)}, quedan ${eur(tope - x)}`) : up ? `<span class="warnt">${eur(x - a)} más que tu media (${eur(a)})</span>` : a !== null ? (mes ? 'Media de los 3 meses anteriores: ' : 'Media al mes: ') + eur(a) : ''}</span></button>`; }).join('') : ''); };
  const top = C.all.filter(t => t.d.startsWith(per()) && t.a < 0 && ['caprichos', 'extra', 'comida', 'sin'].includes(C.cats[t._k].g)).sort((a, b) => a.a - b.a).slice(0, mes ? 6 : 10);
  const incs = Object.keys(m.c).filter(c => c[0] === '+').sort((a, b) => m.c[b] - m.c[a]);
  const am = f => avgM(ks, f), ys = [...new Set(ks.map(k => k.slice(0, 4)))].reverse(), no = mes ? 'este mes' : 'en este periodo';
  const medias = !mes && am(k => k.inc) !== null ? `<p class="note sm">Media al mes: entran <b>${eur(am(k => k.inc))}</b>, gastas <b>${eur(am(k => k.out))}</b> y ahorras <b>${eur(am(k => k.sav))}</b>.${ks.includes(today().slice(0, 7)) ? ' El mes en curso no cuenta para las medias.' : ''}</p>` : '';
  const hist = mes ? '' : `<section class="sheet"><h2>${ys.length > 1 ? 'Año a año' : 'Mes a mes'}</h2>${ys.length > 1 ? tabla(ys.map(y => [y, y, total(ks.filter(k => k.startsWith(y)))]), 'Año', m) : tabla(ks.slice().reverse().map(mRow), 'Mes', m)}</section>`;
  return perBar() + (all ? `<div class="alert"><span><b>${plural(all, 'movimiento', 'movimientos')} sin clasificar.</b> Dile una vez qué es cada comercio y lo recordará.</span><button class="btn" data-act="revisar">Clasificar</button></div>` : '') +
  `<div class="cols"><section class="sheet"><p class="hero">${m.inc ? `Entraron ${eur(m.inc)}. ` : 'Aún no hay ingresos. '}${m.left >= 0 ? (m.inc ? `Quedan ${eur(m.left)}.` : '') : `Faltan ${eur(-m.left)}.`}</p>
  <p>${mes ? '' : `Datos de ${ks.length > 1 ? mName(ks[0]) + ' a ' + mName(ks[ks.length - 1]) : mName(ks[0])} (${plural(ks.length, 'mes', 'meses')}). `}${cur ? (mes ? 'El mes no ha terminado. ' : 'El año no ha terminado. ') : ''}Gastado: <b>${eur(m.out)}</b>. ${m.sav >= 0 ? `Ahorrado o invertido: <b>${eur(m.sav)}</b>` : `Has sacado del ahorro <b>${eur(-m.sav)}</b> más de lo que has metido`}${m.inc && m.sav > 0 ? ` (${Math.round(m.sav / m.inc * 100)} % de lo que entró)` : ''}.</p>${medias}
  <div class="split" role="group" aria-label="Reparto del periodo">${segs.map(g => `<button data-act="abrir" data-g="${g}" title="${L.GROUPS[g]}: ${eur(m.g[g])}" aria-label="${L.GROUPS[g]}: ${eur(m.g[g])}" style="flex:${m.g[g]} 0 0;background:${col(g)}"></button>`).join('')}${m.left > 0.5 ? `<button class="left" data-act="nada" title="Queda: ${eur(m.left)}" aria-label="Queda: ${eur(m.left)}" style="flex:${m.left} 0 0"></button>` : ''}</div>
  <div class="lines">${L.SPEND.concat('ahorro').map(grp).join('')}${m.left > 0.5 ? `<div class="g"><span class="sw" style="background:var(--line)"></span><span class="grow">Queda</span><span class="pc">${pc(m.left)} %</span><span class="am">${eur(m.left)}</span><span class="chev"></span></div>` : ''}</div></section>
  <div><section class="sheet"><h2>Ingresos</h2>${incs.map(c => `<div class="tx"><span class="grow">${esc(C.cats[c.slice(1)].n)}</span><span class="a">${eur(m.c[c])}</span></div>`).join('') || `<p class="mut">Ninguno ${no}.</p>`}${last ? `<p class="sm mut" style="margin-top:12px">Saldo en cuenta el ${dt(last.d, { day: 'numeric', month: 'long' })}: <b>${eur2(last.s)}</b></p>` : ''}</section>
  <section class="sheet"><h2>Compras más grandes</h2>${top.map(t => txRow(t, !mes)).join('') || `<p class="mut">Ninguna ${no}.</p>`}</section></div></div>${hist}`;
}
const txRow = (t, f) => `<button class="tx" data-act="tx" data-id="${esc(t.id)}"><span class="grow"><span class="n">${esc(L.clean(t.c))}</span><span class="k">${sw(C.cats[t._k].g)}${esc(C.cats[t._k].n)}${f === true ? ', ' + dt(t.d, { day: 'numeric', month: 'short', ...(span === 'todo' ? { year: 'numeric' } : {}) }) : ''}</span></span><span class="a${t.a > 0 ? ' good' : ''}">${t.a > 0 ? '+' : ''}${eur2(t.a)}</span></button>`;
function movList() { const q = L.norm(filt.q).trim(); const l = C.all.filter(t => (q || filt.all ? true : t.d.startsWith(month)) && (!filt.cat || t._k === filt.cat) && (!q || L.norm(t.c + ' ' + C.cats[t._k].n + ' ' + (t.note || '')).includes(q) || String(Math.abs(t.a)).replace('.', ',').startsWith(filt.q.trim())));
  let d = ''; const sum = l.reduce((s, t) => s + t.a, 0);
  return `<p class="mut sm" style="margin-top:12px">${plural(l.length, 'movimiento', 'movimientos')}, suma ${eur2(sum)}${q ? ', en todos los meses' : ''}${l.length > 400 ? '. Se muestran los 400 más recientes' : ''}</p>` + l.slice(0, 400).map(t => (t.d !== d ? (d = t.d, `<div class="day">${cap(dt(d, { weekday: 'long', day: 'numeric', month: 'long', ...(q ? { year: 'numeric' } : {}) }))}</div>`) : '') + txRow(t)).join(''); }
function movs() { if (!C.all.length) return vacio();
  return monthBar(impBtn) + `<section class="sheet"><div class="row"><div class="grow" style="min-width:200px"><input id="q" type="search" placeholder="Buscar comercio o importe" aria-label="Buscar en todos los meses" value="${esc(filt.q)}"></div><div class="grow" style="min-width:200px"><select id="fc" aria-label="Categoría"><option value="">Todas las categorías</option><option value="sin"${filt.cat === 'sin' ? ' selected' : ''}>Sin clasificar</option>${opts(filt.cat)}</select></div></div><div id="ml">${movList()}</div></section>`; }
function evo() { if (!C.all.length) return vacio();
  const ks = Object.keys(C.M).sort(), last = ks[ks.length - 1]; let ms = []; for (let i = 11; i >= 0; i--) { const k = addM(last, -i); if (k >= ks[0]) ms.push(k); }
  const T = { out: ['Gastos', 'casa'], inc: ['Ingresos', 'ingreso'], sav: ['Ahorro', 'ahorro'], left: ['Queda', 'prestamos'] }, isC = !T[metric], E = { inc: 0, out: 0, sav: 0, left: 0, c: {} };
  const v = k => { const x = C.M[k] || E; return isC ? x.c[metric] || 0 : x[metric]; }, name = isC ? C.cats[metric].n : T[metric][0], g = isC ? C.cats[metric].g : T[metric][1];
  const vs = ms.map(v), hi = Math.max(...vs, 1), lo = Math.min(...vs, 0), span = hi - lo, y = x => (x - lo) / span * 100, done = ms.filter(k => k !== today().slice(0, 7)), avg = done.length ? done.reduce((s, k) => s + v(k), 0) / done.length : null; if (!ms.includes(pick)) pick = last;
  return `<section class="sheet"><h1 class="hero" style="font-size:1.6rem">${esc(name)}${avg !== null ? `: ${eur(avg)} al mes de media` : ''}</h1><p>${avg !== null ? `Media de ${plural(done.length, 'mes completo', 'meses completos')} (línea discontinua). ` : ''}Toca una barra para ver su importe.</p>
  <div class="chips">${Object.entries(T).map(([k, [n]]) => `<button data-act="metric" data-k="${k}" aria-pressed="${metric === k}">${n}</button>`).join('')}<select id="mc" aria-label="Ver una categoría" style="width:auto;flex:1;min-width:190px"><option value="">Ver una categoría…</option>${opts(isC ? metric : '')}</select></div>
  <div class="plot" style="--c:${col(g)}">${ms.map((k, i) => { const x = vs[i], b = y(Math.min(0, x)), h = Math.abs(x) / span * 100; return `<button class="col" data-act="pick" data-k="${k}" aria-pressed="${k === pick}" aria-label="${mName(k)}: ${eur(x)}" title="${cap(mName(k))}: ${eur(x)}"><i class="${x < 0 ? 'neg' : ''}" style="bottom:${b}%;height:${h}%"></i><b style="bottom:calc(${y(Math.max(0, x))}% + 4px)">${eur(x)}</b></button>`; }).join('')}<span class="zero" style="bottom:${y(0)}%"></span>${avg !== null ? `<span class="avg" style="bottom:${y(avg)}%"></span>` : ''}</div>
  <div class="xs">${ms.map(k => `<span>${mShort(k)}</span>`).join('')}</div></section>
  <section class="sheet"><h2>Mes a mes</h2>${tabla(ms.slice().reverse().map(mRow), 'Mes')}</section>`; }
function metas() {
  const gs = live(S.goals).sort((a, b) => (a.i || 0) - (b.i || 0)), ls = live(S.loans).sort((a, b) => a.fin < b.fin ? -1 : 1), tot = ls.filter(l => l.fin >= today()).reduce((s, l) => s + l.cuota, 0);
  return `<div class="cols"><section class="sheet"><div class="row"><h1 class="grow" style="font-size:1.3rem">Ahorro e inversión</h1><button class="btn alt" data-act="goal">Añadir</button></div><p class="mut sm" style="margin-top:6px">Mira el saldo de cada cuenta una vez al mes y actualízalo tocándola.</p>
  ${gs.map(g => { const falta = g.meta ? g.meta - g.saldo : 0, n = g.mes > 0 && falta > 0 ? Math.ceil(falta / g.mes) : 0; return `<button class="goal" data-act="goal" data-id="${esc(g.id)}"><span class="row"><b class="grow">${esc(g.n)}</b><b>${eur(g.saldo)}${g.meta ? ` <span class="mut" style="font-weight:500">de ${eur(g.meta)}</span>` : ''}</b></span>${g.meta ? `<span class="bar" style="display:block"><i style="width:${Math.max(0, Math.min(100, g.saldo / g.meta * 100))}%"></i></span>` : ''}<span class="sm mut">${g.meta && falta <= 0 ? 'Objetivo cumplido. ' : n ? `Con ${eur(g.mes)} al mes llegas en ${mName(addM(today().slice(0, 7), n))}. ` : ''}${g.d ? 'Saldo del ' + dt(g.d, { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</span></button>`; }).join('') || '<p class="mut" style="margin-top:14px">Añade tu fondo de emergencia o tu inversión para seguir cuánto te falta.</p>'}</section>
  <section class="sheet"><div class="row"><h2 class="grow">Préstamos</h2><button class="btn alt" data-act="loan">Añadir</button></div>${ls.length ? `<p class="mut sm" style="margin-top:6px">Ahora pagas ${eur(tot)} al mes. Por orden de cuándo terminan:</p>` : '<p class="mut" style="margin-top:14px">Añade tus cuotas para ver cuándo se libera cada una.</p>'}
  ${ls.map(l => `<button class="tx" data-act="loan" data-id="${esc(l.id)}"><span class="grow"><b>${esc(l.n)}</b><br><span class="sm mut">${l.fin < today() ? 'Terminado' : 'Termina en ' + mName(l.fin.slice(0, 7))}${l.nota ? '. ' + esc(l.nota) : ''}</span></span><span class="a">${eur2(l.cuota)}</span></button>`).join('')}</section></div>`; }
function groupsSin() { const G = {}, B = {}; for (const t of C.all) if (t._k === 'sin') { const m = L.merchant(t.c), w = B[m] === undefined ? B[m] = L.broad(m, C.all) : B[m], k = (w ? '~' + L.clean(t.c) : m) + (t.a > 0 ? '|+' : '|-'); (G[k] = G[k] || []).push(t); } return Object.entries(G).map(([k, l]) => ({ k: k.slice(0, -2).replace(/^~/, ''), w: k[0] === '~', s: k.slice(-1), l, sum: l.reduce((s, t) => s + t.a, 0) })).sort((a, b) => Math.abs(b.sum) - Math.abs(a.sum)); }
function revisar() { const G = groupsSin(); return `<section class="sheet"><h1 style="font-size:1.3rem">${G.length ? 'Por clasificar' : 'Todo clasificado'}</h1><p class="mut">${G.length ? 'Elige una categoría y se aplicará a todos sus movimientos, también a los de los próximos extractos.' : 'No queda ningún movimiento pendiente.'}</p>
  ${G.slice(0, 80).map(g => `<div class="rev"><div class="row"><span class="grow"><b style="overflow-wrap:anywhere">${esc(g.k)}</b><br><span class="sm mut">${g.l.length > 1 ? g.l.length + ' movimientos, el último el ' : ''}${dt(g.l[0].d, { day: 'numeric', month: 'long' })}</span></span><b class="${g.sum > 0 ? 'good' : ''}">${eur2(g.sum)}</b></div><div class="row" style="margin-top:8px"><select class="grow" data-rev="${esc(g.k)}"${g.w ? ' data-ids="' + esc(g.l.map(t => t.id).join(' ')) + '"' : ''} data-s="${g.s}" aria-label="Categoría de ${esc(g.k)}"><option value="">Elegir categoría…</option>${opts()}</select><button class="btn alt" data-act="tx" data-id="${esc(g.l[0].id)}">Ver</button></div></div>`).join('')}
  <div style="margin-top:18px"><button class="btn${G.length ? ' alt' : ''}" data-act="go" data-v="resumen">Volver al resumen</button></div></section>`; }
function ajustes() { const rs = live(S.rules).sort((a, b) => (b.u || 0) - (a.u || 0)), g = cfg.gh; return `<div class="cols"><div>
  <section class="sheet"><h1 style="font-size:1.3rem">PC e iPhone con los mismos datos</h1>${g ? `<p class="mut">Conectado a <b>${esc(g.owner)}/${esc(g.repo)}</b>. Los datos se suben cifrados con tu contraseña.</p>${syncBad ? `<p class="note warnt">${esc(syncMsg)}</p>` : ''}<div class="row" style="margin-top:14px"><button class="btn" data-act="sync">Sincronizar ahora</button><button class="btn alt" data-act="enlace">Conectar otro dispositivo</button><button class="btn alt" data-act="gh">Cambiar token</button><button class="btn warn" data-act="ghOff">Desconectar</button></div>` : `<p class="mut">Ahora los datos solo están en este dispositivo. Conéctalo a un repositorio privado de tu GitHub y se sincronizarán solos, cifrados.</p><div class="row" style="margin-top:14px"><button class="btn" data-act="gh">Conectar con GitHub</button><button class="btn alt" data-act="pegar">Tengo un código de enlace</button></div>`}</section>
  <section class="sheet"><h2>Lo que ha aprendido</h2>${rs.map(r => `<div class="tx"><span class="grow"><b>${r.p ? esc(r.p) : ''}${r.amt != null ? (r.p ? ', ' : '') + 'importe ' + eur2(r.amt) : ''}</b><span class="k">${sw(C.cats[r.cat] ? C.cats[r.cat].g : 'sin')}${esc(C.cats[r.cat] ? C.cats[r.cat].n : 'Categoría borrada')}${r.s ? (r.s === '+' ? ', solo ingresos' : ', solo cargos') : ''}</span></span><button class="btn warn" data-act="delRule" data-id="${esc(r.id)}" aria-label="Quitar regla ${esc(r.p || r.amt)}">Quitar</button></div>`).join('') || '<p class="mut">Cuando clasifiques un comercio aparecerá aquí. Muchos ya vienen reconocidos de serie.</p>'}</section></div>
  <div><section class="sheet"><div class="row"><h2 class="grow">Categorías</h2><button class="btn alt" data-act="editCat">Añadir</button></div>${Object.keys(L.GROUPS).filter(k => k !== 'sin').map(k => `<p class="day">${L.GROUPS[k]}</p>` + Object.values(C.cats).filter(c => c.g === k).map(c => `<button class="tx" style="min-height:44px" data-act="editCat" data-id="${esc(c.id)}">${sw(k)}<span>${esc(c.n)}</span></button>`).join('')).join('')}</section>
  <section class="sheet"><h2>Copia y borrado</h2><p class="mut" style="margin:6px 0 14px">La copia no va cifrada: guárdala en un sitio tuyo. Para recuperarla, usa «Importar extracto» y elige el fichero.</p><div class="row"><button class="btn alt" data-act="backup">Descargar copia</button><button class="btn alt" data-act="csv">Descargar para Excel</button><button class="btn warn" data-act="wipe">Borrar este dispositivo</button></div></section></div></div>`; }

/* ---------- diálogos ---------- */
function sheet(title, body) { document.body.append($('#toast')); dlg.innerHTML = `<div class="d"><div class="dh"><h2>${title}</h2><button class="x" data-act="cerrar" aria-label="Cerrar">×</button></div>${body}</div>`; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
const close = () => { document.body.append($('#toast')); if (dlg.open) dlg.close(); };
dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
function txSheet(id) { const t = S.tx[id], m = L.merchant(t.c), one = t.cat || /^(BIZUM|REINTEGRO)/.test(m) || L.broad(m, C.all), n = C.all.filter(x => L.hit(L.norm(x.c), m) && x.a > 0 === t.a > 0).length;
  sheet(esc(L.clean(t.c)), `<p style="font-size:1.5rem;font-weight:800">${eur2(t.a)}</p><p class="mut">${cap(dt(t.d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</p><p class="mut sm" style="overflow-wrap:anywhere">${esc(t.c)}</p>
  <label for="tc">Categoría</label><select id="tc"><option value="">Sin clasificar</option>${opts(t._k)}</select>
  <label class="chk"><input type="checkbox" id="ta"${one ? '' : ' checked'}><span>Aplicar siempre a este comercio (${plural(n, 'movimiento', 'movimientos')} hasta ahora)</span></label>
  <div id="tr"${one ? ' hidden' : ''}><label for="tp">Reconocerlo cuando el concepto contenga</label><input id="tp" value="${esc(m)}" autocapitalize="characters" autocomplete="off"><label class="chk"><input type="checkbox" id="ti"><span>Solo si el importe es exactamente ${eur2(t.a)}</span></label></div>
  <label for="tn">Nota (opcional)</label><input id="tn" value="${esc(t.note)}" maxlength="200"><div class="row" style="margin-top:20px"><button class="btn" data-act="saveTx" data-id="${esc(id)}">Guardar</button></div>`); }
const now = () => Date.now();
function setRule(p, s, cat, amt) { p = p ? L.norm(p).trim() : ''; const old = Object.values(S.rules).find(r => !r.del && L.norm(r.p).trim() === p && (r.s || '') === s && (r.amt == null ? null : r.amt) === (amt == null ? null : amt)); const id = old ? old.id : uid(), prev = S.rules[id]; const r = { id, p, cat, u: now() }; if (s) r.s = s; if (amt != null) r.amt = amt; S.rules[id] = r;
  return () => { S.rules[id] = prev ? { ...prev, u: now() } : { ...r, del: 1, u: now() }; }; }
function form(title, fs, act, id, del) { sheet(title, fs.map(([k, n, v, a]) => `<label for="f_${k}">${n}</label>` + (k === 'g' ? `<select id="f_g">${Object.keys(L.GROUPS).filter(x => x !== 'sin').map(x => `<option value="${x}"${x === v ? ' selected' : ''}>${L.GROUPS[x]}</option>`).join('')}</select>` : `<input id="f_${k}" value="${esc(v)}" ${a || ''}>`)).join('') + `<p id="ferr" class="warnt" role="alert" style="margin-top:10px"></p><div class="row" style="margin-top:14px"><button class="btn" data-act="${act}" data-id="${esc(id || '')}">Guardar</button>${del ? `<button class="btn warn" data-act="${del}" data-id="${esc(id)}">Eliminar</button>` : ''}</div>`); }
const val = k => $('#f_' + k).value.trim(), money = k => { const x = L.num(val(k)); return x === null ? 0 : x; }, es = v => v == null || v === '' ? '' : String(v).replace('.', ','), ferr = m => { $('#ferr').textContent = m; };
const dec = 'inputmode="decimal" autocomplete="off"';

/* ---------- importación ---------- */
let xl; const loadX = () => xl || (xl = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'xlsx.js'; s.onload = () => ok(window.XLSX); s.onerror = () => { xl = null; no(Error('No se ha podido cargar el lector de Excel. Comprueba la conexión.')); }; document.head.append(s); }));
let lastImp = [];
async function importar(files) {
  if (demo) demoOff(); let out = '', any = false; lastImp = []; const nowT = now(); let maxM = '';
  for (const f of files) { out += `<div class="rev"><b style="overflow-wrap:anywhere">${esc(f.name)}</b><br>`;
    try { const buf = await f.arrayBuffer();
      if (/\.json$/i.test(f.name)) { const o = JSON.parse(new TextDecoder().decode(buf)); if (o.app === 'cuentas' && o.data) throw Error('Es el fichero cifrado de GitHub. Se recupera conectando el dispositivo, no importándolo.'); if (!L.KEYS.some(k => o[k])) throw Error('No es una copia de esta app.');
        for (const k of L.KEYS) { if (o[k] && (typeof o[k] !== 'object' || Array.isArray(o[k]))) throw Error('No es una copia de esta app.'); for (const id in o[k] || {}) o[k][id] = { ...o[k][id], id }; }
        for (const t of Object.values(o.tx || {})) if (!L.date(t.d) || typeof t.a !== 'number') throw Error('La copia está dañada.');
        S = L.merge(S, o); any = true; out += 'Copia o configuración cargada.'; }
      else { const p = L.parse(buf, await loadX()), r = L.addTx(S, p, nowT); any = true; lastImp.push(...r.added); const a = p.list[0].d, b = p.list[p.list.length - 1].d; if (b > maxM) maxM = b;
        out += `${plural(r.added.length, 'movimiento nuevo', 'movimientos nuevos')}${r.dup ? ` y ${r.dup} que ya estaban` : ''}, del ${dt(a, { day: 'numeric', month: 'short' })} al ${dt(b, { day: 'numeric', month: 'short', year: 'numeric' })}.` + (p.check === true ? ' <span class="good">Cuadra con el saldo del banco.</span>' : p.check === false ? ' <span class="warnt">Los importes no cuadran del todo con los saldos del fichero: revisa que esté completo.</span>' : '') + (p.bad ? ` <span class="warnt">${plural(p.bad, 'fila no se ha podido leer', 'filas no se han podido leer')}.</span>` : ''); }
    } catch (e) { out += `<span class="warnt">${esc(e instanceof SyntaxError ? 'El fichero está dañado.' : e.message)}</span>`; } out += '</div>'; }
  if (any) { if (maxM) month = maxM.slice(0, 7); view = view === 'ajustes' || view === 'metas' || view === 'evo' ? view : 'resumen'; commit(); }
  const n = C.all.filter(t => t._k === 'sin').length;
  sheet(any ? 'Importación terminada' : 'No se ha importado nada', out + (any && n ? `<p class="note">Quedan <b>${plural(n, 'movimiento', 'movimientos')}</b> sin clasificar.</p>` : '') + `<div class="row" style="margin-top:18px">${any && n ? '<button class="btn" data-act="revisar">Clasificar ahora</button>' : '<button class="btn" data-act="cerrar">Entendido</button>'}${lastImp.length ? '<button class="btn warn" data-act="undoImp">Deshacer</button>' : ''}</div>`);
}
async function save(name, text, type) { const f = new File([text], name, { type }); if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4); }

/* ---------- ejemplo ---------- */
function demoOn() { const s = L.empty(); let sd = 7; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647; const base = today().slice(0, 7); let bal = 1800; const l = [];
  const T = 'COMPRA TARJ. 5402XXXXXXXX0000 ';
  for (let i = 7; i >= 0; i--) { const m = addM(base, -i), a = (d, c, v) => { const x = m + '-' + String(d).padStart(2, '0'); if (x <= today()) l.push([x, c, Math.round(v * 100) / 100]); };
    a(1, 'NOMINA EMPRESA EJEMPLO SL', 2350 + rnd() * 250); a(1, 'NOMINA COMERCIO EJEMPLO SA', 1420); a(1, 'CUOTA PRESTAMO HIPOTECARIO', -690); a(5, 'ADEUDO RECIBO FINANCIERA EJEMPLO', -180); a(2, 'TRANSFERENCIA A MYINVESTOR', -200); a(2, 'TRANSFERENCIA A TRADE REPUBLIC', -250);
    if (i % 3 === 1) a(22, 'TRANSFERENCIA DE TRADE REPUBLIC', 150);
    a(6, 'ADEUDO RECIBO ENDESA ENERGIA', -45 - rnd() * 40); a(8, 'ADEUDO RECIBO DIGI SPAIN', -35); a(9, 'ADEUDO RECIBO COMEDOR ESCOLAR', -128); a(12, 'ADEUDO RECIBO SEGURO HOGAR', -38); a(14, T + 'NETFLIX.COM-AMSTERDAM', -13.99);
    for (const d of [3, 7, 10, 14, 17, 21, 24, 27]) a(d, T + ['MERCADONA', 'LIDL', 'BONPREU'][Math.floor(rnd() * 3)] + '-BARCELONA', -45 - rnd() * 55);
    a(11, T + 'FARMACIA CENTRAL-BARCELONA', -15 - rnd() * 40); a(13, T + 'REPSOL-BARCELONA', -50); a(9, T + 'RESTAURANT LA PLACA-SITGES', -48 - rnd() * 30); a(20, T + 'GLOVO-BARCELONA', -24 - rnd() * 15); a(16, T + 'AMAZON* 2K4-LUXEMBOURG', -20 - rnd() * 120); a(18, 'BIZUM A LAURA EJEMPLO', -25); a(23, T + 'ZARA-BARCELONA', -30 - rnd() * 60);
    a(15, T + 'CAN PAU-SITGES', -31.5); a(19, T + 'ESTANC 45-BARCELONA', -12); if (i % 4 === 2) a(25, T + 'LEROY MERLIN-GAVA', -260); }
  const occ = {}; l.sort((x, y) => x[0] < y[0] ? -1 : 1).forEach(([d, c, a], i) => { bal += a; s.tx['d' + i] = { id: 'd' + i, d, c, a, s: Math.round(bal * 100) / 100, o: i, u: 1 }; });
  s.goals.a = { id: 'a', n: 'Fondo de emergencia', saldo: 2400, meta: 8000, mes: 250, d: today(), u: 1 }; s.goals.b = { id: 'b', n: 'Fondo indexado', saldo: 5100, meta: 0, mes: 200, d: today(), i: 1, u: 1 };
  s.loans.a = { id: 'a', n: 'Hipoteca', cuota: 690, fin: '2049-05-31', u: 1 }; s.loans.b = { id: 'b', n: 'Financiación', cuota: 180, fin: '2028-03-31', u: 1 }; s.caps.restaurantes = { id: 'restaurantes', v: 90, u: 1 };
  demo = { S }; S = s; month = null; view = 'resumen'; open = new Set(['caprichos']); calc(); render(); }
function demoOff() { S = demo.S; demo = null; month = null; open = new Set(); view = 'resumen'; calc(); render(); }

/* ---------- acciones ---------- */
const perEnd = y => { const ks = Object.keys(C.M).sort(); return ks.filter(k => k.slice(0, 4) <= y).pop() || ks[0]; };
const go = v => { view = v; close(); render(); scrollTo(0, 0); };
const A = {
  nada() {}, cerrar: close, go: d => { filt = { q: '', cat: '' }; go(d.v); }, ajustes: () => go('ajustes'), revisar: () => go('revisar'), importar: () => $('#file').click(), demo: demoOn, demoOff, sync,
  undo() { if (undoFn) { const f = undoFn; undoFn = null; f(); $('#toast').className = ''; commit(); } },
  mes: d => { month = addM(month, +d.n); render(); }, verMes: d => { if (d.k.length === 4) { span = 'año'; month = perEnd(d.k); } else { span = 'mes'; month = d.k; } go('resumen'); }, span: d => { span = d.k; render(); }, anyo: d => { month = perEnd(String(+per() + +d.n)); render(); }, abrir: d => { open.has(d.g) ? open.delete(d.g) : open.add(d.g); render(); }, metric: d => { metric = d.k; render(); }, pick: d => { pick = d.k; render(); },
  tx: d => txSheet(d.id),
  saveTx(d) { const t = S.tx[d.id], c = $('#tc').value, p = $('#tp').value.trim(), all = $('#ta').checked, ex = $('#ti').checked, note = $('#tn').value.trim(), prev = { ...t }; let un = null;
    if ((note || '') !== (t.note || '')) { S.tx[d.id] = { ...t, note, u: now() }; }
    if (c && c !== t._k || (c && all && t.cat)) { const n = { ...S.tx[d.id], u: now() }; if (all && L.norm(p).trim()) { if (!L.hit(L.norm(t.c), L.norm(p).trim())) return say('Ese texto no aparece en el concepto de este movimiento.'); delete n.cat; un = setRule(p, t.a > 0 ? '+' : '-', c, ex ? t.a : null); } else n.cat = c; S.tx[d.id] = n; }
    else if (!c && t._k !== 'sin') S.tx[d.id] = { ...S.tx[d.id], cat: 'sin', u: now() };
    close(); commit('Guardado', () => { if (un) un(); const b = { ...prev, u: now() }; S.tx[d.id] = b; }); },
  cat(d) { const c = C.cats[d.c], l = C.all.filter(t => t._k === d.c && t.d.startsWith(per())), mes = span === 'mes', ks = perKeys(), mx = Math.max(...ks.map(k => C.M[k].c[d.c] || 0), 1), a = avgM(ks, k => k.c[d.c]), cp = S.caps[d.c] && !S.caps[d.c].del ? S.caps[d.c].v : '';
    sheet(esc(c.n), `<p class="mut">${perName()}: <b>${eur2(-l.reduce((s, t) => s + t.a, 0))}</b>${!mes && a !== null ? `, ${eur(a)} al mes de media` : ''}</p>${!mes ? `<div style="margin-top:12px">${ks.map(k => { const x = C.M[k].c[d.c] || 0; return `<div class="c" style="padding-left:0"><span class="t"><span>${cap(mName(k))}</span><b>${eur(x)}</b></span><span class="bar" style="display:block"><i style="width:${Math.max(0, x / mx * 100)}%;background:${col(c.g)}"></i></span></div>`; }).join('')}</div><h3 style="margin-top:20px">Movimientos</h3>${l.length > 200 ? '<p class="sm mut">Se muestran los 200 más recientes.</p>' : ''}` : c.g === 'ahorro' ? '' : `<label for="cp">Tope mensual</label><div class="row"><input id="cp" ${dec} class="grow" value="${es(cp)}" placeholder="Sin tope"><button class="btn alt" data-act="saveCap" data-c="${esc(d.c)}">Guardar tope</button></div>`}<div style="margin-top:12px">${l.slice(0, mes ? l.length : 200).map(t => `<div class="sm mut" style="padding-top:8px">${dt(t.d, { day: 'numeric', month: 'long', ...(span === 'todo' ? { year: 'numeric' } : {}) })}</div>` + txRow(t)).join('')}</div>`); },
  saveCap(d) { const v = L.num($('#cp').value) || 0; S.caps[d.c] = v > 0 ? { id: d.c, v, u: now() } : { id: d.c, v: 0, del: 1, u: now() }; close(); commit(v > 0 ? 'Tope guardado' : 'Tope quitado'); },
  undoImp() { for (const id of lastImp) S.tx[id] = { ...S.tx[id], del: 2, u: now() }; lastImp = []; close(); month = null; commit('Importación deshecha'); },
  delRule(d) { const r = S.rules[d.id]; S.rules[d.id] = { ...r, del: 1, u: now() }; commit('Regla quitada', () => { S.rules[d.id] = { ...r, u: now() }; }); },
  goal(d) { const g = d.id ? S.goals[d.id] : {}; form(d.id ? esc(g.n) : 'Nueva cuenta de ahorro', [['n', 'Nombre', g.n], ['saldo', 'Saldo de hoy (€)', es(g.saldo), dec], ['meta', 'Objetivo (€, opcional)', es(g.meta || ''), dec], ['mes', 'Aportación mensual (€, opcional)', es(g.mes || ''), dec]], 'saveGoal', d.id, d.id && 'delGoal'); },
  saveGoal(d) { if (!val('n')) return ferr('Ponle un nombre.'); if (val('saldo') && L.num(val('saldo')) === null) return ferr('El saldo no es un número.'); const o = S.goals[d.id] || {}, id = d.id || uid(), s = money('saldo'); S.goals[id] = { ...o, id, n: val('n'), saldo: s, meta: money('meta'), mes: money('mes'), d: today(), i: o.i == null ? live(S.goals).length : o.i, u: now() }; close(); commit('Guardado'); },
  delGoal(d) { const g = S.goals[d.id]; S.goals[d.id] = { ...g, del: 1, u: now() }; close(); commit('Eliminado', () => { S.goals[d.id] = { ...g, u: now() }; }); },
  loan(d) { const l = d.id ? S.loans[d.id] : {}; form(d.id ? esc(l.n) : 'Nuevo préstamo', [['n', 'Nombre', l.n], ['cuota', 'Cuota mensual (€)', es(l.cuota), dec], ['fin', 'Última cuota', l.fin, 'type="date"'], ['nota', 'Nota (opcional)', l.nota]], 'saveLoan', d.id, d.id && 'delLoan'); },
  saveLoan(d) { if (!val('n') || !(money('cuota') > 0) || !L.date(val('fin'))) return ferr('Hacen falta el nombre, la cuota y la fecha de la última cuota.'); const id = d.id || uid(); S.loans[id] = { id, n: val('n'), cuota: money('cuota'), fin: val('fin'), nota: val('nota'), u: now() }; close(); commit('Guardado'); },
  delLoan(d) { const g = S.loans[d.id]; S.loans[d.id] = { ...g, del: 1, u: now() }; close(); commit('Eliminado', () => { S.loans[d.id] = { ...g, u: now() }; }); },
  editCat(d) { const c = d.id ? C.cats[d.id] : { g: 'caprichos' }; form(d.id ? esc(c.n) : 'Nueva categoría', [['n', 'Nombre', c.n], ['g', 'Bloque', c.g]], 'saveCat', d.id, d.id && !L.CATS.some(x => x[0] === d.id) && 'delCat'); },
  saveCat(d) { if (!val('n')) return ferr('Ponle un nombre.'); const id = d.id || 'c' + uid(); S.cats[id] = { id, n: val('n'), g: val('g'), u: now() }; close(); commit('Guardado'); },
  delCat(d) { const c = S.cats[d.id]; S.cats[d.id] = { ...c, del: 1, u: now() }; if (metric === d.id) metric = 'out'; if (filt.cat === d.id) filt.cat = ''; close(); commit('Categoría eliminada; sus movimientos quedan sin clasificar', () => { S.cats[d.id] = { ...c, u: now() }; }); },
  gh() { const g = cfg.gh || {}; form('Conectar con GitHub', [['owner', 'Tu usuario de GitHub', g.owner, 'autocapitalize="none" autocomplete="off" spellcheck="false"'], ['repo', 'Repositorio privado de datos', g.repo || 'cuentas-datos', 'autocapitalize="none" autocomplete="off" spellcheck="false"'], ['token', 'Token', '', 'type="password" autocomplete="off"'], ['pass', g.key ? 'Tu contraseña de cifrado' : 'Contraseña de cifrado (mínimo 10 caracteres)', '', 'type="password" autocomplete="new-password"']], 'saveGh'); $('#ferr').insertAdjacentHTML('beforebegin', '<p class="note sm">Guarda la contraseña en tu gestor de contraseñas. Si la pierdes, los datos de GitHub no se pueden recuperar.</p>'); },
  async saveGh(d, b) { const c = { owner: val('owner'), repo: val('repo').replace(/^.*\//, ''), token: val('token') }, p = $('#f_pass').value; if (!c.owner || !c.repo || !c.token) return ferr('Rellena usuario, repositorio y token.'); if (p.length < 10) return ferr('La contraseña debe tener al menos 10 caracteres.'); b.disabled = true; ferr('Conectando…'); try { await connect(c, p); close(); view = 'ajustes'; render(); say('Conectado y sincronizado'); } catch (e) { ferr(e.message); b.disabled = false; } },
  ghOff() { sheet('¿Desconectar este dispositivo?', '<p>Los datos se quedan aquí y en GitHub, pero dejarán de sincronizarse.</p><div class="row" style="margin-top:18px"><button class="btn" data-act="ghOff2">Desconectar</button><button class="btn alt" data-act="cerrar">Cancelar</button></div>'); },
  async ghOff2() { delete cfg.gh; delete cfg.sha; delete cfg.at; await put('cfg', cfg); syncMsg = ''; syncBad = false; go('ajustes'); },
  async enlace() { const salt = un64(cfg.gh.salt), code = btoa(await seal(cfg.gh.key, salt, JSON.stringify({ owner: cfg.gh.owner, repo: cfg.gh.repo, token: cfg.gh.token })));
    sheet('Conectar otro dispositivo', `<ol><li>Copia este código y pásatelo a ti mismo (una nota de iCloud, por ejemplo).</li><li>En el otro dispositivo abre la app, entra en Ajustes y toca «Tengo un código de enlace».</li><li>Pégalo y escribe tu contraseña de cifrado.</li></ol><p class="mut sm">El código va cifrado: sin la contraseña no sirve de nada.</p><label for="code">Código</label><input id="code" readonly value="${esc(code)}"><div class="row" style="margin-top:14px"><button class="btn" data-act="copiar">Copiar código</button></div>`); },
  async copiar() { const i = $('#code'); try { await navigator.clipboard.writeText(i.value); } catch (e) { i.select(); document.execCommand('copy'); } say('Código copiado'); },
  pegar() { form('Conectar este dispositivo', [['code', 'Código de enlace', '', 'autocomplete="off" autocapitalize="none"'], ['pass', 'Tu contraseña de cifrado', '', 'type="password" autocomplete="current-password"']], 'savePegar'); },
  async savePegar(d, b) { let o; try { o = JSON.parse(atob(val('code'))); un64(o.salt); } catch (e) { return ferr('El código no está completo. Cópialo otra vez.'); } b.disabled = true; ferr('Conectando…'); try { const p = $('#f_pass').value, k = await mkKey(p, un64(o.salt)), c = JSON.parse(await unseal(k, o)); await connect(c, p); close(); view = 'resumen'; month = null; render(); say('Conectado y sincronizado'); } catch (e) { ferr(e.message); b.disabled = false; } },
  backup: () => save('cuentas-copia-' + today() + '.json', L.dump(S), 'application/json'),
  csv() { const q = s => { s = String(s == null ? '' : s); if (/^[=+@\-]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }; save('cuentas-' + today() + '.csv', '\ufeffFecha;Concepto;Importe;Bloque;Categoría;Nota\r\n' + C.all.map(t => [t.d.split('-').reverse().join('/'), q(t.c), t.a.toFixed(2).replace('.', ','), q(L.GROUPS[C.cats[t._k].g]), q(C.cats[t._k].n), q(t.note)].join(';')).join('\r\n'), 'text/csv'); },
  wipe() { sheet('¿Borrar los datos de este dispositivo?', `<p>${cfg.gh ? 'La copia cifrada de GitHub no se borra: podrás volver a conectarte.' : '<b class="warnt">No hay ninguna otra copia.</b> Descarga una antes si quieres conservar los datos.'}</p><div class="row" style="margin-top:18px"><button class="btn warn" data-act="wipe2">Borrar datos</button><button class="btn alt" data-act="cerrar">Cancelar</button></div>`); },
  async wipe2() { clearTimeout(commit.t); demo = null; S = L.empty(); cfg = {}; await saving; await put('state', S); await put('cfg', cfg); month = null; syncMsg = ''; syncBad = false; calc(); go('resumen'); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && A[b.dataset.act]) A[b.dataset.act](b.dataset, b); });
document.addEventListener('input', e => { if (e.target.id === 'q') { filt.q = e.target.value; $('#ml').innerHTML = movList(); } });
document.addEventListener('change', e => { const t = e.target;
  if (t.id === 'file') { const f = [...t.files]; t.value = ''; if (f.length) importar(f); }
  else if (t.id === 'fc') { filt.cat = t.value; $('#ml').innerHTML = movList(); } else if (t.id === 'mc') { metric = t.value || 'out'; render(); } else if (t.id === 'ta') $('#tr').hidden = !t.checked;
  else if (t.dataset.ids && t.value) { const ids = t.dataset.ids.split(' '); for (const i of ids) S.tx[i] = { ...S.tx[i], cat: t.value, u: now() }; commit(plural(ids.length, 'movimiento', 'movimientos') + ': ' + C.cats[t.value].n, () => { for (const i of ids) { const b = { ...S.tx[i], u: now() }; delete b.cat; S.tx[i] = b; } }); }
  else if (t.dataset.rev && t.value) { const un = setRule(t.dataset.rev, t.dataset.s, t.value); commit(t.dataset.rev + ': ' + C.cats[t.value].n, un); } });
dlg.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); const b = dlg.querySelector('.btn:not(.warn)'); if (b) b.click(); } });
let dd = 0; const hasF = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
addEventListener('dragenter', e => { if (hasF(e)) { dd++; $('#drop').className = 'on'; } }); addEventListener('dragleave', e => { if (hasF(e) && --dd <= 0) { dd = 0; $('#drop').className = ''; } }); addEventListener('dragover', e => { if (hasF(e)) e.preventDefault(); });
addEventListener('drop', e => { if (hasF(e)) { e.preventDefault(); dd = 0; $('#drop').className = ''; importar([...e.dataTransfer.files]); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && cfg.gh) sync(); }); addEventListener('online', () => sync());
(async () => {
  try { db = await idb(); S = L.merge(L.empty(), await get('state') || {}); cfg = await get('cfg') || {}; } catch (e) { setTimeout(() => say('Este navegador no deja guardar datos (¿modo privado?). Lo que hagas se perderá al cerrar.'), 300); }
  calc(); render(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  sync();
})();
