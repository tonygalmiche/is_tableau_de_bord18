# -*- coding: utf-8 -*-

{
  "name"      : "InfoSaône - Tableau de bord pour Odoo 18",
  # /!\ Penser à chaque changement à : 1) incrémenter cette version, 2) ajouter une
  # entrée datée en tête de CHANGELOG.md (« ## 0.N — JJ/MM/AAAA »), 3) si une migration de données est
  # nécessaire, créer migrations/<version>/post-migrate.py (le dossier doit correspondre
  # exactement à cette version pour être exécuté).
  "version"   : "18.0.2.0.26",
  "author"    : "InfoSaône / Tony Galmiche",
  "maintainer": "InfoSaône",
  "website"   : "http://www.infosaone.com",
  "category"  : "InfoSaône",
  "description": """
InfoSaône - Tableau de bord pour Odoo 18

Module permettant de créer des tableaux de bord personnalisés en affichant
plusieurs recherches enregistrées sur une même page.

Fonctionnalités :
- Création de tableaux de bord avec nom personnalisé
- Ajout de recherches enregistrées (listes, graphiques, tableaux croisés)
- Configuration de la taille et position des éléments
- Affichage en temps réel des données
""",
  "depends" : [
    'base',
    'web',
  ], 
  "init_xml" : [],            
  "demo_xml" : [
    'data/demo_data.xml',
  ],            
  "data" : [
  'security/is_tableau_de_bord_security.xml',
  'security/ir.model.access.csv',
  'views/ir_filters_views.xml',
  'views/is_tableau_de_bord_views.xml',
  'views/is_tableau_de_bord_json_views.xml',
  'views/is_tableau_de_bord_color_views.xml',
  ],   
   'assets': {
        'web.assets_backend': [
            'is_tableau_de_bord18/static/src/css/dashboard.css',
            'is_tableau_de_bord18/static/src/scss/kanban_view.scss',
            'is_tableau_de_bord18/static/src/js/graph_patch.js',
            'is_tableau_de_bord18/static/src/js/graph_colors_patch.js',
            'is_tableau_de_bord18/static/src/js/graph_bar_patch.js',
            'is_tableau_de_bord18/static/src/js/graph_doughnut_patch.js',
            'is_tableau_de_bord18/static/src/js/pivot_patch.js',
            'is_tableau_de_bord18/static/src/xml/pivot_renderer.xml',
            'is_tableau_de_bord18/static/src/js/dashboard_view.js',
            'is_tableau_de_bord18/static/src/js/custom_favorite_item.js',
            'is_tableau_de_bord18/static/src/xml/dashboard_tooltip.xml',
            'is_tableau_de_bord18/static/src/js/dashboard_tooltip.js',
        ],
    },
  "installable": True,         
  "active": False,            
  "application": True,
  "license": "AGPL-3",
}


