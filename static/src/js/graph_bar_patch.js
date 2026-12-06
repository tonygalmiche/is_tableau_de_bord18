/** @odoo-module **/

// Barres de la vue graphique d'Odoo (D5, D6).
//   D5 (toutes les vues graphiques, sans option) : barres empilées avec plusieurs séries, infobulle de toute
//      la barre, à côté : période, valeur de chaque série (ordre de la pile, de haut en bas ; séries à 0
//      masquées ; segment survolé sur fond gris), total.
//   D6 (option de la ligne « Afficher les totaux », clé de contexte is_tdb_graph.show_totals) :
//      total de chaque barre au-dessus (barres empilées : total de la pile), au format de la vue.

import { patch } from "@web/core/utils/patch";
import { _t } from "@web/core/l10n/translation";
import { GraphRenderer } from "@web/views/graph/graph_renderer";

// Marge au-dessus du graphique pour le total de la plus haute barre (D6)
const TOTALS_PADDING = 26;

patch(GraphRenderer.prototype, {
    // Montant dessiné par les patchs (totaux D6, anneau D7) : format de la vue, puis devise si la mesure est
    // monétaire (is_tdb_graph.currency), ex. « 2,61 M€ », « 655 k€ », « 36 € »
    _tdbFormat(value) {
        const { allIntegers, fieldAttrs, measure } = this.model.metaData;
        const widget = fieldAttrs[measure] && fieldAttrs[measure].widget;
        const text = this.formatValue(value, allIntegers, widget);
        const options = this.model._getTdbOptions && this.model._getTdbOptions();
        const currency = options && options.currency;
        if (!currency || !currency.symbol) {
            return text;
        }
        // Suffixe des grands nombres (k, M…) collé à la devise : « 2,61 M€ »
        const match = /^(.*?\d)([^\d\s]+)$/.exec(text);
        const amount = match ? `${match[1]} ${match[2]}` : `${text} `;
        return currency.position === "before" ? `${currency.symbol} ${text}` : `${amount}${currency.symbol}`;
    },

    // D5 : barres empilées avec au moins 2 séries
    _tdbStackedTooltip() {
        const { mode, stacked } = this.model.metaData;
        const datasets = (this.model.data && this.model.data.datasets) || [];
        return mode === "bar" && stacked && datasets.length > 1;
    },

    getTooltipOptions() {
        const tooltipOptions = super.getTooltipOptions(...arguments);
        if (this._tdbStackedTooltip()) {
            // Toute la barre survolée (comme les courbes d'Odoo), seulement au survol d'une barre
            tooltipOptions.mode = "index";
            tooltipOptions.intersect = true;
        }
        return tooltipOptions;
    },

    getTooltipItems(data, metaData, tooltipModel) {
        if (!this._tdbStackedTooltip() || tooltipModel.dataPoints.length < 2) {
            return super.getTooltipItems(...arguments);
        }
        const { allIntegers, fieldAttrs, measure } = metaData;
        const widget = fieldAttrs[measure] && fieldAttrs[measure].widget;
        const index = tooltipModel.dataPoints[0].dataIndex;
        // Séries de la barre dans l'ordre de la pile, de haut en bas (dernière série en haut),
        // sans la courbe de la somme d'Odoo
        const points = tooltipModel.dataPoints
            .filter((point) => data.datasets[point.datasetIndex])
            .sort((a, b) => b.datasetIndex - a.datasetIndex);
        const items = [];
        // Série de chaque ligne de l'infobulle (null : période, total), pour surligner le segment survolé
        const rows = [];
        const first = data.datasets[points[0].datasetIndex];
        items.push({
            label: (first.trueLabels && first.trueLabels[index]) || "",
            value: "",
            boxColor: "transparent",
        });
        rows.push(null);
        let total = 0;
        for (const point of points) {
            const dataset = data.datasets[point.datasetIndex];
            const value = dataset.data[index] || 0;
            total += value;
            if (!value) {
                continue;
            }
            items.push({
                label: dataset.label,
                value: this.formatValue(value, allIntegers, widget),
                boxColor: dataset.backgroundColor,
            });
            rows.push(point.datasetIndex);
        }
        items.push({ label: _t("Total"), value: this.formatValue(total, allIntegers, widget), boxColor: "transparent" });
        rows.push(null);
        this._tdbTooltipRows = rows;
        this._tdbTooltipBar = { datasetIndex: points[0].datasetIndex, index };
        return items;
    },

    customTooltip() {
        this._tdbTooltipRows = null;
        this._tdbTooltipBar = null;
        super.customTooltip(...arguments);
        this._tdbHighlightRow();
    },

    // Infobulle à côté de la barre (à droite, sinon à gauche) au lieu d'au-dessus : la barre reste visible
    fixTooltipLeftPosition(tooltip, x) {
        const bar = this._tdbTooltipBar;
        const element = bar && this.chart.getDatasetMeta(bar.datasetIndex).data[bar.index];
        if (!element) {
            return super.fixTooltipLeftPosition(...arguments);
        }
        const gap = 6;
        const tooltipWidth = tooltip.clientWidth;
        const { left: minLeft, right: maxRight } = this.chart.chartArea;
        let left = element.x + element.width / 2 + gap;
        if (left + tooltipWidth > maxRight) {
            left = element.x - element.width / 2 - gap - tooltipWidth;
        }
        tooltip.style.left = `${Math.floor(Math.max(left, minLeft + 2))}px`;
    },

    // Ligne du segment survolé sur fond gris (l'infobulle n'est pas redessinée d'un segment à l'autre
    // de la même barre : appelé aussi au survol)
    _tdbHighlightRow() {
        const rows = this._tdbTooltipRows;
        if (!this.tooltip || !rows) {
            return;
        }
        this.tooltip.querySelectorAll("tbody tr").forEach((tr, index) => {
            const active = rows[index] !== null && rows[index] !== undefined && rows[index] === this._tdbHoveredDataset;
            tr.classList.toggle("o_tdb_tooltip_active", active);
        });
    },

    // D6 : total au-dessus de chaque barre (ou de chaque pile)
    getChartConfig() {
        const config = super.getChartConfig(...arguments);
        if (this._tdbStackedTooltip()) {
            // D5 : segment survolé (appelé avant la mise à jour de l'infobulle par Chart.js)
            const onHover = config.options.onHover;
            config.options.onHover = (event, elements, chart) => {
                const [element] = chart.getElementsAtEventForMode(event, "nearest", { intersect: true }, false);
                this._tdbHoveredDataset = element ? element.datasetIndex : null;
                this._tdbHighlightRow();
                if (onHover) {
                    onHover(event, elements, chart);
                }
            };
        }
        const options = this.model._getTdbOptions && this.model._getTdbOptions();
        if (options && options.show_totals && config.type === "bar") {
            config.plugins = [...(config.plugins || []), this._tdbTotalsPlugin()];
            const layout = config.options.layout || {};
            const padding = typeof layout.padding === "object" ? layout.padding : {};
            config.options.layout = { ...layout, padding: { ...padding, top: TOTALS_PADDING } };
        }
        return config;
    },

    _tdbTotalsPlugin() {
        const renderer = this;
        return {
            id: "tdbBarTotals",
            afterDatasetsDraw(chart) {
                const { stacked } = renderer.model.metaData;
                // Barres visibles, regroupées par pile (barres non empilées : une pile par barre)
                const stacks = new Map();
                chart.data.datasets.forEach((dataset, datasetIndex) => {
                    const meta = chart.getDatasetMeta(datasetIndex);
                    if (meta.type !== "bar" || !chart.isDatasetVisible(datasetIndex)) {
                        return;
                    }
                    meta.data.forEach((bar, index) => {
                        const key = stacked ? `${dataset.stack || ""}|${index}` : `${datasetIndex}|${index}`;
                        const stack = stacks.get(key) || { total: 0, x: bar.x, top: Infinity };
                        stack.total += dataset.data[index] || 0;
                        stack.top = Math.min(stack.top, bar.y, bar.base);
                        stacks.set(key, stack);
                    });
                });
                const { ctx } = chart;
                const ticks = chart.scales.y && chart.scales.y.options.ticks;
                ctx.save();
                ctx.font = `bold 11px ${(ticks && ticks.font && ticks.font.family) || "sans-serif"}`;
                ctx.fillStyle = (ticks && ticks.color) || "#495057";
                ctx.textAlign = "center";
                ctx.textBaseline = "bottom";
                for (const { total, x, top } of stacks.values()) {
                    if (total) {
                        // Au-dessus du point de la courbe de la somme d'Odoo (barres empilées)
                        ctx.fillText(renderer._tdbFormat(total), x, top - 8);
                    }
                }
                ctx.restore();
            },
        };
    },
});
