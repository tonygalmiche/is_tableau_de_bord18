# Notes de version

Module `is_tableau_de_bord18`. Version 0.N = `18.0.2.0.N` dans le manifeste. Date : premier commit de la version (0.3 et 0.4 : premier commit du dépôt, numéro absent de l'historique).

## 0.27 — 07/12/2026
- **Colonnes du tableau croisé** : liste à poignées dans la fiche de la ligne (champ, nombre d'enregistrements ou Taux), ordre à la souris ; « Pivot : Mesure » (technique, lecture seule) recalculé à partir d'elle
- Favori ou import JSON (`pivot_measure`) : colonnes recréées depuis le champ technique ; clés JSON inchangées
- Nouveau modèle `is.tableau.de.bord.line.measure`
- Migration : colonnes créées depuis `pivot_measure` sur les lignes existantes, même ordre (affichage inchangé)

## 0.26 — 07/12/2026
- **Correction** : graphique ou tableau croisé sans mesure sur la ligne : la mesure du favori n'était plus reprise depuis les vues Odoo (0.12, 0.13), la tuile comptait les enregistrements (ex. « CA Facturé par année » chez Opta-S)
- Migration : mesure, regroupements et type de graphique du favori copiés sur les lignes qui ne les ont pas (comme l'affichage jusqu'en 0.11) ; graphique sur un champ : « Type de mesure » Somme et « Champ mesure » renseignés

## 0.25 — 06/12/2026
- **Pastille de couleur en tableau croisé** (D10) : valeurs d'une mesure dans une pastille de la couleur de la plage atteinte ; hors plage : affichage normal
- Fiche de la ligne (mode Tableau croisé) : « Mesure en pastille » et plages « Couleur selon la valeur » (déjà utilisées par l'indicateur)
- Import JSON : nouvelle clé `badge_field` (nom du champ), avec `ranges`
- Nouveau champ `badge_field_id`, sans migration ; tableaux croisés sans pastille inchangés

## 0.24 — 06/12/2026
- **Colonne Taux en tableau croisé** (D9) : Σ numérateur ÷ Σ dénominateur en %, rapport des sommes sur chaque ligne, colonne et total (Top N : lignes affichées) ; 1 décimale ; dénominateur à 0 : tiret ; tri au clic et tri par défaut possibles, lignes sans taux toujours à la fin
- Fiche de la ligne (mode Tableau croisé) : « Colonne Taux » avec numérateur, dénominateur et « Libellé du taux » (`ratio_label`, vide = « Taux ») ; active si numérateur et dénominateur renseignés ; place : `__tdb_ratio` dans « Pivot : Mesure », sinon dernière colonne
- Import JSON : `numerator_fields`, `denominator_fields`, `ratio_label` en tableau croisé ; `__tdb_ratio` accepté dans `pivot_measure`
- Tableau croisé dans la tuile et son plein écran (tous les clients) : lignes alternées blanc / gris très clair, ligne et colonne survolées en gris, ligne Total en gris foncé
- Nouveau champ `ratio_label`, sans migration ; tableaux croisés sans numérateur ni dénominateur inchangés

## 0.23 — 06/12/2026
- **Filtre de type Liste** (D3) : bouton du filtre (« Tous », la valeur, « N choisis ») et liste à cocher, choix multiple, case « Tous » en tête ; tableau rechargé à la fermeture de la liste ; sélection : libellés dans l'ordre du champ ; many2one : enregistrements présents dans les données des lignes ; « Non renseigné » = champ vide ; valeur mémorisée en liste JSON (`filter_value`)
- Contrôle : filtre Liste relié à un champ sélection ou many2one, le même (ou la même liste de valeurs) sur toutes les lignes ; champs proposés limités dans la fiche de la ligne
- **Tout afficher** : petite croix à droite de la loupe, visible si un filtre est actif ; tous les filtres remis à zéro
- Import JSON : filtre `"type": "list"`
- Menu Configuration (gestionnaires) : Tableaux de bord, Couleurs des graphiques, Importer un tableau de bord (JSON)
- Sans migration ; filtres Texte et Date inchangés

## 0.22 — 06/12/2026
- **Anneau avec la valeur au centre** (D7) : type de graphique « Anneau » (`graph_chart_type` = `doughnut`, vue Odoo en camembert) ; total de la mesure au centre (parts visibles), au format de la vue, taille adaptée au trou (`graph_doughnut_patch.js`) ; texte sous le total : champ « Texte sous le chiffre » (`kpi_text`, texte simple)
- Légende de l'anneau : pourcentage et valeur de chaque part visible (« GP  23,9 % · 166 »)
- Mesure monétaire : devise de la société sur les montants dessinés par le module (centre et légende de l'anneau, totaux au-dessus des barres), ex. « 2,61 M€ »
- Couleurs fixes (D4) : parts du camembert dans l'ordre du réglage (sélection : ordre de la liste de choix, « Aucun » à la fin), au lieu de l'ordre des valeurs techniques ; sauf tri sur le total
- Import JSON : `"graph_chart_type": "doughnut"`
- Sans migration ; camemberts inchangés (sauf l'ordre des parts d'un champ réglé)

## 0.21 — 06/12/2026
- **Infobulle de la barre entière** (D5) : barres empilées avec plusieurs séries, dans toutes les vues graphiques d'Odoo ; à côté de la barre ; période, valeur de chaque série dans l'ordre de la pile (séries à 0 masquées, segment survolé sur fond gris), total (`graph_bar_patch.js`)
- **Total au-dessus des barres** (D6) : option de la ligne « Afficher les totaux » (`graph_show_totals`, graphique en barres) ; barres empilées : total de la pile ; format de la vue
- Import JSON : clé `graph_show_totals`
- Sans migration ; option non cochée : graphiques inchangés (sauf l'infobulle des barres empilées)

## 0.20 — 06/12/2026
- **Infobulle des vignettes** (« Mes tableaux de bord ») : infobulle d'Odoo au survol, hors de la vignette ; nom, description entière, contenu (nombre de tuiles par mode), filtres, données (modèles) ; calculée (champ `tooltip_info`), sans saisie
- Toutes les vignettes ; bandeau de survol des vignettes « image seule » supprimé
- Sans migration

## 0.19 — 06/12/2026
- **Import JSON : image du tableau** : clé `image` (texte SVG, ou image en base64) et clé `image_only` (« Afficher uniquement l'image dans la vignette »)
- Sans migration

## 0.18 — 06/12/2026
- **Couleur fixe par valeur** (D4) : menu « Couleurs des graphiques » (gestionnaires), réglage global modèle / champ / valeur / couleur (nouveau modèle `is.tableau.de.bord.color`)
- Patch de toutes les vues graphiques d'Odoo (`graph_colors_patch.js`) : barres et courbes avec 2 regroupements ou plus (couleur de la série), camemberts (couleur de la part, légende comprise) ; valeur sans réglage : couleur d'Odoo
- Ordre des séries (barres, courbes) d'un champ réglé : ordre de la liste de choix (sélection) ou du réglage, « Aucun » à la fin, au lieu de l'ordre d'apparition dans les données
- Valeur : sélection = valeur technique, many2one = nom affiché, vide = non renseigné
- Import JSON : clé `colors` (liste de `{model, field, value, color}`), couleurs créées si absentes, réglage existant gardé
- Sans migration ; sans réglage, graphiques inchangés

## 0.17 — 06/12/2026
- **Indicateur par période** (D8) : « Par période » (champ date + période) et « Calcul sur les périodes » (Moyenne, Médiane) ; mesure de chaque période dans un seul `_read_group` regroupé, puis moyenne ou médiane (périodes sans valeur ou sans date écartées) ; variable `{periods}` dans le texte
- Largeurs « Deux tiers » (40 colonnes), « Trois quarts » (45), « Quatre cinquièmes » (48)
- Import JSON : clés `kpi_period_field`, `kpi_period`, `kpi_period_calc`
- Sans migration ; indicateurs existants inchangés

## 0.16 — 06/12/2026
- **Grille** : tuiles placées en grille CSS (60 colonnes, lignes de 100 px) à leur position (`ligne`, `colonne`), cases vides possibles, tuile sur plusieurs lignes
- Bouton « Disposer » (gestionnaires) : déplacement des tuiles à la souris (glisser-déposer natif), tuiles recouvertes poussées vers le bas, positions enregistrées (`save_grid_positions`)
- `width` et `height` inchangés (mêmes valeurs, pas de migration) ; libellés de hauteur en lignes
- Nouvelle tuile, duplication, import JSON sans position : à la suite des autres ; clés JSON `ligne` et `colonne` facultatives
- Migration : positions des tuiles existantes calculées en rejouant l'empilement d'avant (affichage inchangé)

## 0.15 — 06/12/2026
- Boutons plein écran et modifier de la tuile affichés seulement au survol de la tuile (toujours visibles sur écran tactile)
- Domaine de la ligne : formules acceptées par l'éditeur (`allow_expressions`), par exemple `context_today() - relativedelta(days=30)` ; plus de « Domaine invalide »

## 0.14 — 06/12/2026
- **Mode Indicateur** (D1, `display_mode` = `kpi`) : un chiffre (Compteur, Somme avec agrégateur, Taux) calculé par un seul `_read_group` sans regroupement, texte sous le chiffre avec variables (`kpi_text`), couleur selon la valeur par plages (nouveau modèle `is.tableau.de.bord.line.range`), clic vers la liste
- Hauteur « Indicateur (100px) »
- Import JSON : clés `kpi_text` et `ranges` (liste de `{from, color}`)
- Sans migration ; tableaux existants inchangés

## 0.13 — 06/12/2026
- **Graphique en vraie vue Odoo** (V2) : vue graphique d'Odoo montée dans la tuile (même principe que le Kanban et le tableau croisé), tuile et plein écran identiques
- Patch de la vue graphique (`graph_patch.js`), actif seulement avec la clé de contexte `is_tdb_graph` : Taux (Σ ÷ Σ dans le même `read_group`, sommes dans l'infobulle), tri sur le libellé décroissant, Top N après le tri, légende masquée, tri sur le total du camembert, axe des valeurs en entiers pour un nombre d'enregistrements ou un champ entier
- Tri sur le total : `graph_order` standard ; barres empilées avec 2 regroupements (sauf Taux)
- Rendu du module supprimé pour ce mode (`_get_graph_data`, `_get_graph_ratio_data`, dessin Chart.js) ; Chart.js retiré des assets (chargé par la vue d'Odoo)
- Sans migration : réglages existants lus tels quels

## 0.12 — 05/12/2026
- **Tableau croisé en vraie vue Odoo** (V1) : vue pivot d'Odoo montée dans la tuile (même principe que le Kanban), tuile et plein écran identiques
- Patch de la vue pivot (`pivot_patch.js`), actif seulement avec la clé de contexte `is_tdb_pivot` : tri par défaut (total ou libellé, croissant ou décroissant), Top N avec total recalculé sur les lignes affichées, totaux des lignes / colonnes masqués, ligne des mesures masquée si le titre des données est décoché
- Tri sur le libellé décroissant : groupe vide (« Aucun ») gardé à la fin
- Dans la tuile seulement (plein écran et vue standard inchangés) : tableau sur toute la largeur (défilement s'il est plus large), lignes resserrées, nombres arrondis à l'entier, en-têtes de colonnes sur plusieurs lignes si besoin, marges des cellules réduites
- Plusieurs mesures possibles (séparées par des virgules) ; plusieurs niveaux de regroupement affichés
- Rendu du module supprimé pour ce mode (`_get_pivot_data`, dessin JS)
- Sans migration : réglages existants lus tels quels

## 0.11 — 05/12/2026
- **Correction** : suppression d'un tableau de bord dont les filtres sont reliés à des lignes, refusée jusqu'ici ; lignes supprimées avant les filtres
- Suppression d'un filtre encore utilisé par une ligne : toujours refusée

## 0.10 — 05/12/2026
- **Import JSON** (repris de `is_tableau_de_bord16` 16.0.0.7.0) : menu « Importer un tableau de bord (JSON) » pour les gestionnaires (fichier ou texte collé), création d'un nouveau tableau sans favori
- Contrôle avant création (modèles, champs, filtres, valeurs inconnus : import arrêté) ; clés propres à une autre version ignorées et listées
- En plus de la 16 : domaine en texte avec expressions ; clés de la 18 (Kanban, Taux, sélecteurs de regroupement et de mesure) lues
- Code commun aux versions dans `models/is_tableau_de_bord_json.py`

## 0.9 — 05/12/2026
- **Lignes indépendantes des favoris** (repris de `is_tableau_de_bord16` 16.0.0.6.0) : modèle (obligatoire) et nouveau champ `domain` stockés sur la ligne, favori facultatif servant seulement à pré-remplir la ligne (libellé « Favori (pré-remplissage) ») ; supprimer ou modifier un favori ne change plus le tableau de bord
- Domaine copié du favori en texte : domaine du favori, ET domaine de son action, ET archivés inclus si `active_test` est à False dans son contexte ; expressions (`context_today()`, `time.strftime(...)`…) gardées et évaluées à chaque affichage
- Choix du modèle limité aux modèles des menus visibles et des favoris de l'utilisateur
- Affichage et plein écran construits depuis la ligne (route `/tableau_de_bord/get_line_data/<line_id>`) ; Kanban : colonnes lues dans « Regroupement liste »
- Bouton « Modifier le filtre » supprimé
- Migration : `model_id` renseigné depuis le favori si vide ; domaine du favori copié ; `group_by` du favori copié sur les graphiques et tableaux croisés sans regroupement, et sur les Kanban (colonnes)

## 0.8 — 16/09/2026
- Mode Graphique : nouveau champ **Type de mesure** (Compteur / Somme / Taux). "Taux" affiche deux sélecteurs multi-champs Numérateur/Dénominateur (chacun sommé), pour calculer un pourcentage (ex: taux de conversion gagné/perdu) par regroupement (secteur, mois, année...).
- Barres groupées (non empilées) en cas de double regroupement avec le type "Taux", puisque des pourcentages ne s'additionnent pas.

## 0.7 — 16/09/2026
- Mode Graphique : sélecteurs de champs conviviaux (Regroupement 1/2 + granularité, Champ mesure) à la place de la saisie manuelle de `graph_groupbys`/`graph_measure`, ces derniers restant en lecture seule.
- Ces champs sont génériques, prévus pour être réutilisés par le mode Pivot plus tard.

## 0.6 — 13/09/2026
- Correction d'affichage des vignettes Kanban : largeur forcée à 100% dans les tuiles du tableau de bord, et retrait d'une classe `flex-row` superflue sur la vue Kanban des maintenances qui empêchait les cartes de s'étirer
- Masquage systématique du panneau de recherche/statistiques (compteurs, filtres) que certaines vues Kanban affichent en haut (ex : bandeau "Achats en cours" des demandes de prix), pour ne garder que les vignettes
- **Tri du mode Kanban** : le tableau "Champs" (déjà utilisé en mode Liste) est désormais aussi disponible en mode Kanban pour définir un tri multi-champs (la colonne "Visible" est masquée dans ce cas, sans effet en Kanban)
- Le champ "Champ" du tableau se sélectionne maintenant directement dans une liste déroulante (`field_id`) au lieu de devoir taper un nom technique ou passer par "Charger tous les champs du modèle"

## 0.5 — 12/09/2026
- Vignette kanban **"Image seule"** : nouvelle case à cocher `image_only` sur le tableau de bord pour afficher uniquement l'image en plein format (sans titre ni cadre), avec une info bulle (titre + description) qui apparaît au survol
- Correction : le domaine de l'action fenêtre liée à une recherche enregistrée (`ir.filters.action_id`) est désormais pris en compte en plus du domaine du filtre lui-même, pour les vignettes et l'ouverture en plein écran (évite par exemple l'affichage d'événements passés absents du menu d'origine)

## 0.4 — 04/10/2025
- Ajout du mode d'affichage **Kanban** : rendu de la vraie vue kanban du modèle cible (identique à la vue standard), clic sur une carte pour ouvrir la fiche
- Option **"Kanban sans regroupement"** pour afficher les cartes à plat
- Correction : un favori enregistré depuis une vue non supportée (form, calendar, activity, gantt, map) ne fait plus planter la ligne de tableau de bord

## 0.3 — 04/10/2025
- Support complet d'Odoo 18
- Configuration avancée des champs en mode liste
- Amélioration de la gestion des droits
- Optimisation du chargement des données
- Support des tableaux croisés 2D
