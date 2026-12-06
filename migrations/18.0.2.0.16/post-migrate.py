# -*- coding: utf-8 -*-
"""Grille : position (ligne, colonne) des tuiles existantes, calculée en rejouant l'empilement
d'avant (tuiles à la suite dans l'ordre des lignes, retour à la ligne quand la largeur est
dépassée, hauteur d'une rangée = tuile la plus haute) : affichage inchangé.
"""

import logging
from odoo import api, SUPERUSER_ID
from odoo.addons.is_tableau_de_bord18.models.is_tableau_de_bord import GRID_COLUMNS

_logger = logging.getLogger(__name__)


def migrate(cr, version):
    env = api.Environment(cr, SUPERUSER_ID, {})
    nb = 0
    for tableau in env['is.tableau.de.bord'].with_context(active_test=False).search([]):
        ligne = colonne = hauteur_rangee = 0
        for line in tableau.line_ids.sorted(lambda l: (l.sequence, l.id)):
            width, height = line._get_grid_size()
            if colonne + width > GRID_COLUMNS:
                ligne += hauteur_rangee
                colonne = hauteur_rangee = 0
            line.write({'ligne': ligne, 'colonne': colonne})
            colonne += width
            hauteur_rangee = max(hauteur_rangee, height)
            nb += 1
    _logger.info("Grille : position de %s tuiles calculée", nb)
