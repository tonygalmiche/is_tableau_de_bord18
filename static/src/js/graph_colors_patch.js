/** @odoo-module **/

// Couleur fixe par valeur dans toutes les vues graphiques d'Odoo (D4) : tuiles, plein écran, rapports.
// Réglage global « Couleurs des graphiques » (is.tableau.de.bord.color) : modèle, champ, valeur, couleur.
//   barres et courbes avec 2 regroupements ou plus : couleur de la série d'après sa valeur (2e regroupement et suivants)
//   camembert : couleur de chaque part d'après sa valeur
//   ordre des séries (barres, courbes) : ordre du réglage du 2e regroupement, et non ordre d'apparition
//   ordre des parts (camembert) : ordre du réglage du 1er regroupement, sauf tri sur le total
// Valeur sans réglage : couleur d'Odoo. Réglage lu une fois par chargement de la page.

import { onWillStart } from "@odoo/owl";
import { patch } from "@web/core/utils/patch";
import { useService } from "@web/core/utils/hooks";
import { lightenColor } from "@web/core/colors/colors";
import { SEP } from "@web/views/graph/graph_model";
import { GraphRenderer } from "@web/views/graph/graph_renderer";

let colorsPromise = null;

function loadGraphColors(orm) {
    if (!colorsPromise) {
        colorsPromise = orm.call("is.tableau.de.bord.color", "get_graph_colors", []).catch(() => ({}));
    }
    return colorsPromise;
}

// Clé du réglage d'après la valeur brute du regroupement : sélection = valeur technique,
// many2one = nom affiché, vide = ''
function colorKey(value) {
    if (value === false || value === null || value === undefined) {
        return "";
    }
    if (Array.isArray(value)) {
        return String(value[1]);
    }
    return String(value);
}

