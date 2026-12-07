# Fond « livraison » de la page Plateaux repas (/plateaux-repas)

Demande de Jean-Luc (2026-12-06) : comme l'ambiance mer de /grand-large, une vraie vidéo (pas de dessin, pas d'IA) en gris clair
derrière la page : une camionnette de livraison qui roule, avec le logo Magnolia Traiteur dessus, puis un livreur qui remet le sac.
Montage de 4 plans Pexels (licence Pexels, usage libre), 27,6 s, boucle sans saut, muet, fondus d'1 s, passé en noir et blanc
puis éclairci (ffmpeg : hue=s=0, curves 0/0.58 0.5/0.82 1/0.97).
2026-12-07 : LOGO RETIRÉ à la demande de Jean-Luc (il « tremble », « fait trop IA ») : montage refait depuis les vidéos d'origine,
fichiers fond-livraison-2*. Ancienne méthode, pour mémoire : logo Magnolia (monogramme + MAGNOLIA / TRAITEUR, police Jost) incrusté avec suivi de mouvement (OpenCV) :
- toit de la camionnette filmée du ciel : suivi de la forme blanche (rectangle orienté), logo dans l'axe du toit ;
- flanc de la camionnette garée : flux optique + homographie, le livreur passe DEVANT le logo (masque d'occlusion).
Fichiers : public/site/v/livraison/fond-livraison-2.mp4 + .jpg (ordinateur, 1280×720) et fond-livraison-2-tel.mp4 + .jpg
(téléphone, 540×958, cadrage qui suit l'action plan par plan). Vidéos en yuv420p (High 4:2:0) pour l'iPhone.

1. Camionnette blanche qui roule dans un quartier, vue de drone (23 → 31 s, recadrée) — Pexels 3151461, K
2. Livreur qui sort de la camionnette avec le sac et passe le long du flanc (4,5 → 15,5 s) — Pexels 6406121, Pavel Danilyuk
3. Le livreur marche jusqu'au portail avec le sac (18,5 → 25,5 s) — Pexels 6406169, Pavel Danilyuk
4. Remise des sacs en kraft au client (1,4 → 7 s) — Pexels 6613920, Mikhail Nilov
