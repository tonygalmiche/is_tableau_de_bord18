/** @odoo-module **/

// Anneau avec la valeur au centre (D7) : type de graphique « Anneau » de la ligne, ouvert en camembert
// dans la vue graphique d'Odoo (clé de contexte is_tdb_graph.doughnut). Camemberts d'Odoo inchangés.
//   anneau : trou au centre (cutout de Chart.js)
//   centre : total de la mesure (parts visibles, celles masquées par la légende retirées), au format
//            de la vue ; taille du texte adaptée au trou de l'anneau
//   texte sous le total (option, champ « Texte sous le chiffre » de la ligne, clé is_tdb_graph.center_text)
//   légende : pourcentage et valeur de chaque part visible ; montants avec la devise (mesure monétaire)

import { patch } from "@web/core/utils/patch";
import { _t } from "@web/core/l10n/translation";
import { formatFloat } from "@web/core/utils/numbers";
import { GraphRenderer } from "@web/views/graph/graph_renderer";

// Taille du trou (part du rayon) et taille maximale du texte au centre
const CUTOUT = "55%";
const MAX_FONT_SIZE = 28;
const MIN_FONT_SIZE = 9;

patch(GraphRenderer.prototype, {
    getChartConfig() {
        const config = super.getChartConfig(...arguments);
        const options = this.model._getTdbOptions && this.model._getTdbOptions();
        if (options && options.doughnut && config.type === "pie") {
            config.options.cutout = CUTOUT;
            config.plugins = [...(config.plugins || []), this._tdbDoughnutCenterPlugin(options.center_text || "")];
        }
        return config;
    },

    // Total des parts visibles (sans la part fictive « Pas de données » d'Odoo)
    _tdbDoughnutTotal(chart, noData) {
        const dataset = chart.data.datasets[0];
        let total = 0;
        if (dataset) {
            dataset.data.forEach((value, index) => {
                const label = dataset.trueLabels && dataset.trueLabels[index];
                if (String(label) !== noData && chart.getDataVisibility(index)) {
                    total += value || 0;
                }
            });
        }
        return total;
    },

    // Légende de l'anneau : pourcentage et valeur de chaque part visible, ex. « GP  23,9 % · 166 »
    getLegendOptions() {
        const legendOptions = super.getLegendOptions(...arguments);
        const options = this.model._getTdbOptions && this.model._getTdbOptions();
        const { mode } = this.model.metaData;
        if (!options || !options.doughnut || mode !== "pie" || !legendOptions.labels
            || !legendOptions.labels.generateLabels) {
            return legendOptions;
        }
        const generateLabels = legendOptions.labels.generateLabels;
        const noData = String(_t("No data"));
        legendOptions.labels.generateLabels = (chart) => {
            const total = this._tdbDoughnutTotal(chart, noData);
            const dataset = chart.data.datasets[0];
            return generateLabels(chart).map((item) => {
                const value = dataset && dataset.data[item.index];
                const label = dataset && dataset.trueLabels && dataset.trueLabels[item.index];
                if (!total || item.hidden || !value || String(label) === noData) {
                    return item;
                }
                const percent = formatFloat((100 * value) / total, { digits: [16, 1] });
                item.text = `${item.text}  ${percent} % · ${this._tdbFormat(value)}`;
                return item;
            });
        };
        return legendOptions;
    },

    _tdbDoughnutCenterPlugin(centerText) {
        const renderer = this;
        // Comparaison en texte : _t peut renvoyer une traduction différée (objet)
        const noData = String(_t("No data"));
        return {
            id: "tdbDoughnutCenter",
            afterDatasetsDraw(chart) {
                const dataset = chart.data.datasets[0];
                const meta = chart.getDatasetMeta(0);
                const arc = meta && meta.data && meta.data[0];
                if (!dataset || !arc || !arc.innerRadius) {
                    return;
                }
                const total = renderer._tdbDoughnutTotal(chart, noData);
                if (!total) {
                    return;
                }
                const text = renderer._tdbFormat(total);
                const { ctx } = chart;
                const ticksFont = chart.options.font || {};
                const family = ticksFont.family || "sans-serif";
                // Plus grande taille qui tient dans le trou (largeur ≈ 80 % du diamètre intérieur)
                const maxWidth = arc.innerRadius * 2 * 0.8;
                let size = Math.min(MAX_FONT_SIZE, Math.floor(arc.innerRadius * 0.5));
                ctx.save();
                ctx.font = `bold ${size}px ${family}`;
                while (size > MIN_FONT_SIZE && ctx.measureText(text).width > maxWidth) {
                    size -= 1;
                    ctx.font = `bold ${size}px ${family}`;
                }
                const color = (chart.options.color && typeof chart.options.color === "string")
                    ? chart.options.color : "#495057";
                ctx.fillStyle = color;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                if (!centerText) {
                    ctx.fillText(text, arc.x, arc.y);
                    ctx.restore();
                    return;
                }
                // Total un peu au-dessus du centre, texte de la ligne en dessous, plus petit et plus clair
                let smallSize = Math.max(MIN_FONT_SIZE, Math.round(size * 0.45));
                ctx.font = `${smallSize}px ${family}`;
                while (smallSize > MIN_FONT_SIZE && ctx.measureText(centerText).width > maxWidth) {
                    smallSize -= 1;
                    ctx.font = `${smallSize}px ${family}`;
                }
                const gap = Math.round(size * 0.15);
                const blockHeight = size + gap + smallSize;
                const top = arc.y - blockHeight / 2;
                ctx.font = `bold ${size}px ${family}`;
                ctx.fillText(text, arc.x, top + size / 2);
                ctx.font = `${smallSize}px ${family}`;
                ctx.globalAlpha = 0.75;
                ctx.fillText(centerText, arc.x, top + size + gap + smallSize / 2);
                ctx.restore();
            },
        };
    },
});
