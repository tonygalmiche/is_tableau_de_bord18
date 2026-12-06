# -*- coding: utf-8 -*-
"""Import JSON des tableaux de bord (export à venir).

Format décrit dans la doc (modules-generiques/is_tableau_de_bord-export-import-json.md).
Code commun à toutes les versions du module : à recopier tel quel d'une version à l'autre.
Les clés propres à une version (Kanban, Taux…) sont lues si le champ existe dans la version,
sinon ignorées et listées.
"""

import ast
import base64
import json

from odoo import _, api, fields, models
from odoo.exceptions import UserError

# Numéro du format JSON (à augmenter seulement si une clé change de sens)
JSON_FORMAT = 1

# Réglages de la ligne repris tels quels (clé JSON = nom du champ), si le champ existe dans la version
LINE_KEYS = [
    'width', 'height', 'display_mode', 'kanban_ungroup',
    'graph_chart_type', 'graph_aggregator', 'graph_measure', 'graph_groupbys',
    'graph_stacked', 'graph_show_legend', 'graph_show_totals', 'show_data_title', 'show_record_count',
    'measure_type', 'groupby_period_1', 'groupby_period_2',
    'pivot_row_groupby', 'pivot_col_groupby', 'pivot_measure',
    'pivot_sort_by', 'pivot_sort_order', 'pivot_show_row_totals', 'pivot_show_col_totals',
    'limit', 'list_groupby', 'kpi_text', 'kpi_period', 'kpi_period_calc', 'ratio_label',
    'ligne', 'colonne',  # position dans la grille ; absentes : tuile à la suite des autres
]

# Réglages de la ligne qui désignent des champs du modèle par leur nom (clé JSON -> champ de la ligne)
LINE_FIELD_KEYS = {
    'measure_field': 'measure_field_id',            # nom d'un champ
    'groupby_field_1': 'groupby_field_1_id',        # nom d'un champ
    'groupby_field_2': 'groupby_field_2_id',        # nom d'un champ
    'numerator_fields': 'numerator_field_ids',      # liste de noms de champs
    'denominator_fields': 'denominator_field_ids',  # liste de noms de champs
    'kpi_period_field': 'kpi_period_field_id',      # nom d'un champ date
    'badge_field': 'badge_field_id',                # nom d'un champ (pastille du tableau croisé)
}

# Champs de la liste (clé JSON = nom du champ de is.tableau.de.bord.line.field)
FIELD_KEYS = ['field_name', 'field_label', 'visible', 'sort_order', 'sort_direction']

# Clés connues, autres que les réglages
DASHBOARD_OTHER_KEYS = ['format', 'name', 'description', 'color', 'filters', 'lines', 'colors', 'image', 'image_only']


def _image_data(image):
    """Image du tableau (clé image) : texte SVG ("<svg …>") ou image en base64 -> base64 du champ image, sinon None"""
    if not isinstance(image, str) or not image.strip():
        return None
    image = image.strip()
    if image.startswith('<'):
        return base64.b64encode(image.encode()) if '<svg' in image else None
    try:
        base64.b64decode(image, validate=True)
    except ValueError:
        return None
    return image.encode()
LINE_OTHER_KEYS = ['name', 'model', 'domain', 'fields', 'line_filters']

# Champs de la ligne qui contiennent des noms de champs (séparés par des virgules, ':' pour la période)
LINE_FIELD_NAME_KEYS = ['graph_measure', 'graph_groupbys', 'pivot_row_groupby', 'pivot_col_groupby', 'pivot_measure', 'list_groupby']


def _split_names(value):
    """'date:month,partner_id' -> ['date', 'partner_id']"""
    return [v.strip().split(':')[0] for v in (value or '').split(',') if v.strip()]


def _domain_leaves(domain):
    """Conditions (champ, opérateur, valeur) d'un domaine, sans les opérateurs '&', '|', '!'"""
    for item in domain:
        if isinstance(item, (list, tuple)) and len(item) == 3 and isinstance(item[0], str):
            yield item


