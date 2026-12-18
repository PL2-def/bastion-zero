# BASTION ZÉRO — ZOMBIES (Solo & Coop P2P • GitHub Pages)

**BASTION ZÉRO — ZOMBIES** est un FPS 3D complet inspiré du mode Zombies de *Call of Duty: Black Ops*, propulsé par **Three.js** et **PeerJS (WebRTC)**. Il fonctionne 100 % côté client sans serveur backend et est prêt pour **GitHub Pages**.

---

## Nouveautés majeures

- **Rendu HDR PBR & Bloom Post-Processing** :
  - 17 ensembles de textures PBR réelles **Poly Haven CC0** (`diff` / `nor` / `arm`) appliquées par secteur, dôme céleste nocturne **Voie Lactée**, particules Élément 115, arcs Tesla dynamiques et pipeline **Three.js `EffectComposer` + `UnrealBloomPass` + `OutputPass`** (réglages *Ultra / Élevée / Performance*).
- **Modèles 3D détaillés & Pack-a-Punch Niveau II Élémentaire** :
  - **8 Armes 3D multi-pièces** avec éjection de douilles 3D, inertie de visée (sway), glissade tactique, posture de sprint et double niveau d'amélioration **Pack-a-Punch II ★★** débloquant 4 mods élémentaires (*Cryo-Gel*, *Arc Tesla*, *Napalm Ω*, *Vortex 115*).
  - **6 Archétypes Zombies & Boss** animés avec **animations d'effondrement 3D à la mort** :
    - *Zombie Infecté* (3 tenues), *Zombie Sprinteur*, *Chien de l'Enfer*, *Mutant Nova-6* (nuage toxique), *Brute Blindée* et Boss *Panzer Soldat Ω*.
- **Complexe Géant 260 × 260 m, 7 Atouts, Téléporteurs & Pièges** :
  - 9 secteurs interconnectés avec **7 distributeurs Perk-a-Cola** (*Réanimation Rapide*, *Mastodonte*, *Passe-Passe*, *Double Coup II*, *Énergie*, *Tir Mortel*, *Décharge 115*), **4 Téléporteurs Quantiques 115**, **2 Pièges Tactiques** (Arc Tesla & Laser Plasma), Boîte Mystère, Pack-a-Punch et **Contrats Tactiques Radio**.
- **Poste Radio, Ordres Tactiques `[T]`, Drone Gardien & 10 Mercenaires PNJ 3D** :
  - Recrutez jusqu'à 3 alliés PNJ simultanés dont **Carlos Gambinos ★**, déployez le **Drone Gardien X-115** à l'Armurerie `[7]`, basculez les ordres d'escouade (*Escorte / Tenir Position / Assaut*) avec `[T]` et consultez vos médailles et le tableau tactique `[Tab]`.
- **Multijoueur Coop par Salles (2–4 joueurs, sans code)** :
  - Créez une salle nommée et rejoignez directement les salles ouvertes dans le navigateur en direct (Internet P2P WebRTC via PeerJS ou Réseau Local multi-onglets).
- **Menu Paramètres & Contrôles stylisé** :
  - Onglets *Général & Audio* et *Contrôles* avec touches mécaniques visuelles et bascule d'affichage AZERTY / QWERTY.

---

## Contrôles

| Action | Touche |
|---|---|
| Déplacement (AZERTY / QWERTY) | `Z Q S D` / `W A S D` / Flèches |
| Sprint / Saut | `Maj` / `Espace` |
| Accroupir / Glissade | `Ctrl` ou `C` |
| Tirer / Viser (ADS) | `Clic Gauche` / `Clic Droit` |
| Recharger / Couteau | `R` / `V` |
| Grenade Frag | `G` |
| Changer d'arme | `1` – `3` ou Molette |
| Acheter / Réparer / Courant / Réanimer | `E` |
| Ordre Escouade PNJ (`Escorte` / `Tenir` / `Assaut`) | `T` |
| Ping tactique | `F` ou `Clic Molette` |
| Tableau Tactique | `Tab` |
| Couper le son / Pause | `M` / `Échap` |

---

## Lancer en local & Déployer sur GitHub Pages

```bash
npm install
npm run verify
npm run dev
```

Ouvrez ensuite `http://localhost:8080/bastion-zero/` pour simuler exactement un sous-dossier GitHub Pages.
Pour publier sur GitHub Pages, poussez sur `main` et activez **Settings → Pages → GitHub Actions** (workflow `.github/workflows/deploy-pages.yml` inclus) ou **Deploy from a branch (`main` / root)**.
