// La page : elle affiche ce que le serveur envoie et lui renvoie les gestes du joueur.
{
const $ = (s) => document.querySelector(s), R = window.ROLES, Son = window.Son
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
const lit = (k) => { try { return localStorage.getItem(k) } catch { return null } }
const ecrit = (k, v) => { try { localStorage.setItem(k, v) } catch { /* navigation privée */ } }
const aleatoire = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (x) => x.toString(16).padStart(2, '0')).join('')
const jeton = lit('lg-jeton') || aleatoire(); ecrit('lg-jeton', jeton)

// Les adresses du jeu : /loup-garou/ABCD, /loup-garou/ABCD/tv, et /loup-garou/partie/ pour l'accueil.
const BASE = '/loup-garou/'
const chemin = location.pathname.toUpperCase().match(/^\/LOUP-GAROU\/([A-Z]{4})(\/TV)?\/?$/)
const code = chemin && chemin[1], tv = !!(chemin && chemin[2])
let V = null, ws = null, essais = 0, decalage = 0, dernierEvt = null, sel = null, voirCarte = false, panneau = '', aube = 0, sur = '', erreur = '', pong = 0, rappel = 0

/* ---------- connexion ---------- */
const envoie = (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); else relie() }
function relie() {
  if (!code || (ws && ws.readyState < 2)) return
  const w = ws = new WebSocket(`${location.protocol === 'http:' ? 'ws' : 'wss'}://${location.host}/api/loup-garou/partie/${code}`)
  w.onopen = () => { essais = 0; pong = Date.now(); w.send(JSON.stringify(tv ? { a: 'bonjour', tv: true } : { a: 'bonjour', jeton })); sonTV(); alerte('') }
  w.onmessage = (e) => { pong = Date.now(); if (e.data !== 'pong') recoit(JSON.parse(e.data)) }
  w.onclose = () => { if (ws !== w) return; ws = null; if (V && V.ph === 'inconnue') return; alerte('Connexion perdue, nouvel essai en cours.'); setTimeout(relie, Math.min(8000, 400 * 2 ** essais++)) }
}
setInterval(() => {
  if (!ws || ws.readyState !== 1) return
  if (Date.now() - pong > 35000) { const w = ws; ws = null; w.onclose = null; w.close(); alerte('Connexion perdue, nouvel essai en cours.'); relie(); return }
  ws.send('ping')
}, 12000)
document.addEventListener('visibilitychange', () => { if (!document.hidden) { veille(); if (ws && ws.readyState === 1) { pong = Math.min(pong, Date.now() - 27000); ws.send('ping') } else relie() } })

/** La TV dit au serveur si elle fait la voix. */
const sonTV = () => { if (tv) envoie({ a: 'son', oui: sonore() && Son.pret() }) }
const NUIT = (ph) => ph === 'nuit'
function recoit(m) {
  if (m.erreur) { erreur = m.erreur; alerte(m.erreur); setTimeout(() => { if (erreur === m.erreur) { erreur = ''; alerte('') } }, 4000); return }
  const av = V; V = m
  if (m.t) decalage = m.t - Date.now()
  if (av && NUIT(av.ph) && !NUIT(m.ph) && m.ph !== 'salon') { aube = (m.ouvre || 0) - decalage; setTimeout(rendre, Math.max(0, aube - Date.now()) + 50) }
  if (NUIT(m.ph) && m.ecran) setTimeout(rendre, Math.max(0, m.ouvre - decalage - Date.now()) + 50)
  if (NUIT(m.ph) || (av && av.ph !== m.ph)) { if (!av || av.ph !== m.ph) { voirCarte = false; sur = ''; if (panneau !== 'son') panneau = '' } }
  // Le choix en cours vit sur le téléphone ; il repart de zéro à chaque nouvel écran.
  const cle = (x) => x && x.ecran ? [x.ph, x.nuit, x.etape, x.ecran.titre, x.mort && x.mort.i].join() : ''
  if (cle(av) !== cle(m)) sel = m.ecran ? m.ecran.choix.slice() : null
  if (m.evt) {
    if (dernierEvt === null) dernierEvt = m.evt.n
    else if (m.evt.n > dernierEvt) { dernierEvt = m.evt.n; if (sonore()) Son.dis(...m.evt.voix) }
  }
  if (sonore()) { Son.nuit(NUIT(m.ph)); clearInterval(rappel); if (NUIT(m.ph)) rappel = setInterval(() => Son.dis('rappel'), 50000) } else { clearInterval(rappel); Son.nuit(false) }
  rendre()
}
/** La voix sort par défaut chez l'hôte et sur la TV. */
const sonore = () => Son.voix ? Son.voix === 'oui' : !!(tv || (V && V.hote && !V.tvSonore))
function alerte(t) { const a = $('#alerte'); a.textContent = t; a.hidden = !t }
let verrou = null
function veille() { if (navigator.wakeLock && !verrou) navigator.wakeLock.request('screen').then((v) => { verrou = v; v.addEventListener('release', () => { verrou = null }) }).catch(() => {}) }

