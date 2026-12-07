# -*- coding: utf-8 -*-
"""Graphiques et tableaux croisés : réglages du favori copiés sur la ligne quand elle ne les a pas.
Jusqu'en 0.11, l'affichage partait du contexte du favori (mesure, regroupements, type de graphique)
et seuls les réglages renseignés sur la ligne le remplaçaient ; depuis les vues Odoo (0.12, 0.13),
seule la ligne est lue : une ligne sans mesure comptait les enregistrements au lieu de la mesure
du favori (ex. CA Facturé par année, Opta-S). La migration 0.9 n'avait copié que le domaine et
le group_by.
- graphique : mesure (graph_measure, sinon 1re de pivot_measures), regroupements (graph_groupbys,
  sinon pivot_row_groupby), type (graph_mode) ; mesure d'un champ : « Type de mesure » Somme et
  « Champ mesure », pour que la fiche soit cohérente avec l'affichage
- tableau croisé : mesures (pivot_measures, sinon graph_measure), regroupements des lignes et colonnes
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


def _names(value):
    """Liste de noms depuis une liste ou une chaîne 'a,b'"""
    if isinstance(value, (list, tuple)):
        return [str(v).strip() for v in value if v and str(v).strip()]
    if isinstance(value, str):
        return [v.strip() for v in value.split(',') if v.strip()]
    return []


def migrate(cr, version):
    env = api.Environment(cr, SUPERUSER_ID, {})
    IrFields = env['ir.model.fields']
    lines = env['is.tableau.de.bord.line'].search([
        ('filter_id', '!=', False), ('display_mode', 'in', ('graph', 'pivot')),
    ])
    changed = []
    for line in lines:
        context = _get_context(line.filter_id)
        model_name = line.model_id.model
        if not context or not model_name:
            continue

        def known(name, model_name=model_name):
            # Champ du modèle (regroupement « champ:période » accepté) ou nombre d'enregistrements ;
            # lu dans ir.model.fields : pendant la migration, les modules chargés après celui-ci
            # (account, crm…) ne sont pas encore dans le registre
            return name == '__count' or bool(IrFields._get(model_name, name.split(':')[0]))

        vals = {}
        if line.display_mode == 'graph':
            if not (line.graph_measure or '').strip() and line.measure_type != 'ratio':
                measures = _names(context.get('graph_measure')) or _names(context.get('pivot_measures'))
                if measures and known(measures[0]):
                    vals['graph_measure'] = measures[0]
                    if measures[0] != '__count':
                        vals['measure_type'] = 'sum'
                        vals['measure_field_id'] = IrFields._get(model_name, measures[0]).id
            if not (line.graph_groupbys or '').strip():
                groupbys = _names(context.get('graph_groupbys')) or _names(context.get('pivot_row_groupby'))
                if groupbys and all(known(g) for g in groupbys):
                    vals['graph_groupbys'] = ','.join(groupbys)
            if not line.graph_chart_type and context.get('graph_mode') in ('bar', 'line', 'pie'):
                vals['graph_chart_type'] = context['graph_mode']
        else:
            if not (line.pivot_measure or '').strip():
                measures = _names(context.get('pivot_measures')) or _names(context.get('graph_measure'))
                if measures and all(known(m) for m in measures):
                    vals['pivot_measure'] = ','.join(measures)
            for key, field in (('pivot_row_groupby', 'pivot_row_groupby'), ('pivot_column_groupby', 'pivot_col_groupby')):
                if not (line[field] or '').strip():
                    groupbys = _names(context.get(key))
                    if groupbys and all(known(g) for g in groupbys):
                        vals[field] = ','.join(groupbys)
        if vals:
            line.write(vals)
            changed.append('%s %s (%s)' % (line.id, line.name, ', '.join(sorted(vals))))
    _logger.info("is_tableau_de_bord18 : réglages du favori copiés sur %s lignes%s",
                 len(changed), (' : ' + ' ; '.join(changed)) if changed else '')
