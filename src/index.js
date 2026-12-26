// Le serveur de la ludothèque. Les fichiers de public/ sont servis sans passer par ici ;
// il ne reçoit que les adresses qui ne correspondent à aucun fichier.
import { api } from './loup-garou/partie.js'
export { Partie } from './loup-garou/partie.js'

export default {
  async fetch(req, env) {
    const url = new URL(req.url), page = (chemin) => env.ASSETS.fetch(new Request(new URL(chemin, url), { headers: req.headers }))
    if (url.pathname.startsWith('/api/loup-garou/')) return api(req, env, url.pathname.slice('/api/loup-garou'.length))
    // /loup-garou/ABCD (un joueur) et /loup-garou/ABCD/tv (le village en grand) ouvrent la même page.
    if (/^\/loup-garou\/[a-z]{4}(\/tv)?\/?$/i.test(url.pathname)) return page('/loup-garou/partie/')
    if (/^\/loup-garou\/?$/.test(url.pathname)) return Response.redirect(new URL('/#loup-garou', url), 302)
    const r = await page('/404')
    return new Response(r.body, { status: 404, headers: r.headers })
  },
}
