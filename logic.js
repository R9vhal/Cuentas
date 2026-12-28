/* Lógica pura: lectura de extractos, reglas de clasificación, cálculos y fusión de datos. */
(function (root) {
'use strict';
const GROUPS = {
  prestamos: 'Préstamos', casa: 'Casa y fijos', comida: 'Comida y básicos', caprichos: 'Caprichos y ocio',
  extra: 'Extraordinarios', sin: 'Sin clasificar', ahorro: 'Ahorro e inversión', ingreso: 'Ingresos', nada: 'No cuenta'
};
const SPEND = ['prestamos', 'casa', 'comida', 'caprichos', 'extra', 'sin'];
const CATS = [
  ['hipoteca', 'Hipoteca', 'prestamos'], ['prestamo', 'Préstamos y financiación', 'prestamos'], ['fcoche', 'Cuota del coche', 'prestamos'],
  ['suministros', 'Luz, agua, gas y teléfono', 'casa'], ['seguros', 'Seguros y alarma', 'casa'], ['cole', 'Cole y actividades', 'casa'],
  ['impuestos', 'Impuestos, tasas y comisiones', 'casa'], ['suscripciones', 'Suscripciones', 'casa'],
  ['super', 'Supermercado', 'comida'], ['farmacia', 'Farmacia y salud', 'comida'], ['transporte', 'Gasolina y transporte', 'comida'],
  ['restaurantes', 'Restaurantes', 'caprichos'], ['ropa', 'Ropa', 'caprichos'], ['compras', 'Compras online y tiendas', 'caprichos'],
  ['ocio', 'Ocio y viajes', 'caprichos'], ['bizum', 'Bizum', 'caprichos'], ['efectivo', 'Efectivo', 'caprichos'], ['otros', 'Otros gastos', 'caprichos'],
  ['hogar', 'Obras, muebles y averías', 'extra'], ['puntual', 'Otro gasto puntual', 'extra'],
  ['emergencia', 'Fondo de emergencia', 'ahorro'], ['indexado', 'Inversión', 'ahorro'], ['hucha', 'Otras huchas', 'ahorro'],
  ['nomina', 'Nóminas', 'ingreso'], ['ingreso', 'Otros ingresos', 'ingreso'],
  ['interno', 'Traspaso entre cuentas', 'nada']
];
/* Palabras completas; con * al final, cualquier terminación. Prefijo + o -: solo ingresos o solo cargos. */
const BUILTIN = {
  hipoteca: 'HIPOTECA*,PRESTAMO HIPOTECARIO',
  prestamo: '-PRESTAMO*,-CETELEM,-SEQURA,-COFIDIS,-COFINOGA,-FINANCIERA,-ONEY,-KLARNA,-BBVA,-CUOTA PTMO',
  fcoche: '-RCI,-RCI BANQUE,-MOBILIZE,-RENAULT FINANC*',
  suministros: 'ENDESA*,NATURGY,IBERDROLA,HOLALUZ,OCTOPUS,REPSOL ELECTRICIDAD*,TOTALENERGIES,FACTORENERGIA,SOM ENERGIA,AIGUES,AIGUA,AGUAS,AGBAR,SOREA,CASSA,VODAFONE,MOVISTAR,TELEFONICA,ORANGE,YOIGO,DIGI,DIGI SPAIN,O2,PEPEPHONE,MASMOVIL,XFERA,LOWI,SIMYO,FINETWORK,PARLEM,JAZZTEL',
  seguros: 'SEGUROS,SEGURO,ASSEGURANCES,MAPFRE,AXA,ALLIANZ,ZURICH,GENERALI,MUTUA,LINEA DIRECTA,CASER,BANSABADELL VIDA,BANSABADELL SEGUROS*,OCASO,SANTALUCIA,CATALANA OCCIDENTE,ADESLAS,SANITAS,DKV,SECURITAS,PROSEGUR,RING COM,RING PROTECT,RING',
  cole: 'COMEDOR*,MENJADOR*,ESCOLA,ESCUELA,COLEGIO,COL LEGI,AMPA,AFA,INSTITUT,EXTRAESCOLAR*,GUARDERIA,LLAR D INFANTS,CASAL,GIMNAS*,CLUB ESPORTIU',
  impuestos: 'AYUNTAMIENTO,AJUNTAMENT,AJ,-AEAT,-AGENCIA TRIBUTARIA,DIPUTACIO,ORGT,IMPUESTO*,IBI,DGT,JEFATURA*,COMISION*,-TGSS,TASA',
  suscripciones: 'NETFLIX*,SPOTIFY*,DISNEY,DISNEY PLUS,DISNEYPLUS,HBO,HBOMAX,HBO MAX,AMAZON PRIME,PRIME VIDEO,AMZNPRIME*,APPLE COM BILL,APPLE COM,ICLOUD,GOOGLE,YOUTUBE*,OPENAI,CHATGPT,CLAUDE AI,ANTHROPIC,PLAYSTATION*,DAZN,FILMIN,AUDIBLE,MICROSOFT*,ADOBE',
  super: 'MERCADONA,BONPREU,ESCLAT,CONSUM,CAPRABO,CONDIS,LIDL,ALDI,CARREFOUR*,ALCAMPO,EROSKI,AMETLLER,AMETLLER ORIGEN,VERITAS,SORLI,PLUSFRESC,SUPERMERCAT*,SUPERMERCADO*,SUPER,HIPERCOR,SUPERCOR,FRUITES,FRUTERIA,FRUTAS,CARNISSERIA,CARNICERIA,PEIXATERIA,PESCADERIA,FORN,FLECA,PANADERIA,TOO GOOD TO GO',
  farmacia: 'FARMACIA*,PARAFARMACIA*,FCIA,CLINICA*,DENTAL,DENTISTA,OPTICA,HOSPITAL,PODOLOG*,FISIO*,PROMOFARMA,DOCMORRIS',
  transporte: 'REPSOL,CEPSA,MOEVE,GALP,BP,SHELL,PETROCAT,PETRONOR,BALLENOIL,PLENOIL,PLENERGY,PETROPRIX,ESCLATOIL,BONAREA ENERGIA,GASOLINERA,ESTACION DE SERVICIO,ESTACIO DE SERVEI,CARBURANT*,PARKING,APARCAMENT*,APARCAMIENTO*,SABA,AUTOPISTA*,AUTOPISTES,PEAJE,TUNELS,TMB,RENFE,RODALIES,FGC,TAXI,CABIFY,UBER,BOLT,TALLER*,NORAUTO,MIDAS,FEU VERT,ITV,ELECTROMAPS',
  restaurantes: 'RESTAURANT*,REST,BAR,CAFE,CAFETERIA,CERVECERIA,BRASERIA,PIZZERIA,PIZZA,GLOVO*,JUST EAT,UBER EATS,UBEREATS,DELIVEROO,MCDONALD*,MC DONALDS,BURGER*,KFC,TELEPIZZA,DOMINO*,VIENA,STARBUCKS,FOSTER*,GOIKO,TACO BELL,PANS,FRANKFURT,SUSHI,KEBAB,GELAT*,HELADERIA',
  ropa: 'ZARA,H M,HM,MANGO,PRIMARK,KIABI,LEFTIES,BERSHKA,STRADIVARIUS,PULL BEAR,PULL AND BEAR,SPRINGFIELD,CORTEFIEL,OYSHO,SHEIN,ZALANDO*,VINTED,SPRINTER,C A,JD SPORTS,FOOT LOCKER,TEZENIS,CALZEDONIA,ZAPATOS,CALZADOS',
  compras: 'AMAZON*,AMZN*,ALIEXPRESS,TEMU*,EBAY,WALLAPOP,EL CORTE INGLES,FNAC,MEDIAMARKT,MEDIA MARKT,PCCOMPONENTES,DECATHLON,ACTION,TEDI,NORMAL,FLYING TIGER,TIGER,PAYPAL,DRUNI,PRIMOR,SEPHORA,ABACUS,CASA DEL LIBRO,CORREOS,BAZAR',
  ocio: 'BOOKING*,AIRBNB,RYANAIR,VUELING,IBERIA,EDREAMS,HOTEL,CAMPING,CINE,CINEMA*,CINES,CINESA,YELMO,TICKETMASTER,ENTRADAS,STEAM,STEAMGAMES,NINTENDO,PORTAVENTURA,TIBIDABO,MUSEU,MUSEO,ZOO',
  hogar: 'IKEA,LEROY MERLIN,BAUHAUS,BRICO*,OBRAMAT,CONFORAMA,FERRETERIA,SERVEI ESTACIO',
  bizum: 'BIZUM', efectivo: '-REINTEGRO*,-CAJERO,-DISPOSICION*,-RETIRADA*,+INGRESO EFECTIVO',
  emergencia: 'TRADE REPUBLIC*', indexado: 'MYINVESTOR*,MY INVESTOR,INDEXA*,FINIZENS,DEGIRO,COINBASE,BINANCE,BIT2ME',
  nomina: '+NOMINA*', ingreso: '+AEAT,+AGENCIA TRIBUTARIA,+DEVOLUCION TRIBUTARIA,+ICAEN,+ABONO INTERESES,+PRESTACION*,+TGSS'
};
const norm = s => ' ' + String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim() + ' ';
const hit = (n, p) => p.endsWith('*') ? n.includes(' ' + p.slice(0, -1)) : n.includes(' ' + p + ' ');
const RULES0 = [];
for (const cat in BUILTIN) for (let p of BUILTIN[cat].split(',')) {
  const s = p[0] === '+' || p[0] === '-' ? p[0] : ''; if (s) p = p.slice(1);
  RULES0.push({ p, s, cat });
}
RULES0.sort((a, b) => b.p.length - a.p.length);
const sameAmt = (a, b) => Math.abs(a - b) < 0.005;

/* Quita lo que añade el banco y deja el nombre del comercio. */
function clean(c) {
  let t = String(c || '').replace(/\s+/g, ' ').trim();
  const u = t;
  t = t.replace(/^(COMPRA|PAGO|DEVOL\w*\.? ?(COMPRA)?|ANUL\w*\.? ?(COMPRA)?)\s*(CON|EN|DE)?\s*(TARJ\w*\.?)\s*(CREDITO|DEBITO)?\s*[\dX*]*\s*/i, '')
       .replace(/^(ADEUDO|CARGO|PAGO)?\s*(DE\s+)?(RECIBO|DOMICILIACION|ADEUDO)\s*(DE\s+)?(SEPA)?\s*[:\-]?\s*/i, '')
       .replace(/^(TARJETA|TARJ\.?)\s*[\dX*]{4,}\s*/i, '').replace(/^\d{4,}[X*\d]*\s*/, '').trim();
  return t || u;
}
/* Trozo contiguo que identifica al comercio y sirve de regla. */
function merchant(c) {
  let t = clean(c); const person = /^(BIZUM|TRANSF|TRASPASO)/i.test(t);
  if (!person) { const i = t.search(/\s?-\s?|\s{2,}|,|(?<=\w)\*\s/); if (i > 3) t = t.slice(0, i); }
  const w = norm(t).trim().split(' '); const out = [];
  for (const x of w) { if (/\d{3,}/.test(x) || /^\d+$/.test(x)) { if (out.length) break; else continue; } out.push(x); if (out.length >= (person ? 6 : 3)) break; }
  while (out.length > 1 && /^(DE|DEL|LA|EL|EN|A|DA)$/.test(out[out.length - 1])) out.pop();
  return out.join(' ') || norm(t).trim();
}
/* Un número suelto o una población no identifican a un comercio: no pueden convertirse en regla. */
const PLACES = new Set('BARCELONA,MADRID,VALENCIA,SEVILLA,TARRAGONA,GIRONA,LLEIDA,CORBERA,CASTELLDEFELS,GAVA,MARTORELL,SITGES,VILADECANS,SABADELL,TERRASSA,BADALONA,HOSPITALET,CORNELLA,MOLINS,VALLIRANA,CERVELLO,VILAFRANCA,ESPARREGUERA,ABRERA,LUXEMBOURG,LUXEMBURGO,AMSTERDAM,DUBLIN,LONDON,PARIS,BERLIN,ESPANA,SPAIN,ES,ESP,SANT,SANTA,DE,DEL,LA,EL,L,LL,LLOBREGAT,REI,BOI,ANDREU,FELIU,VICENC'.split(','));
const weak = k => { const w = norm(k).trim().split(' '); return !w.some(x => /[A-Z]{2}/.test(x) && !PLACES.has(x)); };
/* Demasiado amplia: también aparece en conceptos de otros comercios. */
const broad = (k, all) => weak(k) || all.some(t => hit(t._n || (t._n = norm(t.c)), k) && !(' ' + merchant(t.c) + ' ').startsWith(' ' + k + ' '));
function classify(t, rules) {
  if (t.cat && t.cat !== 'sin') return t.cat;
  const n = t._n || (t._n = norm(t.c));
  if (/ TRANSF/.test(n)) {
    if (/OPEN.*BANK/.test(n)) return 'suministros';
    if (/TRADE.*REPUBLIC/.test(n)) return 'emergencia';
    if (/MY.*INVESTOR/.test(n)) return 'indexado';
  }
  for (const r of rules) if ((r.amt == null || sameAmt(r.amt, t.a)) && (!r.s || (r.s === '+') === (t.a > 0)) && (!r.p || hit(n, r.p)) && (r.p || r.amt != null)) return r.cat;
  if (t.cat) return t.cat;
  for (const r of RULES0) if ((!r.s || (r.s === '+') === (t.a > 0)) && hit(n, r.p)) return r.cat;
  return 'sin';
}
/* Reglas del usuario: antes las que fijan importe, luego las más concretas. */
const sortRules = o => Object.values(o).filter(r => !r.del && (!r.p || /[a-z]/i.test(r.p))).map(r => ({ ...r, p: r.p ? norm(r.p.replace('*', '')).trim() + (r.p.endsWith('*') ? '*' : '') : '' }))
  .sort((a, b) => (b.amt != null) - (a.amt != null) || b.p.length - a.p.length);

function num(v) {
  if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) / 100 : null;
  let s = String(v == null ? '' : v).replace(/[\s\u00a0€]|EUR/gi, '').replace(/[−–]/g, '-');
  if (!/\d/.test(s)) return null;
  let neg = false; if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); } if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
  if (!/^[+-]?[\d.,']+$/.test(s)) return null;
  const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c >= 0 && d >= 0) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c >= 0) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (d >= 0 && (s.split('.').length > 2 || /\.\d{3}$/.test(s))) s = s.replace(/\./g, '');
  const x = parseFloat(s.replace(/'/g, '')); return isNaN(x) ? null : Math.round((neg ? -x : x) * 100) / 100;
}
const p2 = x => String(x).padStart(2, '0');
function date(v) {
  let y, m, d;
  if (typeof v === 'number') { if (v < 36526 || v > 73050) return null; const t = new Date(Math.round((Math.floor(v) - 25569) * 864e5)); return t.toISOString().slice(0, 10); }
  const s = String(v == null ? '' : v).trim(); let k;
  if ((k = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/))) [, y, m, d] = k;
  else if ((k = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/))) { [, d, m, y] = k; if (y.length === 2) y = '20' + y; }
  else return null;
  if (+m < 1 || +m > 12 || +d < 1 || +d > 31) return null;
  return y + '-' + p2(m) + '-' + p2(d);
}
function hash(s) { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); }

