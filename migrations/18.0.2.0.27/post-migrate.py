# -*- coding: utf-8 -*-
"""Colonnes du tableau croisé (liste à poignées) créées depuis le champ technique pivot_measure,
dans le même ordre : affichage inchangé. Nom inconnu du modèle : pas de colonne, pivot_measure gardé."""

import logging
from odoo import api, SUPERUSER_ID

_logger = logging.getLogger(__name__)


def migrate(cr, version):
    env = api.Environment(cr, SUPERUSER_ID, {})
    lines = env['is.tableau.de.bord.line'].search([('pivot_measure', '!=', False), ('pivot_measure_ids', '=', False)])
    incomplete = []
    for line in lines:
        line._set_ids_from_pivot_measure()
        names = [n.strip() for n in line.pivot_measure.split(',') if n.strip()]
        if len(line.pivot_measure_ids) != len(names):
            incomplete.append('%s %s (%s)' % (line.id, line.name, line.pivot_measure))
    _logger.info("is_tableau_de_bord18 : colonnes du tableau croisé créées sur %s lignes%s",
                 len(lines), (' ; incomplètes : ' + ' ; '.join(incomplete)) if incomplete else '')
