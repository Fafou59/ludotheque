import test from 'node:test'
import assert from 'node:assert/strict'
import { nouvelle, rejoindre, agir, vue, tic, vifs, gagnant, loupsCertains, recommande, paquet } from '../src/loup-garou/moteur.js'

const h = (n) => Math.floor(Math.random() * n), au = (a) => a[h(a.length)]
const NOMS = ['Léa', 'Hugo', 'Marie', 'Papi', 'Zoé', 'Nico', 'Inès', 'Paul', 'Ana', 'Luc', 'Eva', 'Tom', 'Rose', 'Karim', 'Lina', 'Jules', 'Emma', 'Théo', 'Nora', 'Max']
function table(n, reg) {
  const S = nouvelle('ABCD')
  for (let k = 0; k < n; k++) assert.equal(rejoindre(S, 'jeton-' + k, NOMS[k]), undefined)
  Object.assign(S.reg, reg, { roles: { ...S.reg.roles, ...reg?.roles } })
  return S
}
const tous = (S) => new Set(S.places)

/** Personne ne reçoit une carte qu'il ne devrait pas connaître. */
function secrets(S, t) {
  if (S.ph === 'salon' || S.ph === 'fin') return
  for (const i of [null, ...S.places]) {
    const V = vue(S, i, tous(S), t)
    for (const x of V.joueurs) if (x.vif) { assert.equal(x.role, undefined); assert.equal(x.amour, undefined) }
    const e = V.ecran, r = i == null ? null : S.cartes[i]
    if (i == null) { assert.equal(e, undefined); assert.equal(V.role, undefined) }
    if (S.ph !== 'nuit') continue
    const attendu = { loups: 'loup', vu: 'voyante' }[S.e] ?? S.e
    assert.equal(!!e, i != null && V.vif && (S.e === 'amour' || r === attendu), `seul le rôle appelé a un écran (${S.e})`)
    if (!e) {
      const brut = JSON.stringify({ ...V, role: undefined, reg: undefined, evt: undefined, joueurs: undefined })
      assert.ok(!/etape|attaqué|loup|carte/.test(brut), brut)
    }
  }
}

function joue(S) {
  let t = 1e6
  const H = (a, m) => agir(S, S.hote, { a, ...m }, t, tous(S))
  assert.equal(H('distribuer'), undefined)
  for (let pas = 0; pas < 3000; pas++) {
    t += 1000; secrets(S, t)
    const avant = S.ph
    if (S.ph === 'cartes') { for (const i of S.places) agir(S, i, { a: 'pret' }, t, tous(S)); H('nuit') } else if (S.ph === 'nuit') {
      const e0 = S.e, n0 = S.nuit, qui = vifs(S).filter((i) => vue(S, i, tous(S), t).ecran)
      assert.ok(qui.length && S.evt.voix.length)
      const cible = au(vifs(S).filter((x) => S.cartes[x] !== 'loup'))
      for (const i of qui) {
        const e = vue(S, i, tous(S), t).ecran, libres = e.ids.filter((x) => !e.non.includes(x))
        const ids = e0 === 'loups' ? [cible] : e.vide && h(2) ? [] : libres.sort(() => Math.random() - 0.5).slice(0, e.max)
        agir(S, i, { a: 'choix', ids }, t, tous(S)); if (e.soin && h(2)) agir(S, i, { a: 'soin' }, t, tous(S))
      }
      if (h(20)) for (const i of qui) { if (S.ph === 'nuit' && S.e === e0 && S.nuit === n0) agir(S, i, { a: 'ok' }, t, tous(S)) } else { t = S.limite; assert.ok(tic(S, t)) }
      assert.ok(S.ph !== 'nuit' || S.e !== e0, 'la nuit avance')
    } else if (S.ph === 'mort' && S.tireur != null) {
      const e = vue(S, S.tireur, tous(S), t).ecran
      assert.ok(e); agir(S, S.tireur, { a: 'choix', ids: [au(e.ids)] }, t, tous(S)); agir(S, S.tireur, { a: 'ok' }, t, tous(S))
    } else if (S.ph === 'succession') {
      const i = S.mort.i, e = vue(S, i, tous(S), t).ecran
      agir(S, i, { a: 'choix', ids: [au(e.ids)] }, t, tous(S)); agir(S, i, { a: 'ok' }, t, tous(S)); assert.ok(S.capitaine != null)
    } else if (S.ph === 'mort' || S.ph === 'depouille') H('suite')
    else if (S.ph === 'debat') {
      if (S.reg.cap) assert.ok(S.capitaine != null && !S.morts.includes(S.capitaine))
      if (h(3)) H('vote'); else { H('debat'); t = S.fin - 30000; assert.ok(tic(S, t)); assert.equal(S.ph, 'debat'); t += 30000; assert.ok(tic(S, t)); assert.equal(S.ph, 'vote') }
    } else if (S.ph === 'vote' || S.ph === 'election') {
      const c = au(vifs(S))
      for (const i of [...vifs(S)]) { const e = vue(S, i, tous(S), t).ecran, x = e.ids.includes(c) ? c : au(e.ids); agir(S, i, { a: 'choix', ids: [h(4) ? x : au(e.ids)] }, t, tous(S)) }
      for (const i of [...vifs(S)]) if (S.ph === avant) agir(S, i, { a: 'ok' }, t, tous(S))
      assert.notEqual(S.ph, avant)
    } else if (S.ph === 'soir') { assert.equal(gagnant(S), ''); H('nuit') } else if (S.ph === 'fin') return S.g
  }
  assert.fail('la partie ne finit pas : ' + S.ph)
}

