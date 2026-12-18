# BASTION ZÉRO — ZOMBIES (Solo & Coop P2P • GitHub Pages)

**BASTION ZÉRO — ZOMBIES** est un FPS 3D complet inspiré du mode Zombies de *Call of Duty: Black Ops*, propulsé par **Three.js** et **PeerJS (WebRTC)**. Il fonctionne 100 % côté client sans serveur backend et est prêt pour **GitHub Pages**.

---

## Nouveautés majeures

- **Modèles 3D détaillés & articulés** :
  - **8 Armes 3D multi-pièces** avec avant-bras/gants tactiques, culasses mobiles, chargeurs animés, viseurs holo/lunette, couteau 3D et camouflage énergétique **Pack-a-Punch** :
    - *M1911 Tactical* (PaP : *Mustang & Sally* explosif)
    - *Viper MP-40*, *Breacher SG-12*, *Vanguard AR-9*, *Longbow DMR-X*
    - *Vulcan MG-88*, *Ray Gun X-935*, *Canon Helios Ω*
  - **6 Archétypes Zombies & Boss** animés (marche, boitement, griffures, escalade de fenêtres, galop) :
    - *Zombie Infecté* (3 tenues), *Zombie Sprinteur*, *Chien de l'Enfer*, *Mutant Nova-6* (nuage toxique), *Brute Blindée* et Boss *Panzer Soldat Ω*.
- **Complexe Géant Stylisé 260 × 260 m (9 secteurs interconnectés + 4 grands boulevards)** :
  - *Esplanade du Commandement* (épave Blackhawk 3D, Armurerie, **Poste Radio QG**), *Centrale Tesla* (bobines Tesla & Interrupteur de Courant), *Mines Élément 115* (cristaux géants & MG-88 murale), *Labo Cryo-Génétique* (cuves & Boîte Mystère), *Observatoire Radar* (parabole géante rotative & Relais Radio Est), *Gare & Hangar Blindé* (train blindé & APC 6×6), *Bastion d'Artillerie*, *Cathédrale du Réacteur* (cœur à fusion & Pack-a-Punch) et *Bassin Bio-Omega* (Relais Radio Sud).
- **Poste Radio Tactique & 10 Mercenaires PNJ 3D** :
  - Recrutez jusqu'à 3 alliés PNJ simultanés en 3D pour combattre, soigner et vous réanimer, du *Moineau* (650 pts) jusqu'au légendaire **Carlos Gambinos ★** (7500 pts — Fedora noir & or, cigare ardent, 1400 PV, MG-88 Pack-a-Punch explosive et aura +25 % dégâts).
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
| Ping tactique | `F` ou `Clic Molette` |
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
