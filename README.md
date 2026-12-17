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
- **Complexe 120 × 120 m en 5 secteurs interconnectés** :
  - *Cour de Quarantaine* (point de départ, Jeep militaire, Armurerie), *Centrale Électrique* (turbines & Interrupteur de Courant), *Labo Élément 115* (cuves & Boîte Mystère), *Hangar Blindé* (conteneurs, camion, passerelle), *Chambre du Réacteur* (Pack-a-Punch) + 4 coursives d'angle.
- **Systèmes Black Ops Zombies** :
  - Points par balle touchée (`+10`), élimination (`+60`), headshot (`+100`), couteau (`+130`) et réparation de barricades (`+10`).
  - **8 Portes déblocables** et **8 Barricades à 5 planches** destructibles par les zombies et réparables (`[E]`).
  - **Courant Principal**, **Boîte Mystère 3D**, **Pack-a-Punch**, **4 Achats Muraux à la craie**, **5 Atouts (Perk-a-Cola)** (*Réanimation Rapide*, *Mastodonte 250 PV*, *Passe-Passe*, *Double Coup II*, *Énergie*) et **5 Bonus Power-Ups** (*Munitions Max*, *Mort Instantanée*, *Double Points x2*, *Bombe Nucléaire*, *Charpentier*).
  - **Coop P2P (2–4 joueurs)** via WebRTC (PeerJS) ou Local multi-onglets (`BroadcastChannel`).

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
