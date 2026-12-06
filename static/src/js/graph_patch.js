/** @odoo-module **/

// Patch de la vue graphique d'Odoo pour les tuiles du tableau de bord (et leur plein écran).
// Actif seulement avec la clé de contexte "is_tdb_graph" (réglages de la ligne) :
// la vue graphique d'Odoo reste inchangée partout ailleurs.
//   sort_by / sort_order : tri sur le libellé décroissant ('row' + 'desc' = ordre d'Odoo inversé) ;
//                          tri sur le total : graph_order standard (et camembert, que la vue ne trie pas)
//   limit                : Top N des groupes de l'axe X (ou des parts du camembert), après le tri
//   hide_legend          : légende masquée
//   (sans clé)           : axe des valeurs en entiers pour un nombre d'enregistrements ou un champ entier
//   ratio                : Taux = Σ numérateur ÷ Σ dénominateur en %, mesure fictive "__tdb_ratio"
//                          (sommes lues dans le même read_group, affichées dans l'infobulle)

import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";
import { registry } from "@web/core/registry";
import { sortBy } from "@web/core/utils/arrays";
import { formatFloat } from "@web/core/utils/numbers";
import { GraphModel } from "@web/views/graph/graph_model";
import { GraphRenderer } from "@web/views/graph/graph_renderer";

export const RATIO_MEASURE = "__tdb_ratio";
export const RATIO_FORMATTER = "is_tdb_percent";

registry
    .category("formatters")
    .add(RATIO_FORMATTER, (value) => `${formatFloat(value, { digits: [16, 1], trailingZeros: false })} %`);

patch(GraphModel.prototype, {
    _getTdbOptions() {
        return (this.searchParams && this.searchParams.context && this.searchParams.context.is_tdb_graph) || null;
    },

    _buildMetaData(params) {
        const options = this._getTdbOptions();
        if (options && options.ratio && !(RATIO_MEASURE in this.metaData.fields)) {
            // Mesure fictive du Taux, ajoutée aux champs du modèle (aussi proposée dans le menu des mesures)
            this.metaData = {
                ...this.metaData,
                fields: {
                    ...this.metaData.fields,
                    [RATIO_MEASURE]: {
                        name: RATIO_MEASURE,
                        string: _t("Taux (%)"),
                        type: "float",
                        aggregator: "sum",
                        groupable: false,
                    },
                },
                fieldAttrs: {
                    ...this.metaData.fieldAttrs,
                    [RATIO_MEASURE]: { widget: RATIO_FORMATTER },
                },
            };
        }
        return super._buildMetaData(...arguments);
    },

    async _loadDataPoints(metaData) {
        const options = this._getTdbOptions();
        const ratio = options && options.ratio;
        if (metaData.measure !== RATIO_MEASURE || !ratio) {
            return super._loadDataPoints(...arguments);
        }
        // Le read_group de la vue lit les sommes du numérateur et du dénominateur à la place
        // de la mesure fictive ; le Taux est calculé pour chaque groupe
        const names = [...new Set([...ratio.numerator, ...ratio.denominator])];
        const details = new Map();
        this._tdbRatioDetails = details;
        const orm = this.orm;
        this.orm = Object.create(orm, {
            webReadGroup: {
                value: async (resModel, domain, measures, groupBy, kwargs) => {
                    const fields = measures
                        .filter((measure) => !measure.startsWith(RATIO_MEASURE))
                        .concat(names.map((name) => `${name}:sum`));
                    const result = await orm.webReadGroup(resModel, domain, fields, groupBy, kwargs);
                    for (const group of result.groups) {
                        const sum = (list) => list.reduce((total, name) => total + (group[name] || 0), 0);
                        const numerator = sum(ratio.numerator);
                        const denominator = sum(ratio.denominator);
                        group[RATIO_MEASURE] = denominator ? Math.round((1000 * numerator) / denominator) / 10 : 0;
                        details.set(
                            JSON.stringify(group.__domain),
                            names.map((name) => ({ name, value: group[name] || 0 }))
                        );
                    }
                    return result;
                },
            },
        });
        try {
            return await super._loadDataPoints(...arguments);
        } finally {
            this.orm = orm;
        }
    },

    _getProcessedDataPoints() {
        const dataPoints = super._getProcessedDataPoints(...arguments);
        const options = this._getTdbOptions();
        const { groupBy, mode, order } = this.metaData;
        if (!options || !groupBy.length) {
            return dataPoints;
        }
        const rowDesc = order === null && options.sort_by === "row" && options.sort_order === "desc";
        const pieTotal = mode === "pie" && options.sort_by === "total";
        if (!rowDesc && !pieTotal && !(options.limit > 0)) {
            return dataPoints;
        }
        // Groupes de l'axe X (1er regroupement) dans l'ordre de la vue
        const groups = new Map();
        for (const dataPoint of dataPoints) {
            const key = dataPoint.labels[0];
            if (!groups.has(key)) {
                groups.set(key, []);
            }
            groups.get(key).push(dataPoint);
        }
        let keys = [...groups.keys()];
        if (pieTotal) {
            const total = (key) => groups.get(key).reduce((sum, dataPoint) => sum + dataPoint.value, 0);
            keys = sortBy(keys, total, options.sort_order === "desc" ? "desc" : "asc");
        } else if (rowDesc) {
            // Ordre d'Odoo inversé, groupe vide (« Aucun ») gardé à la fin comme en ordre croissant
            const none = this._getDefaultFilterLabel(groupBy[0]);
            keys = [...keys.filter((key) => key !== none).reverse(), ...keys.filter((key) => key === none)];
        }
        if (options.limit > 0) {
            keys = keys.slice(0, options.limit);
        }
        return keys.flatMap((key) => groups.get(key));
    },
});

