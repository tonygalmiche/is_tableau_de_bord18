# Module Tableau de Bord pour Odoo 18

## 📊 Vue d'ensemble

Le module **is_tableau_de_bord18** est un module développé par InfoSaône permettant de créer des tableaux de bord personnalisés et dynamiques dans Odoo 18. Il offre la possibilité d'afficher plusieurs recherches enregistrées (favoris) sur une même page avec différents modes de visualisation.

## ✨ Fonctionnalités principales

### 1. Création de tableaux de bord personnalisés
- **Création illimitée** : Créez autant de tableaux de bord que nécessaire
- **Nom et description** : Donnez un nom explicite et une description à chaque tableau de bord
- **Organisation flexible** : Organisez vos indicateurs clés selon vos besoins métier

### 2. Intégration des recherches enregistrées
- **Lignes indépendantes des favoris** : modèle et domaine stockés sur la ligne ; supprimer ou modifier un favori ne change pas le tableau de bord
- **Utilisation des favoris Odoo** : un favori pré-remplit la ligne (domaine et réglages), sans lien ensuite
- **Filtrage par modèle** : Sélectionnez le modèle parmi ceux de vos menus et de vos favoris
- **Filtrage par utilisateur** : Affichez vos propres recherches ou celles d'autres utilisateurs
- **Support multi-modèles** : Combinez des données de différents modèles sur un même tableau de bord

### 3. Modes d'affichage multiples

#### 📋 Mode Liste
- Affichage tabulaire des données
- Configuration des colonnes visibles
- Personnalisation des champs affichés
- Gestion de la visibilité et de l'ordre des colonnes
- Support des libellés personnalisés