function parseN43(txt) {
  const out = []; let cur = null;
  const ymd = s => date('20' + s.slice(0, 2) + '-' + s.slice(2, 4) + '-' + s.slice(4, 6));
  for (const l of txt.split(/\r?\n/)) {
    const k = l.slice(0, 2);
    if (k === '22') { const d = ymd(l.slice(10, 16)), a = parseInt(l.slice(28, 42), 10) / 100; cur = null;
      if (d && isFinite(a)) out.push(cur = { d, a: l[27] === '1' ? -a : a, c: '', alt: (l.slice(52, 64).trim() + ' ' + l.slice(64, 80).trim()).trim(), s: null }); }
    else if (k === '23' && cur) cur.c = (cur.c + ' ' + l.slice(4, 42).trim() + ' ' + l.slice(42, 80).trim()).trim();
    else if (k === '11' || k === '33') cur = null;
  }
  out.forEach(t => { t.c = (t.c || t.alt || 'Movimiento').replace(/\s+/g, ' '); delete t.alt; });
  return out;
}
function fromRows(rows) {
  const H = c => norm(c).trim();
  let h = -1, col = {};
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const r = (rows[i] || []).map(H); const f = re => r.findIndex(x => re.test(x));
    const c = { d: f(/^(F|FECHA)( DE)? OPER/), a: f(/^(IMPORTE|AMOUNT|CANTIDAD)/), c: f(/^(CONCEPTO|DESCRIP|MOVIMIENTO|DETALLE)/), s: f(/^(SALDO|BALANCE)/), neg: f(/^(CARGO|DEBE|GASTO)/), pos: f(/^(ABONO|HABER|INGRESO)/), st: f(/^(STATE|ESTADO)$/), r: f(/^REFERENCIA/) };
    if (c.d < 0) c.d = f(/^(COMPLETED DATE|FECHA DE FINAL)/); if (c.d < 0) c.d = f(/^(FECHA|DATE|F VALOR|STARTED DATE)/);
    if (c.d >= 0 && (c.a >= 0 || (c.neg >= 0 && c.pos >= 0))) { h = i; col = c; break; }
  }
  if (h < 0) { /* sin cabecera (TXT de Sabadell): se deduce por el contenido */
    const r = rows.find(r => r && r.length >= 3 && r.some(x => date(x)) && r.some(x => typeof x === 'string' && !date(x) && num(x) === null && /[a-z]{3}/i.test(x)));
    if (!r) return null;
    const c = r.findIndex(x => typeof x === 'string' && !date(x) && num(x) === null && /[a-z]{3}/i.test(x));
    const n = r.map((x, i) => i).filter(i => i !== c && !date(r[i]) && num(r[i]) !== null && (typeof r[i] === 'number' || /[.,]\d{1,2}$/.test(String(r[i]).trim())));
    if (!n.length) return null;
    col = { d: r.findIndex(x => date(x)), c, a: n[0], s: n.length > 1 ? n[1] : -1, neg: -1, pos: -1, st: -1, r: -1 };
  }
  const out = []; let bad = 0;
  for (const r of rows.slice(h + 1)) {
    if (!r || !r.length) continue;
    const d = date(r[col.d]); let a = col.a >= 0 ? num(r[col.a]) : null;
    if (col.a < 0) { const n = num(r[col.neg]), p = num(r[col.pos]); a = n ? -Math.abs(n) : p; }
    if (!d || a === null) { if (d || (a !== null && r.filter(x => x !== '' && x != null).length > 3)) bad++; continue; }
    if (col.st >= 0 && /REVERT|DECLIN|PENDING|PENDIENTE|CANCEL/i.test(r[col.st])) continue;
    if (!a) continue;
    let c = String(col.c >= 0 && r[col.c] != null ? r[col.c] : '').replace(/\s+/g, ' ').trim(); if (!c && col.r >= 0) c = String(r[col.r] || '').trim();
    out.push({ d, a, c: c || 'Movimiento', s: col.s >= 0 ? num(r[col.s]) : null });
  }
  return { list: out, bad };
}
function split(line, sep) { const o = []; let c = '', q = false; for (let i = 0; i < line.length; i++) { const x = line[i]; if (x === '"') { if (q && line[i + 1] === '"') { c += '"'; i++; } else q = !q; } else if (x === sep && !q) { o.push(c); c = ''; } else c += x; } o.push(c); return o; }

