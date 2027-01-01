# Changements

## 1.0.5
- Muséofile ou classeur 2001-2016 vidé de ses valeurs, ou aux identifiants réécrits : il ne remplace plus la bonne copie. Les domaines et les codes restent.
- API : `files.*.checked_at`, dans `/api/v1/meta`, donne la dernière vérification réussie de chaque source.
- Muséofile très lent : le classeur est quand même vérifié.
- Fiches retirées de Muséofile en une fois, jusqu'à 5 % : acceptées. Au-delà, l'ancienne copie reste.
- Deux imports en même temps : le second s'arrête aussitôt, au lieu de pouvoir abîmer le premier. Cela vaut aussi pour `--accept` et `--restore`.
- Import : une option mal écrite arrête la commande, au lieu de lancer un import.
- Import : `--accept` prend une source refusée pour sa perte, si le producteur a vraiment changé. Plus aucun refus de ce genre n'est sans issue.

## 1.0.4
- Source secondaire en panne chez le producteur, Muséofile ou classeur 2001-2016 : la fréquentation continue d'avancer, avec la dernière copie reçue.

## 1.0.3
- Affiche impossible à créer : le clavier arrive sur « Réessayer », puis sur « Fermer ». Le focus se perdait.
- Liens partagés : image d'aperçu en français et en anglais, avec le vrai face-à-face de Concarneau et Carnac.
- Moteurs de recherche : plan de site et données structurées, avec les deux sources et leur licence.
- Pied de page : l'auteur du projet.

## 1.0.2
- Plus aucun nom de musée coupé au milieu d'un mot sur téléphone : le nom prend la taille de son mot le plus long, 16 px au moins, puis se coupe par une césure avec trait d'union. La règle tient aussi avec les polices plus larges des téléphones.
- Affiche impossible à créer : la page le dit et propose de réessayer, sans promettre le fichier SVG ni l'impression.
- La page ne saute plus quand les polices arrivent tard : elle garde celles du système jusqu'à la visite suivante.

## 1.0.1
- « Aucune gratuite déclarée » à côté du total, dans les barres et sur l'affiche : « aucune déclarée » ne disait pas de quoi.
- Année vide de 2014 à 2016 : le nombre du classeur 2001-2016 est cité à part, sans entrer dans aucun calcul (27 années-musées). Il n'est pas cité pour 11 autres, dont les entrées sont comptées, ou probablement comptées, avec un autre musée.
- API : champ `missing.workbook_total`. Les données déjà importées restent servies ; le nombre apparaît à l'import suivant. `--restore` refuse un instantané écrit par une version dont la forme de données est différente.

## 1.0.0
- Import des fichiers du ministère de la Culture, comparaison de deux musées et API.
- Interface en français et en anglais : face-à-face, mur des musées, musées comparables, affiche en PNG, SVG ou imprimée, tableau, CSV, lien partagé et méthode.