patch(GraphRenderer.prototype, {
    getLegendOptions() {
        const legendOptions = super.getLegendOptions(...arguments);
        const options = this.model._getTdbOptions();
        if (options && options.hide_legend) {
            legendOptions.display = false;
        }
        return legendOptions;
    },

    getScaleOptions() {
        const scales = super.getScaleOptions(...arguments);
        const { fieldAttrs, fields, measure } = this.model.metaData;
        const integer = measure === "__count" || (fields[measure] && fields[measure].type === "integer");
        if (this.model._getTdbOptions() && integer && scales.y) {
            // Nombre d'enregistrements ou champ entier : graduations entières, sans décimales
            scales.y.ticks.precision = 0;
            scales.y.ticks.callback = (value) =>
                this.formatValue(value, true, fieldAttrs[measure] && fieldAttrs[measure].widget);
        }
        return scales;
    },

    getTooltipItems(data, metaData, tooltipModel) {
        const items = super.getTooltipItems(...arguments);
        const details = this.model._tdbRatioDetails;
        if (metaData.measure !== RATIO_MEASURE || !details) {
            return items;
        }
        // Taux : sommes du numérateur et du dénominateur sous chaque valeur (ex. gagnées, perdues),
        // dans le même ordre que les lignes de l'infobulle d'Odoo
        const sortedDataPoints = sortBy(tooltipModel.dataPoints, "raw", "desc");
        const result = [];
        items.forEach((item, index) => {
            result.push(item);
            const dataPoint = sortedDataPoints[index];
            const dataset = dataPoint && data.datasets[dataPoint.datasetIndex];
            const domain = dataset && dataset.domains && dataset.domains[dataPoint.dataIndex];
            for (const { name, value } of details.get(JSON.stringify(domain)) || []) {
                result.push({
                    label: metaData.fields[name] ? metaData.fields[name].string : name,
                    value: formatFloat(value, { trailingZeros: false }),
                    boxColor: "transparent",
                });
            }
        });
        return result;
    },
});
