# -*- coding: utf-8 -*-
"""Couleur fixe par valeur dans les vues graphiques d'Odoo (D4) : réglage global modèle / champ / valeur / couleur"""

from odoo import api, fields, models
from odoo.exceptions import ValidationError

COLOR_FIELD_TYPES = ['selection', 'many2one', 'char', 'boolean', 'integer']


class IsTableauDeBordColor(models.Model):
    _name = 'is.tableau.de.bord.color'
    _description = 'Couleur fixe par valeur dans les graphiques'
    _order = 'model_id, field_id, sequence, id'

    sequence = fields.Integer('Séquence', default=10)
    model_id = fields.Many2one('ir.model', string='Modèle', required=True, ondelete='cascade')
    field_id = fields.Many2one(
        'ir.model.fields', string='Champ', required=True, ondelete='cascade',
        domain="[('model_id', '=', model_id), ('ttype', 'in', %s)]" % COLOR_FIELD_TYPES,
    )
    value = fields.Char(
        'Valeur',
        help="Sélection : valeur technique (ex. re) ; many2one : nom affiché ; vide : « Aucun » (non renseigné)",
    )
    value_label = fields.Char('Libellé', compute='_compute_value_label')
    color = fields.Char('Couleur', required=True, default='#4C9BE8')

    _sql_constraints = [
        ('field_value_uniq', 'unique(field_id, value)', 'Une seule couleur par champ et par valeur'),
    ]

    @api.depends('field_id', 'value')
    def _compute_value_label(self):
        for record in self:
            label = record.value or 'Aucun'
            field = record.field_id
            if field and field.ttype == 'selection' and record.value:
                selection = dict(self.env[field.model]._fields[field.name]._description_selection(self.env)) \
                    if field.name in self.env[field.model]._fields else {}
                label = selection.get(record.value, record.value)
            record.value_label = label

    @api.onchange('model_id')
    def _onchange_model_id(self):
        if self.field_id and self.field_id.model_id != self.model_id:
            self.field_id = False

    @api.constrains('field_id', 'value')
    def _check_value(self):
        for record in self:
            field = record.field_id
            if field.ttype == 'selection' and record.value and field.name in self.env[field.model]._fields:
                selection = self.env[field.model]._fields[field.name]._description_selection(self.env)
                if record.value not in dict(selection):
                    raise ValidationError("Couleur : valeur « %s » inconnue pour le champ %s (valeurs : %s)" % (
                        record.value, field.field_description, ', '.join(v for v, __ in selection)))

    @api.model
    def get_graph_colors(self):
        """Réglage pour le patch de la vue graphique (valeur vide = '') :
        {modèle: {champ: {'colors': {valeur: couleur}, 'order': [valeur, …]}}}
        order = ordre des séries : sélection = ordre de la liste de choix, sinon ordre du réglage ; vide à la fin"""
        result = {}
        for record in self.sudo().search([]):
            field = result.setdefault(record.model_id.model, {}).setdefault(
                record.field_id.name, {'colors': {}, 'order': []})
            field['colors'][record.value or ''] = record.color
            if record.value:
                field['order'].append(record.value)
        for model, by_field in result.items():
            Model = self.env.get(model)
            for name, field in by_field.items():
                model_field = Model._fields.get(name) if Model is not None else None
                if model_field and model_field.type == 'selection':
                    field['order'] = [value for value, __ in model_field._description_selection(self.env)]
                field['order'].append('')
        return result

    @api.model
    def _import_json_colors(self, colors):
        """Couleurs du JSON créées si absentes (même champ et même valeur : réglage existant gardé). Retourne le nombre créé"""
        created = 0
        IrFields = self.env['ir.model.fields']
        for item in colors:
            field = IrFields._get(item['model'], item['field'])
            value = '' if item.get('value') in (None, False) else str(item['value'])
            existing = self.search([('field_id', '=', field.id)]).filtered(lambda r: (r.value or '') == value)
            if not existing:
                self.create({
                    'model_id': field.model_id.id,
                    'field_id': field.id,
                    'value': value or False,
                    'color': item['color'],
                })
                created += 1
        return created