test('mille parties vont au bout sans fuite de secret', () => {
  const g = {}
  for (let k = 0; k < 1000; k++) {
    const n = 6 + h(15), roles = {}
    let reste = n - recommande(n)
    for (const r of ['voyante', 'sorciere', 'chasseur', 'salvateur', 'corbeau', 'ours', 'cupidon']) roles[r] = reste > 0 && h(2) ? (reste--, 1) : 0
    const S = table(n, { roles, cap: h(2), voix: 1 + h(3), loups: recommande(n) }), x = joue(S)
    if (x === 'loups' && vifs(S).some((i) => S.cartes[i] !== 'loup')) { assert.ok(S.certain); g.certaines = (g.certaines ?? 0) + 1 }
    g[x] = (g[x] ?? 0) + 1
  }
  console.log(g)
})

const nuitFixe = (S, cartes) => { agir(S, S.hote, { a: 'distribuer' }, 0, tous(S)); S.cartes = Object.fromEntries(S.places.map((i, k) => [i, cartes[k]])); agir(S, S.hote, { a: 'nuit' }, 0, tous(S)) }
/** Joue l'étape en cours : des choix par joueur, puis validation. */
const etape = (S, nom, c = {}, soin) => {
  assert.equal(S.e, nom)
  for (const [i, ids] of Object.entries(c)) agir(S, +i, { a: 'choix', ids }, 0, tous(S))
  const qui = vifs(S).filter((i) => vue(S, i, tous(S), 0).ecran)
  if (soin) agir(S, qui[0], { a: 'soin' }, 0, tous(S))
  for (const i of qui) if (S.ph === 'nuit' && S.e === nom) agir(S, i, { a: 'ok' }, 0, tous(S))
}

