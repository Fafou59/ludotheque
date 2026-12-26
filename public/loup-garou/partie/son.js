// La voix et la musique. Un seul appareil les joue d'habitude : l'hôte, ou la TV.
// À augmenter quand un enregistrement change : les téléphones gardent les sons une semaine.
const VERSION = 2
window.Son = (() => {
  let ctx, src, mus, volume, parle = 0, joue = false, serie = 0
  const buf = {}, NIVEAU = [0, 0.3, 0.6, 1]
  const lit = (k, d) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
  const S = {
    voix: lit('lg-voix', ''), musique: +lit('lg-musique', 2),
    garde() { try { localStorage.setItem('lg-voix', S.voix); localStorage.setItem('lg-musique', S.musique) } catch { /* navigation privée */ } },
    pret: () => ctx?.state === 'running',
    /** À appeler depuis un appui : les navigateurs refusent le son sans geste. */
    async ouvre() {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch { /* ancien Safari */ }
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)()
      if (ctx.state !== 'running') await ctx.resume().catch(() => {})
      return S.pret()
    },
    precharge(l) { for (const id of l) charge(id).catch(() => {}) },
    async dis(...ids) {
      const k = ++serie
      try { src?.stop() } catch { /* déjà fini */ }
      for (const id of ids) {
        if (k !== serie || !S.pret()) return
        if (id === 'pause') { await new Promise((r) => setTimeout(r, 2600)); continue }
        try {
          const b = await charge(id); if (k !== serie) return
          const s = src = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination)
          parle++; regle(0.12); s.start()
          await Promise.race([new Promise((r) => { s.onended = r }), new Promise((r) => setTimeout(r, b.duration * 1000 + 600))])
          parle--; regle()
          await new Promise((r) => setTimeout(r, 350))
        } catch { /* un son manquant n'arrête pas la partie */ }
      }
    },
    async nuit(on) {
      joue = on
      if (on && !mus && S.pret()) {
        mus = true
        try {
          const b = await charge('musique'); volume = ctx.createGain(); volume.gain.value = 0
          mus = ctx.createBufferSource(); mus.buffer = b; mus.loop = true; mus.loopStart = 0.3; mus.loopEnd = 64.3
          mus.connect(volume).connect(ctx.destination); mus.start(0, 0.3)
        } catch { mus = null }
      }
      regle(0.8)
    },
    regle: () => regle(0.1),
  }
  const regle = (s = 0.35) => { if (volume) volume.gain.setTargetAtTime(joue ? NIVEAU[S.musique] * (parle ? 0.3 : 1) : 0, ctx.currentTime, s) }
  const charge = (id) => (buf[id] = buf[id] || fetch(`/loup-garou/sons/${id}.mp3?v=${VERSION}`).then((r) => r.arrayBuffer()).then((a) => new Promise((ok, non) => ctx.decodeAudioData(a, ok, non))).catch((e) => { delete buf[id]; throw e }))
  return S
})()