def _domain_text_field_names(domain_text):
    """Noms des champs d'un domaine en texte, expressions gardées (ex. context_today()).
    None si le texte n'est pas une liste lisible."""
    try:
        node = ast.parse(domain_text.strip(), mode='eval').body
    except SyntaxError:
        return None
    if not isinstance(node, (ast.List, ast.Tuple)):
        return None
    names = []
    for elt in node.elts:
        if isinstance(elt, (ast.List, ast.Tuple)) and len(elt.elts) == 3 \
                and isinstance(elt.elts[0], ast.Constant) and isinstance(elt.elts[0].value, str):
            names.append(elt.elts[0].value)
    return names


def _groupby_selectors(groupbys):
    """'date:month,user_id' -> [('date', 'month'), ('user_id', False)] (2 premiers)"""
    result = []
    for token in (groupbys or '').split(',')[:2]:
        if token.strip():
            name, __, period = token.strip().partition(':')
            result.append((name, period or False))
    return result


class IsTableauDeBord(models.Model):
    _inherit = 'is.tableau.de.bord'

    @api.model
    def _import_json_check(self, data):
        """Contrôle avant création : erreurs bloquantes et clés ignorées"""
        errors, ignored = [], []
        if not isinstance(data, dict):
            return [_("Le JSON doit être un objet (tableau de bord)")], ignored
        line_model = self.env['is.tableau.de.bord.line']
        # Format facultatif (JSON écrit à la main, ex. reprise de Metabase) : 1 par défaut
        json_format = data.get('format', 1)
        if not isinstance(json_format, int) or json_format > JSON_FORMAT:
            errors.append(_("Format JSON %s non pris en charge (format %s au plus)") % (json_format, JSON_FORMAT))
        if not data.get('name'):
            errors.append(_("Nom du tableau de bord manquant"))
        ignored += ['%s' % k for k in data if k not in DASHBOARD_OTHER_KEYS]
        if data.get('image') and _image_data(data['image']) is None:
            errors.append(_("image invalide (texte SVG ou image en base64)"))

        # Couleurs fixes des graphiques : [{"model", "field", "value", "color"}, …] ("value" absent ou null = non renseigné)
        if 'colors' in data and 'is.tableau.de.bord.color' in self.env:
            colors = data['colors'] if isinstance(data['colors'], list) else None
            if colors is None or any(not isinstance(c, dict) or not c.get('color') or not c.get('model') or not c.get('field')
                                     for c in colors):
                errors.append(_("colors invalide (liste de {model, field, value, color})"))
            else:
                for c in colors:
                    if c['model'] not in self.env or c['field'] not in self.env[c['model']]._fields:
                        errors.append(_("colors : champ %s.%s inconnu") % (c['model'], c['field']))

        filter_names = []
        for f in data.get('filters') or []:
            filter_names.append(f.get('name'))
            if f.get('type') not in ('text', 'date', 'list'):
                errors.append(_("Filtre « %s » : type %s inconnu") % (f.get('name'), f.get('type')))

        for num, line in enumerate(data.get('lines') or [], 1):
            label = _("Ligne %s « %s »") % (num, line.get('name') or '')
            if not line.get('name'):
                errors.append(_("%s : nom manquant") % label)
            model_name = line.get('model')
            if model_name not in self.env:
                errors.append(_("%s : modèle %s inconnu") % (label, model_name))
                continue
            model = self.env[model_name]

            def check_path(path, where):
                current = model
                for name in path.split('.'):
                    field = current._fields.get(name)
                    if field is None:
                        errors.append(_("%s : champ %s inconnu (%s)") % (label, path, where))
                        return
                    if field.relational:
                        current = self.env[field.comodel_name]

            # Domaine : liste JSON, ou texte avec expressions (ex. "[('date', '>=', context_today())]")
            domain = line.get('domain') or []
            if isinstance(domain, str):
                names = _domain_text_field_names(domain)
                if names is None:
                    errors.append(_("%s : domaine invalide") % label)
                for name in names or []:
                    check_path(name, _('domaine'))
            elif not isinstance(domain, list):
                errors.append(_("%s : domaine invalide") % label)
            else:
                for leaf in _domain_leaves(domain):
                    check_path(leaf[0], _('domaine'))
            for key in LINE_FIELD_NAME_KEYS:
                for name in _split_names(line.get(key)):
                    if name not in ('__count', '__tdb_ratio'):
                        check_path(name, key)
            for key, line_field in LINE_FIELD_KEYS.items():
                if key in line and line_field in line_model._fields:
                    names = line[key] if isinstance(line[key], list) else [line[key]]
                    for name in names:
                        if name and name not in model._fields:
                            errors.append(_("%s : champ %s inconnu (%s)") % (label, name, key))
            for f in line.get('fields') or []:
                check_path(f.get('field_name') or '', _('champs de la liste'))
            for lf in line.get('line_filters') or []:
                if lf.get('filter') not in filter_names:
                    errors.append(_("%s : filtre « %s » absent des filtres du tableau") % (label, lf.get('filter')))
                if lf.get('field') not in model._fields:
                    errors.append(_("%s : champ %s inconnu (filtres)") % (label, lf.get('field')))

            # Couleur selon la valeur (Indicateur) : [{"from": 30, "color": "#F2A65A"}, …], "from" absent = vide
            if 'ranges' in line and 'range_ids' in line_model._fields:
                ranges = line['ranges'] if isinstance(line['ranges'], list) else None
                if ranges is None or any(not isinstance(r, dict) or not r.get('color') for r in ranges):
                    errors.append(_("%s : ranges invalide (liste de {from, color})") % label)
                else:
                    for r in ranges:
                        if r.get('from') is not None and not isinstance(r['from'], (int, float)):
                            errors.append(_("%s : ranges, from %s n'est pas un nombre") % (label, r['from']))

            for key in line:
                if key in LINE_OTHER_KEYS:
                    continue
                if key == 'ranges':
                    if 'range_ids' not in line_model._fields:
                        ignored.append('%s : %s' % (label, key))
                    continue
                if key in LINE_FIELD_KEYS:
                    if LINE_FIELD_KEYS[key] not in line_model._fields:
                        ignored.append('%s : %s' % (label, key))
                elif key not in LINE_KEYS or key not in line_model._fields:
                    ignored.append('%s : %s' % (label, key))
                elif line[key] not in (None, False, ''):
                    field = line_model._fields[key]
                    if field.type == 'selection' and str(line[key]) not in [v for v, __ in field.selection]:
                        errors.append(_("%s : valeur %s inconnue pour %s") % (label, line[key], key))
        return errors, ignored

    @api.model
    def _import_json_line_field_vals(self, line, model_name):
        """Réglages désignant des champs par leur nom (mesure, regroupements, taux) :
        valeurs des champs de la ligne, sélecteurs complétés depuis graph_measure / graph_groupbys
        pour que la fiche de la ligne soit cohérente avec l'affichage"""
        line_model = self.env['is.tableau.de.bord.line']
        IrFields = self.env['ir.model.fields']
        vals = {}
        for key, line_field in LINE_FIELD_KEYS.items():
            if key not in line or line_field not in line_model._fields:
                continue
            if isinstance(line[key], list):
                vals[line_field] = [(6, 0, [IrFields._get(model_name, n).id for n in line[key] if n])]
            else:
                vals[line_field] = IrFields._get(model_name, line[key]).id if line[key] else False

        # Sélecteurs de regroupement et de mesure (mode Graphique) déduits des champs techniques
        if 'groupby_field_1_id' in line_model._fields:
            for i, (name, period) in enumerate(_groupby_selectors(line.get('graph_groupbys')), 1):
                if 'groupby_field_%s' % i not in line:
                    vals['groupby_field_%s_id' % i] = IrFields._get(model_name, name).id
                    if period and 'groupby_period_%s' % i not in line:
                        vals['groupby_period_%s' % i] = period
        if 'measure_type' in line_model._fields and 'measure_type' not in line:
            measure = line.get('graph_measure')
            if measure and measure != '__count' and line.get('graph_aggregator') != 'count':
                vals['measure_type'] = 'sum'
                if 'measure_field' not in line:
                    vals['measure_field_id'] = IrFields._get(model_name, measure).id
        return vals

    @api.model
    def _import_json_dict(self, data):
        """Crée un nouveau tableau de bord depuis le JSON (après contrôle). Retourne (tableau, clés ignorées)"""
        errors, ignored = self._import_json_check(data)
        if errors:
            raise UserError(_("Import impossible :\n- %s") % '\n- '.join(errors))

        vals = {
            'name': data['name'],
            'description': data.get('description') or False,
            'filter_def_ids': [
                (0, 0, {'sequence': (i + 1) * 10, 'name': f['name'], 'filter_type': f['type']})
                for i, f in enumerate(data.get('filters') or [])
            ],
        }
        if isinstance(data.get('color'), int):
            vals['color'] = data['color']
        if data.get('image'):
            vals['image'] = _image_data(data['image'])
            vals['image_only'] = bool(data.get('image_only'))
        tableau = self.create(vals)
        if data.get('colors') and 'is.tableau.de.bord.color' in self.env:
            self.env['is.tableau.de.bord.color']._import_json_colors(data['colors'])
        filter_by_name = {f.name: f for f in tableau.filter_def_ids}

        line_model = self.env['is.tableau.de.bord.line']
        for i, line in enumerate(data.get('lines') or []):
            model_name = line['model']
            domain = line.get('domain') or []
            if not isinstance(domain, str):
                domain = repr([tuple(leaf) if isinstance(leaf, list) and len(leaf) == 3 and isinstance(leaf[0], str) else leaf
                               for leaf in domain])
            line_vals = {
                'tableau_id': tableau.id,
                'sequence': (i + 1) * 10,
                'name': line['name'],
                'model_id': self.env['ir.model']._get_id(model_name),
                'domain': domain,
                'filter_id': False,
            }
            for key in LINE_KEYS:
                if key in line and key in line_model._fields:
                    value = line[key] if line[key] is not None else False
                    # Sélection : "width": 6 accepté comme "6"
                    if value is not False and line_model._fields[key].type == 'selection':
                        value = str(value)
                    line_vals[key] = value
            line_vals.update(self._import_json_line_field_vals(line, model_name))
            if line.get('fields'):
                line_vals['field_ids'] = [
                    (0, 0, dict({k: f[k] for k in FIELD_KEYS if k in f}, sequence=(j + 1) * 10))
                    for j, f in enumerate(line['fields'])
                ]
            if line.get('ranges') and 'range_ids' in line_model._fields:
                line_vals['range_ids'] = [
                    (0, 0, {'value_from': '' if r.get('from') is None else str(r['from']), 'color': r['color']})
                    for r in line['ranges']
                ]
            line_vals['line_filter_ids'] = [
                (0, 0, {
                    'sequence': (j + 1) * 10,
                    'filter_def_id': filter_by_name[lf['filter']].id,
                    'field_id': self.env['ir.model.fields']._get(model_name, lf['field']).id,
                })
                for j, lf in enumerate(line.get('line_filters') or [])
            ]
            new_line = line_model.create(line_vals)
            if new_line.display_mode == 'list' and not line.get('fields'):
                new_line._load_list_fields()
        return tableau, ignored


