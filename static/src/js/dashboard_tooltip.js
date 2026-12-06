/** @odoo-module **/

// Infobulle des vignettes de « Mes tableaux de bord » : widget du champ tooltip_info (JSON calculé).
// Les attributs data-tooltip* sont interdits dans l'arch des vues : le widget pose une zone transparente
// sur toute la vignette, qui porte l'infobulle d'Odoo (gabarit is_tableau_de_bord18.DashboardTooltip).
// Le clic remonte à la vignette (ouverture du tableau inchangée).

import { Component, xml } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { standardFieldProps } from "@web/views/fields/standard_field_props";

export class DashboardTooltipZone extends Component {
    static template = xml`
        <div class="o_tdb_tooltip_zone"
             data-tooltip-template="is_tableau_de_bord18.DashboardTooltip"
             t-att-data-tooltip-info="props.record.data[props.name] or '{}'"/>`;
    static props = { ...standardFieldProps };
}

registry.category("fields").add("tdb_dashboard_tooltip", {
    component: DashboardTooltipZone,
    supportedTypes: ["char"],
});
