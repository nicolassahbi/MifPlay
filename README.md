# 🎄 Soirée Jeux en Famille — Édition Noël

Plateforme locale de jeux multi-générations pour animer le repas de Noël :
- **Écran principal TV (`/`)** — idéal à caster via **Chromecast** depuis Chrome.
- **Téléphones en Wi-Fi local (`/play`)** — QR code sur la télé, chaque joueur rejoint en 3 secondes et transforme son téléphone en **buzzer** / manette QCM.
- **Console Animateur (`/host`)** — pilote les jeux sans spoiler les réponses sur la télé et gère les photos via **Google Photos Picker API**.

## Démarrage rapide

```bash
npm start
```

Ouvre ensuite :
- **Console Animateur** : `http://localhost:3000/host`
- **Écran TV (à caster)** : `http://localhost:3000/` (Chrome → menu ⋮ → *Caster...* → *Caster l'onglet*)
- **Téléphones** : scanner le QR code affiché sur la télé (même Wi-Fi).

> **Pare-feu Windows** : au premier lancement, autorise Node.js sur les réseaux privés pour que les téléphones accèdent à `http://<IP_LOCALE>:3000/play`.

## Mini-jeux inclus

1. **🔍 Zoom Mystère (Google Photos)** : la photo démarre très floue/zoomée et se révèle doucement. Le premier qui buzze sur son téléphone répond à voix haute.
2. **📅 Quelle année ? (Google Photos)** : retrouver l'année de prise de vue parmi 4 propositions (générées automatiquement depuis `createTime`).
3. **⏳ Avant ou Après ? (Google Photos)** : deux photos côte à côte — laquelle a été prise en premier ?
4. **🎅 Quiz de Noël** : 20 questions festives multi-générations prêtes immédiatement.
5. **🚨 Buzzer Libre** : pour inventer vos propres jeux (blind test, mime, devinettes…).

## Configurer Google Photos Picker API (une seule fois)

1. Va sur [Google Cloud Console](https://console.cloud.google.com/) et crée/choisis un projet.
2. Dans **API et services → Bibliothèque**, active **Google Photos Picker API**.
3. Configure l'**Écran de consentement OAuth** (type *Externe*) et ajoute ton compte Gmail dans **Utilisateurs test**.
4. Dans **Identifiants → Créer un identifiant → ID client OAuth**, choisis **Application Web** et ajoute exactement l'URI de redirection :
   ```
   http://localhost:3000/api/auth/google/callback
   ```
5. Colle ton **Client ID** et **Client Secret** dans `/host` (ou dans un fichier `.env`), puis clique sur **Se connecter avec Google**.
6. Clique sur **Choisir des photos dans Google Photos** : les photos sélectionnées sont récupérées en version redimensionnée (`1600×1200`) et mises en cache localement dans `cache/photos/` (rapide et sans expiration des liens Google).

> *Astuce* : la Google Photos Picker API ne fournit pas le lieu GPS ni les légendes, mais renvoie bien la date exacte (`createTime`). Tu peux ajouter une légende ou un indice optionnel depuis la galerie dans `/host`.
