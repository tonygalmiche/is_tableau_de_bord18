/** @odoo-module **/

// Patch de la vue tableau croisé d'Odoo pour les tuiles du tableau de bord (et leur plein écran).
// Actif seulement avec la clé de contexte "is_tdb_pivot" (réglages de la ligne) :
// la vue pivot d'Odoo reste inchangée partout ailleurs.
//   sort_by / sort_order : tri par défaut, sur le total de la 1re mesure ('total')
//                          ou sur le libellé des lignes ('row' = ordre d'Odoo, inversé si 'desc')
//   limit                : Top N des lignes de premier niveau, total recalculé sur les lignes affichées
//   hide_row_totals      : colonne Total de droite retirée
//   hide_col_totals      : valeurs de la ligne Total vidées (libellé gardé pour replier / déplier)
//   hide_measures        : ligne des mesures masquée
//   tile                 : affichage dans la tuile (pas en plein écran) : nombres arrondis à l'entier

import { patch } from "@web/core/utils/patch";
import { registry } from "@web/core/registry";
import { PivotModel } from "@web/views/pivot/pivot_model";
import { PivotRenderer } from "@web/views/pivot/pivot_renderer";

const NUMBER_TYPES = ["float", "monetary", "integer"];

patch(PivotRenderer.prototype, {
    getFormattedValue(cell) {
        const options = this.model._getTdbOptions();
        const field = this.model.metaData.measures[cell.measure];
        if (options && options.tile && typeof cell.value === "number" && field && NUMBER_TYPES.includes(field.type)) {
            // Nombres arrondis à l'entier dans la tuile, comme l'ancien rendu (gain de largeur)
            return registry.category("formatters").get("integer")(Math.round(cell.value));
        }
        return super.getFormattedValue(...arguments);
    },
});

function isTotalColumn(groupId) {
    return groupId && groupId[1] && groupId[1].length === 0;
}

patch(PivotModel.prototype, {
    _getTdbOptions() {
        return (this.searchParams && this.searchParams.context && this.searchParams.context.is_tdb_pivot) || null;
    },

    async load(searchParams) {
        const options = searchParams.context && searchParams.context.is_tdb_pivot;
        if (options && !this._tdbSortInitialized) {
            // Tri par défaut appliqué une seule fois : un tri au clic de l'utilisateur est ensuite gardé
            this._tdbSortInitialized = true;
            const measures = searchParams.context.pivot_measures || this.metaData.activeMeasures;
            if (options.sort_by === "total" && measures && measures.length) {
                this.metaData.sortedColumn = {
                    groupId: [[], []],
                    measure: measures[0],
                    order: options.sort_order === "desc" ? "desc" : "asc",
                    originIndexes: [0],
                };
            } else {
                this.metaData.sortedColumn = null;
            }
        }
        return super.load(...arguments);
    },

    getTable() {
        const options = this._getTdbOptions();
        if (!options || !this.data.rowGroupTree) {
            return super.getTable(...arguments);
        }

        // Tri sur le libellé décroissant et Top N : ordre des lignes de premier niveau
        // modifié le temps du calcul de la table (l'arbre d'Odoo n'est pas modifié)
        const tree = this.data.rowGroupTree;
        const savedKeys = tree.sortedKeys;
        let keys = savedKeys || [...tree.directSubTrees.keys()];
        if (!this.metaData.sortedColumn && options.sort_by === "row" && options.sort_order === "desc") {
            // Ordre d'Odoo inversé, groupe vide (« Aucun ») gardé à la fin comme en ordre croissant
            const isEmpty = (key) => {
                const values = tree.directSubTrees.get(key).root.values;
                return values[values.length - 1] === false;
            };
            const allKeys = [...tree.directSubTrees.keys()];
            keys = [...allKeys.filter((key) => !isEmpty(key)).reverse(), ...allKeys.filter(isEmpty)];
        }
        const limited = options.limit > 0 && keys.length > options.limit;
        if (limited) {
            keys = keys.slice(0, options.limit);
        }
        tree.sortedKeys = keys;
        let table;
        try {
            table = super.getTable(...arguments);
        } finally {
            if (savedKeys === undefined) {
                delete tree.sortedKeys;
            } else {
                tree.sortedKeys = savedKeys;
            }
        }

        const totalRow = table.rows[0];
        if (limited && totalRow) {
            // Total = somme des lignes affichées (comme le rendu d'origine du module)
            const firstLevelRows = table.rows.filter((row) => row.indent === 1);
            totalRow.subGroupMeasurements.forEach((cell, index) => {
                let sum;
                for (const row of firstLevelRows) {
                    const value = row.subGroupMeasurements[index].value;
                    if (value !== undefined && value !== null) {
                        sum = (sum || 0) + value;
                    }
                }
                cell.value = sum;
            });
        }

        if (options.hide_col_totals && totalRow) {
            totalRow.subGroupMeasurements.forEach((cell) => {
                cell.value = undefined;
            });
        }

        if (options.hide_row_totals) {
            // Colonne Total de droite : présente seulement s'il y a plusieurs colonnes
            const firstHeaderRow = table.headers[0];
            const lastCell = firstHeaderRow[firstHeaderRow.length - 1];
            if (firstHeaderRow.length > 1 && lastCell.isLeaf === undefined && lastCell.groupId) {
                firstHeaderRow.pop();
                for (const headerRow of table.headers.slice(1)) {
                    const kept = headerRow.filter((cell) => !(cell.measure && isTotalColumn(cell.groupId)));
                    headerRow.splice(0, headerRow.length, ...kept);
                }
                for (const row of table.rows) {
                    row.subGroupMeasurements = row.subGroupMeasurements.filter(
                        (cell) => !isTotalColumn(cell.groupId)
                    );
                }
            }
        }

        if (options.hide_measures) {
            // Ligne des mesures : première ligne d'en-tête dont les cellules sont des mesures
            const index = table.headers.findIndex(
                (headerRow) => headerRow.length && headerRow.every((cell) => cell.measure)
            );
            if (index > 0) {
                table.headers.splice(index, 1);
                table.headers[0][0].height -= 1;
            }
        }

        return table;
    },
});