/* ---------- morceaux d'écran ---------- */
const nom = (i) => { const j = V.joueurs.find((x) => x.i === i); return j ? esc(j.nom) : '?' }
const carte = (r, c = '') => `<div class="carte ${c}"><svg viewBox="0 0 200 130" aria-hidden="true">${R[r].s}</svg><strong>${R[r].n}</strong><p>${R[r].d}</p></div>`
const go = (a, t, x = '') => `<button class="go" data-a="${a}" ${x}>${t}</button>`
const lien = (a, t) => `<button class="lien" data-a="${a}">${t}</button>`
const pv = (n) => n + ' voix'
const adresse = () => `${location.host}${BASE}${code}`
const qr = () => { const q = window.qrcode(0, 'M'); q.addData(`${location.origin}${BASE}${code}`); q.make(); return q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }) }
const partage = () => `<div class="partage"><div>${qr()}</div><div><b class="code">${code}</b><p>Scannez le code, ou ouvrez <b>${esc(adresse())}</b></p></div></div>`
const morts = () => { const l = V.joueurs.filter((j) => !j.vif); return l.length ? `<ul class="liste">${l.map((j) => `<li><b>${esc(j.nom)}</b><span>${R[j.role].n}</span></li>`).join('')}</ul>` : '' }
const annonces = () => (V.grogne == null ? '' : `<p><b>${V.grogne ? "L'ours a grogné." : "L'ours n'a pas grogné."}</b>${V.grogne ? " Un loup est assis à côté du montreur d'ours." : ''}</p>`)
  + (V.corb == null ? '' : `<p><b>Le corbeau accuse ${nom(V.corb)}.</b> Le vote commence avec ${pv(V.reg.voix)} contre ce joueur.</p>`)
