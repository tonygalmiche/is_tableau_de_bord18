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
//   ratio                : colonne Taux = Σ numérateur ÷ Σ dénominateur en %, mesure fictive "__tdb_ratio"
//                          (sommes lues dans le même read_group) ; rapport des sommes sur chaque ligne,
//                          colonne et total ; dénominateur à 0 : tiret, ligne mise à la fin au tri sur le Taux
//   badge                : mesure en pastille, couleur de la plage atteinte (« Couleur selon la valeur »)

import { patch } from "@web/core/utils/patch";
import { registry } from "@web/core/registry";
import { PivotModel } from "@web/views/pivot/pivot_model";
import { PivotRenderer } from "@web/views/pivot/pivot_renderer";
import { RATIO_FORMATTER, RATIO_MEASURE } from "@is_tableau_de_bord18/js/graph_patch";

const NUMBER_TYPES = ["float", "monetary", "integer"];
// Sommes du numérateur et du dénominateur gardées avec les valeurs de chaque groupe (Top N)
const RATIO_NUMERATOR = "__tdb_ratio_numerator";
const RATIO_DENOMINATOR = "__tdb_ratio_denominator";

function ratioValue(numerator, denominator) {
    return denominator ? (100 * numerator) / denominator : undefined;
}

patch(PivotRenderer.prototype, {
    getFormattedValue(cell) {
        const options = this.model._getTdbOptions();
        const field = this.model.metaData.measures[cell.measure];
        if (options && options.tile && cell.measure !== RATIO_MEASURE
            && typeof cell.value === "number" && field && NUMBER_TYPES.includes(field.type)) {
            // Nombres arrondis à l'entier dans la tuile, comme l'ancien rendu (gain de largeur)
            return registry.category("formatters").get("integer")(Math.round(cell.value));
        }
        return super.getFormattedValue(...arguments);
    },

    getTdbBadgeColor(cell) {
        // Plages triées (vide en premier) : la dernière dont le début est atteint ; hors plage : null
        const options = this.model._getTdbOptions();
        const badge = options && options.badge;
        if (!badge || cell.measure !== badge.measure || typeof cell.value !== "number") {
            return null;
        }
        let color = null;
        for (const range of badge.ranges) {
            if (range.from === null || cell.value >= range.from) {
                color = range.color;
            }
        }
        return color;
    },
});

function isTotalColumn(groupId) {
    return groupId && groupId[1] && groupId[1].length === 0;
}

patch(PivotModel.prototype, {
    _getTdbOptions() {
        return (this.searchParams && this.searchParams.context && this.searchParams.context.is_tdb_pivot) || null;
    },

    _getTdbRatio(config) {
        const options = this._getTdbOptions();
        const metaData = (config && config.metaData) || this.metaData;
        return options && options.ratio && metaData.activeMeasures.includes(RATIO_MEASURE) ? options.ratio : null;
    },

    async load(searchParams) {
        const options = searchParams.context && searchParams.context.is_tdb_pivot;
        if (options && options.ratio && !(RATIO_MEASURE in this.metaData.fields)) {
            // Mesure fictive du Taux, ajoutée aux champs du modèle (aussi proposée dans le menu des mesures)
            // (copies : les objets d'origine sont partagés avec la vue)
            this.metaData.fields = {
                ...this.metaData.fields,
                [RATIO_MEASURE]: {
                    name: RATIO_MEASURE,
                    string: options.ratio.label,
                    type: "float",
                    aggregator: "sum",
                    groupable: false,
                },
            };
            this.metaData.widgets = { ...this.metaData.widgets, [RATIO_MEASURE]: RATIO_FORMATTER };
        }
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

    _getMeasureSpecs(config) {
        const ratio = this._getTdbRatio(config);
        if (!ratio) {
            return super._getMeasureSpecs(...arguments);
        }
        // read_group : sommes du numérateur et du dénominateur à la place de la mesure fictive
        const { metaData } = config;
        const activeMeasures = metaData.activeMeasures;
        metaData.activeMeasures = activeMeasures.filter((measure) => measure !== RATIO_MEASURE);
        let specs;
        try {
            specs = super._getMeasureSpecs(...arguments);
        } finally {
            metaData.activeMeasures = activeMeasures;
        }
        for (const name of new Set([...ratio.numerator, ...ratio.denominator])) {
            if (!specs.some((spec) => spec.split(":")[0] === name)) {
                specs.push(`${name}:sum`);
            }
        }
        return specs;
    },

    _getMeasurements(group, config) {
        const measurements = super._getMeasurements(...arguments);
        const ratio = this._getTdbRatio(config);
        if (ratio) {
            const sum = (names) => names.reduce((total, name) => total + (group[name] || 0), 0);
            measurements[RATIO_NUMERATOR] = sum(ratio.numerator);
            measurements[RATIO_DENOMINATOR] = sum(ratio.denominator);
            measurements[RATIO_MEASURE] = ratioValue(
                measurements[RATIO_NUMERATOR], measurements[RATIO_DENOMINATOR]
            );
        }
        return measurements;
    },

    _sortRows(sortedColumn, config) {
        super._sortRows(...arguments);
        if (sortedColumn.measure !== RATIO_MEASURE) {
            return;
        }
        // Taux : lignes sans taux (dénominateur à 0) à la fin, quel que soit le sens du tri
        const data = config.data || this.data;
        const colGroupValues = sortedColumn.groupId[1];
        const moveEmptyLast = (tree) => {
            if (tree.sortedKeys) {
                const isEmpty = (key) => this._getCellValue(
                    [tree.directSubTrees.get(key).root.values, colGroupValues],
                    RATIO_MEASURE, sortedColumn.originIndexes, { data }
                ) === undefined;
                tree.sortedKeys = [
                    ...tree.sortedKeys.filter((key) => !isEmpty(key)),
                    ...tree.sortedKeys.filter(isEmpty),
                ];
            }
            tree.directSubTrees.forEach(moveEmptyLast);
        };
        moveEmptyLast(data.rowGroupTree);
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
                if (cell.measure === RATIO_MEASURE) {
                    // Taux : rapport des sommes des lignes affichées
                    const sumOf = (name) => firstLevelRows.reduce((total, row) => {
                        const rowCell = row.subGroupMeasurements[index];
                        return total + (this._getCellValue(
                            rowCell.groupId, name, rowCell.originIndexes, { data: this.data }
                        ) || 0);
                    }, 0);
                    cell.value = ratioValue(sumOf(RATIO_NUMERATOR), sumOf(RATIO_DENOMINATOR));
                    return;
                }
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
