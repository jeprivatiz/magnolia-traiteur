# Fond « animation barbecue » de la page Animations salées (/animations-salees)

Demande de Jean-Luc (2026-12-07) : remplace le fond « animation burger » (on croyait voir des gens parler à un food truck).
Le fond n'est vu seul que ~2 s avant que la page apparaisse : la vidéo doit s'ouvrir TOUT DE SUITE sur des flammes avec des brochettes,
puis un cuisinier devant un barbecue qui fait cuire des brochettes (Magnolia vend aussi l'animation barbecue).
Vraies vidéos libres (licence Pexels / Pixabay Content License, usage libre, pas d'IA), muettes, fondus d'1 s, passées en noir et blanc
(ffmpeg : hue=s=0, curves 0/0.36 0.5/0.70 1/0.98 : un peu plus contrasté que les autres pages pour que les flammes se lisent).
Boucle sans saut : le 1er plan est coupé en deux (sa première fraction de seconde ferme la boucle).
Fichiers public/site/v/animations/fond-barbecue[.mp4|.jpg] (1280×720) et fond-barbecue-tel[.mp4|.jpg] (téléphone 540×958, recadrage plan par plan).
Montage : _tmp/bbq/montage.sh (retiré avant fusion, la liste ci-dessous suffit à le refaire).

1. Flammes qui jaillissent sur la grille, brochette et main gantée du cuisinier (0,7 → 4,6 s) — Pexels 5780542, RDNE Stock project
2. Cuisinier devant son barbecue (mangal) qui retourne des grilles de brochettes dans la fumée (0,5 → 9,8 s) — Pixabay 4403, MixailMixail
3. Brochettes de viande et légumes qui fument sur la grille (14 → 20 s) — Pixabay 312398, TonyDias7
4. Cuisinier qui tourne et évente ses brochettes sur un stand de grillades (3 → 10 s) — Pexels 2766738, Nazim Zafri
