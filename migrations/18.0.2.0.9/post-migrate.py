# -*- coding: utf-8 -*-
"""Lignes indépendantes des favoris : copie dans la ligne de ce qui était lu sur le favori à chaque affichage
- domaine du favori, ET domaine de son action, ET archivés inclus si active_test est à False
  dans son contexte (texte, expressions comme context_today() gardées)
- regroupement (group_by du contexte du favori) :
  - graphiques et tableaux croisés sans regroupement sur la ligne
  - Kanban : colonnes (list_groupby, lu à la place du group_by du favori)
Les autres réglages du contexte du favori étaient déjà remplacés par ceux de la ligne à l'affichage.
"""

import ast
import logging
from odoo import api, SUPERUSER_ID

_logger = logging.getLogger(__name__)


def _get_context(filter_obj):
    """Contexte du favori sous forme de dictionnaire ({} si absent ou illisible)"""
    if not filter_obj.context:
        return {}
    try:
        context_str = filter_obj.context.replace('false', 'False').replace('true', 'True').replace('null', 'None')
        context = ast.literal_eval(context_str)
    except Exception:
        return {}
    return context if isinstance(context, dict) else {}


def _get_group_by(context):
    """group_by du contexte, sous forme de chaîne 'champ1,champ2' ('' si absent)"""
    group_by = context.get('group_by') or ''
    if isinstance(group_by, (list, tuple)):
        group_by = ','.join(group_by)
    return str(group_by)


def migrate(cr, version):
    env = api.Environment(cr, SUPERUSER_ID, {})
    Line = env['is.tableau.de.bord.line']
    lines = Line.search([('filter_id', '!=', False)])
    nb_groupby = nb_kanban = nb_active = 0
    for line in lines:
        filter_obj = line.filter_id
        context = _get_context(filter_obj)
        vals = {'domain': Line._get_filter_domain_text(filter_obj, context)}
        if context.get('active_test') is False:
            nb_active += 1
        group_by = _get_group_by(context)
        if line.display_mode == 'kanban':
            vals['list_groupby'] = group_by
            nb_kanban += 1
        elif group_by:
            if line.display_mode == 'graph' and not line.graph_groupbys:
                vals['graph_groupbys'] = group_by
                nb_groupby += 1
            elif line.display_mode == 'pivot' and not line.pivot_row_groupby and not line.graph_groupbys:
                vals['pivot_row_groupby'] = group_by
                nb_groupby += 1
        line.write(vals)
    _logger.info(
        "is_tableau_de_bord18 : domaine du favori copié sur %s lignes (dont %s avec archivés), "
        "regroupement copié sur %s graphiques ou tableaux croisés et %s Kanban",
        len(lines), nb_active, nb_groupby, nb_kanban)
