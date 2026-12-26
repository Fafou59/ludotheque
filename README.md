# Ludothèque

Des jeux à ouvrir sur un téléphone, réunis derrière un portail. Tout est servi par un seul Worker Cloudflare, sans étape de construction.

| Adresse | Page |
|---|---|
| `/` | Le portail |
| `/compteur/` | Compteur de points. Les scores restent dans le navigateur. |
| `/loup-garou/un-telephone/` | Loup-garou, un seul téléphone pour toute la table |
| `/loup-garou/partie/` | Loup-garou, chacun son téléphone : créer ou rejoindre une partie |
| `/loup-garou/ABCD` | La partie ABCD, sur le téléphone d'un joueur |
| `/loup-garou/ABCD/tv` | Le village en grand. Aucun secret n'y est envoyé. |

## Le code

- `public/` : les pages. Un dossier par jeu.
- `src/index.js` : le serveur. Il ne reçoit que les adresses sans fichier.
- `src/loup-garou/moteur.js` : les règles du mode « chacun son téléphone ». `vue()` décide de ce que chaque appareil a le droit de recevoir.
- `src/loup-garou/partie.js` : un Durable Object par partie, hébergé dans l'Union européenne. Les prénoms sont effacés douze heures après la dernière action.
- `tests/` : mille parties simulées, qui vérifient aussi qu'aucun secret ne fuit.

Le mode « un seul téléphone » a ses propres règles, dans sa page. Une règle changée dans un mode est à reporter dans l'autre.

## Ajouter un jeu

Créer son dossier dans `public/`, puis ajouter sa boîte dans `public/index.html`.

## Lancer en local

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
npm test
```

## Crédits

Voix de synthèse Piper, modèle « siwis » (enregistrements SIWIS, CC BY 4.0). Polices Alegreya Sans, Grenze Gotisch, Lilita One et Rubik (SIL OFL). QR code : qrcode-generator (MIT).
