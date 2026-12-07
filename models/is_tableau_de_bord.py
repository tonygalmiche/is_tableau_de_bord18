# -*- coding: utf-8 -*-

import ast
import json
import logging
import random
import statistics
from datetime import date, timedelta
from dateutil.relativedelta import relativedelta
from odoo import models, fields, api
from odoo.exceptions import ValidationError
from odoo.tools.safe_eval import safe_eval, datetime as safe_datetime, time as safe_time

_logger = logging.getLogger(__name__)

DOMAIN_OPERATORS_ARITY = {'!': 1, '&': 2, '|': 2}


def _parse_domain_ast(domain_str):
    """Éléments (noeuds ast) d'un domaine écrit en texte, sans l'évaluer : les expressions
    (context_today(), uid, time.strftime(...)…) sont gardées telles quelles.
    Retourne None si le texte n'est pas une liste lisible."""
    if not domain_str or not domain_str.strip():
        return []
    try:
        node = ast.parse(domain_str.strip(), mode='eval').body
    except SyntaxError:
        return None
    if not isinstance(node, (ast.List, ast.Tuple)):
        return None
    return list(node.elts)


def _is_domain_operator(node):
    return isinstance(node, ast.Constant) and node.value in DOMAIN_OPERATORS_ARITY


def _normalize_domain_ast(elts):
    """Même principe que expression.normalize_domain, sur des noeuds ast : ajoute les '&' implicites"""
    result = []
    expected = 1
    for elt in elts:
        if expected == 0:
            result[0:0] = [ast.Constant('&')]
            expected = 1
        if _is_domain_operator(elt):
            expected += DOMAIN_OPERATORS_ARITY[elt.value] - 1
        else:
            expected -= 1
        result.append(elt)
    return result


def combine_domains_text(*domain_strs):
    """ET de plusieurs domaines écrits en texte, résultat en texte, expressions gardées.
    Retourne None si l'un des domaines n'est pas lisible."""
    parts = []
    for domain_str in domain_strs:
        elts = _parse_domain_ast(domain_str)
        if elts is None:
            return None
        if elts:
            parts.append(_normalize_domain_ast(elts))
    if not parts:
        return '[]'
    combined = [ast.Constant('&')] * (len(parts) - 1)
    for part in parts:
        combined.extend(part)
    return ast.unparse(ast.List(elts=combined, ctx=ast.Load()))


# Grille du tableau : 60 colonnes (douzièmes et cinquièmes), lignes de 100 px
GRID_COLUMNS = 60
# Largeur de la ligne (valeur du champ width) -> nombre de colonnes de la grille
GRID_WIDTHS = {'12': 60, '80': 48, '9': 45, '8': 40, '6': 30, '4': 20, '3': 15, '20': 12, '2': 10}


def get_domain_eval_context(env):
    """Contexte d'évaluation des domaines (mêmes noms que les favoris et les actions d'Odoo)"""
    return {
        'datetime': safe_datetime,
        'time': safe_time,
        'context_today': lambda: date.today(),
        'current_date': date.today().strftime('%Y-%m-%d'),
        'relativedelta': relativedelta,
        'timedelta': timedelta,
        'uid': env.uid,
        'user': env.user,
    }


class IsTableauDeBord(models.Model):
    _name = 'is.tableau.de.bord'
    _description = 'Tableau de bord'
    _order = 'sequence, name'

    name = fields.Char('Nom du tableau de bord', required=True)
    sequence = fields.Integer('Séquence', default=10)
    description = fields.Text('Description')
    line_ids = fields.One2many('is.tableau.de.bord.line', 'tableau_id', copy=True, string='Lignes du tableau de bord')
    filter_def_ids = fields.One2many('is.tableau.de.bord.filter.def', 'tableau_id', copy=True, string='Définition des filtres')
    active = fields.Boolean('Actif', default=True)
    color = fields.Integer('Couleur', default=lambda self: random.randint(1, 11))
    image = fields.Binary('Image', attachment=True)
    image_only = fields.Boolean('Afficher uniquement l\'image dans la vignette', default=False)
    tooltip_info = fields.Char('Infobulle de la vignette', compute='_compute_tooltip_info')

    # Contenu de l'infobulle : (mode d'affichage, singulier, pluriel), dans cet ordre
    TOOLTIP_MODES = [
        ('kpi', 'indicateur', 'indicateurs'),
        ('graph', 'graphique', 'graphiques'),
        ('pivot', 'tableau croisé', 'tableaux croisés'),
        ('list', 'liste', 'listes'),
        ('kanban', 'kanban', 'kanbans'),
    ]

    @api.depends('name', 'description', 'line_ids.display_mode', 'line_ids.model_id', 'filter_def_ids.name')
    def _compute_tooltip_info(self):
        """Infobulle de la vignette (service d'infobulle d'Odoo) : nom, description, contenu, filtres, données"""
        for record in self:
            modes = record.line_ids.mapped('display_mode')
            content = []
            for mode, singular, plural in self.TOOLTIP_MODES:
                count = modes.count(mode)
                if count:
                    content.append('%s %s' % (count, singular if count == 1 else plural))
            record.tooltip_info = json.dumps({
                'name': record.name or '',
                'description': record.description or '',
                'content': ' · '.join(content),
                'filters': ', '.join(record.filter_def_ids.sorted('sequence').mapped('name')),
                'models': ', '.join(dict.fromkeys(record.line_ids.sorted('sequence').mapped('model_id.name'))),
            })

    def unlink(self):
        """Lignes supprimées avant les filtres : sinon la suppression en cascade des filtres est
        refusée par leurs liaisons aux lignes (filtre obligatoire, donc suppression restreinte)"""
        self.line_ids.unlink()
        return super().unlink()

    def action_view_dashboard(self):
        """Action pour afficher le tableau de bord"""
        self.ensure_one()
        
        return {
            'type': 'ir.actions.act_window',
            'name': f'Tableau de bord - {self.name}',
            'res_model': 'is.tableau.de.bord',
            'view_mode': 'form',
            'res_id': self.id,
            'target': 'main',
            'context': {'dashboard_mode': True},
            'views': [(self.env.ref('is_tableau_de_bord18.view_is_tableau_de_bord_dashboard').id, 'form')],
        }

    @api.model
    def action_view_dashboard_list(self):
        """Action pour afficher la liste des tableaux de bord en mode visualisation"""
        return {
            'type': 'ir.actions.act_window',
            'name': 'Visualiser les tableaux de bord',
            'res_model': 'is.tableau.de.bord',
            'view_mode': 'kanban,form',
            'domain': [('active', '=', True)],
            'target': 'main',
            'context': {'dashboard_mode': True},
            'views': [
                (self.env.ref('is_tableau_de_bord18.view_is_tableau_de_bord_kanban_view').id, 'kanban'),
                (self.env.ref('is_tableau_de_bord18.view_is_tableau_de_bord_dashboard').id, 'form')
            ],
        }

    def action_back_to_list(self):
        """Retour à la liste des tableaux de bord"""
        return {
            'type': 'ir.actions.act_window',
            'name': 'Mes tableaux de bord',
            'res_model': 'is.tableau.de.bord',
            'view_mode': 'kanban,list',
            'domain': [('active', '=', True)],
            'target': 'main',
        }

    def action_edit_dashboard(self):
        """Ouvrir le formulaire d'édition du tableau de bord ou la vue dashboard selon les droits"""
        # Si l'utilisateur n'est pas manager, on le redirige vers la vue dashboard
        if not self.env.user.has_group('is_tableau_de_bord18.group_tableau_de_bord_manager'):
            return self.action_view_dashboard()

        return {
            'type': 'ir.actions.act_window',
            'name': 'Modifier le tableau de bord',
            'res_model': 'is.tableau.de.bord',
            'view_mode': 'form',
            'res_id': self.id,
            'target': 'main',
            'views': [(self.env.ref('is_tableau_de_bord18.view_is_tableau_de_bord_form_view').id, 'form')],
        }

    @api.model
    def check_is_manager(self):
        """Vérifier si l'utilisateur actuel est un gestionnaire de tableau de bord"""
        return self.env.user.has_group('is_tableau_de_bord18.group_tableau_de_bord_manager')

    def get_list_choices(self):
        """Valeurs proposées des filtres de type Liste : {filter_def_id: [{value, label}, ...]}.
        Sélection : libellés dans l'ordre du champ. Many2one : enregistrements présents dans
        les données des lignes, triés par nom. « Non renseigné » (False) en dernier."""
        self.ensure_one()
        result = {}
        for filter_def in self.filter_def_ids.filtered(lambda f: f.filter_type == 'list'):
            line_filters = filter_def.line_filter_ids.filtered(lambda lf: lf.field_id)
            choices = []
            if line_filters:
                first = line_filters[0].field_id
                if first.ttype == 'selection':
                    field = self.env[first.model]._fields[first.name]
                    choices = [{'value': key, 'label': label}
                               for key, label in field._description_selection(self.env)]
                elif first.ttype == 'many2one':
                    records = self.env[first.relation]
                    for lf in line_filters:
                        try:
                            groups = self.env[lf.field_id.model]._read_group(
                                lf.line_id._get_domain(), [lf.field_id.name])
                        except Exception:
                            _logger.warning("Valeurs du filtre %s illisibles sur la ligne %s", filter_def.name, lf.line_id.id)
                            continue
                        for (record,) in groups:
                            records |= record
                    choices = [{'value': r.id, 'label': r.display_name}
                               for r in records.sorted(lambda r: (r.display_name or '').lower())]
            choices.append({'value': False, 'label': 'Non renseigné'})
            result[filter_def.id] = choices
        return result

    @api.model
    def action_open_tableaux_de_bord(self):
        """Action pour ouvrir les tableaux de bord selon les droits de l'utilisateur"""
        # Tout le monde (managers et utilisateurs) voit la vue kanban pour visualiser
        action = self.action_view_dashboard_list()
        return action

    def action_refresh_all_lines_from_filters(self):
        """Action pour rafraîchir toutes les lignes du tableau de bord depuis leurs filtres"""
        self.ensure_one()
        updated_count = 0
        for line in self.line_ids:
            if line.filter_id:
                extracted = line._extract_filter_context_values(line.filter_id)
                if extracted:
                    line.write(extracted)
                    updated_count += 1
    
    def copy(self, default=None):
        """Surcharge de la méthode copy pour corriger les références des filtres lors de la duplication"""
        # Créer le tableau de bord dupliqué avec la méthode standard
        new_dashboard = super(IsTableauDeBord, self).copy(default=default)
        
        # Créer un mapping entre anciens et nouveaux filter_def_id
        # L'ordre est préservé car les One2many sont copiés dans l'ordre
        old_to_new_filter_map = {}
        for old_filter, new_filter in zip(self.filter_def_ids, new_dashboard.filter_def_ids):
            old_to_new_filter_map[old_filter.id] = new_filter.id
        
        # Mettre à jour les line_filter_ids de chaque ligne pour pointer vers les nouveaux filtres
        for line in new_dashboard.line_ids:
            for line_filter in line.line_filter_ids:
                old_filter_def_id = line_filter.filter_def_id.id
                if old_filter_def_id in old_to_new_filter_map:
                    # Mettre à jour la référence vers le nouveau filtre
                    line_filter.write({
                        'filter_def_id': old_to_new_filter_map[old_filter_def_id]
                    })
        
        return new_dashboard