class IsTableauDeBordJson(models.TransientModel):
    _name = 'is.tableau.de.bord.json'
    _description = 'Import JSON des tableaux de bord'

    json_file = fields.Binary('Fichier JSON')
    json_filename = fields.Char('Nom du fichier')
    json_text = fields.Text('JSON', help="Texte JSON (utilisé si aucun fichier n'est choisi)")

    def action_import(self):
        """Crée le tableau de bord depuis le fichier ou le texte JSON, puis l'ouvre"""
        self.ensure_one()
        if self.json_file:
            text = base64.b64decode(self.json_file).decode('utf-8-sig')
        else:
            text = self.json_text or ''
        if not text.strip():
            raise UserError(_("Choisir un fichier JSON ou coller le texte JSON"))
        try:
            data = json.loads(text)
        except ValueError as e:
            raise UserError(_("JSON invalide : %s") % e)

        tableau, ignored = self.env['is.tableau.de.bord']._import_json_dict(data)
        message = _("Tableau de bord « %s » créé.") % tableau.name
        if ignored:
            message += ' ' + _("Clés ignorées (inconnues de cette version) : %s") % ', '.join(ignored)
        return {
            'type': 'ir.actions.client',
            'tag': 'display_notification',
            'params': {
                'title': _('Import JSON'),
                'message': message,
                'type': 'warning' if ignored else 'success',
                'sticky': bool(ignored),
                'next': {
                    'type': 'ir.actions.act_window',
                    'res_model': 'is.tableau.de.bord',
                    'res_id': tableau.id,
                    'view_mode': 'form',
                    'views': [(self.env.ref('%s.view_is_tableau_de_bord_form_view' % self._module).id, 'form')],
                    'target': 'main',
                },
            },
        }