/* Devuelve {list, fmt, bad, check}. check: true si los saldos del banco cuadran con los importes. */
function parse(buf, XLSX) {
  const u8 = new Uint8Array(buf); const sig = [...u8.slice(0, 4)].map(x => x.toString(16).padStart(2, '0')).join('');
  if (sig === '25504446') throw Error('Es un PDF. Descarga el extracto en Excel, TXT o Norma 43.');
  let res, fmt;
  const viaX = () => { const wb = XLSX.read(u8, { type: 'array', raw: true, cellDates: false }); let best = null;
    for (const n of wb.SheetNames) { const r = fromRows(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' })); if (r && (!best || r.list.length > best.list.length)) best = r; } return best; };
  if (sig === 'd0cf11e0' || sig.startsWith('504b')) { fmt = 'xls'; res = viaX(); }
  else {
    let txt; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) { txt = new TextDecoder('windows-1252').decode(u8); }
    txt = txt.replace(/^\ufeff/, '');
    if (/^\s*<(\?xml|!doctype|html|table|meta)/i.test(txt)) { fmt = 'xls'; res = viaX(); }
    else if (/^11\d{18}/.test(txt) && /(^|\n)22/.test(txt)) { fmt = 'n43'; res = { list: parseN43(txt), bad: 0 }; }
    else { fmt = 'txt'; const ls = txt.split(/\r?\n/).filter(l => l.trim()); let best = null;
      for (const sep of ['|', ';', '\t', ',']) { if (!ls.some(l => l.includes(sep))) continue; const r = fromRows(ls.map(l => split(l, sep))); if (r && (!best || r.list.length > best.list.length)) best = r; } res = best; }
  }
  if (!res || !res.list.length) throw Error('No encuentro movimientos. El fichero debe tener al menos fecha, concepto e importe.');
  let l = res.list; const eq = (x, y) => Math.abs(x - y) < 0.006;
  const S = l.every(t => t.s != null) && l.length > 1; let up = 0, dn = 0;
  if (S) for (let i = 1; i < l.length; i++) { if (eq(l[i - 1].s + l[i].a, l[i].s)) up++; if (eq(l[i].s + l[i - 1].a, l[i - 1].s)) dn++; }
  if (S && up !== dn ? dn > up : l[0].d > l[l.length - 1].d) l = l.slice().reverse();
  const occ = {}, ord = {};
  for (const t of l) { const k = t.d + '|' + t.a.toFixed(2) + '|' + norm(t.c).replace(/ /g, ''); occ[k] = (occ[k] || 0) + 1; t.id = hash(k + '|' + occ[k]); t.o = ord[t.d] = (ord[t.d] || 0) + 1; }
  return { list: l, fmt, bad: res.bad, check: S ? Math.max(up, dn) === l.length - 1 : null };
}
/* Dos formatos del mismo banco comparten alguna palabra del concepto; dos bancos distintos, no. */
const alike = (a, b) => { const w = norm(clean(b)); return norm(clean(a)).trim().split(' ').some(x => x.length > 3 && /[A-Z]/.test(x) && w.includes(' ' + x + ' ')); };
/* Añade solo lo nuevo. Entiende el mismo movimiento aunque venga de otro formato. */
function addTx(state, parsed, now) {
  const ids = new Set(parsed.list.map(t => t.id)); const cross = {};
  for (const t of Object.values(state.tx)) if (!t.del && t.f !== parsed.fmt && !ids.has(t.id)) (cross[t.d + '|' + t.a] = cross[t.d + '|' + t.a] || []).push(t);
  const added = []; let dup = 0;
  for (const t of parsed.list) {
    const e = state.tx[t.id]; if (e && e.del !== 2) { dup++; if (e.s == null && t.s != null) { e.s = t.s; e.o = t.o; e.u = now; } continue; }
    const c = cross[t.d + '|' + t.a], i = !e && c ? c.findIndex(x => alike(x.c, t.c)) : -1; if (i >= 0) { const x = c.splice(i, 1)[0]; dup++; if (x.s == null && t.s != null) { x.s = t.s; x.o = t.o; x.u = now; } continue; }
    const n = { id: t.id, d: t.d, c: t.c, a: t.a, o: t.o, f: parsed.fmt, u: now }; if (t.s != null) n.s = t.s;
    state.tx[t.id] = n; added.push(t.id);
  }
  return { added, dup };
}
const KEYS = ['tx', 'rules', 'cats', 'caps', 'goals', 'loans'];
const empty = () => ({ v: 1, tx: {}, rules: {}, cats: {}, caps: {}, goals: {}, loans: {} });
const strip = o => { const r = {}; for (const k of Object.keys(o).sort()) if (k[0] !== '_') r[k] = o[k]; return r; };
function merge(a, b) {
  const r = empty();
  for (const k of KEYS) { const A = a[k] || {}, B = b[k] || {};
    for (const id of new Set([...Object.keys(A), ...Object.keys(B)])) { if (id === '__proto__') continue; const x = A[id], y = B[id];
      r[k][id] = !x ? y : !y ? x : (x.u || 0) !== (y.u || 0) ? ((x.u || 0) > (y.u || 0) ? x : y) : JSON.stringify(strip(x)) >= JSON.stringify(strip(y)) ? x : y; } }
  return r;
}
const dump = s => { const r = { v: 1 }; for (const k of KEYS) { r[k] = {}; for (const id of Object.keys(s[k] || {}).sort()) r[k][id] = strip(s[k][id]); } return JSON.stringify(r); };
function catMap(state) { const m = { sin: { id: 'sin', n: 'Sin clasificar', g: 'sin' } }; for (const [id, n, g] of CATS) m[id] = { id, n, g };
  for (const c of Object.values(state.cats)) { if (c.del) continue; m[c.id] = { id: c.id, n: c.n, g: GROUPS[c.g] ? c.g : 'caprichos' }; } return m; }
/* Totales por mes. Las devoluciones restan del gasto; lo que vuelve del ahorro resta del ahorro. */
function months(state) {
  const cats = catMap(state), rules = sortRules(state.rules), M = {}, all = [];
  for (const t of Object.values(state.tx)) { if (t.del) continue; let k = classify(t, rules); if (!cats[k]) k = 'sin'; t._k = k; all.push(t);
    const m = M[t.d.slice(0, 7)] = M[t.d.slice(0, 7)] || { inc: 0, out: 0, sav: 0, g: {}, c: {}, n: 0 }; m.n++;
    let g = cats[k].g; const v = Math.round(t.a * 100); if (g === 'nada') continue;
    if (g === 'ingreso' || (g === 'sin' && v > 0)) { m.inc += v; m.c['+' + k] = (m.c['+' + k] || 0) + v; continue; }
    m.c[k] = (m.c[k] || 0) - v; m.g[g] = (m.g[g] || 0) - v; if (g === 'ahorro') m.sav -= v; else m.out -= v; }
  for (const m of Object.values(M)) { m.inc /= 100; m.out /= 100; m.sav /= 100; for (const o of [m.g, m.c]) for (const k in o) o[k] /= 100; m.left = Math.round((m.inc - m.out - m.sav) * 100) / 100; }
  all.sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : (b.o || 0) - (a.o || 0));
  return { M, all, cats, rules };
}
const L = { GROUPS, SPEND, CATS, KEYS, norm, hit, clean, merchant, weak, broad, classify, sortRules, num, date, hash, parse, addTx, empty, merge, dump, months };
if (typeof module !== 'undefined') module.exports = L; else root.L = L;
})(typeof self !== 'undefined' ? self : this);