#### 📊 Mode Graphique
- **Vraie vue graphique d'Odoo** dans la tuile, comme le Kanban : barres, courbes, camembert, infobulles, clic vers les enregistrements ; tuile et plein écran identiques
- **Réglages de la ligne** : type de graphique, mesure (nombre, somme d'un champ ou Taux), regroupements 1 et 2 (barres empilées avec 2 regroupements, sauf Taux), tri, limite, légende
- Agrégation : celle du champ dans Odoo (somme en général) ; « Agrégateur » de la ligne sans effet
- **Patch de la vue** (`static/src/js/graph_patch.js`, actif seulement dans le tableau de bord, clé de contexte `is_tdb_graph`) :
  - Taux : Σ numérateur ÷ Σ dénominateur en %, sommes dans l'infobulle (mesure « Taux (%) ») ;
  - tri sur le libellé décroissant (ordre d'Odoo inversé, groupe vide à la fin) ; tri sur le total : tri standard de la vue (camembert compris) ;
  - Top N (« Limite ») sur les groupes de l'axe X après le tri ;
  - légende masquée
- Barre de boutons de la vue masquée dans la tuile (disponible en plein écran)

#### 📈 Mode Tableau croisé dynamique (Pivot)
- **Vraie vue tableau croisé d'Odoo** dans la tuile, comme le Kanban : dépliage, tri au clic sur une mesure, clic vers les enregistrements ; tuile et plein écran identiques
- **Réglages de la ligne** : regroupements en lignes et en colonnes (plusieurs séparés par des virgules), mesures (plusieurs séparées par des virgules)
- **Patch de la vue** (`static/src/js/pivot_patch.js`, actif seulement dans le tableau de bord, clé de contexte `is_tdb_pivot`) :
  - tri par défaut sur le total de la 1re mesure, ou sur le libellé (ordre d'Odoo, inversé si décroissant) ;
  - Top N (« Limite ») sur les lignes de premier niveau, total recalculé sur les lignes affichées ;
  - totaux des lignes ou des colonnes masqués ;
  - ligne des mesures masquée si « Afficher le titre des données » est décoché
- Barre de boutons de la vue masquée dans la tuile (disponible en plein écran)

#### 🔢 Mode Indicateur
- **Un chiffre en gros** pour toute la tuile (hauteur « Indicateur (1 ligne) ») : Compteur, Somme (avec l'agrégateur de la ligne : somme, moyenne, minimum, maximum) ou Taux, sur le domaine de la ligne et les filtres du tableau
- Format : € pour un champ monétaire (« 4,72 M€ » au-delà du million), % pour un Taux, séparateur des milliers
- **Par période** (facultatif) : mesure de chaque période (ex. taux de chaque mois), puis moyenne ou médiane de ces valeurs
- **Texte sous le chiffre** (facultatif) avec variables `{count}`, `{value}`, `{numerator}`, `{denominator}`, `{periods}` ; vide : « N enregistrements » si « Afficher le nombre d'enregistrements » est coché
- **Couleur selon la valeur** : plages « À partir de » / couleur (vide = sous la première valeur), chiffre en couleur
- Clic : plein écran en liste des enregistrements

#### 🗂️ Mode Kanban
- **Rendu natif Odoo** : la tuile monte la vraie vue Kanban du modèle cible (même composant que celui utilisé nativement dans l'application), avec un rendu strictement identique à la vue kanban standard (cartes, couleurs, images, widgets, tags...)
- **Ouverture de fiche** : cliquer sur une carte ouvre directement l'enregistrement, comme dans une vue kanban normale
- **Regroupement automatique** : si la ligne (champ « Regroupement liste », repris du favori) ou la vue du modèle définit un groupement (ex : pipeline CRM par étape), les colonnes s'affichent automatiquement
- **Option "Kanban sans regroupement"** : force un affichage à plat (sans colonnes), même si le filtre enregistré ou la vue kanban du modèle définit un regroupement par défaut

### 4. Personnalisation de l'affichage

#### Grille
- Grille de 60 colonnes (douzièmes et cinquièmes) et de lignes de 100 px ; cases vides possibles
- **Largeur** : pleine (60 colonnes), quatre cinquièmes (48), trois quarts (45), deux tiers (40), demie (30), tiers (20), quart (15), cinquième (12), sixième (10)
- **Hauteur** : de 1 à 6 lignes (« Indicateur (1 ligne) » à « Très grand (6 lignes) »), titre compris
- **Position** (`ligne`, `colonne`) : changée par le bouton « Disposer » (gestionnaires) : tuiles déplacées à la souris, tuiles recouvertes poussées vers le bas, positions communes à tous les utilisateurs
- Nouvelle tuile (fiche, duplication, import JSON sans position) : à la suite des autres
- Petit écran : tuiles les unes sous les autres, dans l'ordre ligne, colonne

### 5. Actions et interactions

#### Actions disponibles
- **👁️ Voir en plein écran** : Ouvrir la recherche dans une vue complète
- **📋 Dupliquer une ligne** : Créer rapidement une variante d'un élément
- **✏️ Modifier la ligne** : Éditer la configuration de l'élément (gestionnaires uniquement)

#### Navigation
- Accès rapide depuis le menu principal
- Vue kanban pour sélectionner le tableau de bord
- Mode édition pour les gestionnaires
- Mode consultation pour les utilisateurs

### 6. Import JSON

- Menu **Tableaux de bord / Importer un tableau de bord (JSON)** (gestionnaires) : fichier ou texte JSON, crée un nouveau tableau de bord, sans favori.
- Aucun id dans le JSON : modèle, champs et filtres par leur nom ; clés = noms des champs de la ligne.
- Domaine : liste JSON, ou texte avec expressions (`"[('date', '>=', context_today() - relativedelta(months=1))]"`).
- Clés propres à la 18 : `kanban_ungroup`, `measure_type`, `groupby_period_1/2` ; champs par leur nom : `measure_field`, `groupby_field_1/2`, `numerator_fields` et `denominator_fields` (listes). Sélecteurs de la fiche déduits de `graph_measure` et `graph_groupbys` s'ils sont absents.
- Contrôle avant création : modèles, champs, filtres et valeurs inconnus listés, import arrêté.
- Clés inconnues (propres à une autre version) : ignorées, listées dans le message de fin d'import.
- Code dans `models/is_tableau_de_bord_json.py`, commun à toutes les versions du module.
- Export JSON : à venir.

Exemple :

```json
{
  "format": 1,
  "name": "Suivi des pannes équipement",
  "filters": [{"name": "Date", "type": "date"}],
  "lines": [{
    "name": "TOP 10 des pannes presses",
    "model": "is.presse.arret",
    "domain": [["type_arret_id.name5x5", "=", "PANNE PRESSE"]],
    "display_mode": "graph",
    "graph_chart_type": "bar",
    "graph_measure": "__count",
    "graph_groupbys": "presse_id",
    "pivot_sort_by": "total", "pivot_sort_order": "desc", "limit": 10,
    "width": "6", "height": "400",
    "line_filters": [{"filter": "Date", "field": "date_heure"}]
  }]
}
```

## 🔐 Gestion des droits

### Deux niveaux d'accès

#### 👥 Utilisateur (group_tableau_de_bord_user)
- Visualisation des tableaux de bord
- Accès en lecture seule
- Vue kanban uniquement
- Impossibilité de modifier les configurations

#### 👤 Gestionnaire (group_tableau_de_bord_manager)
- Tous les droits utilisateur
- Création de nouveaux tableaux de bord
- Modification des tableaux de bord existants
- Accès aux vues liste et formulaire
- Configuration des éléments du tableau de bord
- Actions d'édition visibles dans l'interface

## 🛠️ Architecture technique

### Modèles de données

#### is.tableau.de.bord
Modèle principal représentant un tableau de bord
- `name` : Nom du tableau de bord
- `description` : Description détaillée
- `line_ids` : Lignes/éléments du tableau de bord
- `active` : Statut actif/inactif

#### is.tableau.de.bord.line
Éléments individuels d'un tableau de bord
- `tableau_id` : Référence au tableau de bord parent
- `name` : Nom de l'élément
- `sequence` : Ordre d'affichage
- `model_id` : Modèle Odoo concerné
- `domain` : Domaine des données affichées (expressions comme `context_today()` évaluées à l'affichage)
- `user_id` : Utilisateur dont les favoris sont proposés
- `filter_id` : Favori qui a servi à pré-remplir la ligne (pour info)
- `width` / `height` : Dimensions de l'élément
- `display_mode` : Mode d'affichage (list/graph/pivot/kanban)
- `graph_*` : Configuration spécifique aux graphiques
- `pivot_*` : Configuration spécifique aux tableaux croisés
- `kanban_ungroup` : Force l'affichage à plat (sans colonnes) en mode Kanban
- `field_ids` : Configuration des champs pour le mode liste

#### is.tableau.de.bord.line.field
Configuration des champs en mode liste
- `line_id` : Référence à la ligne parent
- `sequence` : Ordre des colonnes
- `field_name` : Nom technique du champ
- `field_label` : Libellé affiché
- `visible` : Visibilité de la colonne

### Contrôleur HTTP

#### TableauDeBordController (`/tableau_de_bord/get_line_data/<line_id>`)
- Récupération dynamique des données
- Support de tous les modes d'affichage
- Gestion des contextes et domaines
- Optimisation des requêtes avec `read_group`

### Frontend (JavaScript)

#### DashboardFormController
- Extension du `FormController` d'Odoo
- Génération dynamique de l'interface
- Modes Kanban, Graphique et Tableau croisé : montage du composant `View` natif d'Odoo (technique utilisée par le module `board`) au lieu d'un rendu HTML fait main, pour un rendu identique à la vue standard
- Gestion des événements utilisateur
- Appels RPC pour charger les données

### Assets
- **CSS** : `static/src/css/dashboard.css` - Styles personnalisés
- **JavaScript** :
  - `static/src/js/dashboard_view.js` - Contrôleur principal
  - `static/src/js/graph_patch.js`, `static/src/js/pivot_patch.js` - Patchs des vues graphique et tableau croisé d'Odoo
  - `static/src/js/custom_favorite_item.js` - Gestion des favoris

## 📦 Installation

### Prérequis
- Odoo 18.0
- Module `base` (inclus par défaut)
- Module `web` (inclus par défaut)

### Installation
1. Copiez le module dans le répertoire `addons` de votre instance Odoo
2. Mettez à jour la liste des applications (mode développeur)
3. Recherchez "InfoSaône - Tableau de bord"
4. Cliquez sur "Installer"

## 🚀 Guide d'utilisation

### Pour les gestionnaires

#### Créer un tableau de bord
1. Allez dans le menu **Tableaux de bord**
2. Cliquez sur **Créer**
3. Renseignez le **nom** et la **description**
4. Ajoutez des lignes dans la section "Éléments du tableau de bord"

#### Configurer une ligne
1. **Sélectionnez un modèle** : Choisissez le type de données (factures, commandes, etc.)
2. **Sélectionnez un favori** (optionnel) : il pré-remplit le domaine et les réglages ; le champ utilisateur filtre la liste des favoris
3. **Renseignez ou ajustez le domaine**
4. **Configurez l'affichage** :
   - Choisissez le mode (Liste, Graphique, Pivot, Kanban)
   - Définissez la largeur et la hauteur
   - Configurez les options spécifiques au mode choisi
5. **Enregistrez**

#### Mode Liste - Configuration des colonnes
1. Sélectionnez le mode d'affichage "Liste"
2. La liste des champs se charge automatiquement depuis la vue
3. Modifiez l'ordre avec la poignée de séquence
4. Masquez/affichez les colonnes avec le toggle "Visible"
5. Personnalisez les libellés si nécessaire

#### Mode Graphique - Configuration
1. Sélectionnez le mode d'affichage "Graphique"
2. Choisissez le type de graphique (Barres, Courbes, Camembert)
3. Les paramètres sont récupérés automatiquement du favori
4. Possibilité de surcharger manuellement si nécessaire

#### Mode Kanban - Configuration
1. Sélectionnez le mode d'affichage "Kanban" (automatique si le favori a été enregistré depuis une vue kanban)
2. La tuile affiche la vraie vue kanban du modèle, avec son regroupement éventuel (ex : pipeline par étape)
3. Cochez **"Kanban sans regroupement"** pour afficher les cartes à plat, sans colonnes

### Pour les utilisateurs

#### Consulter un tableau de bord
1. Allez dans le menu **Tableaux de bord**
2. Cliquez sur le tableau de bord souhaité dans la vue kanban
3. Visualisez les différents indicateurs
4. Utilisez l'icône 👁️ pour ouvrir un élément en plein écran

## 💡 Exemples d'usage

### Tableau de bord commercial
- **Graphique** : CA par mois (barres)
- **Graphique** : Répartition CA par commercial (camembert)
- **Liste** : Top 10 des clients du mois
- **Pivot** : CA par produit × mois

### Tableau de bord comptable
- **Liste** : Factures en attente de paiement
- **Graphique** : Évolution de la trésorerie (courbes)
- **Pivot** : Dépenses par catégorie × mois
- **Graphique** : Répartition des charges (camembert)

### Tableau de bord RH
- **Liste** : Employés du mois en cours
- **Graphique** : Répartition par département (barres)
- **Pivot** : Absences par type × mois
- **Liste** : Congés à valider

## 🔧 Configuration avancée

### Personnalisation des graphiques
Les paramètres suivants peuvent être configurés :
- `graph_measure` : Champ numérique à mesurer
- `graph_groupbys` : Liste des groupements (séparés par virgule)
- `graph_chart_type` : Type de graphique (bar/line/pie)
- `measure_type` = `ratio` avec `numerator_field_ids` / `denominator_field_ids` : Taux en %

### Personnalisation des pivots
Les paramètres suivants peuvent être configurés :
- `pivot_row_groupby` : Groupement en lignes
- `pivot_col_groupby` : Groupement en colonnes
- `pivot_measure` : Champ numérique à mesurer

### Personnalisation du Kanban
- `kanban_ungroup` : si coché, retire le regroupement (colonnes) même si le filtre enregistré ou la vue kanban du modèle en définit un par défaut (ex : pipeline CRM groupé par étape)

### Filtres dynamiques
Les domaines et contextes des recherches enregistrées sont respectés :
- Filtres sur les dates relatives (mois en cours, année en cours, etc.)
- Filtres sur l'utilisateur connecté
- Domaines personnalisés

## 🐛 Dépannage

### Le tableau de bord ne s'affiche pas
- Vérifiez que vous avez bien des lignes configurées
- Vérifiez que les filtres associés existent toujours
- Consultez les logs du serveur pour d'éventuelles erreurs

### Les données ne se chargent pas
- Vérifiez les droits d'accès au modèle concerné
- Assurez-vous que le filtre est valide
- Vérifiez que les champs configurés existent dans le modèle

### Les graphiques ne s'affichent pas
- Vérifiez la configuration de la mesure et des groupements
- Consultez la console JavaScript du navigateur

## 📝 Notes de version

### Version 0.22 (18.0.2.0.22)
- **Anneau avec la valeur au centre** (D7) : type de graphique « Anneau » (`graph_chart_type` = `doughnut`, vue Odoo en camembert) ; total de la mesure au centre (parts visibles), au format de la vue, taille adaptée au trou (`graph_doughnut_patch.js`) ; texte sous le total : champ « Texte sous le chiffre » (`kpi_text`, texte simple)
- Légende de l'anneau : pourcentage et valeur de chaque part visible (« GP  23,9 % · 166 »)
- Mesure monétaire : devise de la société sur les montants dessinés par le module (centre et légende de l'anneau, totaux au-dessus des barres), ex. « 2,61 M€ »
- Couleurs fixes (D4) : parts du camembert dans l'ordre du réglage (sélection : ordre de la liste de choix, « Aucun » à la fin), au lieu de l'ordre des valeurs techniques ; sauf tri sur le total
- Import JSON : `"graph_chart_type": "doughnut"`
- Sans migration ; camemberts inchangés (sauf l'ordre des parts d'un champ réglé)

### Version 0.21 (18.0.2.0.21)
- **Infobulle de la barre entière** (D5) : barres empilées avec plusieurs séries, dans toutes les vues graphiques d'Odoo ; à côté de la barre ; période, valeur de chaque série dans l'ordre de la pile (séries à 0 masquées, segment survolé sur fond gris), total (`graph_bar_patch.js`)
- **Total au-dessus des barres** (D6) : option de la ligne « Afficher les totaux » (`graph_show_totals`, graphique en barres) ; barres empilées : total de la pile ; format de la vue
- Import JSON : clé `graph_show_totals`
- Sans migration ; option non cochée : graphiques inchangés (sauf l'infobulle des barres empilées)

### Version 0.20 (18.0.2.0.20)
- **Infobulle des vignettes** (« Mes tableaux de bord ») : infobulle d'Odoo au survol, hors de la vignette ; nom, description entière, contenu (nombre de tuiles par mode), filtres, données (modèles) ; calculée (champ `tooltip_info`), sans saisie
- Toutes les vignettes ; bandeau de survol des vignettes « image seule » supprimé
- Sans migration

### Version 0.19 (18.0.2.0.19)
- **Import JSON : image du tableau** : clé `image` (texte SVG, ou image en base64) et clé `image_only` (« Afficher uniquement l'image dans la vignette »)
- Sans migration

### Version 0.18 (18.0.2.0.18)
- **Couleur fixe par valeur** (D4) : menu « Couleurs des graphiques » (gestionnaires), réglage global modèle / champ / valeur / couleur (nouveau modèle `is.tableau.de.bord.color`)
- Patch de toutes les vues graphiques d'Odoo (`graph_colors_patch.js`) : barres et courbes avec 2 regroupements ou plus (couleur de la série), camemberts (couleur de la part, légende comprise) ; valeur sans réglage : couleur d'Odoo
- Ordre des séries (barres, courbes) d'un champ réglé : ordre de la liste de choix (sélection) ou du réglage, « Aucun » à la fin, au lieu de l'ordre d'apparition dans les données
- Valeur : sélection = valeur technique, many2one = nom affiché, vide = non renseigné
- Import JSON : clé `colors` (liste de `{model, field, value, color}`), couleurs créées si absentes, réglage existant gardé
- Sans migration ; sans réglage, graphiques inchangés

### Version 0.17 (18.0.2.0.17)
- **Indicateur par période** (D8) : « Par période » (champ date + période) et « Calcul sur les périodes » (Moyenne, Médiane) ; mesure de chaque période dans un seul `_read_group` regroupé, puis moyenne ou médiane (périodes sans valeur ou sans date écartées) ; variable `{periods}` dans le texte
- Largeurs « Deux tiers » (40 colonnes), « Trois quarts » (45), « Quatre cinquièmes » (48)
- Import JSON : clés `kpi_period_field`, `kpi_period`, `kpi_period_calc`
- Sans migration ; indicateurs existants inchangés

### Version 0.16 (18.0.2.0.16)
- **Grille** : tuiles placées en grille CSS (60 colonnes, lignes de 100 px) à leur position (`ligne`, `colonne`), cases vides possibles, tuile sur plusieurs lignes
- Bouton « Disposer » (gestionnaires) : déplacement des tuiles à la souris (glisser-déposer natif), tuiles recouvertes poussées vers le bas, positions enregistrées (`save_grid_positions`)
- `width` et `height` inchangés (mêmes valeurs, pas de migration) ; libellés de hauteur en lignes
- Nouvelle tuile, duplication, import JSON sans position : à la suite des autres ; clés JSON `ligne` et `colonne` facultatives
- Migration : positions des tuiles existantes calculées en rejouant l'empilement d'avant (affichage inchangé)

### Version 0.15 (18.0.2.0.15)
- Boutons plein écran et modifier de la tuile affichés seulement au survol de la tuile (toujours visibles sur écran tactile)
- Domaine de la ligne : formules acceptées par l'éditeur (`allow_expressions`), par exemple `context_today() - relativedelta(days=30)` ; plus de « Domaine invalide »

### Version 0.14 (18.0.2.0.14)
- **Mode Indicateur** (D1, `display_mode` = `kpi`) : un chiffre (Compteur, Somme avec agrégateur, Taux) calculé par un seul `_read_group` sans regroupement, texte sous le chiffre avec variables (`kpi_text`), couleur selon la valeur par plages (nouveau modèle `is.tableau.de.bord.line.range`), clic vers la liste
- Hauteur « Indicateur (100px) »
- Import JSON : clés `kpi_text` et `ranges` (liste de `{from, color}`)
- Sans migration ; tableaux existants inchangés

### Version 0.13 (18.0.2.0.13)
- **Graphique en vraie vue Odoo** (V2) : vue graphique d'Odoo montée dans la tuile (même principe que le Kanban et le tableau croisé), tuile et plein écran identiques
- Patch de la vue graphique (`graph_patch.js`), actif seulement avec la clé de contexte `is_tdb_graph` : Taux (Σ ÷ Σ dans le même `read_group`, sommes dans l'infobulle), tri sur le libellé décroissant, Top N après le tri, légende masquée, tri sur le total du camembert, axe des valeurs en entiers pour un nombre d'enregistrements ou un champ entier
- Tri sur le total : `graph_order` standard ; barres empilées avec 2 regroupements (sauf Taux)
- Rendu du module supprimé pour ce mode (`_get_graph_data`, `_get_graph_ratio_data`, dessin Chart.js) ; Chart.js retiré des assets (chargé par la vue d'Odoo)
- Sans migration : réglages existants lus tels quels

### Version 0.12 (18.0.2.0.12)
- **Tableau croisé en vraie vue Odoo** (V1) : vue pivot d'Odoo montée dans la tuile (même principe que le Kanban), tuile et plein écran identiques
- Patch de la vue pivot (`pivot_patch.js`), actif seulement avec la clé de contexte `is_tdb_pivot` : tri par défaut (total ou libellé, croissant ou décroissant), Top N avec total recalculé sur les lignes affichées, totaux des lignes / colonnes masqués, ligne des mesures masquée si le titre des données est décoché
- Tri sur le libellé décroissant : groupe vide (« Aucun ») gardé à la fin
- Dans la tuile seulement (plein écran et vue standard inchangés) : tableau sur toute la largeur (défilement s'il est plus large), lignes resserrées, nombres arrondis à l'entier, en-têtes de colonnes sur plusieurs lignes si besoin, marges des cellules réduites
- Plusieurs mesures possibles (séparées par des virgules) ; plusieurs niveaux de regroupement affichés
- Rendu du module supprimé pour ce mode (`_get_pivot_data`, dessin JS)
- Sans migration : réglages existants lus tels quels

### Version 0.11 (18.0.2.0.11)
- **Correction** : suppression d'un tableau de bord dont les filtres sont reliés à des lignes, refusée jusqu'ici ; lignes supprimées avant les filtres
- Suppression d'un filtre encore utilisé par une ligne : toujours refusée

### Version 0.10 (18.0.2.0.10)
- **Import JSON** (repris de `is_tableau_de_bord16` 16.0.0.7.0) : menu « Importer un tableau de bord (JSON) » pour les gestionnaires (fichier ou texte collé), création d'un nouveau tableau sans favori
- Contrôle avant création (modèles, champs, filtres, valeurs inconnus : import arrêté) ; clés propres à une autre version ignorées et listées
- En plus de la 16 : domaine en texte avec expressions ; clés de la 18 (Kanban, Taux, sélecteurs de regroupement et de mesure) lues
- Code commun aux versions dans `models/is_tableau_de_bord_json.py`

### Version 0.9 (18.0.2.0.9)
- **Lignes indépendantes des favoris** (repris de `is_tableau_de_bord16` 16.0.0.6.0) : modèle (obligatoire) et nouveau champ `domain` stockés sur la ligne, favori facultatif servant seulement à pré-remplir la ligne (libellé « Favori (pré-remplissage) ») ; supprimer ou modifier un favori ne change plus le tableau de bord
- Domaine copié du favori en texte : domaine du favori, ET domaine de son action, ET archivés inclus si `active_test` est à False dans son contexte ; expressions (`context_today()`, `time.strftime(...)`…) gardées et évaluées à chaque affichage
- Choix du modèle limité aux modèles des menus visibles et des favoris de l'utilisateur
- Affichage et plein écran construits depuis la ligne (route `/tableau_de_bord/get_line_data/<line_id>`) ; Kanban : colonnes lues dans « Regroupement liste »
- Bouton « Modifier le filtre » supprimé
- Migration : `model_id` renseigné depuis le favori si vide ; domaine du favori copié ; `group_by` du favori copié sur les graphiques et tableaux croisés sans regroupement, et sur les Kanban (colonnes)

### Version 0.8 (18.0.2.0.8)
- Mode Graphique : nouveau champ **Type de mesure** (Compteur / Somme / Taux). "Taux" affiche deux sélecteurs multi-champs Numérateur/Dénominateur (chacun sommé), pour calculer un pourcentage (ex: taux de conversion gagné/perdu) par regroupement (secteur, mois, année...).
- Barres groupées (non empilées) en cas de double regroupement avec le type "Taux", puisque des pourcentages ne s'additionnent pas.

### Version 0.7 (18.0.2.0.7)
- Mode Graphique : sélecteurs de champs conviviaux (Regroupement 1/2 + granularité, Champ mesure) à la place de la saisie manuelle de `graph_groupbys`/`graph_measure`, ces derniers restant en lecture seule.
- Ces champs sont génériques, prévus pour être réutilisés par le mode Pivot plus tard.

### Version 0.6 (18.0.2.0.6)
- Correction d'affichage des vignettes Kanban : largeur forcée à 100% dans les tuiles du tableau de bord, et retrait d'une classe `flex-row` superflue sur la vue Kanban des maintenances qui empêchait les cartes de s'étirer
- Masquage systématique du panneau de recherche/statistiques (compteurs, filtres) que certaines vues Kanban affichent en haut (ex : bandeau "Achats en cours" des demandes de prix), pour ne garder que les vignettes
- **Tri du mode Kanban** : le tableau "Champs" (déjà utilisé en mode Liste) est désormais aussi disponible en mode Kanban pour définir un tri multi-champs (la colonne "Visible" est masquée dans ce cas, sans effet en Kanban)
- Le champ "Champ" du tableau se sélectionne maintenant directement dans une liste déroulante (`field_id`) au lieu de devoir taper un nom technique ou passer par "Charger tous les champs du modèle"

### Version 0.5
- Vignette kanban **"Image seule"** : nouvelle case à cocher `image_only` sur le tableau de bord pour afficher uniquement l'image en plein format (sans titre ni cadre), avec une info bulle (titre + description) qui apparaît au survol
- Correction : le domaine de l'action fenêtre liée à une recherche enregistrée (`ir.filters.action_id`) est désormais pris en compte en plus du domaine du filtre lui-même, pour les vignettes et l'ouverture en plein écran (évite par exemple l'affichage d'événements passés absents du menu d'origine)

### Version 0.4
- Ajout du mode d'affichage **Kanban** : rendu de la vraie vue kanban du modèle cible (identique à la vue standard), clic sur une carte pour ouvrir la fiche
- Option **"Kanban sans regroupement"** pour afficher les cartes à plat
- Correction : un favori enregistré depuis une vue non supportée (form, calendar, activity, gantt, map) ne fait plus planter la ligne de tableau de bord

### Version 0.3
- Support complet d'Odoo 18
- Configuration avancée des champs en mode liste
- Amélioration de la gestion des droits
- Optimisation du chargement des données
- Support des tableaux croisés 2D

## 👨‍💻 Auteur

**InfoSaône - Tony Galmiche**
- Site web : [http://www.infosaone.com](http://www.infosaone.com)
- Email : contact@infosaone.com

## 📄 Licence

Ce module est distribué sous licence **AGPL-3**.

---

**Note** : Ce module est conçu pour Odoo 18. Pour les versions antérieures d'Odoo, utilisez les versions appropriées du module.
