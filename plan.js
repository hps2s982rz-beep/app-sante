/* Programmes, adaptation et séances. Fonctions pures : aucun accès à l'écran ni au stockage.
   Le programme n'est pas figé : il est recalculé à partir des réglages et de l'historique.
   Supprimer une séance de l'historique annule donc aussi ses effets. */
(root => {
'use strict';
const date = s => { const [a, b, c] = s.split('-'); return new Date(+a, b - 1, +c, 12); };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (s, n) => { const d = date(s); d.setDate(d.getDate() + n); return iso(d); };
const dow = s => (date(s).getDay() + 6) % 7;
const monday = s => shift(s, -dow(s));
const floor = (v, st) => Math.round(Math.floor(v / st + 1e-6) * st * 100) / 100;
const fam = s => s === 'trail' ? 'course' : s;

/* Distances : km en course et à vélo, mètres en natation. */
const TYPES = {
  course: { n: 'Course à pied', goals: { c5: ['5 km', { course: 5 }], c10: ['10 km', { course: 10 }], c21: ['Semi-marathon', { course: 21.1 }] } },
  natation: { n: 'Natation', goals: { n1: ['Nager 1 000 m', { natation: 1000 }], n15: ['Nager 1 500 m', { natation: 1500 }], n3: ['Nager 3 000 m', { natation: 3000 }] } },
  velo: { n: 'Vélo', goals: { v40: ['40 km', { velo: 40 }], v80: ['80 km', { velo: 80 }], v120: ['120 km', { velo: 120 }] } },
  tri: { n: 'Triathlon', goals: { xs: ['XS (400 m, 10 km, 2,5 km)', { natation: 400, velo: 10, course: 2.5 }], s: ['S (750 m, 20 km, 5 km)', { natation: 750, velo: 20, course: 5 }], m: ['M (1 500 m, 40 km, 10 km)', { natation: 1500, velo: 40, course: 10 }] } },
  muscu: { n: 'Musculation', goals: { muscle: ['Muscle et perte de gras', {}], force: ['Force', {}] } }
};
const GROW = { course: 1.1, velo: 1.15, natation: 1.15 };
const MINI = { course: 2, velo: 10, natation: 200 };
// Allures de départ par niveau, remplacées par celles de l'utilisateur dès qu'il note ses distances.
const PACE = { course: [7.5, 6.5, 5.5], velo: [3.3, 2.7, 2.3], natation: [.03, .024, .019] };
const step = (f, v) => f === 'natation' ? 25 : f === 'velo' ? 1 : v >= 10 ? .5 : .1;
const load = s => s.min * [3, 5, 8][s.effort ?? 1];

function pace(f, level, hist, before, own) {
  const h = hist.filter(x => fam(x.sport) === f && x.dist > 0 && x.min > 0 && x.d < before).slice(-3);
  return h.length ? h.reduce((a, x) => a + x.min, 0) / h.reduce((a, x) => a + x.dist, 0) : own || PACE[f][level];
}

/* ---------- Construction et adaptation ---------- */
function simulate(plan, hist, today) {
  hist = hist.filter(h => h.sport !== 'mobilite').sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  const goal = TYPES[plan.type].goals[plan.goal][1], fams = Object.keys(goal), lv = plan.level;
  const first = monday(plan.start);  // la première semaine peut être partielle
  const all = [], weeks = [], proj = [], moves = plan.moves || {}, skips = plan.skips || {}, keep = plan.keep || {};
  const taperN = !fams.length ? 0 : plan.weeks >= 10 ? 2 : 1;
  let reached = true, mu = 0;
  for (let i = 0; i < plan.weeks; i++) {
    const ws = shift(first, 7 * i), we = shift(ws, 6), left = plan.weeks - i;
    const taper = left <= taperN, last = left === 1 && fams.length > 0, deload = !taper && i % 4 === 3;
    const W = { i, start: ws, end: we, deload, taper, notes: [], long: {} };
    const P = {}, X = {}, ratio = {};
    for (const f of fams) {
      P[f] = pace(f, lv, hist, ws < today ? ws : shift(today, 1), plan.pace?.[f]);
      const base = Math.max(plan.base[f] || 0, MINI[f]), from = shift(ws, -30);
      const seen = [...hist, ...proj].filter(h => fam(h.sport) === f && h.d < ws && h.d >= from);
      const vals = seen.map(h => h.dist || h.min / P[f]);
      if (first >= from) vals.push(base);
      let L = vals.length ? Math.max(...vals) : base;
      const idle = i >= 2 && !seen.some(h => h.d >= shift(ws, -14));
      if (idle) { L *= .8; if (ws <= today) W.notes.push(`Reprise en douceur en ${NAME[f]} : rien de noté depuis deux semaines.`); }
      const hard = hist.some(h => fam(h.sport) === f && h.feel === 2 && h.d < ws && h.d >= shift(ws, -7));
      if (hard && !deload && !taper) W.notes.push(`Distance maintenue en ${NAME[f]} : une séance t’a paru très dure.`);
      const peak = Math.max(goal[f] / (f === 'natation' ? 1 : GROW[f]), base);
      let x = Math.min(peak, i === 0 || hard || idle ? L : L * GROW[f]);
      if (deload) x = Math.min(peak, L) * .7;
      if (taper) x = Math.min(peak, L) * (left === 2 ? .6 : .5);
      X[f] = Math.max(floor(x, step(f, x)), f === 'natation' ? 200 : f === 'velo' ? 5 : 1);
      ratio[f] = L / peak;
      if (last) { const max = L * GROW[f]; if (max + step(f, max) < goal[f]) reached = false; P[f + '_ev'] = Math.min(goal[f], floor(max + step(f, max), step(f, max))); }
      W.long[f] = X[f];
    }

    /* Séances de la semaine */
    const days = [...plan.days].sort((a, b) => a - b), nM = fams.length ? plan.muscu : Math.min(days.length, 4);
    const nE = fams.length ? Math.min(days.length - nM, plan.type === 'tri' ? 6 : 4) : 0;
    let E = plan.type === 'tri'
      ? [['velo', 'long'], ['course', 'long'], ['natation', 'long'], ['natation', 'qual'], ['course', 'qual'], ['velo', 'fac']]
      : fams.length ? [[fams[0], 'long'], [fams[0], 'qual'], [fams[0], 'fac'], [fams[0], 'fac']] : [];
    E = E.slice(0, nE).map(([f, k]) => [f, k === 'qual' && lv === 0 && i < 3 ? 'fac' : k]);
    const weak = fams.length ? [...fams].sort((a, b) => ratio[a] - ratio[b])[0] : null;
    const kI = E.findIndex(e => e[0] === weak && e[1] === 'long');
    const kE = kI >= 0 ? E.splice(kI, 1)[0] : null;
    const keyDay = days.includes(6) ? 6 : days.includes(5) ? 5 : days[days.length - 1];
    const M = Array.from({ length: nM }, () => ['muscu', mu++ % 2 ? 'B' : 'A']);
    if (last) M.splice(1);                       // semaine de l'objectif : une seule séance légère
    const mix = [], rest = kE ? days.filter(d => d !== keyDay) : days;
    while (E.length || M.length) { if (E.length) mix.push(E.shift()); if (M.length) mix.push(M.shift()); }
    // Sans muscu, étaler les séances sur les jours disponibles
    const slots = mix.map((e, j) => [rest[mix.length < rest.length ? Math.floor(j * rest.length / mix.length) : j], e]);
    if (kE && !last) slots.push([keyDay, kE]);
    let S = slots.filter(s => s[0] != null).map(([d, [f, k]], j) => {
      const s = { id: `${i}-${j}`, w: i, date: shift(ws, d), sport: f, kind: k, main: !!kE && !last && f === kE[0] && k === 'long' && d === keyDay, status: 'prevu' };
      if (f === 'muscu') { s.sets = fams.length ? 3 : deload ? 2 : i < 2 ? 3 : 4; s.min = 50; s.effort = 1; }
      else {
        const r = k === 'long' ? 1 : f === 'natation' ? .8 : .6;
        const v = X[f] * r; s.dist = Math.max(floor(v, step(f, v)), f === 'natation' ? 200 : 1);
        s.min = Math.max(10, Math.round(s.dist * P[f] / 5) * 5); s.effort = k === 'qual' ? 2 : k === 'long' ? 1 : 0; s.walk = f === 'course' && !(plan.base.course > 0) && i < 6;
        s.brick = plan.type === 'tri' && f === 'velo' && k === 'long' && i >= plan.weeks / 2 && !taper;
      }
      return s;
    });
    const evDay = plan.date && plan.date >= ws && plan.date <= we ? plan.date : shift(ws, keyDay);
    if (last) S = S.filter(s => s.date < evDay);
    if (last) fams.forEach((f, j) => S.push({ id: `${i}-ev${j}`, w: i, date: evDay, sport: f, kind: 'event', main: true, status: 'prevu', dist: P[f + '_ev'], full: P[f + '_ev'] >= goal[f], min: Math.round(P[f + '_ev'] * P[f] / 5) * 5, effort: 2 }));
    S = S.filter(s => s.date >= plan.start);
    for (const s of S) { if (moves[s.id] && moves[s.id] >= ws && moves[s.id] <= we) { s.date = moves[s.id]; s.moved = true; } if (skips[s.id]) s.status = 'retire'; }

    if (ws <= today) {
      const H = hist.filter(h => h.d >= ws && h.d <= we && h.d >= plan.start), free = [];
      const done = (s, h) => { s.status = 'fait'; s.by = h.id; s.doneOn = h.d; };
      for (const h of H) { const s = h.pid && S.find(s => s.id === h.pid && s.status !== 'fait' && fam(s.sport) === fam(h.sport)); if (s && h.plan === plan.id) done(s, h); else free.push(h); }
      const extra = [];
      for (const h of free) {
        const c = S.filter(s => s.status === 'prevu' && fam(s.sport) === fam(h.sport) && (h.dist && s.dist ? h.dist / s.dist : h.min / s.min) >= .5)
          .sort((a, b) => (b.date === h.d) - (a.date === h.d) || Math.abs(a.min - h.min) - Math.abs(b.min - h.min));
        if (c[0]) done(c[0], h); else extra.push(h);
      }
      const open = s => {
        const from = today > ws ? today : ws, ok = [];
        for (let d = from; d <= we; d = shift(d, 1)) if (!S.some(q => q !== s && q.status === 'prevu' && q.date === d) && !H.some(h => h.d === d)) ok.push(d);
        return ok;
      };
      const move = (s, why, after) => {
        const o = open(s).filter(d => !after || d > after), d = o.find(d => plan.days.includes(dow(d))) || o[0];
        if (!d) return false; s.from = s.date; s.date = d; s.note = why; return true;
      };
      for (const h of extra) {
        const n = NAME[h.sport] || h.sport, same = S.find(s => s.status === 'prevu' && s.date === h.d && !keep[s.id] && s.kind !== 'event');
        if (same) { if (!(same.main && move(same, `Déplacée : tu as fait ${ART[h.sport]} ce jour-là.`, h.d))) { same.status = 'remplace'; same.note = `Remplacée par ${ART[h.sport]}.`; } }
        else {
          const easy = S.find(s => s.status === 'prevu' && s.date > h.d && !s.main && s.kind === 'fac' && !keep[s.id] && load(h) >= .6 * load(s));
          if (easy) { easy.status = 'remplace'; easy.note = `Retirée : ta séance de ${n} compte dans la charge de la semaine.`; }
        }
        if (h.effort === 2 || h.min >= 90) {
          const next = S.find(s => s.status === 'prevu' && s.date === shift(h.d, 1) && !keep[s.id] && (s.main || s.kind === 'qual') && s.kind !== 'event');
          if (next?.kind === 'qual') { next.kind = 'fac'; next.effort = 0; next.light = true; next.note = `Allégée : grosse séance de ${n} la veille.`; }
          else if (next) move(next, `Décalée : grosse séance de ${n} la veille.`, next.date);
        }
      }
      for (const s of S) if (s.status === 'prevu' && s.date < today) {
        if (!(s.main && s.kind !== 'event' && move(s, 'Reportée : c’est la séance importante de la semaine.'))) s.status = 'manque';
      }
    }
    if (we >= today) for (const s of S) if (s.status === 'prevu' && s.date >= today && s.dist) proj.push({ d: s.date, sport: s.sport, dist: s.dist, min: s.min });
    S.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    all.push(...S); weeks.push(W);
  }
  return { sessions: all, weeks, reached, first, end: shift(first, 7 * plan.weeks - 1) };
}
const NAME = { course: 'course', trail: 'trail', muscu: 'musculation', natation: 'natation', padel: 'padel', velo: 'vélo', surf: 'surf', ski: 'ski' };
const ART = { course: 'de la course', trail: 'du trail', muscu: 'de la musculation', natation: 'de la natation', padel: 'du padel', velo: 'du vélo', surf: 'du surf', ski: 'du ski' };

// Nombre de semaines pour finir à la date choisie
const weeksTo = (start, d) => Math.round((date(monday(d)) - date(monday(start))) / 6048e5) + 1;
function minWeeks(plan, hist, today) {
  if (plan.type === 'muscu') return 8;
  const f = monday(plan.start);
  const now = Math.floor((date(today) - date(f)) / 6048e5 + .01) + 1;
  for (let k = Math.max(4, now); k <= 40; k++) if (simulate({ ...plan, date: null, weeks: k }, hist, today).reached) return k;
  return null;
}

/* ---------- Musculation ---------- */
const H = 'Haltères', B = 'Barre et disques', BN = 'Banc', MA = 'Machines', T = 'Barre de traction', EL = 'Élastiques', K = 'Kettlebell';
// [nom, matériel nécessaire, chargé ?, consigne]
const EXO = {
  squat: [['Squat à la barre', [B], 1, 'Dos droit, descends cuisses parallèles au sol.'], ['Presse à cuisses', [MA], 1, 'Garde le bas du dos collé au dossier.'], ['Goblet squat haltère', [H], 1, 'Haltère contre la poitrine, coudes entre les genoux.'], ['Goblet squat kettlebell', [K], 1, 'Kettlebell contre la poitrine.'], ['Squat', [], 0, 'Descends en 3 secondes.']],
  hinge: [['Soulevé de terre roumain à la barre', [B], 1, 'Hanches en arrière, dos plat, barre près des jambes.'], ['Soulevé de terre roumain haltères', [H], 1, 'Hanches en arrière, dos plat.'], ['Soulevé de terre kettlebell', [K], 1, 'Hanches en arrière, dos plat.'], ['Leg curl', [MA], 1, 'Reviens lentement.'], ['Pont fessier sur une jambe', [], 0, 'Reps par jambe. Serre en haut 2 secondes.']],
  pushH: [['Développé couché à la barre', [B, BN], 1, 'Omoplates serrées. Fais-toi assurer ou garde les sécurités.'], ['Développé couché haltères', [H, BN], 1, 'Omoplates serrées, coudes à 45 degrés.'], ['Développé machine', [MA], 1, 'Poignées à hauteur de poitrine.'], ['Pompes', [], 0, 'Corps gainé. Sur les genoux si besoin.']],
  pullH: [['Rowing haltère', [H], 1, 'Reps par bras. Tire vers la hanche.'], ['Rowing à la barre', [B], 1, 'Buste penché, dos plat.'], ['Rowing machine', [MA], 1, 'Serre les omoplates.'], ['Rowing élastique', [EL], 0, 'Élastique fixé solidement devant toi.'], ['Superman', [], 0, 'Allongé sur le ventre, tiens 2 secondes en haut.']],
  pushV: [['Développé épaules haltères', [H], 1, 'Ventre serré, sans cambrer.'], ['Développé militaire', [B], 1, 'Ventre serré, sans cambrer.'], ['Développé épaules machine', [MA], 1, 'Dos collé au dossier.'], ['Développé épaules élastique', [EL], 0, 'Élastique sous les pieds.'], ['Pompes piquées', [], 0, 'Hanches hautes, tête vers le sol.']],
  pullV: [['Tractions', [T], 0, 'Aide-toi d’un élastique ou fais la descente lente si besoin.'], ['Tirage vertical', [MA], 1, 'Tire vers le haut de la poitrine.'], ['Tirage vertical élastique', [EL], 0, 'Élastique fixé solidement en hauteur.'], ['Y-T-W au sol', [], 0, 'Allongé sur le ventre, bras en Y, T puis W.']],
  lunge: [['Fentes arrière haltères', [H], 1, 'Reps par jambe.'], ['Fentes arrière', [], 0, 'Reps par jambe, genou près du sol.']],
  core: [['Planche', [], 2, 'Bassin aligné, respire.'], ['Dead bug', [], 0, 'Reps par côté, bas du dos au sol.']]
};
const FULL = [H, B, BN, MA, T, EL, K];
const PAT = { A: ['squat', 'pushH', 'pullH', 'lunge', 'core'], B: ['hinge', 'pullV', 'pushV', 'squat', 'core'] };
function exos(kind, equip, { goal = 'muscle', sets = 3, min = 60, tired = false, hist = [] } = {}) {
  let list = PAT[kind]; if (tired) sets = Math.max(2, sets - 1);
  const per = goal === 'force' ? 3.2 : 2.5; let n = Math.max(3, Math.min(5, Math.floor((min - 8) / (sets * per))));
  if (n * sets * per + 8 > min + 5 && sets > 2) sets--;
  return list.slice(0, n).map((p, j) => {
    const c = EXO[p].filter(e => e[1].every(q => equip.includes(q)));
    const e = p === 'core' ? EXO.core[kind === 'A' ? 0 : 1] : c[0];
    const loaded = e[2] === 1, [lo, hi] = e[2] === 2 ? [30, 60] : loaded ? (goal === 'force' ? [5, 8] : [8, 12]) : [8, 20];
    const o = { n: e[0], sets: p === 'core' ? Math.min(3, sets) : sets, lo, hi, u: e[2] === 2 ? 's' : 'reps', rest: loaded && goal === 'force' ? 150 : loaded ? 90 : 60, tip: e[3], loaded };
    for (let q = hist.length - 1; q >= 0; q--) {
      const l = hist[q].ex?.find(z => z.n === e[0]); if (!l) continue;
      const up = l.r >= hi, inc = p === 'squat' || p === 'hinge' ? 5 : 2.5;
      o.last = l; o.kg = loaded && l.kg != null ? (up && !tired ? l.kg + inc : l.kg) : null; o.up = up; break;
    }
    return o;
  });
}

/* ---------- Contenu d'une séance ---------- */
const nf = (n, d = 1) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });
const distText = s => s.dist ? (fam(s.sport) === 'natation' ? `${nf(s.dist, 0)} m` : `${nf(s.dist)} km`) : '';
const KIND = { course: { long: 'Sortie longue', qual: 'Fractionné', fac: 'Footing facile' }, velo: { long: 'Sortie longue à vélo', qual: 'Intervalles à vélo', fac: 'Vélo facile' }, natation: { long: 'Natation endurance', qual: 'Natation rythme', fac: 'Natation facile' } };
function title(s) {
  if (s.kind === 'event') return `${s.full ? 'Objectif' : 'Test'} : ${NAME[s.sport]} ${distText(s)}`;
  if (s.sport === 'muscu') return `Musculation ${s.kind}`;
  if (s.sport === 'trail') return s.kind === 'qual' ? 'Côtes en trail' : 'Trail';
  if (s.sport === 'mobilite') return 'Mobilité';
  return KIND[s.sport]?.[s.kind] || { padel: 'Padel', surf: 'Surf', ski: 'Ski' }[s.sport];
}
function steps(s) {
  const f = fam(s.sport), m = s.min;
  if (f === 'muscu') return [];
  if (s.kind === 'event') return ['Pars plus lentement que tu n’en as envie, accélère dans le dernier tiers.', 'Arrête-toi en cas de douleur.'];
  if (f === 'course') {
    if (s.kind === 'qual') { const n = Math.max(3, Math.min(8, Math.floor((m - 15) / 4))), c = Math.max(3, Math.round((m - 4 * n) / 2)); return [`${c} min faciles`, `${n} fois : 2 min vite, 2 min en trottinant${s.sport === 'trail' ? ' (en côte si possible)' : ''}`, `${c} min faciles`]; }
    if (s.walk) return ['5 min de marche', `${Math.max(2, Math.floor((m - 10) / 4))} fois : 2 min de course lente, 2 min de marche`, '5 min de marche'];
    const a = [`${distText(s)}, environ ${m} min`, 'Allure où tu peux parler sans être essoufflé']; if (s.sport === 'trail') a.push('Marche dans les montées raides'); return a;
  }
  if (f === 'velo') {
    if (s.kind === 'qual') { const n = Math.max(2, Math.min(6, Math.floor((m - 20) / 7))), c = Math.max(5, Math.round((m - 7 * n) / 2)); return [`${c} min faciles`, `${n} fois : 4 min soutenues, 3 min faciles`, `${c} min faciles`]; }
    const a = [`${distText(s)}, environ ${m} min`, 'Effort facile, tu peux parler', ...(m >= 75 ? ['Bois régulièrement et emporte à manger'] : [])];
    if (s.brick) a.push('Enchaîne avec 10 min de course facile, pour habituer tes jambes'); return a;
  }
  if (f === 'natation') {
    const d = s.dist, len = d >= 1000 ? 100 : 50, calm = floor(d * .1, 25), warm0 = floor(d * .2, 25), tech = s.kind === 'fac' ? floor(d * .3, 50) : 0;
    const n = Math.max(1, Math.floor((d - calm - warm0 - tech) / len)), warm = d - calm - tech - n * len;
    return [`${warm} m faciles`, ...(tech ? [`${tech} m d’éducatifs : rattrapé, battements, respiration`] : []), `${n} × ${len} m ${s.kind === 'qual' ? 'rapides, 30 s de repos' : 'à allure régulière, 20 s de repos'}`, `${calm} m très faciles`];
  }
  if (s.sport === 'mobilite') { const r = Math.max(1, Math.round(m / 10)); return [`${r} tour${r > 1 ? 's' : ''} de 10 min, sans forcer`, 'Chat-vache : 1 min', 'Rotations du haut du dos, à quatre pattes : 1 min par côté', 'Fente basse, hanche en avant : 1 min 30 par côté', 'Squat profond tenu : 1 min', 'Genou vers le mur, talon au sol : 1 min par côté', 'Dos rond debout, jambes souples : 1 min']; }
  return [{ padel: '10 min d’échauffement : déplacements, épaules, échanges', surf: '5 min d’échauffement : épaules, dos, hanches', ski: 'Commence par une descente facile' }[s.sport], `Environ ${m} min${s.effort === 0 ? ', sans forcer' : ''}`];
}
function adjust(s, { time, form }) {
  s = { ...s }; if (s.kind === 'event') return s;
  let r = 1; if (form === 'fatigue') { r = .7; if (s.kind === 'qual') s.kind = 'fac'; if (s.sport !== 'muscu') s.effort = 0; s.brick = false; }
  if (time && time < s.min * r) r = time / s.min;
  if (r < 1) { s.min = Math.max(10, Math.round(s.min * r / 5) * 5); if (s.dist) { const v = s.dist * r; s.dist = Math.max(floor(v, step(fam(s.sport), v)), fam(s.sport) === 'natation' ? 100 : 1); } s.cut = true; }
  return s;
}