class IsTableauDeBordLine(models.Model):
    _name = 'is.tableau.de.bord.line'
    _description = 'Ligne du tableau de bord'
    _order = 'sequence, id'

    tableau_id = fields.Many2one('is.tableau.de.bord', string='Tableau de bord', required=True, ondelete='cascade')
    name = fields.Char('Nom', required=True)
    sequence = fields.Integer('Séquence', default=10)
    
    # Sélection des données : modèle et domaine stockés sur la ligne, favori facultatif (pré-remplissage)
    model_id = fields.Many2one('ir.model', string='Modèle', required=True, ondelete='cascade', help='Modèle des données affichées')
    model_name = fields.Char(related='model_id.model', string='Nom technique du modèle', store=False)
    domain = fields.Char('Domaine', default='[]', help='Domaine des données affichées (pré-rempli par le favori)')
    user_id = fields.Many2one('res.users', string='Utilisateur', default=lambda self: self.env.user, help='Filtrer les favoris par utilisateur (laisser vide pour voir tous les favoris)')
    filter_id = fields.Many2one('ir.filters', string='Favori (pré-remplissage)', ondelete='set null', help='Favori qui a servi à pré-remplir la ligne (pour info, sans lien ensuite)')
    line_filter_ids = fields.One2many('is.tableau.de.bord.line.filter', 'line_id', copy=True, string='Filtres de la ligne')
    
    # Configuration de l'affichage
    width = fields.Selection([
        ('12', 'Pleine largeur'),
        ('80', 'Quatre cinquièmes de largeur'),
        ('9', 'Trois quarts de largeur'),
        ('8', 'Deux tiers de largeur'),
        ('6', 'Demi largeur'),
        ('4', 'Tiers de largeur'),
        ('3', 'Quart de largeur'),
        ('20', 'Cinquième de largeur'),
        ('2', 'Sixième de largeur'),
    ], string='Largeur', default='6')
    
    # Valeur = hauteur en px ; affichage : valeur ÷ 100 = nombre de lignes de la grille
    height = fields.Selection([
        ('100', 'Indicateur (1 ligne)'),
        ('200', 'Très petit (2 lignes)'),
        ('300', 'Petit (3 lignes)'),
        ('400', 'Moyen (4 lignes)'),
        ('500', 'Grand (5 lignes)'),
        ('600', 'Très grand (6 lignes)'),
    ], string='Hauteur', default='400')

    # Position dans la grille (0 = première ligne / colonne), changée par « Disposer »
    ligne = fields.Integer('Ligne', default=0, help='Ligne de la grille (0 = en haut)')
    colonne = fields.Integer('Colonne', default=0, help='Colonne de la grille (0 à 59)')

    # Overrides d'affichage (facultatifs)
    display_mode = fields.Selection([
        ('list', 'Liste'),
        ('graph', 'Graphique'),
        ('pivot', 'Tableau croisé'),
        ('kanban', 'Kanban'),
        ('kpi', 'Indicateur'),
    ], string='Mode d\'affichage', default='graph')

    # Mode Indicateur : texte sous le chiffre et couleur selon la valeur
    kpi_text = fields.Char(
        'Texte sous le chiffre',
        help="Variables : {count} (nombre d'enregistrements), {value} (chiffre affiché en gros), "
             "{numerator} et {denominator} (sommes d'un Taux), {periods} (nombre de périodes retenues "
             "pour un calcul par période). Ex. : « {count} pistes ». "
             "Vide : « N enregistrements » si « Afficher le nombre d'enregistrements » est coché.",
    )
    # Indicateur par période : mesure de chaque période, puis moyenne ou médiane de ces valeurs
    kpi_period_field_id = fields.Many2one(
        'ir.model.fields', string='Par période',
        domain="[('model_id', '=', model_id), ('ttype', 'in', ['date', 'datetime'])]",
        help="Champ date des périodes. Vide : mesure sur tout le domaine.",
    )
    kpi_period = fields.Selection([
        ('day', 'Jour'),
        ('week', 'Semaine'),
        ('month', 'Mois'),
        ('quarter', 'Trimestre'),
        ('year', 'Année'),
    ], string='Période', default='month')
    kpi_period_calc = fields.Selection([
        ('avg', 'Moyenne'),
        ('median', 'Médiane'),
    ], string='Calcul sur les périodes', default='avg',
        help="Moyenne ou médiane des valeurs de chaque période (périodes sans valeur écartées).")
    range_ids = fields.One2many(
        'is.tableau.de.bord.line.range', 'line_id', copy=True, string='Couleur selon la valeur',
        help="Chaque plage va de sa valeur à la valeur de la plage suivante ; "
             "« À partir de » vide : tout ce qui est sous la première valeur.",
    )

    kanban_ungroup = fields.Boolean(
        'Kanban sans regroupement',
        default=False,
        help="Si coché, la vue Kanban s'affiche à plat (sans colonnes), même si le filtre "
             "enregistré contient un regroupement.",
    )

    graph_chart_type = fields.Selection([
        ('bar', 'Barres'),
        ('line', 'Courbes'),
        ('pie', 'Camembert'),
        # Anneau : camembert de la vue Odoo, avec trou et total au centre (patch, clé is_tdb_graph.doughnut)
        ('doughnut', 'Anneau'),
    ], string='Type de graphique', default='bar')

    graph_aggregator = fields.Selection([
        ('sum', 'Somme'),
        ('avg', 'Moyenne'),
        ('min', 'Minimum'),
        ('max', 'Maximum'),
        ('count', 'Compte'),
    ], string='Agrégateur', default='sum')
    
    # Champs génériques de sélection de la mesure (remplacent la saisie manuelle de graph_measure).
    # Volontairement génériques : pensés pour être réutilisés plus tard par le mode Pivot,
    # même s'ils ne sont branchés que sur le mode Graphique pour l'instant.
    measure_type = fields.Selection([
        ('count', 'Compteur'),
        ('sum', 'Somme'),
        ('ratio', 'Taux'),
    ], string='Type de mesure', default='count')
    measure_field_id = fields.Many2one(
        'ir.model.fields', string='Champ mesure',
        domain="[('model_id', '=', model_id), ('ttype', 'in', ['integer', 'float', 'monetary', 'boolean'])]",
        help="Utilisé quand le type de mesure est 'Somme'.",
    )
    numerator_field_ids = fields.Many2many(
        'ir.model.fields', 'is_tableau_de_bord_line_numerator_rel', 'line_id', 'field_id',
        string='Champs numérateur',
        domain="[('model_id', '=', model_id), ('ttype', 'in', ['integer', 'float', 'monetary', 'boolean'])]",
        help="Somme de ces champs pour le numérateur du taux.",
    )
    denominator_field_ids = fields.Many2many(
        'ir.model.fields', 'is_tableau_de_bord_line_denominator_rel', 'line_id', 'field_id',
        string='Champs dénominateur',
        domain="[('model_id', '=', model_id), ('ttype', 'in', ['integer', 'float', 'monetary', 'boolean'])]",
        help="Somme de ces champs pour le dénominateur du taux.",
    )
    ratio_label = fields.Char(
        'Libellé du taux', help="Tableau croisé : titre de la colonne Taux (vide = « Taux »).")
    badge_field_id = fields.Many2one(
        'ir.model.fields', string='Mesure en pastille',
        domain="[('model_id', '=', model_id), ('ttype', 'in', ['integer', 'float', 'monetary', 'boolean'])]",
        help="Tableau croisé : valeurs de cette mesure dans une pastille de la couleur de la plage "
             "(« Couleur selon la valeur ») ; hors plage : affichage normal.",
    )
    graph_measure = fields.Char('Graph: Mesure', help='Champ utilisé pour la mesure du graphique. Calculé automatiquement depuis le type de mesure ci-dessus.')
    graph_groupbys = fields.Char('Graph: Groupements', help='Liste des groupements pour le graphique (ex: invoice_date:year). Calculé automatiquement à partir des champs "Regroupement 1/2" ci-dessous.')

    # Champs génériques de sélection du regroupement (remplacent la saisie manuelle de graph_groupbys).
    # Volontairement génériques : pensés pour être réutilisés plus tard par les modes Pivot/Liste/Taux,
    # même s'ils ne sont branchés que sur le mode Graphique pour l'instant.
    GROUPBY_PERIOD_SELECTION = [
        ('day', 'Jour'),
        ('week', 'Semaine'),
        ('month', 'Mois'),
        ('quarter', 'Trimestre'),
        ('year', 'Année'),
    ]

    groupby_field_1_id = fields.Many2one('ir.model.fields', string='Regroupement 1', domain="[('model_id', '=', model_id)]")
    groupby_field_1_type = fields.Selection(related='groupby_field_1_id.ttype', string='Type du champ 1', store=False)
    groupby_period_1 = fields.Selection(GROUPBY_PERIOD_SELECTION, string='Granularité 1', default='month')
    groupby_field_2_id = fields.Many2one('ir.model.fields', string='Regroupement 2', domain="[('model_id', '=', model_id)]")
    groupby_field_2_type = fields.Selection(related='groupby_field_2_id.ttype', string='Type du champ 2', store=False)
    groupby_period_2 = fields.Selection(GROUPBY_PERIOD_SELECTION, string='Granularité 2', default='month')

    graph_show_legend = fields.Boolean('Afficher la légende', default=True, help='Afficher ou masquer la légende du graphique')
    graph_show_totals = fields.Boolean(
        'Afficher les totaux', default=False,
        help='Graphique en barres : total de chaque barre au-dessus (barres empilées : total de la pile)')
    show_data_title = fields.Boolean('Afficher le titre des données', default=True, help='Afficher ou masquer le titre du graphique/pivot (ex: "Somme de Total HT" ou "Mesure: Montant")')
    show_record_count = fields.Boolean('Afficher le nombre d\'enregistrements', default=True, help='Afficher ou masquer le compteur d\'enregistrements en bas de liste')

    pivot_row_groupby = fields.Char('Pivot: Groupe lignes')
    pivot_col_groupby = fields.Char('Pivot: Groupe colonnes')
    pivot_measure     = fields.Char('Pivot: Mesure (champ numérique)')
    # Colonnes du tableau croisé dans l'ordre : pivot_measure (technique) est recalculé à partir d'elles
    pivot_measure_ids = fields.One2many(
        'is.tableau.de.bord.line.measure', 'line_id', copy=True, string='Colonnes du tableau croisé')
    pivot_sort_by = fields.Selection([
        ('row', 'Tri des lignes'),
        ('total', 'Tri des totaux'),
    ], string='Tri par', default='row', help='Critère de tri (graphique: label=row, value=total)')
    pivot_sort_order = fields.Selection([
        ('asc', 'Tri croissant'),
        ('desc', 'Tri décroissant'),
    ], string='Ordre du tri', default='asc', help='Ordre de tri (pivot et graphique)')
    pivot_show_row_totals = fields.Boolean('Afficher les totaux des lignes', default=True, help='Ajouter une colonne de total pour chaque ligne')
    pivot_show_col_totals = fields.Boolean('Afficher les totaux des colonnes', default=True, help='Ajouter une ligne de total pour chaque colonne')
    limit = fields.Integer('Limite', default=0, help='Nombre maximum de lignes à afficher (0 = toutes les lignes)')
    list_groupby = fields.Char('Regroupement liste', help='Champs de regroupement pour le mode liste (ex: secteur_id,partner_id). Si défini, affiche une ligne par regroupement avec les totaux des champs numériques.')
    filter_domain     = fields.Char(compute='_compute_filter_domain', store=False)
    field_ids         = fields.One2many(
        'is.tableau.de.bord.line.field', 'line_id', string='Champs', copy=True,
        help="En mode Liste : choix et ordre des colonnes affichées, avec tri optionnel. "
             "En mode Kanban : tri uniquement (la colonne 'Visible' n'a pas d'effet), "
             "selon l'ordre de tri explicite ou, à défaut, l'ordre des lignes.",
    )
    model_ids         = fields.Many2many('ir.model', compute='_compute_model_ids', store=False)


    @api.depends('tableau_id')
    @api.depends_context('uid')
    def _compute_model_ids(self):
        """Modèles proposés : ceux des menus visibles par l'utilisateur et ceux de ses favoris"""
        menus = self.env['ir.ui.menu'].browse(self.env['ir.ui.menu']._visible_menu_ids())
        model_names = {
            menu.action.res_model for menu in menus
            if menu.action and menu.action._name == 'ir.actions.act_window' and menu.action.res_model
        }
        filters = self.env['ir.filters'].search([('user_id', '=', self.env.uid)])
        model_names |= set(filters.mapped('model_id'))
        model_ids = self.env['ir.model'].search([('model', 'in', list(model_names)), ('transient', '=', False)]).ids
        for record in self:
            record.model_ids = [(6, 0, model_ids)]

    @api.depends('model_id', 'user_id')
    def _compute_filter_domain(self):
        """Calcule le domaine pour filter_id en fonction de model_id et user_id"""
        for record in self:
            domain = [('user_id', '!=', False)]  # Uniquement les filtres des utilisateurs
            if record.model_id:
                domain.append(('model_id', '=', record.model_id.model))
            if record.user_id:
                # Filtrer par utilisateur spécifique
                domain.append(('user_id', '=', record.user_id.id))
            record.filter_domain = str(domain)


    @api.onchange('model_id')
    def _onchange_model_id(self):
        """Nouveau modèle : nom par défaut, favori retiré s'il n'est pas de ce modèle,
        domaine vidé et champs vidés s'ils n'appartiennent plus au modèle"""

        if self.filter_id and self.filter_id.model_id != self.model_id.model:
            self.filter_id = False
        if not self.filter_id:
            if self.model_id:
                self.name = self.model_id.name
            self.domain = '[]'
            if self.display_mode == 'list':
                self._load_list_fields()

        # Réinitialiser les regroupements et la mesure si leur champ n'appartient plus au modèle sélectionné
        if self.groupby_field_1_id and self.groupby_field_1_id.model_id != self.model_id:
            self.groupby_field_1_id = False
        if self.groupby_field_2_id and self.groupby_field_2_id.model_id != self.model_id:
            self.groupby_field_2_id = False
        if self.measure_field_id and self.measure_field_id.model_id != self.model_id:
            self.measure_field_id = False
        if any(f.model_id != self.model_id for f in self.numerator_field_ids):
            self.numerator_field_ids = [(5, 0, 0)]
        if any(f.model_id != self.model_id for f in self.denominator_field_ids):
            self.denominator_field_ids = [(5, 0, 0)]

    @api.onchange('user_id')
    def _onchange_user_id(self):
        """Retirer le favori s'il n'est pas de l'utilisateur choisi"""
        if self.filter_id and self.user_id and self.filter_id.user_id and self.filter_id.user_id != self.user_id:
            self.filter_id = False

    @api.onchange('filter_id')
    def _onchange_filter_id(self):
        """Choix d'un favori : copie de son nom, modèle, domaine et réglages dans la ligne (sans lien ensuite)"""
        if not self.filter_id:
            return
        self.name = self.filter_id.name
        if not self.model_id or self.model_id.model != self.filter_id.model_id:
            self.model_id = self.env['ir.model'].search([('model', '=', self.filter_id.model_id)], limit=1)
        if not self.user_id and self.filter_id.user_id:
            self.user_id = self.filter_id.user_id
        for key, value in self._extract_filter_context_values(self.filter_id).items():
            self[key] = value
        # Recharger les champs de la liste depuis le favori
        if self.display_mode == 'list':
            self._load_list_fields()

    def _build_groupby_token(self, field, period):
        """Construit un token de regroupement (ex: 'create_date:month') à partir
        d'un ir.model.fields et d'une granularité. La granularité n'est utilisée
        que si le champ est une date/datetime, ignorée sinon."""
        if not field:
            return False
        if field.ttype in ('date', 'datetime') and period:
            return f"{field.name}:{period}"
        return field.name

    @api.onchange('groupby_field_1_id', 'groupby_period_1', 'groupby_field_2_id', 'groupby_period_2')
    def _onchange_groupby_fields(self):
        """Recalcule graph_groupbys (mode Graphique uniquement pour l'instant) à
        partir des sélecteurs conviviaux Regroupement 1 / Regroupement 2."""
        if self.display_mode != 'graph':
            return
        tokens = [
            self._build_groupby_token(self.groupby_field_1_id, self.groupby_period_1),
            self._build_groupby_token(self.groupby_field_2_id, self.groupby_period_2),
        ]
        self.graph_groupbys = ','.join(t for t in tokens if t)

    @api.onchange('measure_type')
    def _onchange_measure_type(self):
        """Vide les sélecteurs non pertinents pour le type de mesure choisi."""
        if self.measure_type != 'sum':
            self.measure_field_id = False
        if self.measure_type != 'ratio':
            self.numerator_field_ids = [(5, 0, 0)]
            self.denominator_field_ids = [(5, 0, 0)]
        self._onchange_measure_field()

    @api.onchange('measure_field_id')
    def _onchange_measure_field(self):
        """Recalcule graph_measure (mode Graphique uniquement pour l'instant) à
        partir du type de mesure et du sélecteur convivial Champ mesure.
        Le type 'Taux' n'est pas encore calculable via graph_measure (champ
        unique) : la mesure technique reste vide en attendant le calcul dédié."""
        if self.display_mode != 'graph':
            return
        if self.measure_type == 'sum':
            self.graph_measure = self.measure_field_id.name if self.measure_field_id else False
        else:
            self.graph_measure = False

    @api.onchange('display_mode')
    def _onchange_display_mode(self):
        """Charger les champs de la liste lorsque display_mode = 'list'"""

        self.graph_chart_type=False
        if self.display_mode == 'graph':
            self.graph_chart_type='bar'



        if self.display_mode == 'list' and self.model_id:
            self._load_list_fields()

    @api.onchange('list_groupby')
    def _onchange_list_groupby(self):
        """Recharger les champs de la liste lorsque list_groupby change"""
        if self.display_mode == 'list' and self.model_id:
            self._load_list_fields()

    def _load_list_fields(self):
        """Charge les champs de la vue liste par défaut ou depuis le filtre
        
        Si list_groupby est défini, filtre pour ne garder que :
        - Les champs de regroupement
        - Les champs numériques (integer, float, monetary) stockés pour les totaux
        """
        # Supprimer les champs existants
        self.field_ids = [(5, 0, 0)]
        
        # Sans modèle, laisser la liste vide
        if not self.model_id:
            return

        # Récupérer le modèle
        model = self.env[self.model_id.model]
        field_names = []

        # Priorité 1 : Utiliser les colonnes visibles mémorisées dans le favori
        if self.filter_id and self.filter_id.is_visible_columns:
            field_names = [fname.strip() for fname in self.filter_id.is_visible_columns.split(',') if fname.strip()]

        # Priorité 2 : Utiliser la vue liste (celle du favori ou celle par défaut du modèle)
        if not field_names:
            view_id = False
            if self.filter_id and self.filter_id.is_view_id:
                view_id = self.filter_id.is_view_id.id
            
            try:
                view_data = model.fields_view_get(view_id=view_id, view_type='list')
                import lxml.etree as etree
                arch = etree.fromstring(view_data['arch'])
                field_elements = arch.xpath('//field[@name]')
                field_names = [f.get('name') for f in field_elements if f.get('name')]
            except Exception as e:
                # Fallback : champs de base du modèle
                for fname, field in model._fields.items():
                    if fname not in ['id', 'create_uid', 'create_date', 'write_uid', 'write_date']:
                        field_names.append(fname)
                    if len(field_names) >= 10:
                        break
        
        # Filtrer les champs valides (qui existent réellement dans le modèle)
        valid_field_names = [fname for fname in field_names if fname and fname in model._fields]
        
        # Si regroupement défini, filtrer pour ne garder que les champs pertinents
        if self.list_groupby:
            groupby_fields = [f.strip().split(':')[0] for f in self.list_groupby.split(',') if f.strip()]
            filtered_fields = []
            
            # Parcourir les champs dans l'ordre original de la vue
            for fname in valid_field_names:
                field = model._fields.get(fname)
                if not field:
                    continue
                # Garder si c'est un champ de regroupement
                if fname in groupby_fields:
                    filtered_fields.append(fname)
                # Garder si c'est un champ numérique stocké
                elif field.type in ('integer', 'float', 'monetary') and getattr(field, 'store', True):
                    filtered_fields.append(fname)
            
            # Ajouter les champs de regroupement qui ne seraient pas dans la vue
            for fname in groupby_fields:
                if fname not in filtered_fields and fname in model._fields:
                    filtered_fields.insert(0, fname)
            
            valid_field_names = filtered_fields
        
        # Correspondance nom technique -> ir.model.fields, pour renseigner field_id
        model_fields = self.env['ir.model.fields'].search([
            ('model_id', '=', self.model_id.id),
            ('name', 'in', valid_field_names),
        ])
        field_id_by_name = {f.name: f.id for f in model_fields}

        # Créer les lignes de champs avec leur nom technique
        # Le libellé sera calculé automatiquement par _compute_field_label
        sequence = 10
        for fname in valid_field_names:
            self.field_ids = [(0, 0, {
                'field_name': fname,  # Nom technique (le label sera calculé automatiquement)
                'field_id': field_id_by_name.get(fname, False),
                'visible': True,
                'sequence': sequence,
            })]
            sequence += 10


    @api.model
    def _get_filter_domain_text(self, filter_obj, context=None):
        """Domaine d'un favori en texte, expressions gardées : domaine du favori, ET domaine de
        l'action du favori (non repris par Odoo dans le domaine du favori), ET archivés inclus
        si le contexte du favori a active_test à False"""
        domains = []
        if filter_obj.action_id:
            action = self.env['ir.actions.act_window'].sudo().browse(filter_obj.action_id.id)
            if action.exists() and action.domain:
                domains.append(action.domain)
        domains.append(filter_obj.domain or '[]')
        # Champ active lu dans ir.model.fields : pendant la migration, le modèle du favori
        # (ex. crm.lead) n'est pas encore chargé dans le registre
        if context and context.get('active_test') is False \
                and self.env['ir.model.fields']._get(filter_obj.model_id, 'active'):
            domains.append("[('active', 'in', [True, False])]")
        domain = combine_domains_text(*domains)
        if domain is None:
            _logger.warning("Domaine du favori %s illisible, repris tel quel : %s", filter_obj.id, filter_obj.domain)
            domain = filter_obj.domain or '[]'
        return domain

    def _extract_filter_context_values(self, filter_obj):
        """Extrait du favori le domaine et les valeurs pivot/graph de son contexte"""
        if not filter_obj:
            return {}

        context = {}
        if filter_obj.context:
            try:
                # Remplacer les valeurs JavaScript par des valeurs Python
                context_str = filter_obj.context.replace('false', 'False').replace('true', 'True').replace('null', 'None')
                context = ast.literal_eval(context_str)
            except Exception:
                context = {}
            if not isinstance(context, dict):
                context = {}

        result = {'domain': self._get_filter_domain_text(filter_obj, context)}
        if not context:
            return result

        try:
            # Récupérer le display_mode depuis le filtre
            # (uniquement si compatible avec les modes gérés par le tableau de bord)
            allowed_display_modes = dict(self._fields['display_mode'].selection)
            if filter_obj.is_view_type in allowed_display_modes:
                result['display_mode'] = filter_obj.is_view_type
            
            # Pour les pivots
            if 'pivot_measures' in context:
                measures = context['pivot_measures']
                if isinstance(measures, list) and measures:
                    result['pivot_measure'] = measures[0]
                else:
                    result['pivot_measure'] = str(measures)
            
            if 'pivot_row_groupby' in context:
                row_groupby = context['pivot_row_groupby']
                if isinstance(row_groupby, list):
                    result['pivot_row_groupby'] = ','.join(row_groupby)
                else:
                    result['pivot_row_groupby'] = str(row_groupby)
            
            if 'pivot_column_groupby' in context:
                col_groupby = context['pivot_column_groupby']
                if isinstance(col_groupby, list):
                    result['pivot_col_groupby'] = ','.join(col_groupby)
                else:
                    result['pivot_col_groupby'] = str(col_groupby)
            
            # Pour les graphiques, extraire aussi depuis les paramètres pivot
            if 'graph_mode' in context:
                graph_mode = context['graph_mode']
                if graph_mode in ['bar', 'line', 'pie']:
                    result['graph_chart_type'] = graph_mode
            
            # Récupérer graph_measure (priorité) sinon pivot_measures
            if 'graph_measure' in context:
                result['graph_measure'] = context['graph_measure']
            elif 'pivot_measures' in context and 'graph_measure' not in result:
                measures = context['pivot_measures']
                if isinstance(measures, list) and measures:
                    result['graph_measure'] = measures[0]
                else:
                    result['graph_measure'] = str(measures)
            
            # Récupérer graph_groupbys (priorité) sinon pivot_row_groupby
            if 'graph_groupbys' in context:
                groupbys = context['graph_groupbys']
                if isinstance(groupbys, list):
                    result['graph_groupbys'] = ','.join(groupbys)
                else:
                    result['graph_groupbys'] = str(groupbys)
            elif 'pivot_row_groupby' in context and 'graph_groupbys' not in result:
                row_groupby = context['pivot_row_groupby']
                if isinstance(row_groupby, list):
                    result['graph_groupbys'] = ','.join(row_groupby)
                else:
                    result['graph_groupbys'] = str(row_groupby)
            
            # Récupérer group_by pour le mode liste et le Kanban (colonnes),
            # et pour le graphique et le pivot sans regroupement
            if 'group_by' in context:
                group_by = context['group_by']
                if isinstance(group_by, list):
                    group_by = ','.join(group_by)
                result['list_groupby'] = str(group_by) if group_by else ''
                if group_by:
                    result.setdefault('graph_groupbys', str(group_by))
                    result.setdefault('pivot_row_groupby', str(group_by))

            return result

        except Exception:
            return result

    def _get_grid_size(self):
        """(largeur, hauteur) en cases de la grille"""
        self.ensure_one()
        return GRID_WIDTHS.get(self.width or '6', 30), max(1, int(self.height or 400) // 100)

    @api.model
    def _get_next_grid_position(self, tableau, width, height):
        """Position d'une nouvelle tuile : à la suite sur la dernière ligne s'il y a la place, sinon dessous"""
        rects = [(l.ligne, l.colonne) + l._get_grid_size() for l in tableau.line_ids]
        if not rects:
            return 0, 0
        last = max(r[0] for r in rects)
        colonne = max(c + w for r, c, w, h in rects if r == last)
        free = colonne + width <= GRID_COLUMNS and not any(
            r < last + height and last < r + h and c < colonne + width and colonne < c + w
            for r, c, w, h in rects)
        if free:
            return last, colonne
        return max(r + h for r, c, w, h in rects), 0

    @api.model_create_multi
    def create(self, vals_list):
        """Surcharge create pour compléter avec les valeurs du favori celles qui ne sont pas fournies
        (les valeurs fournies sont gardées : ligne dupliquée ou modifiée après le choix du favori).
        Sans position (ligne, colonne) : tuile placée à la suite des autres"""
        for vals in vals_list:
            if vals.get('filter_id'):
                filter_obj = self.env['ir.filters'].browse(vals['filter_id'])
                if not vals.get('model_id'):
                    vals['model_id'] = self.env['ir.model']._get_id(filter_obj.model_id)
                extracted = self._extract_filter_context_values(filter_obj)
                for key, value in extracted.items():
                    if value and key not in vals:
                        vals[key] = value

        if not any(vals.get('tableau_id') and 'ligne' not in vals and 'colonne' not in vals for vals in vals_list):
            records = super().create(vals_list)
        else:
            # Placement une tuile après l'autre (chaque tuile tient compte des précédentes)
            records = self.browse()
            for vals in vals_list:
                if vals.get('tableau_id') and 'ligne' not in vals and 'colonne' not in vals:
                    tableau = self.env['is.tableau.de.bord'].browse(vals['tableau_id'])
                    width = GRID_WIDTHS.get(str(vals.get('width') or '6'), 30)
                    height = max(1, int(vals.get('height') or 400) // 100)
                    vals['ligne'], vals['colonne'] = self._get_next_grid_position(tableau, width, height)
                records |= super().create([vals])
        for record, vals in zip(records, vals_list):
            record._sync_pivot_measures(vals)
        return records

    def _sync_pivot_measures(self, vals):
        """Colonnes du tableau croisé et champ technique pivot_measure gardés cohérents :
        colonnes modifiées (fiche) -> pivot_measure recalculé ; pivot_measure seul (favori, import JSON)
        -> colonnes recréées"""
        if self.env.context.get('tdb_measure_sync'):
            return
        for record in self:
            if 'pivot_measure_ids' in vals:
                record._set_pivot_measure_from_ids()
            elif vals.get('pivot_measure'):
                record._set_ids_from_pivot_measure()

    def _set_pivot_measure_from_ids(self):
        self.ensure_one()
        names = [m._get_measure_name() for m in self.pivot_measure_ids.sorted(lambda m: (m.sequence, m.id))]
        value = ','.join(n for n in names if n) or False
        if value != (self.pivot_measure or False):
            self.with_context(tdb_measure_sync=True).write({'pivot_measure': value})

    def _set_ids_from_pivot_measure(self):
        """Colonnes recréées depuis pivot_measure ; champs lus dans ir.model.fields (aussi pendant une
        migration, où les modèles des modules suivants ne sont pas encore dans le registre). Nom inconnu :
        pas de colonne, pivot_measure gardé tel quel"""
        self.ensure_one()
        IrFields = self.env['ir.model.fields']
        commands = [(5, 0, 0)]
        for i, name in enumerate(n.strip() for n in (self.pivot_measure or '').split(',')):
            vals = {'sequence': (i + 1) * 10}
            if name == '__count':
                vals['kind'] = 'count'
            elif name == '__tdb_ratio':
                vals['kind'] = 'ratio'
            else:
                field = IrFields._get(self.model_id.model, name) if name and self.model_id else IrFields
                if not field:
                    continue
                vals.update(kind='field', field_id=field.id)
            commands.append((0, 0, vals))
        self.with_context(tdb_measure_sync=True).write({'pivot_measure_ids': commands})

    @api.onchange('pivot_measure_ids')
    def _onchange_pivot_measure_ids(self):
        """Fiche : champ technique pivot_measure mis à jour au fil de la saisie des colonnes"""
        names = [m._get_measure_name() for m in self.pivot_measure_ids.sorted('sequence')]
        self.pivot_measure = ','.join(n for n in names if n) or False

    @api.model
    def save_grid_positions(self, positions):
        """Positions changées par « Disposer » : liste de [id, ligne, colonne]"""
        for line_id, ligne, colonne in positions:
            line = self.browse(line_id).exists()
            if line and (line.ligne, line.colonne) != (ligne, colonne):
                line.write({'ligne': ligne, 'colonne': colonne})
        return True

    def write(self, vals):
        """Surcharge write pour extraire automatiquement les valeurs du filtre"""
        # Si on change le filter_id, extraire les nouvelles valeurs
        if 'filter_id' in vals and vals['filter_id']:
            for record in self:
                filter_obj = self.env['ir.filters'].browse(vals['filter_id'])
                extracted = self._extract_filter_context_values(filter_obj)
                # Ne surcharger que les valeurs non définies dans vals
                for key, value in extracted.items():
                    if key not in vals or not vals[key]:
                        vals[key] = value

        result = super().write(vals)
        if 'pivot_measure_ids' in vals or 'pivot_measure' in vals:
            self._sync_pivot_measures(vals)
        return result


    def action_refresh_from_filter(self):
        """Action pour forcer le rechargement des paramètres depuis le filtre"""
        for record in self:
            if not record.filter_id:
                continue
            
            extracted = record._extract_filter_context_values(record.filter_id)
            if extracted:
                record.write(extracted)
        
        return {
            'type': 'ir.actions.client',
            'tag': 'display_notification',
            'params': {
                'title': 'Paramètres rechargés',
                'message': 'Le domaine et les paramètres ont été rechargés depuis le favori.',
                'type': 'success',
                'sticky': False,
            }
        }


    def _get_domain(self):
        """Domaine de la ligne sous forme de liste, expressions évaluées ([] si vide ou illisible)"""
        self.ensure_one()
        try:
            domain = safe_eval(self.domain or '[]', get_domain_eval_context(self.env))
        except Exception:
            _logger.warning("Domaine illisible sur la ligne %s du tableau de bord : %s", self.id, self.domain)
            return []
        return list(domain) if isinstance(domain, (list, tuple)) else []

    def _get_fullscreen_context(self):
        """Contexte de la vue plein écran : réglages de la ligne"""
        self.ensure_one()
        context = {}
        if self.list_groupby and (self.display_mode in ('list', 'kanban')) and not self.kanban_ungroup:
            context['group_by'] = [g.strip() for g in self.list_groupby.split(',') if g.strip()]
        if self.graph_measure:
            context['graph_measure'] = self.graph_measure
        if self.graph_groupbys:
            context['graph_groupbys'] = [g.strip() for g in self.graph_groupbys.split(',')]
        if self.graph_chart_type:
            context['graph_mode'] = 'pie' if self.graph_chart_type == 'doughnut' else self.graph_chart_type
        if self.graph_aggregator:
            context['graph_aggregator'] = self.graph_aggregator
        if self.display_mode == 'graph':
            context.update(self._get_graph_view_context())
        if self.display_mode == 'pivot':
            context.update(self._get_pivot_view_context())
        else:
            if self.pivot_measure:
                context['pivot_measures'] = [g.strip() for g in self.pivot_measure.split(',')]
            if self.pivot_row_groupby:
                context['pivot_row_groupby'] = [g.strip() for g in self.pivot_row_groupby.split(',')]
            if self.pivot_col_groupby:
                context['pivot_column_groupby'] = [g.strip() for g in self.pivot_col_groupby.split(',')]
        return context

    def _get_graph_view_context(self):
        """Contexte de la vue graphique d'Odoo (tuile et plein écran) : mesure, regroupements, type,
        tri sur le total, empilé, et réglages lus par le patch de la vue (is_tdb_graph : tri sur le
        libellé, Top N, légende, Taux). Taux : mesure fictive calculée par le patch."""
        self.ensure_one()
        ratio = self.measure_type == 'ratio'
        mode = self.graph_chart_type or 'bar'
        # Anneau : vue Odoo en camembert, trou et total au centre par le patch
        doughnut = mode == 'doughnut'
        if doughnut:
            mode = 'pie'
        if ratio:
            measure = '__tdb_ratio'
        else:
            measure = (self.graph_measure or '').strip() or '__count'
        order = None
        if self.pivot_sort_by == 'total':
            order = 'DESC' if self.pivot_sort_order == 'desc' else 'ASC'
        # Mesure monétaire : devise de la société, pour les montants dessinés par les patchs
        # (total au centre de l'anneau, légende de l'anneau, totaux au-dessus des barres)
        currency = False
        model = self.env.get(self.model_id.model) if self.model_id else None
        measure_field = model._fields.get(measure) if model is not None else None
        if measure_field is not None and measure_field.type == 'monetary':
            company_currency = self.env.company.currency_id
            currency = {'symbol': company_currency.symbol, 'position': company_currency.position}
        return {
            'graph_measure': measure,
            'graph_groupbys': [g.strip() for g in (self.graph_groupbys or '').split(',') if g.strip()],
            'graph_mode': mode,
            'graph_order': order,
            # Barres empilées avec 2 regroupements, sauf Taux (des pourcentages ne s'additionnent pas)
            'graph_stacked': mode == 'bar' and not ratio,
            'is_tdb_graph': {
                'sort_by': self.pivot_sort_by or 'row',
                'sort_order': self.pivot_sort_order or 'asc',
                'limit': self.limit or 0,
                'hide_legend': not self.graph_show_legend,
                'show_totals': self.graph_show_totals,
                'doughnut': doughnut,
                # Anneau : texte sous le total (champ du mode Indicateur, texte simple)
                'center_text': (self.kpi_text or '') if doughnut else '',
                'currency': currency,
                'ratio': {
                    'numerator': self.numerator_field_ids.mapped('name'),
                    'denominator': self.denominator_field_ids.mapped('name'),
                } if ratio else False,
            },
        }

    def _get_pivot_view_context(self):
        """Contexte de la vue tableau croisé d'Odoo (tuile et plein écran) : mesures, regroupements,
        et réglages lus par le patch de la vue (is_tdb_pivot : tri, Top N, totaux, ligne des mesures, Taux).
        Listes vides gardées : la vue n'utilise alors pas les regroupements de sa vue par défaut.
        Taux (numérateur et dénominateur renseignés) : mesure fictive __tdb_ratio calculée par le patch,
        à sa place dans pivot_measure si elle y est, sinon en dernière colonne."""
        self.ensure_one()

        def split(value):
            return [v.strip() for v in (value or '').split(',') if v.strip()]

        ratio = bool(self.numerator_field_ids and self.denominator_field_ids)
        measures = [m for m in split(self.pivot_measure) if ratio or m != '__tdb_ratio']
        if not measures and not ratio:
            measures = ['__count']
        if ratio and '__tdb_ratio' not in measures:
            measures.append('__tdb_ratio')
        return {
            'pivot_measures': measures,
            'pivot_row_groupby': split(self.pivot_row_groupby),
            'pivot_column_groupby': split(self.pivot_col_groupby),
            'is_tdb_pivot': {
                'sort_by': self.pivot_sort_by or 'row',
                'sort_order': self.pivot_sort_order or 'asc',
                'limit': self.limit or 0,
                'hide_row_totals': not self.pivot_show_row_totals,
                'hide_col_totals': not self.pivot_show_col_totals,
                'hide_measures': not self.show_data_title,
                'ratio': {
                    'numerator': self.numerator_field_ids.mapped('name'),
                    'denominator': self.denominator_field_ids.mapped('name'),
                    'label': self.ratio_label or 'Taux',
                } if ratio else False,
                # Pastille de couleur sur une mesure (plages « Couleur selon la valeur »)
                'badge': {
                    'measure': self.badge_field_id.name,
                    'ranges': self._get_ranges_data(),
                } if self.badge_field_id and self.range_ids else False,
            },
        }

    def _get_ranges_data(self):
        """Plages de couleur triées par valeur de début (vide en premier) : la dernière atteinte s'applique"""
        self.ensure_one()
        return [
            {'from': r._get_value_from(), 'color': r.color}
            for r in self.range_ids.sorted(lambda r: (r._get_value_from() is not None, r._get_value_from() or 0))
        ]

    def _get_kpi_data(self, domain):
        """Valeurs de l'indicateur sur le domaine (un seul _read_group) :
        mesure (Compteur, Somme avec l'agrégateur de la ligne, Taux), nombre d'enregistrements,
        sommes du Taux, texte et plages de couleur. Mise en forme côté client.
        Par période : _read_group regroupé par période, mesure de chaque période, puis moyenne
        ou médiane de ces valeurs (périodes sans valeur ou sans date écartées)."""
        self.ensure_one()
        model = self.env[self.model_id.model]
        measure_type = self.measure_type or 'count'
        aggregates = ['__count']
        field = False
        names = []
        if measure_type == 'sum':
            field = self.measure_field_id.name or self.graph_measure
            if field not in model._fields:
                field = False
        if measure_type == 'ratio':
            names = list(dict.fromkeys(self.numerator_field_ids.mapped('name') + self.denominator_field_ids.mapped('name')))
            aggregates += ['%s:sum' % name for name in names]
        elif field:
            aggregator = self.graph_aggregator if self.graph_aggregator in ('sum', 'avg', 'min', 'max') else 'sum'
            aggregates.append('%s:%s' % (field, aggregator))
        period_field = self.kpi_period_field_id.name
        if period_field not in model._fields:
            period_field = False
        groupby = ['%s:%s' % (period_field, self.kpi_period or 'month')] if period_field else []

        def measure(values):
            """(nombre, valeur, numérateur, dénominateur) d'une ligne du _read_group (sans le regroupement)"""
            count = values[0]
            if measure_type == 'ratio':
                sums = dict(zip(names, (value or 0 for value in values[1:])))
                numerator = sum(sums[n] for n in self.numerator_field_ids.mapped('name'))
                denominator = sum(sums[n] for n in self.denominator_field_ids.mapped('name'))
                return count, (100.0 * numerator / denominator if denominator else None), numerator, denominator
            if field:
                value = values[1]
                if value is None and aggregator == 'sum':
                    value = 0
                return count, value, None, None
            return count, count, None, None

        rows = model._read_group(domain, groupby, aggregates)
        results = [measure(row[len(groupby):]) for row in rows]
        count = sum(r[0] for r in results)
        data = {
            'type': 'kpi',
            'line_id': self.id,
            'count': count,
            'numerator': None,
            'denominator': None,
            'periods': None,
            'text': self.kpi_text or '',
            'show_count': self.show_record_count,
            'ranges': self._get_ranges_data(),
        }
        if period_field:
            values = [r[1] for row, r in zip(rows, results) if row[0] and r[1] is not None]
            if not values:
                value = None
            elif self.kpi_period_calc == 'median':
                value = statistics.median(values)
            else:
                value = sum(values) / len(values)
            data['periods'] = len(values)
        else:
            value = results[0][1] if results else None
        if measure_type == 'ratio':
            data.update(kind='ratio', value=round(value, 1) if value is not None else None,
                        numerator=sum(r[2] for r in results), denominator=sum(r[3] for r in results))
        elif field:
            ftype = model._fields[field].type
            kind = 'monetary' if ftype == 'monetary' else (
                'integer' if ftype == 'integer' and aggregator != 'avg' and not period_field else 'float')
            data.update(kind=kind, value=value)
            if kind == 'monetary':
                currency = self.env.company.currency_id
                data['currency'] = {'symbol': currency.symbol, 'position': currency.position}
        else:
            data.update(kind='float' if period_field else 'integer', value=value)
        return data

    def _get_fullscreen_views(self):
        """Vues et mode de la vue plein écran selon le mode d'affichage de la ligne"""
        self.ensure_one()
        if self.display_mode in ('list', 'kpi'):
            return [[False, 'list'], [False, 'form']], 'list,form'
        if self.display_mode == 'graph':
            return [[False, 'graph'], [False, 'list'], [False, 'form']], 'graph,list,form'
        if self.display_mode == 'pivot':
            return [[False, 'pivot'], [False, 'list'], [False, 'form']], 'pivot,list,form'
        if self.display_mode == 'kanban':
            return [[False, 'kanban'], [False, 'list'], [False, 'form']], 'kanban,list,form'
        return [[False, 'list'], [False, 'graph'], [False, 'pivot'], [False, 'form']], 'list,graph,pivot,form'

    def action_open_filter(self):
        """Ouvrir les données de la ligne en plein écran (modèle, domaine et réglages de la ligne)"""
        self.ensure_one()
        views, view_mode = self._get_fullscreen_views()
        return {
            'type': 'ir.actions.act_window',
            'name': self.name,
            'res_model': self.model_id.model,
            'views': views,
            'view_mode': view_mode,
            'domain': self._get_domain(),
            'context': self._get_fullscreen_context(),
            'target': 'current',
        }

    def action_duplicate_line(self):
        """Dupliquer la ligne du tableau de bord"""
        self.ensure_one()
        # Copier la ligne, placée à la suite des autres tuiles
        ligne, colonne = self._get_next_grid_position(self.tableau_id, *self._get_grid_size())
        new_line = self.copy({'ligne': ligne, 'colonne': colonne})
        # Modifier le nom pour indiquer que c'est une copie
        new_line.name = f"{self.name} (copie)"

    def action_load_all_model_fields(self):
        """Charger tous les champs du modèle (pas seulement ceux de la vue)"""
        self.ensure_one()
        
        if not self.model_id:
            return {
                'type': 'ir.actions.client',
                'tag': 'display_notification',
                'params': {
                    'title': 'Aucun modèle',
                    'message': 'Veuillez d\'abord sélectionner un modèle.',
                    'type': 'warning',
                    'sticky': False,
                }
            }
        
        # Supprimer les champs existants
        self.field_ids = [(5, 0, 0)]
        
        # Récupérer le modèle
        model = self.env[self.model_id.model]
        
        # Liste des champs à exclure (champs techniques)
        excluded_fields = [
            'id', 'create_uid', 'create_date', 'write_uid', 'write_date',
            'display_name', '__last_update', 'access_url', 'access_token',
            'access_warning', 'activity_ids', 'activity_state', 'activity_user_id',
            'activity_type_id', 'activity_date_deadline', 'activity_summary',
            'message_follower_ids', 'message_ids', 'message_partner_ids',
            'message_channel_ids', 'message_attachment_count', 'message_has_error',
            'message_has_error_counter', 'message_needaction', 'message_needaction_counter',
            'message_is_follower', 'website_message_ids', 'message_main_attachment_id',
        ]
        
        # Récupérer tous les champs du modèle
        field_names = []
        for fname, field in model._fields.items():
            # Exclure les champs techniques et les champs calculés sans store
            if fname not in excluded_fields:
                # Exclure les one2many et many2many pour simplifier l'affichage
                if field.type not in ['one2many', 'many2many']:
                    field_names.append(fname)
        
        # Trier par ordre alphabétique
        field_names.sort()
        
        # Correspondance nom technique -> ir.model.fields, pour renseigner field_id
        model_fields = self.env['ir.model.fields'].search([
            ('model_id', '=', self.model_id.id),
            ('name', 'in', field_names),
        ])
        field_id_by_name = {f.name: f.id for f in model_fields}

        # Créer les lignes de champs
        sequence = 10
        for fname in field_names:
            self.field_ids = [(0, 0, {
                'field_name': fname,
                'field_id': field_id_by_name.get(fname, False),
                'visible': True,
                'sequence': sequence,
            })]
            sequence += 10
       

class IsTableauDeBordLineField(models.Model):
    _name = 'is.tableau.de.bord.line.field'
    _description = 'Champ de la ligne du tableau de bord'
    _order = 'sequence, id'

    line_id = fields.Many2one('is.tableau.de.bord.line', string='Ligne', required=True, ondelete='cascade')
    sequence = fields.Integer('Séquence', default=10)
    field_id = fields.Many2one('ir.model.fields', string='Champ', help='Sélection du champ (renseigne automatiquement le nom technique ci-dessous)')
    field_name = fields.Char('Nom du champ', required=True, help='Nom technique du champ')
    field_label = fields.Char('Libellé du champ', compute='_compute_field_label', store=True, readonly=False, help='Libellé affiché du champ')
    visible = fields.Boolean('Visible', default=True, help='Afficher ce champ dans le tableau de bord')
    sort_order = fields.Integer('Ordre de tri', default=0, help='Ordre de tri (0 = pas de tri, 1 = premier critère, 2 = deuxième critère, etc.)')
    sort_direction = fields.Selection([
        ('asc', 'Croissant'),
        ('desc', 'Décroissant'),
    ], string='Sens du tri', default='asc', help='Sens du tri pour ce champ')

    @api.onchange('field_id')
    def _onchange_field_id(self):
        if self.field_id:
            self.field_name = self.field_id.name

    @api.depends('field_name', 'line_id.model_id')
    def _compute_field_label(self):
        """Calcule le libellé du champ à partir de son nom technique"""
        for record in self:
            if not record.field_name or not record.line_id or not record.line_id.model_id:
                record.field_label = record.field_name or ''
                continue
            
            try:
                # Récupérer le modèle
                model = self.env[record.line_id.model_id.model]
                # Utiliser fields_get() pour obtenir le libellé traduit
                fields_info = model.fields_get([record.field_name])
                if record.field_name in fields_info:
                    record.field_label = fields_info[record.field_name].get('string', record.field_name)
                else:
                    record.field_label = record.field_name
            except Exception:
                record.field_label = record.field_name


class IsTableauDeBordLineRange(models.Model):
    _name = 'is.tableau.de.bord.line.range'
    _description = 'Plage de couleur d\'un indicateur du tableau de bord'
    _order = 'line_id, id'

    line_id = fields.Many2one('is.tableau.de.bord.line', string='Ligne', required=True, ondelete='cascade')
    # Texte et non décimal : « vide » (tout ce qui est sous la première valeur) distinct de 0
    value_from = fields.Char('À partir de', help="Vide : tout ce qui est sous la première valeur")
    color = fields.Char('Couleur', required=True, default='#E85D6F')

    def _get_value_from(self):
        """Valeur de début en nombre (None si vide) ; « 1 000,5 » accepté"""
        self.ensure_one()
        text = (self.value_from or '').replace(' ', '').replace('\xa0', '').replace(' ', '').replace(',', '.')
        return float(text) if text else None

    @api.constrains('value_from', 'line_id')
    def _check_value_from(self):
        for record in self:
            try:
                record._get_value_from()
            except ValueError:
                raise ValidationError("Plage de couleur : « %s » n'est pas un nombre" % record.value_from)
            empty = record.line_id.range_ids.filtered(lambda r: not (r.value_from or '').strip())
            if len(empty) > 1:
                raise ValidationError("Plages de couleur : une seule plage sans valeur « À partir de »")


class IsTableauDeBordLineMeasure(models.Model):
    """Colonne (mesure) du tableau croisé : champ du modèle, nombre d'enregistrements ou Taux"""
    _name = 'is.tableau.de.bord.line.measure'
    _description = 'Colonne du tableau croisé du tableau de bord'
    _order = 'line_id, sequence, id'

    line_id = fields.Many2one('is.tableau.de.bord.line', string='Ligne', required=True, ondelete='cascade')
    sequence = fields.Integer('Séquence', default=10)
    kind = fields.Selection([
        ('field', 'Champ'),
        ('count', "Nombre d'enregistrements"),
        ('ratio', 'Taux'),
    ], string='Type', required=True, default='field')
    field_id = fields.Many2one(
        'ir.model.fields', string='Champ', ondelete='cascade',
        domain="[('model_id', '=', parent.model_id), ('ttype', 'in', ['integer', 'float', 'monetary', 'boolean'])]")

    @api.constrains('kind', 'field_id')
    def _check_field(self):
        for record in self:
            if record.kind == 'field' and not record.field_id:
                raise ValidationError("Colonnes du tableau croisé : choisir le champ")

    def _get_measure_name(self):
        """Nom de la mesure pour la vue pivot (None si incomplète)"""
        self.ensure_one()
        if self.kind == 'count':
            return '__count'
        if self.kind == 'ratio':
            return '__tdb_ratio'
        return self.field_id.name or None


class IsTableauDeBordFilterDef(models.Model):
    _name = 'is.tableau.de.bord.filter.def'
    _description = 'Définition des filtres du tableau de bord'
    _order = 'sequence, id'

    tableau_id = fields.Many2one('is.tableau.de.bord', string='Tableau de bord', required=True, ondelete='cascade')
    sequence = fields.Integer('Séquence', default=10)
    name = fields.Char('Nom du filtre', required=True, help='Ex: Année, Moule, Client...')
    filter_type = fields.Selection([
        ('text', 'Texte'),
        ('date', 'Date'),
        ('list', 'Liste'),
    ], string='Type de données', required=True, default='text')
    line_filter_ids = fields.One2many('is.tableau.de.bord.line.filter', 'filter_def_id', string='Champs reliés')

    @staticmethod
    def _list_field_key(field):
        """Ce qui doit être identique sur toutes les lignes d'un filtre Liste (None si champ refusé)"""
        if field.ttype == 'selection':
            selection = field.env[field.model]._fields[field.name]._description_selection(field.env)
            return ('selection', tuple(key for key, _label in selection))
        if field.ttype == 'many2one':
            return ('many2one', field.relation)
        return None

    @api.constrains('filter_type')
    def _check_list_fields(self):
        """Filtre Liste : champ sélection ou many2one, le même (ou la même liste de valeurs) sur toutes les lignes"""
        for filter_def in self.filtered(lambda f: f.filter_type == 'list'):
            line_filters = filter_def.line_filter_ids.filtered(lambda lf: lf.field_id)
            if not line_filters:
                continue
            first = line_filters[0].field_id
            expected = self._list_field_key(first)
            for lf in line_filters:
                key = self._list_field_key(lf.field_id)
                if key is None:
                    raise ValidationError(
                        "Ligne « %s » : le filtre Liste « %s » doit être relié à un champ de type sélection ou many2one "
                        "(champ %s)" % (lf.line_id.name, filter_def.name, lf.field_id.field_description))
                if key != expected:
                    raise ValidationError(
                        "Ligne « %s » : le filtre « %s » doit être relié à %s (%s), comme les autres lignes"
                        % (lf.line_id.name, filter_def.name, first.field_description, first.name))


class IsTableauDeBordLineFilter(models.Model):
    _name = 'is.tableau.de.bord.line.filter'
    _description = 'Association filtre/champ pour une ligne de tableau de bord'
    _order = 'sequence, id'

    line_id = fields.Many2one('is.tableau.de.bord.line', string='Ligne', required=True, ondelete='cascade')
    sequence = fields.Integer('Séquence', default=10)
    filter_def_id = fields.Many2one('is.tableau.de.bord.filter.def', string='Filtre', required=True, 
                                     domain="[('tableau_id', '=', parent.tableau_id)]")
    field_id = fields.Many2one('ir.model.fields', string='Champ du modèle', required=True, ondelete='cascade',
                                domain="[('model_id', '=', parent.model_id)]")
    filter_type = fields.Selection(related='filter_def_id.filter_type')

    @api.constrains('field_id', 'filter_def_id')
    def _check_list_fields(self):
        self.filter_def_id._check_list_fields()


class IsTableauDeBordMemFilter(models.Model):
    _name = 'is.tableau.de.bord.mem.filter'
    _description = 'Mémorisation des filtres du tableau de bord'
    _rec_name = 'tableau_id'

    tableau_id = fields.Many2one('is.tableau.de.bord', string='Tableau de bord', required=True, ondelete='cascade', index=True)
    filter_def_id = fields.Many2one('is.tableau.de.bord.filter.def', string='Filtre', required=True, ondelete='cascade', index=True)
    user_id = fields.Many2one('res.users', string='Utilisateur', required=True, ondelete='cascade', index=True, default=lambda self: self.env.user)
    filter_value = fields.Char('Valeur du filtre', help='Dernière valeur du filtre saisie par l\'utilisateur')
    
    _sql_constraints = [
        ('unique_tableau_filter_user', 'UNIQUE(tableau_id, filter_def_id, user_id)', 'Un seul enregistrement par tableau, filtre et utilisateur !'),
    ]

    @api.model
    def save_filters(self, tableau_id, filters_dict):
        """Enregistre ou met à jour les filtres pour l'utilisateur courant
        filters_dict = {filter_def_id: filter_value, ...}
        Si filter_value est vide, supprime l'enregistrement
        """
        if not tableau_id or not filters_dict:
            return False
        
        for filter_def_id, filter_value in filters_dict.items():
            # Convertir filter_def_id en entier (peut arriver en string depuis JSON)
            filter_def_id = int(filter_def_id)
            
            existing = self.search([
                ('tableau_id', '=', tableau_id),
                ('filter_def_id', '=', filter_def_id),
                ('user_id', '=', self.env.user.id)
            ], limit=1)
            
            if filter_value and filter_value.strip():
                # Valeur non vide : créer ou mettre à jour
                if existing:
                    existing.filter_value = filter_value
                else:
                    self.create({
                        'tableau_id': tableau_id,
                        'filter_def_id': filter_def_id,
                        'user_id': self.env.user.id,
                        'filter_value': filter_value,
                    })
            else:
                # Valeur vide : supprimer l'enregistrement s'il existe
                if existing:
                    existing.unlink()
        
        return True

    @api.model
    def get_filters(self, tableau_id):
        """Récupère tous les filtres saisis pour l'utilisateur courant
        Retourne un dictionnaire {filter_def_id: filter_value, ...}
        """
        if not tableau_id:
            return {}
        
        records = self.search([
            ('tableau_id', '=', tableau_id),
            ('user_id', '=', self.env.user.id)
        ])
        
        return {rec.filter_def_id.id: rec.filter_value for rec in records if rec.filter_value}