test('les rôles sont appelés un par un, le salvateur sauve, le corbeau et l’ours parlent', () => {
  const S = table(7, { roles: { salvateur: 1, corbeau: 1, ours: 1, chasseur: 0 }, voix: 2 })
  nuitFixe(S, ['ours', 'loup', 'salvateur', 'sorciere', 'loup', 'corbeau', 'voyante'])
  assert.deepEqual(S.evt.voix, ['nuit1', 'pause', 'voyante'])
  etape(S, 'voyante', { 7: [2] })
  assert.equal(vue(S, 7, tous(S), 0).ecran.carte, 'loup')
  etape(S, 'vu'); assert.deepEqual(S.evt.voix, ['voyante_fin', 'pause', 'salvateur'])
  etape(S, 'salvateur', { 3: [4] }); etape(S, 'loups', { 2: [4], 5: [4] })
  assert.match(vue(S, 4, tous(S), 0).ecran.texte, /tué personne/)
  assert.equal(vue(S, 4, tous(S), 0).ecran.soin, undefined)
  etape(S, 'sorciere'); etape(S, 'corbeau', { 6: [7] })
  assert.equal(S.ph, 'debat'); assert.deepEqual(S.morts, []); assert.equal(S.grogne, true); assert.equal(S.corb, 7)
  assert.deepEqual(S.evt.voix, ['corbeau_fin', 'pause', 'jour', 'mort0', 'ours', 'accuse'])
  agir(S, 1, { a: 'vote' }, 0, tous(S))
  for (const i of S.places) agir(S, i, { a: 'choix', ids: i === 1 ? [7] : [] }, 0, tous(S))
  for (const i of S.places) if (S.ph === 'vote') agir(S, i, { a: 'ok' }, 0, tous(S))
  assert.deepEqual(S.dep.totaux, [[7, 3]]); assert.equal(S.dep.elu, 7)
})

test('cupidon : tout le monde lit son écran, et seuls les amoureux apprennent quelque chose', () => {
  const S = table(7, { roles: { cupidon: 1, voyante: 0 } })
  nuitFixe(S, ['cupidon', 'loup', 'loup', 'sorciere', 'chasseur', 'village', 'village'])
  etape(S, 'cupidon', { 1: [2, 6] }); assert.equal(S.e, 'amour')
  assert.match(vue(S, 2, tous(S), 0).ecran.texte, /Nico/); assert.match(vue(S, 1, tous(S), 0).ecran.texte, /pas choisi/)
  etape(S, 'amour'); assert.equal(S.e, 'loups')
})

test('la meute se met d’accord, et un rôle muet est passé', () => {
  const S = table(7, { roles: { voyante: 0 } })
  nuitFixe(S, ['village', 'loup', 'loup', 'sorciere', 'chasseur', 'village', 'village'])
  assert.equal(S.e, 'loups')
  agir(S, 2, { a: 'choix', ids: [1] }, 0, tous(S)); agir(S, 3, { a: 'choix', ids: [4] }, 0, tous(S)); agir(S, 2, { a: 'ok' }, 0, tous(S))
  assert.equal(S.e, 'loups', 'pas de validation sans accord')
  assert.equal(vue(S, 3, tous(S), 0).ecran.tags[1], 'choix de Hugo')
  agir(S, 3, { a: 'choix', ids: [3] }, 0, tous(S)); assert.deepEqual(S.n.choix[3], [4], 'un loup ne vise pas un loup')
  agir(S, 6, { a: 'choix', ids: [1] }, 0, tous(S)); assert.equal(S.n.choix[6], undefined, 'un dormeur ne joue pas')
  agir(S, 3, { a: 'choix', ids: [1] }, 0, tous(S)); agir(S, 3, { a: 'ok' }, 0, tous(S)); assert.equal(S.e, 'sorciere')
  assert.match(vue(S, 4, tous(S), 0).ecran.texte, /attaqué Léa/)
  assert.match(agir(S, 5, { a: 'forcer' }, 1e9, tous(S)), /hôte/)
  assert.ok(!tic(S, S.limite - 1)); assert.ok(tic(S, S.limite)); assert.equal(S.ph, 'mort')
})