/* ---------- Proposition sans séance prévue ---------- */
function adhoc(sport, hist, today, { time = 45, form = 'normal', level = 0, own } = {}) {
  const f = fam(sport), y = hist.some(h => h.d >= shift(today, -1) && h.d < today && (h.effort === 2 || h.min >= 90));
  const s = { sport, kind: 'fac', min: time, effort: 0 };
  if (sport === 'muscu') { const l = hist.filter(h => h.sport === 'muscu').pop(); s.kind = l?.kind === 'A' ? 'B' : 'A'; s.sets = 3; s.effort = form === 'fatigue' ? 0 : 1; return s; }
  if (GROW[f]) {
    const p = pace(f, level, hist, shift(today, 1), own?.[f]), rec = hist.filter(h => fam(h.sport) === f && h.d >= shift(today, -30));
    let d = time / p; const L = rec.length ? Math.max(...rec.map(h => h.dist || h.min / p)) : null;
    if (L) d = Math.min(d, L * GROW[f]); else if (level === 0) { d = Math.min(d, 30 / p); s.walk = f === 'course'; }
    if (form === 'fatigue') d *= .7;
    s.dist = Math.max(floor(d, step(f, d)), f === 'natation' ? 100 : 1); s.min = Math.max(10, Math.round(s.dist * p / 5) * 5);
    if (form === 'top' && level > 0 && !y && s.min >= 30) { s.kind = 'qual'; s.effort = 2; }
    return s;
  }
  if (sport === 'mobilite') { s.min = Math.min(time, 20); return s; }
  s.effort = form === 'fatigue' ? 0 : 1; return s;
}
function suggest(hist, today, { form = 'normal', goal = 4, levels = {} } = {}) {
  const h = hist.filter(x => x.sport !== 'mobilite' && x.d < today), ago = n => h.filter(x => x.d >= shift(today, -n));
  const wk = h.filter(x => x.d >= monday(today)), last7 = ago(7);
  const y = ago(1).some(x => x.effort === 2 || x.min >= 90);
  if (form === 'fatigue' && (y || ago(3).length >= 3)) return ['mobilite', 'Tu es fatigué après des jours chargés : récupère.'];
  if (wk.length >= goal) return ['mobilite', `Tes ${goal} séances de la semaine sont faites.`];
  if (last7.filter(x => x.sport === 'muscu').length < 2 && !ago(1).some(x => x.sport === 'muscu')) return ['muscu', 'Moins de deux séances de musculation sur 7 jours : elle aide à garder ton muscle.'];
  const opts = ['course', 'natation', 'velo', 'trail'], known = opts.filter(o => levels[o]), pool = known.length ? known : opts.slice(0, 3);
  const lastD = o => h.filter(x => x.sport === o).pop()?.d || '';
  const o = [...pool].sort((a, b) => lastD(a) < lastD(b) ? -1 : lastD(a) > lastD(b) ? 1 : 0)[0];
  return [o, 'De l’endurance, pour équilibrer avec la musculation.'];
}

const api = { TYPES, FULL, MINI, simulate, minWeeks, weeksTo, exos, title, steps, adjust, adhoc, suggest, distText, fam, shift, monday, dow, date, iso };
if (typeof module !== 'undefined') module.exports = api; else root.Plan = api;
})(typeof self !== 'undefined' ? self : this);
