# -*- coding: utf-8 -*-
"""Lignes indépendantes des favoris : model_id devient obligatoire.
Avant la mise à jour du schéma, renseigner model_id depuis le favori là où il est vide."""

import logging

_logger = logging.getLogger(__name__)


def migrate(cr, version):
    cr.execute("""
        UPDATE is_tableau_de_bord_line l
           SET model_id = m.id
          FROM ir_filters f
          JOIN ir_model m ON m.model = f.model_id
         WHERE l.filter_id = f.id
           AND l.model_id IS NULL
    """)
    _logger.info("is_tableau_de_bord18 : model_id renseigné depuis le favori sur %s lignes", cr.rowcount)
