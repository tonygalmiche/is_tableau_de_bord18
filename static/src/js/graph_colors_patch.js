/** @odoo-module **/

// Couleur fixe par valeur dans toutes les vues graphiques d'Odoo (D4) : tuiles, plein écran, rapports.
// Réglage global « Couleurs des graphiques » (is.tableau.de.bord.color) : modèle, champ, valeur, couleur.
//   barres et courbes avec 2 regroupements ou plus : couleur de la série d'après sa valeur (2e regroupement et suivants)
//   camembert : couleur de chaque part d'après sa valeur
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

    // Couleur réglée pour des valeurs brutes ([{spec: valeur}, …] dans l'ordre des regroupements), à partir de l'indice from
    _tdbColorOf(rawValues, from) {
        const byField = (this.tdbGraphColors || {})[this.model.metaData.resModel];
        if (!byField) {
            return null;
        }
        const { groupBy } = this.model.metaData;
        for (let i = from; i < rawValues.length; i++) {
            const colors = groupBy[i] && byField[groupBy[i].fieldName];
            if (colors) {
                const color = colors[colorKey(Object.values(rawValues[i])[0])];
                if (color) {
                    return color;
                }
            }
        }
        return null;
    },

    // Couleur d'une série (barres, courbes) : valeurs du 2e regroupement et suivants
    _tdbDatasetColor(dataset) {
        if (this.model.metaData.groupBy.length < 2 || !dataset.identifiers || !dataset.identifiers.size) {
            return null;
        }
        return this._tdbColorOf(JSON.parse([...dataset.identifiers][0]), 1);
    },

    getBarChartData() {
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

    getPieChartData() {
        const data = super.getPieChartData(...arguments);
        // Libellé d'une part -> valeurs brutes de ses regroupements
        const rawByLabel = {};
        for (const dataPoint of this.model.dataPoints || []) {
            rawByLabel[dataPoint.labels.join(SEP)] = JSON.parse(dataPoint.identifier);
        }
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
