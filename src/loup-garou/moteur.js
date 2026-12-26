// Le moteur du jeu, sans réseau ni horloge : l'état entre, l'état change, et vue() dit ce que chacun a le droit de voir.
// Règle de sécurité : un rôle ne sort de vue() que pour son propriétaire, pour la meute, ou une fois révélé.
import { NOMS, POUVOIRS } from './roles.js'

export const MIN = 6, MAX = 20
/**
 * Le nombre de loups recommandé. De 8 à 18 joueurs, c'est le tableau du livret des Loups-Garous de Thiercelieux (sans compter le meneur).
 * Il commence à 8 : à 6 et 7, on suit le livret « Best of », pas plus d'un loup pour quatre joueurs.
 * Il s'arrête à 18 : à 19 et 20, on garde ses 4 loups.
 * À reporter dans public/loup-garou/un-telephone/index.html.
 */
export const recommande = (n) => (n < 8 ? 1 : n < 12 ? 2 : n < 18 ? 3 : 4)
const DELAI_FORCER = 30000
// La nuit, un rôle qui ne répond pas est passé au bout de deux minutes : personne n'a les yeux ouverts pour s'en charger.
const LIMITE_ROLE = 120000
// Durée des annonces : l'écran du rôle suivant ne s'allume qu'une fois les yeux du précédent refermés.
const OUVRE = { nuit1: 11500, nuit: 6500, suivant: 5000, jour: 8500 }