const reste = () => { const s = Math.max(0, Math.ceil((V.fin - Date.now() - decalage) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') }
const attente = () => V.hote ? '' : '<p class="doux centre">L\'hôte fait avancer la partie.</p>'
const forcer = (t) => V.hote && V.forcer ? (Date.now() + decalage >= V.forcer ? `<button data-a="forcer">${t}</button>` : '') : ''
const MORT = { nuit: (x) => `${x} ne se réveille pas`, vote: (x) => `Le village élimine ${x}`, balle: (x) => `Le chasseur a tiré sur ${x}`, chagrin: (x) => `${x} meurt de chagrin`, depart: (x) => `${x} quitte la partie` }
const FIN = { village: 'Le village a gagné', loups: 'Les loups-garous ont gagné', amour: 'Les amoureux ont gagné', rien: 'Tout le monde est mort' }

function grille(e) {
  const c = sel || []
  return `<div class="tuiles">${e.ids.map((i) => { const non = e.non.includes(i), tag = e.tags[i]; return `<button data-a="sel" data-i="${i}" aria-pressed="${c.includes(i)}" ${non || e.ok ? 'disabled' : ''}>${nom(i)}${tag ? `<small>${esc(tag)}</small>` : ''}</button>` }).join('')}</div>`
}
const pret = (e) => !e.ok && !e.bloque && (e.vide || (sel || []).length === e.max)
// Une TV ne défile pas : au-delà de `max` lignes, la liste passe sur plusieurs colonnes.
const colonnes = (n, max) => `style="--c:${Math.ceil(n / max)}"`
function depouille() {
  const d = V.dep, m = Math.max(1, ...d.totaux.map((x) => x[1]))
  return d.totaux.length ? `<div class="voix" ${colonnes(d.totaux.length, 5)}>${d.totaux.map(([i, n]) => { const q = Object.keys(d.votes).filter((k) => d.votes[k] === i).map((k) => nom(+k) + (V.joueurs.find((j) => j.i === +k).cap ? ' (capitaine)' : '')); if (V.corb === i) q.push('le corbeau'); return `<div><span><b>${nom(i)}</b>, ${pv(n)}</span><i style="width:${n / m * 100}%"></i><small class="doux">${q.join(', ')}</small></div>` }).join('')}</div>` : '<p>Tout le monde a voté blanc.</p>'
}
const certain = () => V.certain ? '<p>Le village ne pouvait plus les arrêter, ni par le vote ni par ses pouvoirs.</p>' : ''
const recap = () => `<ul class="liste" ${colonnes(V.joueurs.length, 7)}>${V.joueurs.map((j) => `<li><b>${esc(j.nom)}</b><span>${R[j.role].n}${j.amour ? ', amoureux' : ''}${j.vif ? ', en vie' : ''}</span></li>`).join('')}</ul>`
const journal = () => V.journal.length ? `<h2>Ce qui s'est passé la nuit</h2>${V.journal.map((l, k) => `<p><b>Nuit ${k + 1}.</b> ${l.map(esc).join(' ')}</p>`).join('')}` : ''
const rangs = (retirer) => `<div class="places">${V.joueurs.map((j) => `<div class="rang"><${V.hote ? 'button' : 'div'} class="nom" ${V.hote ? `data-d aria-label="${esc(j.nom)}, flèches haut et bas pour déplacer"` : ''}><span>${esc(j.nom)}</span><small>${[j.i === V.moi && 'toi', j.hote && 'hôte', !j.vif && 'mort', !j.la && 'déconnecté'].filter(Boolean).join(', ')}</small></${V.hote ? 'button' : 'div'}>${V.hote && retirer && !j.hote && j.vif ? `<button data-a="retirer" data-i="${j.i}" aria-label="Retirer ${esc(j.nom)}">${sur === 'retirer' + j.i ? '?' : '−'}</button>` : ''}</div>`).join('')}</div>`

/* ---------- écrans ---------- chaque écran rend trois parties : haut, corps, bas */
const E = {
  accueil: () => ['<h1>Les Loups-garous</h1><p>Chacun joue sur son téléphone. Une personne crée la partie, les autres scannent son code.</p>',
    `<form id="fcode"><h2>Rejoindre une partie</h2><input class="code" id="code" maxlength="4" autocomplete="off" autocapitalize="characters" placeholder="ABCD" aria-label="Code de la partie"><button type="submit">Rejoindre</button><button type="button" data-a="tv">Afficher le village sur une TV</button></form>`,
    go('creer', 'Créer une partie') + '<a class="lien" href="/">Tous les jeux</a>'],
  charge: () => ['<h1>Connexion au village</h1>', '', ''],
  inconnue: () => ['<h1>Cette partie n\'existe plus</h1><p>Vérifiez le code. Une partie est effacée après douze heures.</p>', '', go('accueil', "Revenir à l'accueil")],
  prenom: () => ['<h1>Comment tu t\'appelles ?</h1>', `<form id="fnom"><input id="prenom" maxlength="16" autocomplete="given-name" placeholder="Prénom" aria-label="Ton prénom" value="${esc(lit('lg-nom') || '')}"><button class="go" type="submit">Rejoindre la partie ${code}</button></form>`, ''],
  visiteur: () => { const l = V.joueurs.filter((j) => !j.la && j.vif); return ['<h1>La partie a commencé</h1>', V.attente ? '<p>Demande envoyée. L\'hôte doit accepter sur son téléphone.</p>' : l.length ? `<p>Tu jouais et tu as changé de téléphone ? Touche ton prénom, l'hôte devra accepter.</p><div class="tuiles">${l.map((j) => `<button data-a="reprise" data-i="${j.i}">${esc(j.nom)}</button>`).join('')}</div>` : '<p>Tout le monde est déjà là. Tu pourras jouer à la prochaine partie.</p>', lien('tv', 'Suivre le village')] },
  salon() {
    const n = V.joueurs.length, r = V.reg, vi = V.paquet.filter((x) => x === 'village').length, trop = V.paquet.length > n
    const p = V.joueurs.findIndex((j) => j.i === V.moi), g = V.joueurs[(p + n - 1) % n], d = V.joueurs[(p + 1) % n]
    if (!V.hote) return [`<h1>Bienvenue au village</h1>`, `${partage()}<h2>${n} joueur${n > 1 ? 's' : ''}</h2>${rangs()}${n > 2 ? `<p>Tu es entre <b>${esc(g.nom)}</b> et <b>${esc(d.nom)}</b>. Si ce n'est pas ta place, préviens l'hôte.</p>` : ''}`, `<p class="doux centre">L'hôte distribuera les cartes quand tout le monde sera là.</p>${outils()}`]
    const ROLES = { voyante: 'Regarde une carte chaque nuit', sorciere: 'Une potion qui sauve, une qui tue', chasseur: 'Tire sur un joueur en mourant', salvateur: 'Protège un joueur des loups chaque nuit', corbeau: `Accuse un joueur, ${pv(r.voix)} de plus contre lui`, ours: "Son ours grogne le matin à côté d'un loup", cupidon: 'Unit deux amoureux la première nuit' }
    return ['<h1>Le village se remplit</h1>', `${partage()}<h2>${n} joueur${n > 1 ? 's' : ''}</h2>${rangs(true)}<p class="doux">Faites glisser les noms pour les mettre dans l'ordre de la table.</p>
      <h2>Les rôles</h2><div class="roles"><div class="pas"><span>Loups-garous<small>${V.recommande} recommandé${V.recommande > 1 ? 's' : ''} à ${Math.max(n, V.min)} joueurs</small></span><span class="pas"><button data-a="reg" data-k="loups" data-v="${r.loups - 1}" aria-label="Un loup de moins" ${r.loups < 2 ? 'disabled' : ''}>−</button><b>${r.loups}</b><button data-a="reg" data-k="loups" data-v="${r.loups + 1}" aria-label="Un loup de plus" ${r.loups > 3 ? 'disabled' : ''}>+</button></span></div>
      ${Object.keys(ROLES).map((k) => `<button data-a="reg" data-k="role" data-v="${k}" aria-pressed="${!!r.roles[k]}"><span>${R[k].n}<small>${ROLES[k]}</small></span><i class="coche"></i></button>${k === 'corbeau' && r.roles.corbeau ? `<div class="pas"><span>Poids du corbeau</span><span class="choix">${[1, 2, 3].map((x) => `<button data-a="reg" data-k="voix" data-v="${x}" aria-pressed="${r.voix === x}" aria-label="${pv(x)}">${x}</button>`).join('')}</span></div>` : ''}`).join('')}
      <button data-a="reg" data-k="cap" data-v="${r.cap ? 0 : 1}" aria-pressed="${!!r.cap}"><span>Capitaine<small>Élu le premier jour, sa voix compte double</small></span><i class="coche"></i></button></div>
      <h2>Durée du débat</h2><div class="choix">${[2, 3, 5, 0].map((x) => `<button data-a="reg" data-k="min" data-v="${x}" aria-pressed="${r.min === x}">${x ? x + ' min' : 'Libre'}</button>`).join('')}</div>`,
      `<p class="centre">${trop ? `${V.paquet.length} rôles pour ${n} joueur${n > 1 ? 's' : ''}.${n < V.min ? ` Il faut au moins ${V.min} joueurs.` : ' Retirez un rôle.'}` : n < V.min ? `Il faut au moins ${V.min} joueurs.` : vi > 1 ? `${vi} joueurs seront simples villageois.` : vi ? '1 joueur sera simple villageois.' : 'Tous les villageois ont un pouvoir.'}</p>${go('distribuer', 'Distribuer les cartes', trop || n < V.min ? 'disabled' : '')}${outils()}`]
  },
  cartes: () => ['<h1>Ta carte</h1>', voirCarte ? carte(V.role) : '<button class="carte dos" data-a="voir">Toucher pour voir ta carte</button>',
    `${voirCarte ? go('cacher', "J'ai vu ma carte") : V.pret ? `<p class="centre doux">${V.compte[0]} joueurs sur ${V.compte[1]} ont vu leur carte.</p>` : ''}${V.hote && !voirCarte && V.pret ? (V.compte[0] === V.compte[1] || Date.now() + decalage > V.forcer ? go('nuit', 'Commencer la nuit 1') : '') : ''}`],
  nuit() {
    const e = Date.now() + decalage >= V.ouvre ? V.ecran : null
    // Tant que son rôle n'est pas appelé, chacun a exactement le même écran noir.
    if (!e) return ['<h1>Le village dort</h1>', `<p class="doux">${V.vif ? "Ferme les yeux jusqu'à ce que la voix appelle ton rôle." : 'Les morts gardent les yeux ouverts et la bouche fermée.'}</p>`, forcer('Passer ce rôle, il ne répond pas')]
    return [`<h1>${e.ok ? "C'est noté" : esc(e.titre)}</h1>${e.texte ? `<p>${esc(e.texte)}</p>` : ''}`,
      `${e.carte ? carte(e.carte) : ''}${e.soin ? `<button data-a="soin" aria-pressed="${e.soin === 'oui'}">${e.soin === 'oui' ? 'Potion de vie utilisée' : 'Utiliser la potion de vie'}</button>` : ''}${e.question ? `<p class="doux">${esc(e.question)}</p>` : ''}${e.ids.length ? grille(e) : ''}`,
      go('ok', e.ok ? 'Ferme les yeux' : e.bouton || 'Valider', pret(e) ? '' : 'disabled')]
  },
  mort() {
    const d = V.mort
    if (V.ecran) return [`<h1>${esc(V.ecran.titre)}</h1><p>${esc(V.ecran.texte)}</p>`, grille(V.ecran), go('ok', 'Tirer', pret(V.ecran) ? '' : 'disabled')]
    return [`<h1>${MORT[d.c](nom(d.i))}</h1>`, carte(d.role, 'mini') + (V.tireur != null ? '<p class="centre">Le chasseur choisit sa cible sur son téléphone.</p>' : ''), V.tireur != null ? forcer('Continuer sans tirer') : V.hote ? go('suite', 'Continuer') : attente()]
  },
  succession() {
    if (V.ecran) return [`<h1>${esc(V.ecran.titre)}</h1><p>${esc(V.ecran.texte)}</p>`, grille(V.ecran), go('ok', 'Nommer capitaine', pret(V.ecran) ? '' : 'disabled')]
    return ['<h1>Le capitaine est mort</h1>', `<p>${nom(V.mort.i)} choisit la personne qui prend sa place.</p>`, forcer('Continuer sans capitaine')]
  },
  debat() {
    const lance = !!V.fin
    return [`<h1>${V.info ? esc(V.info) : lance ? 'Qui sont les loups ?' : 'Le village débat'}</h1>${annonces()}`, `${lance ? '<div class="temps"></div>' : ''}${morts()}`,
      V.hote ? (lance || !V.reg.min ? go('vote', 'Passer au vote') : go('debat', `Lancer le débat (${V.reg.min} min)`) + '<button data-a="vote">Voter tout de suite</button>') + outils() : attente() + outils()]
  },
  scrutin() {
    const e = V.ecran, c = `<p class="doux centre">${V.compte[0]} sur ${V.compte[1]} ont voté.</p>`
    if (!e) return [`<h1>Le village vote</h1>`, '<p class="doux">Les morts ne votent pas.</p>', c + forcer('Clore le vote')]
    const blanc = e.vide && !(sel || []).length
    return [`<h1>${e.ok ? "C'est voté" : esc(e.titre)}</h1><p>${esc(e.texte)}</p>`, grille(e), `${go('ok', e.ok ? 'En attente des autres' : blanc ? 'Voter blanc' : 'Voter', pret(e) ? '' : 'disabled')}${c}${forcer('Clore le vote')}`]
  },
  depouille: () => [`<h1>${V.dep.elu != null ? `${nom(V.dep.elu)} a le plus de voix` : 'Égalité, personne ne meurt'}</h1>`, depouille(), V.hote ? go('suite', 'Continuer') : attente()],
  soir: () => [`<h1>${esc(V.info || 'Le soir revient sur le village')}</h1><p>Il reste ${V.joueurs.filter((j) => j.vif).length} joueurs en vie.</p>`, morts(), (V.hote ? go('nuit', `Commencer la nuit ${V.nuit + 1}`) : attente()) + outils()],
  fin: () => [`<h1>${FIN[V.g]}</h1>${certain()}`, recap() + journal(), V.hote ? go('distribuer', 'Rejouer avec les mêmes joueurs') + '<button data-a="salon">Changer les joueurs ou les rôles</button>' : attente()],
  aube: () => ['<h1>Le jour se lève</h1>', '', ''],
  places: () => ['<h1>Qui est assis où ?</h1><p>Faites glisser les noms. Le dernier de la liste est assis à côté du premier.</p>', rangs(V.ph === 'debat' || V.ph === 'soir') + '<p class="doux">Le bouton − retire de la partie un joueur qui doit partir. Sa carte est révélée.</p>', go('ferme', 'Garder ces places')],
}
E.vote = E.election = E.scrutin
const outils = () => `<div class="liens">${V.role ? lien('macarte', 'Revoir ma carte') : ''}${V.hote && V.ph !== 'salon' ? lien('places', 'Changer les places') : ''}${lien('son', 'Son')}${!V.hote && V.ph === 'salon' && V.moi != null ? lien('quitter', 'Quitter') : ''}</div>`

/* La TV et les visiteurs : rien que du public, et rien ne bouge pendant la nuit. */
function ecranTV() {
  const hab = `<div class="habitants">${V.joueurs.map((j) => `<span class="${j.vif ? '' : 'mort'}">${esc(j.nom)}${j.cap ? ', capitaine' : ''}</span>`).join('')}</div>`
  const X = {
    salon: () => ['', partage(), hab],
    cartes: () => ['<h1>Chacun regarde sa carte</h1>', '', hab],
    nuit: () => ['<h1>Le village dort</h1>', '', hab],
    mort: () => ['', `<div class="cote">${carte(V.mort.role, 'mini')}<h1>${MORT[V.mort.c](nom(V.mort.i))}</h1></div>`, V.tireur != null ? '<p>Le chasseur choisit sa cible.</p>' : hab],
    succession: () => ['<h1>Le capitaine est mort</h1>', `<p>${nom(V.mort.i)} choisit la personne qui prend sa place.</p>`, hab],
    election: () => ['<h1>Qui sera capitaine ?</h1>', annonces() + `<p>${V.compte[0]} sur ${V.compte[1]} ont voté.</p>`, hab],
    vote: () => ['<h1>Le village vote</h1>', annonces() + `<p>${V.compte[0]} sur ${V.compte[1]} ont voté.</p>`, hab],
    debat: () => [`<h1>${esc(V.info || 'Qui sont les loups ?')}</h1>`, (V.fin ? '<div class="temps"></div>' : '') + annonces(), hab],
    depouille: () => [`<h1>${V.dep.elu != null ? `${nom(V.dep.elu)} a le plus de voix` : 'Égalité, personne ne meurt'}</h1>`, depouille(), ''],
    soir: () => [`<h1>${esc(V.info || 'Le soir revient sur le village')}</h1>`, '', hab],
    fin: () => [`<h1>${FIN[V.g]}</h1>${certain()}`, recap(), ''],
    aube: E.aube,
  }
  return X[Date.now() < aube ? 'aube' : V.ph]()
}

function choisir() {
  if (!code) return ['accueil', E.accueil()]
  if (!V) return ['charge', E.charge()]
  if (V.ph === 'inconnue') return ['inconnue', E.inconnue()]
  if (tv) return ['tv' + V.ph, ecranTV()]
  if (V.moi == null) return V.ph === 'salon' ? ['prenom', E.prenom()] : ['visiteur', E.visiteur()]
  if (Date.now() < aube) return ['aube', E.aube()]
  if (panneau === 'places' && V.hote && V.ph !== 'nuit') return ['places', E.places()]
  return [V.ph + (V.etape && Date.now() + decalage >= V.ouvre ? V.etape : '') + V.nuit + (V.mort ? V.mort.i : ''), E[V.ph]()]
}

function decor() {
  const ph = V && code ? (Date.now() < aube ? 'aube' : V.ph) : '', jour = ['aube', 'mort', 'succession', 'election', 'debat', 'vote', 'depouille', 'fin'].includes(ph), noir = ph === 'nuit'
  const js = V && V.joueurs && V.joueurs.length ? V.joueurs : Array(7).fill({ vif: true }), n = Math.max(js.length, 5)
  const court = tv && (n > 12 || ['mort', 'depouille', 'fin', 'salon', 'debat'].includes(ph)), L = !tv ? 600 : court ? 1600 : 930, k = L / 600, w = (L - 40) / n
  document.body.className = [jour ? 'jour' : noir ? 'noir' : '', tv ? 'tv' : '', court ? 'court' : '', tv && n > 12 ? 'plein' : ''].join(' ')
  let h = ''
  for (let i = 0; i < n; i++) {
    const x = 20 + i * w, l = w * 0.8, y = 206 - (44 + (i * 37 % 30)) + (i % 2) * 6, mort = js[i] && !js[i].vif
    h += `<path d="M${x} 240V${y}h${l}V240z" fill="var(--sol)"/><path d="M${x - 5} ${y + 2}L${x + l / 2} ${y - 26 - (i * 13 % 12)}L${x + l + 5} ${y + 2}z" fill="var(--toit)"/><rect x="${x + l / 2 - 7}" y="${y + 12}" width="14" height="18" rx="7" fill="${mort && !noir ? 'var(--mont)' : 'var(--fenetre)'}"/>`
  }
  const s = (jour ? `<circle cx="${L / 2}" cy="104" r="50" fill="#fff3e2"/>` : `<circle cx="430" cy="62" r="34" fill="${noir ? '#5e6a60' : '#f1ead6'}"/><circle cx="419" cy="54" r="7" fill="rgba(0,0,0,.13)"/><circle cx="440" cy="72" r="10" fill="rgba(0,0,0,.13)"/>${[[60, 40], [130, 82], [210, 30], [290, 70], [350, 24], [530, 50], [560, 100]].map(([x, y]) => `<circle cx="${x * k}" cy="${y}" r="2" fill="var(--doux)"/>`).join('')}`)
    + `<g transform="scale(${k} 1)"><path d="M-200 240V150Q-60 90 60 132T260 118 420 128 620 104 800 140V240z" fill="var(--mont)" opacity=".55"/><path d="M-200 240V176Q0 130 150 164T430 156 800 170V240z" fill="var(--mont)"/></g>${h}<rect x="-900" y="226" width="2400" height="20" fill="var(--sol)"/>`
  const sc = $('#scene'); sc.setAttribute('viewBox', `0 0 ${L} 240`); if (sc._s !== s) { sc._s = s; sc.innerHTML = s }
  sc.setAttribute('class', !tv && (noir || ['cartes', 'mort', 'vote', 'election', 'depouille', 'succession'].includes(ph) || panneau === 'places') ? 'petit' : '')
}

let cleEcran = '', tire = null
function rendre() {
  if (tire) return
  decor()
  const [cle, [h, c, b]] = choisir(), m = $('#m')
  if (!m.firstChild) m.innerHTML = '<section></section><section></section><section class="bas"></section>'
  // Seule la partie qui a changé est remplacée : un appui en cours sur un nom n'est pas perdu quand un autre joueur valide.
  const dem = V && V.hote && V.demandes && V.demandes.length ? V.demandes.map((d) => `<div class="boite"><p>Un nouveau téléphone demande la place de <b>${esc(d.nom)}</b>. Vérifiez que c'est bien cette personne.</p><div class="choix"><button data-a="accepter" data-i="${d.i}">Accepter</button><button data-a="refuser" data-i="${d.i}">Refuser</button></div></div>`).join('') : ''
  const main = V && V.moi != null && !V.hote && !V.hotePresent && !tv ? '<div class="boite"><p>L\'hôte est déconnecté.</p><button data-a="main">Devenir hôte à sa place</button></div>' : ''
  ;[h, c, main + dem + b].forEach((x, k) => { const s = m.children[k]; if (s._s !== x) { s._s = x; s.innerHTML = x } })
  if (cle !== cleEcran) { cleEcran = cle; scrollTo(0, 0) }
  temps(); voile()
}
function temps() { const t = document.querySelectorAll('.temps'); if (V && V.fin) t.forEach((x) => { x.textContent = reste() }) }
let dernierForcer = false
setInterval(() => { temps(); if (V && V.hote && V.forcer) { const f = Date.now() + decalage >= V.forcer; if (f !== dernierForcer) { dernierForcer = f; rendre() } } }, 250)

function voile() {
  const v = $('#voile')
  let h = ''
  if (panneau === 'carte' && V && V.role) h = carte(V.role) + (V.amour ? `<p>Cupidon t'a lié à <b>${nom(V.amour)}</b>.</p>` : '') + go('ferme', 'Cacher ma carte')
  else if (panneau === 'son') h = `<div class="panneau"><h1>Le son</h1><p>Un seul appareil suffit pour tout le monde : le téléphone de l'hôte, ou la TV.</p><div class="choix"><button data-a="voix" data-v="oui" aria-pressed="${sonore()}">Ici</button><button data-a="voix" data-v="non" aria-pressed="${!sonore()}">Pas ici</button></div><h2>Musique de nuit</h2><div class="choix">${['Coupée', 'Douce', 'Moyenne', 'Forte'].map((t, k) => `<button data-a="musique" data-v="${k}" aria-pressed="${Son.musique === k}">${t}</button>`).join('')}</div><button data-a="test">Tester la voix</button><p class="doux">Montez le volume et désactivez le mode silencieux.</p>${go('ferme', 'Fermer')}</div>`
  else if (V && V.evt && sonore() && !Son.pret() && (tv || V.ph !== 'salon')) h = `<h1>${tv ? 'Le village' : 'Le son est coupé'}</h1><p>${tv ? 'Appuyez sur OK pour ouvrir le village avec la voix et la musique.' : 'Cet appareil fait la voix. Touchez le bouton pour la remettre.'}</p>${go('ouvre', 'Activer le son', 'autofocus')}${lien('muet', 'Continuer sans le son')}`
  if (v._s !== h) { v._s = h; v.innerHTML = h; v.hidden = !h; const a = v.querySelector('[autofocus]'); if (a) a.focus() }
}

/* ---------- gestes ---------- */
const SONS = ['nuit1', 'nuit', 'voyante', 'voyante_fin', 'salvateur', 'salvateur_fin', 'loups', 'loups_fin', 'sorciere', 'sorciere_fin', 'corbeau', 'corbeau_fin', 'jour', 'mort0', 'mort1', 'mort2', 'debat', 'vote', 'musique']
const reprend = () => { if (V && V.ph) { Son.precharge(SONS); if (sonore()) Son.nuit(NUIT(V.ph)) } }
const A = {
  async creer(b) { b.disabled = true; try { const r = await (await fetch('/api/loup-garou/partie', { method: 'POST' })).json(); if (r.code) { location.href = BASE + r.code; return } } catch { /* réseau */ } b.disabled = false; alerte('La partie n\'a pas pu être créée. Réessayez dans un instant.') },
  accueil() { location.href = BASE + 'partie/' },
  tv() { const c = code || ($('#code').value || '').toUpperCase(); if (/^[A-Z]{4}$/.test(c)) location.href = `${BASE}${c}/tv`; else { alerte('Entrez d\'abord le code de la partie.'); $('#code').focus() } },
  sel(b) {
    const i = +b.dataset.i, e = V.ecran, c = sel || []
    sel = c.includes(i) ? c.filter((x) => x !== i) : [...c, i].slice(-e.max)
    envoie({ a: 'choix', ids: sel })
  },
  ok() { envoie({ a: 'ok' }) }, soin() { envoie({ a: 'soin' }) },
  voir() { voirCarte = true }, cacher() { voirCarte = false; envoie({ a: 'pret' }) },
  reg(b) { const k = b.dataset.k, v = b.dataset.v; envoie({ a: 'config', reg: { [k]: k === 'role' ? v : +v } }) },
  retirer(b) { const c = 'retirer' + b.dataset.i; if (V.ph !== 'salon' && sur !== c) { sur = c; return } sur = ''; panneau = ''; envoie({ a: 'retirer', i: +b.dataset.i }) },
  reprise(b) { envoie({ a: 'reprise', i: +b.dataset.i }) },
  accepter(b) { envoie({ a: 'accepter', i: +b.dataset.i, oui: true }) }, refuser(b) { envoie({ a: 'accepter', i: +b.dataset.i, oui: false }) },
  macarte() { panneau = 'carte' }, places() { panneau = 'places' }, son() { panneau = 'son' }, ferme() { panneau = '' },
  async voix(b) { Son.voix = b.dataset.v; Son.garde(); if (sonore()) { await Son.ouvre(); reprend() } else { Son.dis(); Son.nuit(false) } sonTV() },
  musique(b) { Son.musique = +b.dataset.v; Son.garde(); Son.regle() },
  async test() { await Son.ouvre(); Son.dis('test') },
  async ouvre() { await Son.ouvre(); reprend(); Son.dis('test'); sonTV() }, muet() { Son.voix = 'non'; Son.garde(); sonTV() },
}
for (const a of ['distribuer', 'nuit', 'suite', 'debat', 'vote', 'forcer', 'salon', 'main', 'quitter']) A[a] = () => envoie({ a })
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return
  veille(); if (!String(b.dataset.a).startsWith('retirer')) sur = ''
  if (V && sonore() && !Son.pret() && !['ouvre', 'muet', 'voix'].includes(b.dataset.a)) Son.ouvre().then(() => { reprend(); voile() })
  await A[b.dataset.a](b)
  if (V || !code) rendre()
})
document.addEventListener('submit', (e) => {
  e.preventDefault(); veille()
  if (e.target.id === 'fcode') { const c = $('#code').value.toUpperCase().trim(); if (/^[A-Z]{4}$/.test(c)) location.href = BASE + c; else alerte('Le code a quatre lettres.') }
  if (e.target.id === 'fnom') { const n = $('#prenom').value.trim(); if (!n) { $('#prenom').focus(); return } ecrit('lg-nom', n); envoie({ a: 'rejoindre', nom: n }) }
})
document.addEventListener('input', (e) => { if (e.target.id === 'code' || e.target.id === 'prenom') alerte('') })

/* Places : glisser un nom, ou flèches haut et bas. */
const deplace = (de, a) => {
  const l = V.joueurs; l.splice(a, 0, l.splice(de, 1)[0]); $('#m').classList.add('lache'); rendre()
  requestAnimationFrame(() => $('#m').classList.remove('lache')); envoie({ a: 'places', ids: l.map((j) => j.i) })
}
const bouge = () => {
  const t = tire, dy = t.cy + scrollY - t.y
  t.a = Math.max(0, Math.min(t.l.length - 1, Math.round(t.de + dy / t.pas)))
  t.l.forEach((x, i) => { x.style.transform = i === t.de ? `translateY(${dy}px)` : i > t.de && i <= t.a ? `translateY(${-t.pas}px)` : i < t.de && i >= t.a ? `translateY(${t.pas}px)` : '' })
}
const defile = () => { if (!tire) return; const v = tire.cy < 70 ? -7 : tire.cy > innerHeight - 70 ? 7 : 0; if (v) { scrollBy(0, v); bouge() } requestAnimationFrame(defile) }
document.addEventListener('pointerdown', (e) => {
  const h = e.target.closest('[data-d]'); if (!h || e.button || tire) return
  const r = h.closest('.rang'), l = [...r.parentNode.children], de = l.indexOf(r)
  if (l.length < 2) return
  e.preventDefault()
  tire = { id: e.pointerId, l, de, a: de, cy: e.clientY, y: e.clientY + scrollY, pas: l[1].offsetTop - l[0].offsetTop }
  try { h.setPointerCapture(e.pointerId) } catch { /* pointeur déjà relâché */ }
  r.classList.add('tire'); defile()
})
document.addEventListener('pointermove', (e) => { if (tire && tire.id === e.pointerId) { tire.cy = e.clientY; bouge() } })
const lache = (e) => {
  if (!tire || tire.id !== e.pointerId) return
  const { de, a, l } = tire; tire = null
  l.forEach((x) => { x.style.transform = ''; x.classList.remove('tire') })
  if (e.type === 'pointerup' && a !== de) deplace(de, a); else rendre()
}
document.addEventListener('pointerup', lache); document.addEventListener('pointercancel', lache)
document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-d]')) e.preventDefault() })
document.addEventListener('keydown', (e) => {
  const h = e.target.closest && e.target.closest('[data-d]'), d = { ArrowUp: -1, ArrowDown: 1 }[e.key]
  if (!h || !d) return
  e.preventDefault(); const de = [...document.querySelectorAll('[data-d]')].indexOf(h), a = de + d
  if (a < 0 || a >= V.joueurs.length) return
  deplace(de, a); document.querySelectorAll('[data-d]')[a].focus()
})

rendre(); relie()
}
