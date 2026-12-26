// Loup-garou, chacun son téléphone : une adresse pour créer une partie, une pour s'y connecter en temps réel.
import { DurableObject } from 'cloudflare:workers'
import { nouvelle, rejoindre, agir, vue, tic, echeance, parJeton, hasard } from './moteur.js'

const LETTRES = 'ABCDEFGHJKLMNPRSTUVWXYZ', VIE = 12 * 3600 * 1000
const partie = (env, code) => (env.SANS_JURIDICTION === 'oui' ? env.PARTIE : env.PARTIE.jurisdiction('eu')).getByName(code)

/** « chemin » est la fin de l'adresse, après /api/loup-garou. */
export async function api(req, env, chemin) {
  if (chemin === '/partie' && req.method === 'POST') {
    for (let k = 0; k < 8; k++) {
      const code = Array.from({ length: 4 }, () => LETTRES[hasard(LETTRES.length)]).join('')
      if (await partie(env, code).creer(code)) return Response.json({ code })
    }
    return Response.json({ erreur: 'Aucun code libre, réessayez.' }, { status: 503 })
  }
  const m = chemin.match(/^\/partie\/([A-Z]{4})$/)
  if (m && req.headers.get('Upgrade') === 'websocket') return partie(env, m[1]).fetch(req)
  return new Response('Introuvable', { status: 404 })
}

export class Partie extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    ctx.blockConcurrencyWhile(async () => { this.S = (await ctx.storage.get('S')) ?? null })
  }

  async creer(code) {
    if (this.S) return false
    this.S = nouvelle(code)
    await this.garde()
    return true
  }

  async garde() {
    await this.ctx.storage.put('S', this.S)
    await this.ctx.storage.setAlarm(echeance(this.S) ?? Date.now() + VIE)
  }

  fetch() {
    const [client, serveur] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(serveur)
    return new Response(null, { status: 101, webSocket: client })
  }

  /** Les connexions ouvertes qui se sont présentées, avec le joueur de chacune (null : TV ou visiteur). */
  prises(sauf) {
    return this.ctx.getWebSockets().filter((w) => w !== sauf && w.readyState === WebSocket.OPEN).map((w) => {
      const a = w.deserializeAttachment()
      return a && { w, a, i: a.tv ? null : (parJeton(this.S, a.jeton)?.i ?? null) }
    }).filter(Boolean)
  }

  diffuse(sauf) {
    const p = this.prises(sauf), la = new Set(p.map((x) => x.i)), t = Date.now()
    // Quand une TV fait la voix, le téléphone de l'hôte se tait de lui-même.
    const tvSonore = p.some((x) => x.a.tv && x.a.son)
    for (const { w, a, i } of p) {
      const V = vue(this.S, i, la, t)
      V.tvSonore = tvSonore
      if (i == null && !a.tv && this.S.demandes.some((d) => d.jeton === a.jeton)) V.attente = true
      try { w.send(JSON.stringify(V)) } catch { /* connexion en train de se fermer */ }
    }
  }

  async webSocketMessage(w, brut) {
    if (typeof brut !== 'string' || brut.length > 2000) return
    let m
    try { m = JSON.parse(brut) } catch { return }
    if (!m || typeof m !== 'object') return
    if (!this.S) { w.send('{"ph":"inconnue"}'); return }
    if (m.a === 'bonjour') {
      if (!m.tv && !/^[\w-]{16,64}$/.test(m.jeton ?? '')) return
      w.serializeAttachment(m.tv ? { tv: true } : { jeton: m.jeton })
      this.diffuse(); return
    }
    const a = w.deserializeAttachment()
    if (a?.tv && m.a === 'son') { w.serializeAttachment({ tv: true, son: !!m.oui }); this.diffuse(); return }
    if (!a || a.tv) return
    const p = this.prises(), la = new Set(p.map((x) => x.i)), i = parJeton(this.S, a.jeton)?.i ?? null
    let err
    if (m.a === 'rejoindre') err = rejoindre(this.S, a.jeton, m.nom)
    else if (m.a === 'reprise' && i == null) {
      // Un nouveau téléphone demande la place d'un joueur déconnecté : l'hôte doit accepter, sinon on verrait sa carte.
      const x = this.S.joueurs.find((q) => q.i === m.i)
      if (x && !la.has(x.i)) this.S.demandes = [...this.S.demandes.filter((d) => d.i !== x.i && d.jeton !== a.jeton), { i: x.i, jeton: a.jeton }]
    } else if (i != null) err = agir(this.S, i, m, Date.now(), la)
    if (err) { w.send(JSON.stringify({ erreur: err })); return }
    await this.garde()
    this.diffuse()
  }

  webSocketClose(w) { if (this.S) this.diffuse(w) }
  webSocketError(w) { if (this.S) this.diffuse(w) }

  async alarm() {
    if (!this.S) return
    if (tic(this.S, Date.now())) { await this.garde(); this.diffuse(); return }
    if (echeance(this.S) != null || this.prises().length) { await this.garde(); return }
    // Douze heures sans rien : la partie et ses prénoms sont effacés.
    this.S = null
    await this.ctx.storage.deleteAll()
  }
}