export const hasard = (n) => {
  const max = Math.floor(2 ** 32 / n) * n, u = new Uint32Array(1)
  do crypto.getRandomValues(u); while (u[0] >= max)
  return u[0] % n
}
const melange = (a) => {
  for (let i = a.length - 1; i > 0; i--) { const j = hasard(i + 1); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

export const nouvelle = (code) => ({
  code, ph: 'salon', suivant: 1, joueurs: [], places: [], hote: null, demandes: [],
  // « auto » : le nombre de loups suit la recommandation, jusqu'à ce que l'hôte en choisisse un autre.
  reg: { loups: 1, auto: true, roles: { voyante: 1, sorciere: 1, chasseur: 1, salvateur: 0, corbeau: 0, ours: 0, cupidon: 0 }, voix: 1, cap: 0, min: 3 },
  nuit: 0, morts: [], evt: { n: 0, voix: [] },
})

const j = (S, i) => S.joueurs.find((x) => x.i === i)
const nom = (S, i) => j(S, i)?.nom ?? '?'
export const parJeton = (S, jeton) => S.joueurs.find((x) => x.jeton === jeton)
export const vifs = (S) => S.places.filter((i) => !S.morts.includes(i))
const role = (S, i) => S.cartes[i]
const vivant = (S, r) => vifs(S).find((i) => role(S, i) === r)
const dis = (S, ...voix) => { S.evt = { n: S.evt.n + 1, voix } }

const ajuste = (S) => { if (S.ph === 'salon' && S.reg.auto) S.reg.loups = recommande(S.joueurs.length) }

export function paquet(S) {
  const a = Array(S.reg.loups).fill('loup')
  for (const r of POUVOIRS) if (S.reg.roles[r]) a.push(r)
  while (a.length < S.joueurs.length) a.push('village')
  return a
}

export function gagnant(S) {
  const v = vifs(S), l = v.filter((i) => role(S, i) === 'loup').length
  if (!v.length) return 'rien'
  if (S.amour && v.length === 2 && l === 1 && S.amour.every((i) => v.includes(i))) return 'amour'
  return !l ? 'village' : l === v.length ? 'loups' : ''
}

/**
 * Les loups sont-ils sûrs de gagner, quoi que fasse le village ?
 * On essaie tous les coups qui restent au village (vote, corbeau, capitaine, potion de mort, tir du chasseur) et toutes
 * les victimes possibles la nuit, en supposant que les loups votent ensemble. Au moindre chemin où le village s'en sort, c'est non.
 */
export function loupsCertains(S, moment) {
  const v = vifs(S), a = (r) => v.some((i) => role(S, i) === r), camp = (i) => role(S, i) === 'loup'
  const couple = S.amour?.every((i) => v.includes(i)) ? S.amour.map(camp) : null
  if (couple && couple[0] !== couple[1]) return false // les amoureux des deux camps peuvent encore gagner seuls
  const perte = couple?.[0] ? 2 : 1 // deux loups amoureux meurent ensemble
  const capL = S.reg.cap && S.campCap === 'loup' ? 1 : 0, capV = S.reg.cap && S.campCap !== 'loup' && S.campCap !== 'aucun' ? 1 : 0
  const sauve = (a('sorciere') && S.soin) || a('salvateur')
  const elimine = (s) => s.A + capV + s.bonus > s.L + capL // le village a-t-il assez de voix pour éliminer un loup ?
  const jour = (s) => {
    const n = { ...s, bonus: 0 }
    if (elimine(s)) return s.L > perte && nuit({ ...n, L: s.L - perte })
    return nuit(n)
  }
  const nuit = (s) => {
    if (s.A <= 0) return true
    const cibles = [s.h && 'h', s.p && 'p', s.c && 'c', s.A > s.h + s.p + s.c && 'x', sauve && 'rien'].filter(Boolean)
    for (const c of cibles) for (const poison of s.p ? [0, 1] : [0]) {
      const m = { ...s, A: s.A - (c === 'rien' ? 0 : 1), bonus: s.c ? S.reg.voix : 0 }
      if (c === 'h' || c === 'p' || c === 'c') m[c] = 0
      if (poison) { m.p = 0; m.L -= perte }
      if (c === 'h') m.L -= perte
      if (m.L <= 0) return false
      if (m.A <= 0) continue
      if (c === 'rien' && !poison) { if (elimine(m) && !jour(m)) return false; continue } // sinon on revient à la même nuit
      if (!jour(m)) return false
    }
    return true
  }
  const L = v.filter(camp).length
  // p : la sorcière tant qu'elle a sa potion de mort. Sans elle, elle compte comme une simple villageoise.
  const s = { L, A: v.length - L, h: +a('chasseur'), p: +(a('sorciere') && !!S.poison), c: +a('corbeau'), bonus: 0 }
  if (moment === 'soir') return nuit(s)
  return jour({ ...s, bonus: S.corb != null && v.includes(S.corb) && camp(S.corb) ? S.reg.voix : 0 })
}

/* ---------- déroulé ---------- */

function distribue(S) {
  const cartes = melange(paquet(S))
  S.cartes = Object.fromEntries(S.places.map((i, k) => [i, cartes[k]]))
  Object.assign(S, {
    ph: 'cartes', pret: {}, morts: [], amour: null, soin: true, poison: true, protege: null, corb: null, grogne: null,
    capitaine: null, campCap: null, certain: false, nuit: 0, n: null, e: null, ouvre: 0, file: [], mort: null, tireur: null, bul: null, dep: null, info: '', fin: 0, journal: [], g: '',
  })
}

function nuit(S, t) {
  S.nuit++
  Object.assign(S, { ph: 'nuit', e: null, info: '', corb: null, grogne: null, dep: null, n: { choix: {}, ok: {} } })
  etapeSuivante(S, t, [S.nuit === 1 ? 'nuit1' : 'nuit'], S.nuit === 1 ? OUVRE.nuit1 : OUVRE.nuit)
}

const ETAPES = ['cupidon', 'amour', 'voyante', 'vu', 'salvateur', 'loups', 'sorciere', 'corbeau']

/** Les joueurs qui ouvrent les yeux à cette étape. Liste vide : l'étape n'a pas lieu cette nuit. */
function acteurs(S, e = S.e) {
  if ((e === 'cupidon' || e === 'amour') && !(S.nuit === 1 && S.reg.roles.cupidon)) return []
  if (e === 'amour') return vifs(S)
  if (e === 'vu') return S.n.vu == null ? [] : acteurs(S, 'voyante')
  const r = e === 'loups' ? 'loup' : e
  return vifs(S).filter((i) => role(S, i) === r)
}

function etapeSuivante(S, t, voix, delai) {
  let k = ETAPES.indexOf(S.e) + 1
  while (k < ETAPES.length && !acteurs(S, ETAPES[k]).length) k++
  if (k === ETAPES.length) { finNuit(S, t, voix); return }
  S.e = ETAPES[k]; S.n.choix = {}; S.n.ok = {}
  // La voyante découvre la carte dans la foulée, sans nouvel appel.
  S.ouvre = S.e === 'vu' ? t : t + delai
  S.debut = S.ouvre + DELAI_FORCER; S.limite = S.ouvre + LIMITE_ROLE
  if (S.e !== 'vu') dis(S, ...voix, 'pause', S.e)
}

function finEtape(S, t) {
  const n = S.n, a = acteurs(S), un = a.length ? (n.choix[a[0]]?.[0] ?? null) : null
  if (S.e === 'cupidon' && n.choix[a[0]]?.length === 2) S.amour = [...n.choix[a[0]]]
  if (S.e === 'voyante') n.vu = un
  if (S.e === 'salvateur') n.salv = un
  if (S.e === 'loups') n.loups = majorite(a.map((i) => n.choix[i]?.[0]))
  if (S.e === 'sorciere') n.poison = un
  if (S.e === 'corbeau') n.corb = un
  etapeSuivante(S, t, [(S.e === 'vu' ? 'voyante' : S.e) + '_fin'], OUVRE.suivant)
}

/** La victime des loups : le nom le plus choisi par la meute, au hasard en cas d'égalité. */
function majorite(ids) {
  const c = {}
  for (const i of ids) if (i != null) c[i] = (c[i] ?? 0) + 1
  const m = Math.max(0, ...Object.values(c)), t = Object.keys(c).filter((k) => c[k] === m)
  return t.length ? +t[hasard(t.length)] : null
}

const protegee = (S) => S.n.salv != null && S.n.salv === S.n.loups

function finNuit(S, t, voix) {
  const n = S.n, f = [], poison = n.poison ?? null
  if (n.soin) S.soin = false
  else if (n.loups != null && !protegee(S)) f.push({ i: n.loups, c: 'nuit' })
  if (poison != null) { S.poison = false; if (!f.some((d) => d.i === poison)) f.push({ i: poison, c: 'nuit' }) }
  const l = []
  if (n.loups != null) l.push(`Les loups attaquent ${nom(S, n.loups)}.`)
  if (n.salv != null) l.push(`Le salvateur protège ${nom(S, n.salv)}.`)
  if (n.vu != null) l.push(`La voyante regarde la carte de ${nom(S, n.vu)}.`)
  if (n.soin) l.push(`La sorcière sauve ${nom(S, n.loups)}.`)
  if (poison != null) l.push(`La sorcière empoisonne ${nom(S, poison)}.`)
  if (n.corb != null) l.push(`Le corbeau accuse ${nom(S, n.corb)}.`)
  S.journal.push(l)
  S.protege = n.salv ?? null; S.corb = n.corb ?? null; S.n = null; S.e = null; S.ouvre = t + OUVRE.jour
  S.file = melange(f); S.apres = 'jour'
  S.info = f.length ? '' : "Personne n'est mort cette nuit"
  suivante(S, t, [...voix, 'pause', 'jour', 'mort' + f.length])
}

/** Traite la file des morts, puis la victoire, puis la suite de la journée. */
function suivante(S, t, voix = []) {
  S.file = S.file.filter((d) => !S.morts.includes(d.i)); S.tireur = null; S.debut = t
  if (S.file.length) {
    const d = S.mort = S.file.shift()
    S.morts.push(d.i); S.ph = 'mort'
    if (S.amour?.includes(d.i)) {
      const o = S.amour.find((x) => x !== d.i)
      if (!S.morts.includes(o) && !S.file.some((f) => f.i === o)) S.file.push({ i: o, c: 'chagrin' })
    }
    if (d.c === 'chagrin') voix.push('chagrin')
    if (role(S, d.i) === 'chasseur' && d.c !== 'depart' && cibles(S).length) { S.tireur = d.i; voix.push('chasseur') }
    if (voix.length) dis(S, ...voix)
    return
  }
  const g = gagnant(S)
  if (g) { S.ph = 'fin'; S.g = g; dis(S, ...voix, 'g_' + g); return }
  if (loupsCertains(S, S.apres)) { S.ph = 'fin'; S.g = 'loups'; S.certain = true; dis(S, ...voix, 'g_certain'); return }
  if (S.apres === 'soir') { S.ph = 'soir'; if (voix.length) dis(S, ...voix); return }
  if (S.apres === 'reprise') { S.ph = 'debat'; return }
  // Le matin : l'ours, le corbeau, puis l'élection du capitaine ou le débat.
  const m = vivant(S, 'ours'), v = vifs(S)
  if (m == null) S.grogne = null
  else {
    const k = v.indexOf(m), n = v.length
    S.grogne = [v[(k + n - 1) % n], v[(k + 1) % n]].some((i) => role(S, i) === 'loup')
    voix.push(S.grogne ? 'ours' : 'ours_non')
  }
  if (S.morts.includes(S.corb)) S.corb = null
  if (S.corb != null) voix.push('accuse')
  S.fin = 0
  if (S.reg.cap && S.nuit === 1 && S.capitaine == null) { scrutin(S, 'election', t); voix.push('election') } else S.ph = 'debat'
  dis(S, ...voix)
}

/** Les vivants qui ne sont pas déjà dans la file des morts. */
const cibles = (S) => vifs(S).filter((i) => !S.file.some((f) => f.i === i))

function scrutin(S, ph, t) { S.ph = ph; S.bul = { choix: {}, ok: {} }; S.debut = t; S.fin = 0 }

function depouille(S, t) {
  const b = S.bul, tot = {}, votes = {}
  for (const i of vifs(S)) {
    const c = b.ok[i] ? (b.choix[i]?.[0] ?? null) : null
    votes[i] = c
    if (c != null) tot[c] = (tot[c] ?? 0) + (S.ph === 'vote' && S.capitaine === i ? 2 : 1)
  }
  if (S.ph === 'vote' && S.corb != null) tot[S.corb] = (tot[S.corb] ?? 0) + S.reg.voix
  const m = Math.max(0, ...Object.values(tot)), t1 = Object.keys(tot).map(Number).filter((k) => tot[k] === m)
  S.bul = null; S.debut = t
  if (S.ph === 'election') {
    const v = t1.length ? t1 : vifs(S)
    S.capitaine = v[hasard(v.length)]; S.campCap = role(S, S.capitaine)
    S.info = `${nom(S, S.capitaine)} est capitaine`; S.ph = 'debat'; dis(S, 'capitaine'); return
  }
  S.dep = { votes, totaux: Object.entries(tot).map(([i, n]) => [+i, n]).sort((a, z) => z[1] - a[1]), elu: t1.length === 1 ? t1[0] : null }
  S.ph = 'depouille'; dis(S, 'depouille')
}

const tousOk = (S, ok) => vifs(S).every((i) => ok[i])

/* ---------- écran privé ---------- */

/** L'écran de nuit du rôle appelé. Les autres ont les yeux fermés et ne reçoivent rien. */
export function ecranNuit(S, i) {
  if (!acteurs(S).includes(i)) return null
  const n = S.n, v = vifs(S), e = { max: 1, vide: false, tags: {}, non: [], ids: v }
  if (S.e === 'cupidon') { e.titre = 'Qui unis-tu ?'; e.max = 2; e.texte = 'Choisis deux joueurs. Tu peux te choisir.' }
  if (S.e === 'amour') {
    const o = S.amour?.includes(i) ? S.amour.find((x) => x !== i) : null
    e.titre = 'Lis, puis ferme les yeux'; e.ids = []; e.vide = true; e.bouton = "J'ai lu"
    e.texte = o == null ? "Cupidon ne t'a pas choisi." : `Cupidon te lie à ${nom(S, o)}. Si l'un de vous deux meurt, l'autre meurt aussi.`
  }
  if (S.e === 'voyante') { e.titre = 'Quelle carte veux-tu voir ?'; e.texte = 'Elle apparaît dès que tu valides.'; e.ids = v.filter((x) => x !== i); e.bouton = 'Voir cette carte' }
  if (S.e === 'vu') { e.titre = `La carte de ${nom(S, n.vu)}`; e.texte = ''; e.ids = []; e.vide = true; e.carte = role(S, n.vu); e.bouton = "J'ai vu, je ferme les yeux" }
  if (S.e === 'salvateur') {
    e.titre = 'Qui protèges-tu ?'; e.texte = 'Tu peux te choisir toi-même.'
    if (S.protege != null && v.includes(S.protege)) { e.non = [S.protege]; e.tags[S.protege] = 'protégé hier' }
  }
  if (S.e === 'loups') {
    const meute = acteurs(S)
    e.titre = meute.length > 1 ? 'Qui dévorez-vous ?' : 'Qui dévores-tu ?'; e.non = meute
    for (const x of meute) e.tags[x] = x === i ? 'toi' : 'loup'
    for (const x of v) { const q = meute.filter((l) => l !== i && n.choix[l]?.[0] === x); if (q.length) e.tags[x] = 'choix de ' + q.map((l) => nom(S, l)).join(' et ') }
    e.texte = meute.length > 1 ? "Regardez-vous et mettez-vous d'accord par gestes. Le choix de chaque loup s'affiche ici. Il faut toucher le même nom pour valider." : 'Tu chasses seul cette nuit.'
    e.bloque = !meute.every((x) => n.choix[x]?.[0] != null && n.choix[x][0] === n.choix[i]?.[0])
  }
  if (S.e === 'sorciere') {
    const rien = n.loups == null || protegee(S)
    e.titre = 'Que fais-tu cette nuit ?'; e.vide = true
    e.texte = rien ? "Les loups n'ont tué personne." : `Les loups ont attaqué ${nom(S, n.loups)}.`
    if (S.soin && !rien) e.soin = n.soin ? 'oui' : 'non'
    if (S.poison) e.question = 'Potion de mort : touche un nom, ou personne.'; else e.ids = []
  }
  if (S.e === 'corbeau') { e.titre = 'Qui accuses-tu ?'; e.vide = true; e.texte = `Demain, ce joueur aura ${S.reg.voix} voix contre lui. Tu peux n'accuser personne.` }
  e.choix = n.choix[i] ?? []; e.ok = !!n.ok[i]
  return e
}

function ecranVote(S, i) {
  const el = S.ph === 'election', b = S.bul, e = { max: 1, vide: !el, non: [], tags: {}, ids: vifs(S).filter((x) => el || x !== i) }
  e.titre = el ? 'Qui sera capitaine ?' : 'Qui éliminez-vous ?'
  e.texte = el ? 'Sa voix comptera double à chaque vote.' : S.capitaine === i ? 'Tu es capitaine, ta voix compte double.' : 'Tu peux aussi voter blanc.'
  if (!el && S.corb != null) e.tags[S.corb] = `+ ${S.reg.voix} voix du corbeau`
  e.choix = b.choix[i] ?? []; e.ok = !!b.ok[i]
  return e
}

function ecranSeul(S, titre, texte) { return { titre, texte, max: 1, vide: false, non: [], tags: {}, ids: cibles(S), choix: S.seul ?? [], ok: false } }

/** Ce que voit un joueur (ou personne en particulier si i vaut null : la TV, un visiteur). */
export function vue(S, i, presents, t) {
  const jeu = S.ph !== 'salon', fini = S.ph === 'fin', hote = i != null && i === S.hote
  const V = {
    code: S.code, ph: S.ph, moi: i, hote, reg: S.reg, nuit: S.nuit, evt: S.evt, t, info: S.info || '',
    hotePresent: presents.has(S.hote),
    joueurs: S.places.map((x) => ({
      i: x, nom: nom(S, x), vif: !S.morts.includes(x), la: presents.has(x), hote: x === S.hote, cap: jeu && x === S.capitaine,
      role: jeu && (fini || S.morts.includes(x)) ? role(S, x) : undefined,
      amour: fini && S.amour?.includes(x) ? true : undefined,
    })),
  }
  if (!jeu) { V.paquet = paquet(S); V.recommande = recommande(S.joueurs.length); V.min = MIN }
  if (hote) V.demandes = S.demandes.map((d) => ({ i: d.i, nom: nom(S, d.i) }))
  if (!jeu) return V
  if (['cartes', 'election', 'vote'].includes(S.ph)) {
    const ok = S.ph === 'cartes' ? S.pret : S.bul.ok, v = vifs(S)
    V.compte = [v.filter((x) => ok[x]).length, v.length]
    if (hote) V.forcer = S.debut + DELAI_FORCER
  }
  V.ouvre = S.ouvre
  if (S.ph === 'nuit' && hote) V.forcer = S.debut + DELAI_FORCER
  if (S.ph === 'debat') { V.fin = S.fin; V.grogne = S.grogne; V.corb = S.corb }
  if (S.ph === 'election') V.grogne = S.grogne
  if (S.ph === 'vote' || S.ph === 'depouille') V.corb = S.corb
  if (S.ph === 'mort' || S.ph === 'succession') {
    V.mort = { ...S.mort, role: role(S, S.mort.i) }; V.tireur = S.tireur
    if (hote) V.forcer = S.debut + DELAI_FORCER
  }
  if (S.ph === 'depouille') V.dep = S.dep
  if (fini) { V.g = S.g; V.certain = !!S.certain; V.journal = S.journal }
  if (i == null) return V
  V.role = role(S, i)
  if (S.amour?.includes(i) && S.ph !== 'nuit') V.amour = S.amour.find((x) => x !== i)
  V.vif = !S.morts.includes(i)
  if (S.ph === 'cartes') V.pret = !!S.pret[i]
  if (S.ph === 'nuit' && V.vif) { const e = ecranNuit(S, i); if (e) { V.ecran = e; V.etape = S.e } }
  if ((S.ph === 'vote' || S.ph === 'election') && V.vif) V.ecran = ecranVote(S, i)
  if (S.ph === 'mort' && S.tireur === i) V.ecran = ecranSeul(S, 'Sur qui tires-tu ?', 'Tu es mort, mais tu emportes un joueur avec toi.')
  if (S.ph === 'succession' && S.mort.i === i) V.ecran = ecranSeul(S, 'Qui devient capitaine ?', 'Tu étais capitaine. Choisis la personne qui prend ta place.')
  return V
}

/* ---------- actions ---------- */

/** Ajoute un joueur dans le salon. Renvoie un message d'erreur, ou rien. */
export function rejoindre(S, jeton, brut) {
  let n = String(brut ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16)
  if (!n) return 'Entre ton prénom.'
  const deja = parJeton(S, jeton)
  if (S.ph !== 'salon' && !deja) return 'La partie a déjà commencé.'
  if (!deja && S.joueurs.length >= MAX) return `La partie est complète (${MAX} joueurs).`
  const pris = (x) => S.joueurs.some((p) => p !== deja && p.nom.toLowerCase() === x.toLowerCase()), base = n.slice(0, 13)
  for (let k = 2; pris(n); k++) n = `${base} ${k}`
  if (deja) { if (S.ph === 'salon') deja.nom = n; return }
  const i = S.suivant++
  S.joueurs.push({ i, jeton, nom: n }); S.places.push(i)
  S.hote ??= i
  ajuste(S)
}

function ecranDe(S, i) {
  if (S.ph === 'nuit') { const e = ecranNuit(S, i); return e && [e, S.n] }
  if (S.ph === 'vote' || S.ph === 'election') return S.morts.includes(i) ? null : [ecranVote(S, i), S.bul]
  return null
}

function validerSeul(S, t) {
  const x = S.seul?.[0]
  if (x == null || !cibles(S).includes(x)) return
  S.seul = null
  if (S.ph === 'mort') { S.file.unshift({ i: x, c: 'balle' }); S.tireur = null; continuer(S, t) } else { S.capitaine = x; S.campCap = role(S, x); suivante(S, t) }
}

function continuer(S, t) {
  if (S.ph === 'mort') {
    S.seul = null
    if (S.mort.i === S.capitaine) {
      S.capitaine = null
      if (cibles(S).length && !(S.file.length === 0 && gagnant(S))) { S.ph = 'succession'; S.debut = t; dis(S, 'succession'); return }
    }
    suivante(S, t)
  } else if (S.ph === 'succession') { S.seul = null; S.campCap = 'aucun'; suivante(S, t) } else if (S.ph === 'depouille') {
    S.corb = null
    if (S.dep.elu == null) { S.apres = 'soir'; S.info = "Personne n'est éliminé aujourd'hui"; suivante(S, t, ['egalite']) } else {
      S.file = [{ i: S.dep.elu, c: 'vote' }]; S.apres = 'soir'; S.info = ''; suivante(S, t, ['elimine'])
    }
  }
}

const HOTE = {
  config(S, m) {
    if (S.ph !== 'salon') return
    const r = S.reg, q = m.reg ?? {}
    if ([1, 2, 3, 4].includes(q.loups)) { r.loups = q.loups; r.auto = q.loups === recommande(S.joueurs.length) }
    if ([1, 2, 3].includes(q.voix)) r.voix = q.voix
    if ([0, 2, 3, 5].includes(q.min)) r.min = q.min
    if (q.cap != null) r.cap = q.cap ? 1 : 0
    if (POUVOIRS.includes(q.role)) r.roles[q.role] = r.roles[q.role] ? 0 : 1
  },
  places(S, m) {
    if (S.ph === 'nuit' || !Array.isArray(m.ids)) return
    if (m.ids.length === S.places.length && S.places.every((i) => m.ids.includes(i))) S.places = m.ids
  },
  retirer(S, m, t) {
    if (!j(S, m.i) || m.i === S.hote) return
    if (S.ph === 'salon') { S.joueurs = S.joueurs.filter((x) => x.i !== m.i); S.places = S.places.filter((x) => x !== m.i); ajuste(S) } else if ((S.ph === 'debat' || S.ph === 'soir') && !S.morts.includes(m.i)) {
      S.apres = S.ph === 'soir' ? 'soir' : 'reprise'; S.fin = 0; S.file = [{ i: m.i, c: 'depart' }]; suivante(S, t)
    }
  },
  donner(S, m) { if (j(S, m.i)) S.hote = m.i },
  accepter(S, m) {
    const d = S.demandes.find((x) => x.i === m.i)
    S.demandes = S.demandes.filter((x) => x.i !== m.i)
    if (d && m.oui) j(S, d.i).jeton = d.jeton
  },
  distribuer(S) {
    if (S.ph !== 'salon' && S.ph !== 'fin') return
    if (S.joueurs.length < MIN) return `Il faut au moins ${MIN} joueurs.`
    if (paquet(S).length > S.joueurs.length) return 'Il y a plus de rôles que de joueurs.'
    distribue(S)
  },
  nuit(S, m, t) { if (S.ph === 'soir' || S.ph === 'cartes') nuit(S, t) },
  suite(S, m, t) { if (S.ph === 'depouille' || (S.ph === 'mort' && S.tireur == null)) continuer(S, t) },
  debat(S, m, t) { if (S.ph === 'debat' && !S.fin && S.reg.min) { S.fin = t + S.reg.min * 60000; S.dit = false; S.info = ''; dis(S, 'debat') } },
  vote(S, m, t) { if (S.ph === 'debat') { scrutin(S, 'vote', t); S.info = ''; dis(S, 'vote') } },
  forcer(S, m, t) {
    if (t < S.debut + DELAI_FORCER) return
    if (S.ph === 'nuit') finEtape(S, t)
    else if (S.ph === 'vote' || S.ph === 'election') depouille(S, t)
    else if (S.ph === 'succession' || S.ph === 'mort') continuer(S, t)
  },
  salon(S) { if (S.ph !== 'salon') Object.assign(S, { ph: 'salon', cartes: null, amour: null, morts: [], capitaine: null, info: '', n: null, bul: null, fin: 0 }); ajuste(S) },
}

/** Applique le message m du joueur i. Renvoie un message d'erreur, ou rien. */
export function agir(S, i, m, t, presents) {
  if (Object.hasOwn(HOTE, m.a)) return i === S.hote ? HOTE[m.a](S, m, t) : "Seul l'hôte peut faire ça."
  if (m.a === 'main') { if (!presents.has(S.hote)) S.hote = i; return }
  if (m.a === 'pret' && S.ph === 'cartes') { S.pret[i] = true; return }
  if (m.a === 'quitter' && S.ph === 'salon' && i !== S.hote) {
    S.joueurs = S.joueurs.filter((x) => x.i !== i); S.places = S.places.filter((x) => x !== i); ajuste(S); return
  }
  const seul = (S.ph === 'mort' && S.tireur === i) || (S.ph === 'succession' && S.mort.i === i)
  if (m.a === 'choix' && Array.isArray(m.ids)) {
    if (seul) { S.seul = m.ids.slice(0, 1); return }
    const p = ecranDe(S, i); if (!p) return
    const [e, z] = p, ids = [...new Set(m.ids)]
    if (e.ok || ids.length > e.max || ids.some((x) => !e.ids.includes(x) || e.non.includes(x))) return
    z.choix[i] = ids
    return
  }
  if (m.a === 'soin' && S.ph === 'nuit' && S.e === 'sorciere') {
    const e = ecranNuit(S, i)
    if (e && e.soin && !e.ok) S.n.soin = !S.n.soin
    return
  }
  if (m.a === 'ok') {
    if (seul) { validerSeul(S, t); return }
    const p = ecranDe(S, i); if (!p) return
    const [e, z] = p
    if (e.ok || e.bloque || (!e.vide && e.choix.length !== e.max)) return
    z.ok[i] = true
    if (S.ph === 'nuit') {
      // La meute valide ensemble : une fois d'accord, un seul loup qui touche le bouton suffit.
      if (S.e === 'loups' || acteurs(S).every((x) => z.ok[x])) finEtape(S, t)
    } else if (tousOk(S, z.ok)) depouille(S, t)
  }
}

/** Prochaine échéance (fin du débat, ou rôle de la nuit qui ne répond pas), ou null. */
export const echeance = (S) => (S.ph === 'nuit' ? (S.limite ?? null) : S.ph === 'debat' && S.fin ? (S.dit ? S.fin : S.fin - 30000) : null)

/** Passe l'échéance si elle est atteinte. Renvoie vrai si l'état a changé. */
export function tic(S, t) {
  const e = echeance(S)
  if (e == null || t < e) return false
  if (S.ph === 'nuit') { finEtape(S, t); return true }
  if (!S.dit && t < S.fin) { S.dit = true; dis(S, 'reste') } else { scrutin(S, 'vote', t); S.info = ''; dis(S, 'vote') }
  return true
}