patch(GraphRenderer.prototype, {
    setup() {
        super.setup(...arguments);
        const orm = useService("orm");
        onWillStart(async () => {
            this.tdbGraphColors = await loadGraphColors(orm);
        });
    },

    // Réglage du champ du regroupement d'indice i : {colors, order} ou null
    _tdbFieldSetting(i) {
        const byField = (this.tdbGraphColors || {})[this.model.metaData.resModel];
        const groupBy = this.model.metaData.groupBy[i];
        return (byField && groupBy && byField[groupBy.fieldName]) || null;
    },

    // Couleur réglée pour des valeurs brutes ([{spec: valeur}, …] dans l'ordre des regroupements), à partir de l'indice from
    _tdbColorOf(rawValues, from) {
        for (let i = from; i < rawValues.length; i++) {
            const setting = this._tdbFieldSetting(i);
            if (setting) {
                const color = setting.colors[colorKey(Object.values(rawValues[i])[0])];
                if (color) {
                    return color;
                }
            }
        }
        return null;
    },

    // Valeurs brutes d'une série (barres, courbes) avec 2 regroupements ou plus, sinon null
    _tdbDatasetRaw(dataset) {
        if (this.model.metaData.groupBy.length < 2 || !dataset.identifiers || !dataset.identifiers.size) {
            return null;
        }
        return JSON.parse([...dataset.identifiers][0]);
    },

    // Couleur d'une série : valeurs du 2e regroupement et suivants
    _tdbDatasetColor(dataset) {
        const raw = this._tdbDatasetRaw(dataset);
        return raw ? this._tdbColorOf(raw, 1) : null;
    },

    // Séries dans l'ordre du réglage du 2e regroupement (sélection : ordre de la liste de choix ; vide à la fin),
    // au lieu de l'ordre d'apparition dans les données. Tri en place, par période comparée puis par rang.
    _tdbSortDatasets() {
        const setting = this._tdbFieldSetting(1);
        const datasets = this.model.data && this.model.data.datasets;
        if (!setting || !datasets || datasets.length < 2) {
            return;
        }
        const order = setting.order;
        const rank = (dataset) => {
            const raw = this._tdbDatasetRaw(dataset);
            if (!raw || !raw[1]) {
                return order.length;
            }
            const key = colorKey(Object.values(raw[1])[0]);
            const index = order.indexOf(key);
            // Valeur absente du réglage : après les valeurs réglées, avant « Aucun » (dernier de order)
            return index < 0 ? order.length - 1.5 : index;
        };
        const ranked = datasets.map((dataset, index) => ({ dataset, index, rank: rank(dataset) }));
        ranked.sort((a, b) =>
            (a.dataset.originIndex || 0) - (b.dataset.originIndex || 0) || a.rank - b.rank || a.index - b.index);
        ranked.forEach((item, index) => {
            datasets[index] = item.dataset;
        });
    },

    getBarChartData() {
        this._tdbSortDatasets();
        const data = super.getBarChartData(...arguments);
        for (const dataset of this.model.data.datasets) {
            const color = this._tdbDatasetColor(dataset);
            if (color) {
                dataset.backgroundColor = color;
            }
        }
        return data;
    },

    getLineChartData() {
        this._tdbSortDatasets();
        const data = super.getLineChartData(...arguments);
        for (const dataset of data.datasets) {
            const color = this._tdbDatasetColor(dataset);
            if (color) {
                dataset.borderColor = color;
                dataset.backgroundColor = lightenColor(color, 0.5);
                dataset.hoverBackgroundColor = color;
                dataset.pointBackgroundColor = color;
            }
        }
        return data;
    },

    // Libellé d'une part (camembert) -> valeurs brutes de ses regroupements
    _tdbRawByLabel() {
        const rawByLabel = {};
        for (const dataPoint of this.model.dataPoints || []) {
            rawByLabel[dataPoint.labels.join(SEP)] = JSON.parse(dataPoint.identifier);
        }
        return rawByLabel;
    },

    // Parts du camembert dans l'ordre du réglage du 1er regroupement (sélection : ordre de la liste de choix ;
    // vide à la fin), au lieu de l'ordre d'Odoo (valeurs techniques). Sauf tri demandé (sur le total).
    // Tri en place des libellés et des tableaux parallèles de chaque série.
    _tdbSortPieLabels() {
        const setting = this._tdbFieldSetting(0);
        const data = this.model.data;
        const tdbOptions = this.model._getTdbOptions && this.model._getTdbOptions();
        if (!setting || !data || !data.labels || data.labels.length < 2 || this.model.metaData.order
            || (tdbOptions && tdbOptions.sort_by === "total")) {
            return;
        }
        const order = setting.order;
        const rawByLabel = this._tdbRawByLabel();
        const rank = (label) => {
            const raw = rawByLabel[label];
            if (!raw || !raw[0]) {
                return order.length;
            }
            const index = order.indexOf(colorKey(Object.values(raw[0])[0]));
            return index < 0 ? order.length - 1.5 : index;
        };
        const count = data.labels.length;
        const indexes = [...Array(count).keys()];
        indexes.sort((a, b) => rank(data.labels[a]) - rank(data.labels[b]) || a - b);
        if (indexes.every((value, index) => value === index)) {
            return;
        }
        const reorder = (array) => {
            if (Array.isArray(array) && array.length >= count) {
                const sorted = indexes.map((index) => array[index]);
                array.splice(0, count, ...sorted);
            }
        };
        reorder(data.labels);
        for (const dataset of data.datasets || []) {
            reorder(dataset.data);
            reorder(dataset.domains);
            reorder(dataset.trueLabels);
        }
    },

    getPieChartData() {
        this._tdbSortPieLabels();
        const data = super.getPieChartData(...arguments);
        const rawByLabel = this._tdbRawByLabel();
        const colors = data.labels.map((label) => (rawByLabel[label] ? this._tdbColorOf(rawByLabel[label], 0) : null));
        if (!colors.some(Boolean)) {
            return data;
        }
        for (const dataset of data.datasets) {
            if (Array.isArray(dataset.backgroundColor)) {
                dataset.backgroundColor = dataset.backgroundColor.map((color, index) => colors[index] || color);
                dataset.hoverBackgroundColor = dataset.backgroundColor;
            }
        }
        return data;
    },

    getLegendOptions() {
        const legendOptions = super.getLegendOptions(...arguments);
        // Camembert : la légende d'Odoo recalcule la couleur d'après le rang, reprendre celle des parts
        if (this.model.metaData.mode === "pie" && legendOptions.labels && legendOptions.labels.generateLabels) {
            const generateLabels = legendOptions.labels.generateLabels;
            legendOptions.labels.generateLabels = (chart) =>
                generateLabels(chart).map((item) => {
                    const colors = chart.data.datasets[0] && chart.data.datasets[0].backgroundColor;
                    if (Array.isArray(colors) && colors[item.index]) {
                        item.fillStyle = colors[item.index];
                    }
                    return item;
                });
        }
        return legendOptions;
    },
});