test('la partie s’arrête quand les loups ne peuvent plus perdre', () => {
  const cas = (cartes, x = {}, moment = 'soir') => {
    const S = table(5, { cap: x.cap ?? 0, voix: x.voix ?? 1 })
    S.places = cartes.map((_, k) => k + 1); S.cartes = Object.fromEntries(cartes.map((c, k) => [k + 1, c]))
    Object.assign(S, { morts: [], soin: false, poison: false, amour: null, corb: null, campCap: null }, x.S)
    return loupsCertains(S, moment)
  }
  const L = 'loup', V = 'village'
  assert.equal(cas([L, V], {}, 'jour'), true)
  assert.equal(cas([L, L, V, V], {}, 'jour'), true)
  assert.equal(cas([L, V, V], {}, 'jour'), false, 'deux voix contre une')
  assert.equal(cas([L, V, V]), true, 'la nuit va tuer un villageois')
  assert.equal(cas([L, V, V, V]), false)
  assert.equal(cas([L, 'chasseur']), false, 'le chasseur emporte le dernier loup')
  assert.equal(cas([L, L, 'chasseur', V], {}, 'jour'), true, 'même après son tir il reste un loup contre un villageois')
  assert.equal(cas([L, 'sorciere'], { S: { poison: true } }), false, 'la potion de mort peut tuer le loup')
  assert.equal(cas([L, 'sorciere']), true)
  assert.equal(cas([L, 'sorciere', V], { S: { soin: true } }), false, 'la potion de vie laisse un vote gagnant')
  assert.equal(cas([L, 'salvateur', V]), false, 'le salvateur peut sauver le bon joueur')
  assert.equal(cas([L, L, 'corbeau', V], { S: { corb: 1 } }, 'jour'), false, 'la voix du corbeau départage')
  assert.equal(cas([L, L, 'corbeau', V], {}, 'jour'), true, 'sans accusation ce jour-là, il est trop tard')
  assert.equal(cas([L, L, V, V], { cap: 1, S: { campCap: V } }, 'jour'), false, 'le capitaine départage')
  assert.equal(cas([L, L, V, V], { cap: 1, S: { campCap: L } }, 'jour'), true)
  assert.equal(cas([L, L, V, V], { S: { amour: [1, 3] } }, 'jour'), false, 'des amoureux des deux camps')
  assert.equal(cas([L, V], { S: { corb: 1 } }, 'jour'), false, 'le corbeau accuse le dernier loup')
})

test('le nombre de loups suit la recommandation, sauf si l’hôte en choisit un autre', () => {
  assert.deepEqual([6, 7, 8, 11, 12, 17, 18, 20].map(recommande), [1, 1, 2, 2, 3, 3, 4, 4])
  const S = nouvelle('ABCD'), H = (a, m) => agir(S, S.hote, { a, ...m }, 0, tous(S)), arrive = (k) => rejoindre(S, 'jeton-' + k, NOMS[k])
  for (let k = 0; k < 5; k++) arrive(k)
  assert.match(H('distribuer'), /au moins 6/); assert.equal(S.ph, 'salon')
  for (let k = 5; k < 8; k++) arrive(k)
  assert.equal(S.reg.loups, 2); assert.equal(vue(S, 1, tous(S), 0).recommande, 2)
  H('retirer', { i: 8 }); assert.equal(S.reg.loups, 1, 'un départ fait redescendre')
  H('config', { reg: { loups: 3 } }); arrive(7); assert.equal(S.reg.loups, 3, 'le choix de l’hôte reste')
  H('config', { reg: { loups: 2 } }); for (let k = 8; k < 12; k++) arrive(k)
  assert.equal(S.reg.loups, 3, 'revenir à la recommandation la fait suivre de nouveau')
  assert.equal(H('distribuer'), undefined); assert.equal(Object.values(S.cartes).filter((c) => c === 'loup').length, 3)
})

test('une table de vingt est complète, le suivant est refusé', () => {
  const S = nouvelle('ABCD')
  for (let k = 0; k < 20; k++) assert.equal(rejoindre(S, 'jeton-' + k, NOMS[k]), undefined)
  assert.match(rejoindre(S, 'jeton-20', 'Trop'), /complète \(20 joueurs\)/)
  assert.equal(S.joueurs.length, 20); assert.equal(S.reg.loups, 4)
})
