/** @odoo-module **/

import { Component, onMounted, onWillStart, onWillUnmount, xml } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { FormController } from "@web/views/form/form_controller";
import { rpc } from "@web/core/network/rpc";
import { useService } from "@web/core/utils/hooks";
import { mountComponent } from "@web/env";
import { formatFloat } from "@web/core/utils/numbers";
import { View } from "@web/views/view";

// Grille du tableau : 60 colonnes (douzièmes et cinquièmes), lignes de 100 px, écart de 8 px
const GRID_COLUMNS = 60;
const GRID_ROW = 100;
const GRID_GAP = 8;
const GRID_ROW_PITCH = GRID_ROW + GRID_GAP;
// Largeur de la ligne (valeur du champ width) -> nombre de colonnes (comme GRID_WIDTHS côté Python)
const GRID_WIDTHS = { 12: 60, 80: 48, 9: 45, 8: 40, 6: 30, 4: 20, 3: 15, 20: 12, 2: 10 };

// ------------------------------------------------------------------
// Filtre de type Liste : valeur = liste JSON des valeurs cochées (false = « Non renseigné »),
// gardée dans un champ caché .dashboard-filter-input comme les autres filtres
// ------------------------------------------------------------------

function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function listFilterValues(input) {
    try {
        const values = JSON.parse(input.value || "[]");
        return Array.isArray(values) ? values : [];
    } catch {
        return [];
    }
}

/** Texte du bouton : « Tous », la valeur choisie ou « N choisis » */
function refreshListFilterLabel(input, choices) {
    const button = document.querySelector(`.tdb-list-filter-btn[data-filter-id="${input.dataset.filterId}"]`);
    if (!button) {
        return;
    }
    const values = listFilterValues(input);
    let label = "Tous";
    if (values.length === 1) {
        const choice = (choices || []).find((c) => c.value === values[0]);
        label = choice ? choice.label : "1 choisi";
    } else if (values.length > 1 && values.length < (choices || []).length) {
        label = `${values.length} choisis`;
    }
    button.querySelector(".tdb-list-filter-label").textContent = label;
    button.classList.toggle("tdb-list-filter-active", label !== "Tous");
}

/** Croix « Tout afficher » visible seulement si un filtre est actif */
function refreshResetButton() {
    const button = document.getElementById("reset_filters_btn");
    if (button) {
        const active = [...document.querySelectorAll(".dashboard-filter-input")].some((input) => input.value.trim());
        button.classList.toggle("d-none", !active);
    }
}

/** Ouvre la liste à cocher ; onChange appelé à la fermeture si la sélection a changé */
function openListFilterDropdown(button, input, choices, onChange) {
    document.querySelectorAll(".tdb-list-filter-dropdown").forEach((d) => d.close());
    const initial = input.value;
    const selected = listFilterValues(input).map((v) => JSON.stringify(v));
    const dropdown = document.createElement("div");
    dropdown.className = "tdb-list-filter-dropdown dropdown-menu show";
    dropdown.dataset.filterId = input.dataset.filterId;
    dropdown.innerHTML = `
        <label class="dropdown-item d-flex align-items-center gap-2 mb-0 fw-bold">
            <input type="checkbox" class="form-check-input mt-0 tdb-list-filter-all"/>
            <span>Tous</span>
        </label>
        <div class="dropdown-divider my-1"></div>` + (choices || []).map((choice, index) => `
        <label class="dropdown-item d-flex align-items-center gap-2 mb-0">
            <input type="checkbox" class="form-check-input mt-0" data-index="${index}"
                   ${selected.includes(JSON.stringify(choice.value)) ? "checked" : ""}/>
            <span class="${choice.value === false ? "text-muted fst-italic" : ""}">${escapeHtml(choice.label)}</span>
        </label>`).join("");
    const rect = button.getBoundingClientRect();
    dropdown.style.cssText = `position: fixed; top: ${rect.bottom + 2}px; left: ${rect.left}px; z-index: 1060; max-height: 60vh; overflow-y: auto;`;
    // Case « Tous » : cochée si tout est coché, à moitié si une partie seulement
    const allBox = dropdown.querySelector(".tdb-list-filter-all");
    const boxes = [...dropdown.querySelectorAll("input[data-index]")];
    const refreshAllBox = () => {
        const checked = boxes.filter((cb) => cb.checked).length;
        allBox.checked = checked > 0 && checked === boxes.length;
        allBox.indeterminate = checked > 0 && checked < boxes.length;
    };
    refreshAllBox();
    dropdown.addEventListener("change", (ev) => {
        if (ev.target === allBox) {
            const checkAll = !boxes.every((cb) => cb.checked);
            boxes.forEach((cb) => (cb.checked = checkAll));
        }
        refreshAllBox();
        const values = boxes.filter((cb) => cb.checked).map((cb) => choices[cb.dataset.index].value);
        input.value = values.length ? JSON.stringify(values) : "";
        refreshListFilterLabel(input, choices);
    });
    const onOutside = (ev) => {
        if (!dropdown.contains(ev.target) && !button.contains(ev.target)) {
            dropdown.close();
        }
    };
    const onKey = (ev) => {
        if (ev.key === "Escape" || ev.key === "Enter") {
            dropdown.close();
        }
    };
    dropdown.close = () => {
        document.removeEventListener("mousedown", onOutside, true);
        document.removeEventListener("keydown", onKey);
        dropdown.remove();
        if (input.value !== initial && document.body.contains(button)) {
            onChange();
        }
    };
    document.addEventListener("mousedown", onOutside, true);
    document.addEventListener("keydown", onKey);
    document.body.appendChild(dropdown);
}

function tilesOverlap(a, b) {
    return a.ligne < b.ligne + b.h && b.ligne < a.ligne + a.h && a.colonne < b.colonne + b.w && b.colonne < a.colonne + a.w;
}

function sortedTiles(tiles) {
    return [...tiles].sort((a, b) => a.ligne - b.ligne || a.colonne - b.colonne);
}

// Pas de tuile qui dépasse à droite ni de chevauchement : tuile poussée sous celles qu'elle recouvre.
// first : tuile placée en priorité (tuile déposée), les autres dans l'ordre ligne, colonne
function resolveGridLayout(tiles, first = null) {
    const order = sortedTiles(tiles.filter((t) => t !== first));
    if (first) {
        order.unshift(first);
    }
    const placed = [];
    for (const tile of order) {
        tile.colonne = Math.min(Math.max(0, tile.colonne), GRID_COLUMNS - tile.w);
        tile.ligne = Math.max(0, tile.ligne);
        let hits = placed.filter((p) => tilesOverlap(p, tile));
        while (hits.length) {
            tile.ligne = Math.max(...hits.map((p) => p.ligne + p.h));
            hits = placed.filter((p) => tilesOverlap(p, tile));
        }
        placed.push(tile);
    }
}

function tileStyle(tile) {
    return `grid-column: ${tile.colonne + 1} / span ${tile.w}; grid-row: ${tile.ligne + 1} / span ${tile.h}; --tdb-rows: ${tile.h};`;
}

// Composant minimal qui monte une vraie vue Odoo du modèle cible (Kanban, graphique ou tableau croisé) :
// rendu strictement identique à la vue standard (mêmes templates/widgets).
// Kanban : clic sur une carte ouvre la fiche via le callback openRecord.
// Graphique et tableau croisé : réglages de la ligne passés par le contexte (voir graph_patch.js, pivot_patch.js).
class DashboardOdooView extends Component {
    static template = xml`<View t-props="viewProps"/>`;
    static components = { View };
    static props = {
        type: String,
        resModel: String,
        domain: Array,
        context: Object,
        openRecord: { type: Function, optional: true },
        ungroup: { type: Boolean, optional: true },
        orderBy: { type: Array, optional: true },
        limit: { optional: true },
    };

    get viewProps() {
        const props = {
            resModel: this.props.resModel,
            type: this.props.type,
            domain: this.props.domain,
            context: this.props.context,
            // Masque systématiquement le panneau de recherche/statistiques (compteurs, filtres)
            // que certaines vues affichent en haut, pour ne garder que le contenu.
            display: { controlPanel: false, searchPanel: false },
        };
        if (this.props.type !== "kanban") {
            return props;
        }
        props.selectRecord = this.props.openRecord;
        if (this.props.limit) {
            props.limit = this.props.limit;
        }
        if (this.props.orderBy && this.props.orderBy.length) {
            props.orderBy = this.props.orderBy;
        }
        if (this.props.ungroup) {
            // Certaines vues kanban définissent un default_group_by dans leur arch
            // (ex: pipeline CRM groupé par étape). Retirer "groupBy" des searchMenuTypes
            // empêche ce fallback de s'appliquer, même sans group_by explicite.
            props.searchMenuTypes = [];
        }
        return props;
    }
}

export class DashboardFormController extends FormController {
    setup() {
        super.setup();
        this.actionService = useService("action");
        this.notification = useService("notification");
        this.kanbanApps = {};

        onMounted(() => {
            // Vérifier si nous sommes en mode dashboard
            if (this.isDashboard()) {
                this.setupDashboard();
            }
        });

        onWillUnmount(() => {
            this.destroyKanbanApps();
        });
    }

    destroyKanbanApps() {
        for (const app of Object.values(this.kanbanApps)) {
            app.destroy();
        }
        this.kanbanApps = {};
    }

    isDashboard() {
        // Vérification du contexte
        const contextMode = this.props.context?.dashboard_mode;
        
        // Vérification de l'arch (XML de la vue)
        let archMode = false;
        try {
            if (this.props.arch) {
                const arch = this.props.arch;
                // Cas 1: Element XML (DOM) - Cas le plus fréquent en Odoo 16+
                if (typeof arch.getAttribute === 'function') {
                    const className = arch.getAttribute('class');
                    if (className) {
                        archMode = className.includes('o_dashboard_form');
                    }
                }
                // Cas 2: Objet JS avec attrs
                else if (arch.attrs && arch.attrs.class) {
                    archMode = arch.attrs.class.includes('o_dashboard_form');
                }
            }
        } catch(e) {
            // Ignorer les erreurs d'accès à l'arch
        }
        
        return contextMode || archMode;
    }

    async setupDashboard() {
        // Vérifier si l'utilisateur est gestionnaire
        await this.checkUserPermissions();
        
        // Valeurs proposées des filtres de type Liste
        this.listChoices = {};
        const dashboardId = this.model?.root?.resId;
        const hasListFilter = (this.model?.root?.data?.filter_def_ids?.records || [])
            .some((r) => r.data.filter_type === 'list');
        if (dashboardId && hasListFilter) {
            try {
                this.listChoices = await rpc("/tableau_de_bord/get_list_choices/" + dashboardId) || {};
            } catch (error) {
                console.error("[TDB] Valeurs des filtres Liste:", error);
            }
        }

        // Créer les inputs de filtres
        this.createFilterInputs();

        // Charger les filtres mémorisés pour cet utilisateur
        await this.loadSavedFilters();
        document.querySelectorAll('.dashboard-filter-input[data-filter-type="list"]').forEach((input) => {
            refreshListFilterLabel(input, this.listChoices[input.dataset.filterId]);
        });
        refreshResetButton();
        
        // Attendre que le formulaire soit complètement chargé
        setTimeout(() => {
            this.createDashboardLayout();
            this.loadDashboardItems();
        }, 1500);
    }

    createFilterInputs() {
        const record = this.model.root;
        const filterDefs = record?.data?.filter_def_ids?.records || [];
        
        const container = document.getElementById('filter_container');
        if (!container || filterDefs.length === 0) {
            return;
        }

        let html = '';
        
        for (const filterDefRecord of filterDefs) {
            const filterDef = filterDefRecord.data;
            const filterId = filterDefRecord.resId || filterDef.id;
            const filterName = filterDef.name || 'Filtre';
            const filterType = filterDef.filter_type || 'text';

            if (filterType === 'list') {
                html += `
                    <div class="d-inline-flex align-items-center bg-light rounded px-2 py-1" style="border: 1px solid #ced4da;">
                        <span class="text-muted me-1" style="font-size: 12px;">${escapeHtml(filterName)}</span>
                        <button type="button" class="tdb-list-filter-btn" data-filter-id="${filterId}">
                            <span class="tdb-list-filter-label">Tous</span> <i class="fa fa-caret-down"></i>
                        </button>
                        <input type="hidden" class="dashboard-filter-input" id="dashboard_filter_${filterId}"
                               data-filter-id="${filterId}" data-filter-type="list"/>
                    </div>
                `;
                continue;
            }

            const inputType = 'text';
            let placeholder = '';
            let helpContent = '';
            
            if (filterType === 'date') {
                placeholder = 'AAAA, >2025, 2024-01 OU 2024-03...';
                helpContent = `
                    <div style="text-align: left; line-height: 1.6;">
                        <strong style="color: #0066cc; font-size: 1.1em;">📅 FILTRES DE DATE</strong>
                        <hr style="margin: 8px 0;">
                        
                        <strong>🔹 Formats de base :</strong><br>
                        &nbsp;&nbsp;• <code>AAAA</code> : Année complète (ex: 2025)<br>
                        &nbsp;&nbsp;• <code>AAAA-MM</code> : Mois (ex: 2025-03)<br>
                        &nbsp;&nbsp;• <code>AAAA-SXX</code> : Semaine (ex: 2025-S15)<br>
                        &nbsp;&nbsp;• <code>JJ/MM/AAAA</code> : Date exacte (ex: 07/12/2025)<br>
                        &nbsp;&nbsp;• <code>AAAA-MM-JJ</code> : Date ISO (ex: 2025-12-07)<br><br>
                        
                        <strong>🔹 Opérateurs de comparaison :</strong><br>
                        &nbsp;&nbsp;• <code>&gt;2025</code> : Après 2025<br>
                        &nbsp;&nbsp;• <code>&gt;=2025-03</code> : À partir de Mars 2025<br>
                        &nbsp;&nbsp;• <code>&lt;2025</code> : Avant 2025<br>
                        &nbsp;&nbsp;• <code>&lt;=2025-06</code> : Jusqu'à Juin 2025<br><br>
                        
                        <strong>🔹 Opérateurs logiques :</strong><br>
                        &nbsp;&nbsp;• <code>2024-01, 2024-03</code> : Janvier <strong>OU</strong> Mars 2024<br>
                        &nbsp;&nbsp;• <code>2024-01 OU 2024-03</code> : Même résultat<br>
                        &nbsp;&nbsp;• <code>&gt;2024-01 ET &lt;2024-06</code> : Entre Fév et Mai 2024
                    </div>
                `;
            } else {
                placeholder = 'abc, abc*, >100, toto ET tutu...';
                helpContent = `
                    <div style="text-align: left; line-height: 1.6;">
                        <strong style="color: #0066cc; font-size: 1.1em;">🔍 FILTRES DE TEXTE</strong>
                        <hr style="margin: 8px 0;">
                        
                        <strong>🔹 Wildcards (*) :</strong><br>
                        &nbsp;&nbsp;• <code>abc</code> : Contient "abc"<br>
                        &nbsp;&nbsp;• <code>abc*</code> : Commence par "abc"<br>
                        &nbsp;&nbsp;• <code>*abc</code> : Se termine par "abc"<br>
                        &nbsp;&nbsp;• <code>abc*xyz</code> : Commence par "abc" et finit par "xyz"<br><br>
                        
                        <strong>🔹 Opérateurs logiques :</strong><br>
                        &nbsp;&nbsp;• <code>toto, tutu</code> : Contient "toto" <strong>OU</strong> "tutu"<br>
                        &nbsp;&nbsp;• <code>toto OU tutu</code> : Même résultat<br>
                        &nbsp;&nbsp;• <code>toto ET tutu</code> : Contient "toto" <strong>ET</strong> "tutu"<br><br>
                        
                        <strong>🔹 Champs numériques :</strong><br>
                        &nbsp;&nbsp;• <code>100</code> : Égal à 100<br>
                        &nbsp;&nbsp;• <code>&gt;100</code>, <code>&gt;=100</code>, <code>&lt;100</code>, <code>&lt;=100</code><br>
                        &nbsp;&nbsp;• <code>&gt;100 ET &lt;200</code> : Entre 100 et 200<br>
                        &nbsp;&nbsp;• <code>10, 20, 30</code> : Égal à 10 <strong>OU</strong> 20 <strong>OU</strong> 30<br><br>
                        
                        <strong>🔹 Champs booléens :</strong><br>
                        &nbsp;&nbsp;• <code>1, true, vrai, yes, oui</code> : VRAI<br>
                        &nbsp;&nbsp;• <code>0, false, faux, no, non</code> : FAUX
                    </div>
                `;
            }
            
            html += `
                <div class="d-inline-flex align-items-center bg-light rounded px-2 py-1" style="border: 1px solid #ced4da;">
                    <span class="text-muted me-1" style="font-size: 12px;">${filterName}</span>
                    <i class="fa fa-info-circle text-secondary filter-help-icon me-1" 
                       data-filter-id="${filterId}"
                       data-help-content="${helpContent.replace(/"/g, '&quot;')}"
                       title="Aide"
                       style="cursor: pointer; font-size: 10px; opacity: 0.6;"></i>
                    <input type="${inputType}" 
                           class="border-0 bg-transparent dashboard-filter-input" 
                           id="dashboard_filter_${filterId}"
                           data-filter-id="${filterId}"
                           data-filter-type="${filterType}"
                           placeholder="${placeholder}"
                           style="width: 140px; font-size: 12px; outline: none;">
                </div>
            `;
        }
        
        html += `
            <button class="btn btn-primary btn-sm px-3" id="apply_filters_btn" style="font-size: 12px; height: 28px;">
                <i class="fa fa-search"></i>
            </button>
            <button class="btn btn-link btn-sm text-muted px-1 d-none" id="reset_filters_btn" style="font-size: 14px; height: 28px;" title="Tout afficher (remettre les filtres à zéro)">
                <i class="fa fa-times"></i>
            </button>
        `;
        
        container.innerHTML = html;
        
        // Attacher les événements
        setTimeout(() => {
            // Gérer les clics sur les icônes d'aide
            document.querySelectorAll('.filter-help-icon').forEach(icon => {
                icon.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.showFilterHelp(icon);
                });
            });
            
            // Event sur les inputs (touche Enter)
            document.querySelectorAll('.dashboard-filter-input').forEach(input => {
                input.addEventListener('keypress', (e) => {
                    if (e.key === 'Enter') {
                        this.applyFilters();
                    }
                });
            });
            
            // Event sur le bouton
            const applyBtn = document.getElementById('apply_filters_btn');
            if (applyBtn) {
                applyBtn.addEventListener('click', () => {
                    this.applyFilters();
                });
            }

            // Filtres de type Liste : ouverture / fermeture de la liste à cocher
            const listChoices = this.listChoices || {};
            document.querySelectorAll('.tdb-list-filter-btn').forEach(button => {
                button.addEventListener('click', () => {
                    const open = document.querySelector('.tdb-list-filter-dropdown');
                    const sameButton = open && open.dataset.filterId === button.dataset.filterId;
                    if (open) {
                        open.close();
                    }
                    if (!sameButton) {
                        const input = document.getElementById(`dashboard_filter_${button.dataset.filterId}`);
                        openListFilterDropdown(button, input, listChoices[button.dataset.filterId], () => this.applyFilters());
                    }
                });
            });

            // « Tout afficher » : tous les filtres remis à zéro
            const resetBtn = document.getElementById('reset_filters_btn');
            if (resetBtn) {
                resetBtn.addEventListener('click', () => {
                    document.querySelectorAll('.tdb-list-filter-dropdown').forEach(d => d.close());
                    document.querySelectorAll('.dashboard-filter-input').forEach(input => {
                        input.value = '';
                        if (input.dataset.filterType === 'list') {
                            refreshListFilterLabel(input, listChoices[input.dataset.filterId]);
                        }
                    });
                    this.applyFilters();
                });
            }
        }, 100);
    }

    showFilterHelp(icon) {
        // Supprimer toute popup existante
        const existingPopup = document.querySelector('.filter-help-popup');
        if (existingPopup) {
            existingPopup.remove();
        }
        
        const helpContent = icon.dataset.helpContent;
        
        // Créer la popup
        const popup = document.createElement('div');
        popup.className = 'filter-help-popup';
        popup.innerHTML = `
            <div style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); z-index: 9999; display: flex; align-items: center; justify-content: center;" class="filter-help-backdrop">
                <div style="background: white; padding: 20px; border-radius: 8px; max-width: 600px; max-height: 80vh; overflow-y: auto; box-shadow: 0 4px 20px rgba(0,0,0,0.3); position: relative;">
                    <button style="position: absolute; top: 10px; right: 10px; border: none; background: none; font-size: 24px; cursor: pointer; color: #666;" class="filter-help-close">&times;</button>
                    ${helpContent}
                </div>
            </div>
        `;
        
        document.body.appendChild(popup);
        
        // Fermer au clic sur le backdrop ou le bouton X
        popup.querySelector('.filter-help-backdrop').addEventListener('click', (e) => {
            if (e.target.classList.contains('filter-help-backdrop') || e.target.classList.contains('filter-help-close')) {
                popup.remove();
            }
        });
        
        // Fermer avec Escape
        const escapeHandler = (e) => {
            if (e.key === 'Escape') {
                popup.remove();
                document.removeEventListener('keydown', escapeHandler);
            }
        };
        document.addEventListener('keydown', escapeHandler);
    }

    applyFilters() {
        // Collecter toutes les valeurs de filtres (y compris les vides pour les supprimer)
        const filtersDict = {};
        document.querySelectorAll('.dashboard-filter-input').forEach(input => {
            const filterId = input.dataset.filterId;
            const value = input.value.trim();
            // Toujours ajouter au dictionnaire, même si vide (pour supprimer en base)
            filtersDict[filterId] = value;
        });
        
        refreshResetButton();

        // Sauvegarder les filtres
        this.saveFilters(filtersDict);
        
        // Recharger les données
        this.loadDashboardItems();
    }

    async loadSavedFilters() {
        const dashboardId = this.model?.root?.resId;
        if (!dashboardId) return;
        
        try {
            const result = await rpc("/tableau_de_bord/get_saved_filter/" + dashboardId);
            if (result && result.filters) {
                // Peupler les inputs avec les valeurs sauvegardées
                for (const [filterId, value] of Object.entries(result.filters)) {
                    const input = document.getElementById(`dashboard_filter_${filterId}`);
                    if (input) {
                        input.value = value;
                    }
                }
            }
        } catch (error) {
            // Ignorer les erreurs silencieusement
        }
    }

    async saveFilters(filtersDict) {
        const dashboardId = this.model?.root?.resId;
        if (!dashboardId) return;
        
        try {
            await rpc("/tableau_de_bord/save_filter", {
                dashboard_id: dashboardId,
                filters_dict: filtersDict
            });
        } catch (error) {
            // Ignorer les erreurs silencieusement
        }
    }

    getFiltersValues() {
        // Collecter toutes les valeurs de filtres non vides
        const filtersValues = {};
        document.querySelectorAll('.dashboard-filter-input').forEach(input => {
            const filterDefId = input.dataset.filterId;
            const value = input.value.trim();
            if (value) {
                filtersValues[filterDefId] = value;
            }
        });
        return filtersValues;
    }

    async checkUserPermissions() {
        try {
            // Vérifier si l'utilisateur appartient au groupe manager via notre méthode custom
            const result = await rpc("/web/dataset/call_kw/is.tableau.de.bord/check_is_manager", {
                model: 'is.tableau.de.bord',
                method: 'check_is_manager',
                args: [],
                kwargs: {},
            });
            this.isManager = result;
        } catch (error) {
            // En cas d'erreur, considérer l'utilisateur comme non-manager
            this.isManager = false;
        }
    }

    createDashboardLayout() {
        const record = this.model.root;
        if (!record?.data?.line_ids?.records) {
            return;
        }

        const container = document.getElementById('dashboard_container');
        if (!container) {
            return;
        }

        // Détruire les vues Kanban montées avant de reconstruire le DOM des tuiles
        this.destroyKanbanApps();

        // Tuiles de la grille : position et taille en cases, chevauchements résolus (tuile poussée vers le bas)
        this.gridTiles = record.data.line_ids.records.map((lineRecord) => {
            const line = lineRecord.data;
            return {
                lineRecord,
                serverId: lineRecord.resId || line.id || (line._values && line._values.id) || lineRecord.id,
                ligne: line.ligne || 0,
                colonne: line.colonne || 0,
                savedLigne: line.ligne || 0,
                savedColonne: line.colonne || 0,
                w: GRID_WIDTHS[line.width] || 30,
                h: Math.max(1, Math.floor(parseInt(line.height || 400, 10) / 100) || 4),
            };
        });
        resolveGridLayout(this.gridTiles);

        let html = '<div class="o_tdb_grid">';

        for (const tile of sortedTiles(this.gridTiles)) {
            const lineRecord = tile.lineRecord;
            const line = lineRecord.data;
            const serverLineId = tile.serverId;

            // Boutons d'édition uniquement pour les gestionnaires
            let editButtons = '';
            if (this.isManager) {
                editButtons = `
                    <a href="#" class="btn btn-sm btn-outline-info edit-line-link" data-line-id="${serverLineId}" title="Modifier la ligne du tableau de bord">
                        <i class="fa fa-pencil"></i>
                    </a>
                `;
            }
            
            

            


            html += `
                <div class="o_tdb_tile" data-tile-id="${lineRecord.id}" style="${tileStyle(tile)}">
                    <div class="card h-100">
                        <div class="card-header d-flex justify-content-between align-items-start">
                            <div style="min-width: 0; flex: 1;">
                                <h5 class="card-title mb-0" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${line.name || 'Sans nom'}">${line.name || 'Sans nom'}</h5>
                            </div>
                            <div class="d-flex gap-2 o_tdb_line_actions">
                                <a href="#" class="btn btn-sm btn-outline-primary open-filter-link" data-line-id="${serverLineId}" title="Ouvrir la recherche complète en plein écran">
                                    <i class="fa fa-expand"></i>
                                </a>
                                ${editButtons}
                            </div>
                        </div>
                        <div class="card-body p-0">
                            <div id="dashboard_item_${lineRecord.id}" class="dashboard-item h-100 d-flex align-items-center justify-content-center">
                                <div class="spinner-border text-primary" role="status">
                                    <span class="visually-hidden">Chargement...</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }



        
        html += '</div>';
    container.innerHTML = html;
    this.gridElement = container.querySelector('.o_tdb_grid');
    if (this.isManager) {
        this.setupArrange();
    }

    // Ajouter les gestionnaires d'événements
    setTimeout(() => {
        this.attachOpenFilterLinks();
        // Boutons d'édition uniquement pour les gestionnaires
        if (this.isManager) {
            this.attachEditLineLinks();
        }
    }, 100);
    }

    // ------------------------------------------------------------------
    // « Disposer » : déplacement des tuiles à la souris (gestionnaires)
    // ------------------------------------------------------------------

    setupArrange() {
        const filterContainer = document.getElementById('filter_container');
        if (filterContainer && !document.getElementById('tdb_arrange_btn')) {
            const button = document.createElement('button');
            button.id = 'tdb_arrange_btn';
            button.className = 'btn btn-secondary btn-sm ms-auto';
            button.style.fontSize = '12px';
            button.title = 'Déplacer les tuiles à la souris';
            button.innerHTML = '<i class="fa fa-th"></i> Disposer';
            button.addEventListener('click', () => this.toggleArrange(button));
            filterContainer.appendChild(button);
        }
        const grid = this.gridElement;
        grid.addEventListener('dragstart', (ev) => this.onTileDragStart(ev));
        grid.addEventListener('dragover', (ev) => this.onGridDragOver(ev));
        grid.addEventListener('drop', (ev) => this.onGridDrop(ev));
        grid.addEventListener('dragend', () => this.endTileDrag());
    }

    toggleArrange(button) {
        this.arranging = !this.arranging;
        button.classList.toggle('btn-primary', this.arranging);
        button.classList.toggle('btn-secondary', !this.arranging);
        button.innerHTML = this.arranging ? '<i class="fa fa-check"></i> Terminer' : '<i class="fa fa-th"></i> Disposer';
        this.gridElement.classList.toggle('o_tdb_arranging', this.arranging);
        for (const el of this.gridElement.querySelectorAll('.o_tdb_tile')) {
            el.draggable = this.arranging;
        }
        this.updateGridHeight();
    }

    // En disposition : 2 lignes vides sous les tuiles pour pouvoir y déposer
    updateGridHeight() {
        const bottom = Math.max(0, ...this.gridTiles.map((t) => t.ligne + t.h));
        this.gridElement.style.minHeight = this.arranging ? `${(bottom + 2) * GRID_ROW_PITCH}px` : '';
    }

    onTileDragStart(ev) {
        const el = ev.target.closest && ev.target.closest('.o_tdb_tile');
        if (!this.arranging || !el) {
            return;
        }
        const tile = this.gridTiles.find((t) => String(t.lineRecord.id) === el.dataset.tileId);
        const rect = el.getBoundingClientRect();
        // Point saisi dans la tuile : la tuile suit la souris depuis ce point
        this.drag = { tile, el, offsetX: ev.clientX - rect.left, offsetY: ev.clientY - rect.top };
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', el.dataset.tileId);
        el.classList.add('o_tdb_dragging');
    }

    // Case visée (ligne, colonne) d'après la position de la souris
    dropCell(ev) {
        const { tile, offsetX, offsetY } = this.drag;
        const rect = this.gridElement.getBoundingClientRect();
        const columnPitch = (rect.width + GRID_GAP) / GRID_COLUMNS;
        const colonne = Math.round((ev.clientX - offsetX - rect.left) / columnPitch);
        const ligne = Math.round((ev.clientY - offsetY - rect.top) / GRID_ROW_PITCH);
        return {
            ligne: Math.max(0, ligne),
            colonne: Math.min(Math.max(0, colonne), GRID_COLUMNS - tile.w),
        };
    }

    onGridDragOver(ev) {
        if (!this.drag) {
            return;
        }
        ev.preventDefault();
        ev.dataTransfer.dropEffect = 'move';
        const cell = this.dropCell(ev);
        let marker = this.gridElement.querySelector('.o_tdb_drop_marker');
        if (!marker) {
            marker = document.createElement('div');
            marker.className = 'o_tdb_drop_marker';
            this.gridElement.appendChild(marker);
        }
        marker.style.cssText = tileStyle({ ...this.drag.tile, ...cell });
    }

    async onGridDrop(ev) {
        if (!this.drag) {
            return;
        }
        ev.preventDefault();
        const cell = this.dropCell(ev);
        const tile = this.drag.tile;
        this.endTileDrag();
        if (tile.ligne === cell.ligne && tile.colonne === cell.colonne) {
            return;
        }
        tile.ligne = cell.ligne;
        tile.colonne = cell.colonne;
        // Tuile déposée prioritaire, les tuiles qu'elle recouvre sont poussées vers le bas
        resolveGridLayout(this.gridTiles, tile);
        this.applyGridLayout();
        const positions = this.gridTiles
            .filter((t) => t.ligne !== t.savedLigne || t.colonne !== t.savedColonne)
            .map((t) => [t.serverId, t.ligne, t.colonne]);
        if (!positions.length) {
            return;
        }
        try {
            await this.orm.call('is.tableau.de.bord.line', 'save_grid_positions', [positions]);
            for (const t of this.gridTiles) {
                t.savedLigne = t.ligne;
                t.savedColonne = t.colonne;
            }
        } catch (error) {
            this.notification.add("Positions non enregistrées : " + (error.message || error), { type: 'danger' });
        }
    }

    endTileDrag() {
        if (this.drag) {
            this.drag.el.classList.remove('o_tdb_dragging');
        }
        this.drag = null;
        const marker = this.gridElement && this.gridElement.querySelector('.o_tdb_drop_marker');
        if (marker) {
            marker.remove();
        }
    }

    // Position des tuiles et ordre du DOM (ordre utilisé sur petit écran) sans reconstruire les tuiles
    applyGridLayout() {
        for (const tile of sortedTiles(this.gridTiles)) {
            const el = this.gridElement.querySelector(`.o_tdb_tile[data-tile-id="${tile.lineRecord.id}"]`);
            if (el) {
                el.style.cssText = tileStyle(tile);
                this.gridElement.appendChild(el);
            }
        }
        this.updateGridHeight();
    }

    attachOpenFilterLinks() {
        const links = document.querySelectorAll('.open-filter-link');
        
        links.forEach(link => {
            link.addEventListener('click', async (e) => {
                e.preventDefault();
                const lineId = parseInt(link.dataset.lineId);
                
                if (!lineId) {
                    return;
                }
                
                await this.openFilterFullScreen(lineId);
            });
        });
    }

    attachEditLineLinks() {
        const links = document.querySelectorAll('.edit-line-link');
        
        links.forEach(link => {
            link.addEventListener('click', async (e) => {
                e.preventDefault();
                const lineId = parseInt(link.dataset.lineId);
                
                if (!lineId) {
                    return;
                }
                
                await this.editLine(lineId);
            });
        });
    }

    async openFilterFullScreen(lineId) {
        try {
            // Collecter les valeurs actuelles des filtres de l'entête du tableau de bord
            const filtersValues = {};
            document.querySelectorAll('.dashboard-filter-input').forEach(input => {
                const filterId = input.dataset.filterId;
                const value = input.value ? input.value.trim() : '';
                if (filterId && value) {
                    filtersValues[filterId] = value;
                }
            });

            // Appeler le route contrôleur qui gère déjà le parsing des filtres
            const result = await rpc("/tableau_de_bord/open_filter_fullscreen", {
                line_id: lineId,
                filters_values: filtersValues,
            });
            
            if (result && result.type) {
                await this.actionService.doAction(result);
            }
            
        } catch (error) {
            console.error("[TDB] Erreur lors de l'ouverture du filtre:", error);
        }
    }

    async editLine(lineId) {
        try {
            // Ouvrir le formulaire de la ligne en plein écran avec la vue dédiée
            await this.actionService.doAction({
                type: 'ir.actions.act_window',
                name: 'Modifier la ligne du tableau de bord',
                res_model: 'is.tableau.de.bord.line',
                res_id: lineId,
                views: [[false, 'form']],
                view_mode: 'form',
                target: 'current',
                context: {
                    'form_view_ref': 'is_tableau_de_bord18.view_is_tableau_de_bord_line_edit_form'
                }
            });
            
        } catch (error) {
            console.error("[TDB] Erreur lors de l'édition de la ligne:", error);
        }
    }

    async loadDashboardItems() {
        const record = this.model.root;
        if (!record?.data?.line_ids?.records) return;

    for (const lineRecord of record.data.line_ids.records) {
            const line = lineRecord.data;
            // Utiliser l'id serveur de la ligne si disponible pour le backend (overrides)
            const serverLineId = lineRecord.resId || line.id || (line._values && line._values.id) || lineRecord.id;
            const overrides = {
                display_mode: line.display_mode,
                graph_chart_type: line.graph_chart_type,
                graph_aggregator: line.graph_aggregator,
                graph_show_legend: line.graph_show_legend,
                show_data_title: line.show_data_title,
                show_record_count: line.show_record_count,
                // Pour les graphiques, envoyer aussi graph_measure et graph_groupbys
                graph_measure: line.graph_measure,
                graph_groupbys: line.graph_groupbys,
                // Pour les pivots
                pivot_row_groupby: line.pivot_row_groupby,
                pivot_column_groupby: line.pivot_col_groupby,
                pivot_measures: line.pivot_measure,
                pivot_sort_by: line.pivot_sort_by,
                pivot_sort_order: line.pivot_sort_order,
                // Pour les listes groupées
                list_groupby: line.list_groupby,
            };
            await this.loadLineData(lineRecord.id, serverLineId, overrides);
        }
    }

    async loadLineData(lineId, backendLineId, overrides) {
        try {
            const lid = backendLineId || lineId;

            // Collecter les valeurs des filtres
            const filtersValues = this.getFiltersValues();

            const data = await rpc("/tableau_de_bord/get_line_data/" + lid, {
                overrides,
                filters_values: filtersValues
            });
            this.renderFilterData(lineId, data);
        } catch (error) {
            this.renderError(lineId, "Erreur lors du chargement des données: " + error.message);
        }
    }

    renderFilterData(lineId, data) {
        const container = document.getElementById(`dashboard_item_${lineId}`);
        if (!container) {
            return;
        }

        // Si la tuile n'est plus une vue Odoo montée (changement de mode), détruire la vue montée précédemment
        if (!['kanban', 'pivot', 'graph'].includes(data.type) && this.kanbanApps[lineId]) {
            this.kanbanApps[lineId].destroy();
            delete this.kanbanApps[lineId];
        }

        if (data.error) {
            this.renderError(lineId, data.error);
            return;
        }

        switch (data.type) {
            case 'list':
                this.renderListData(container, data);
                break;
            case 'graph':
            case 'pivot':
                this.renderReportView(lineId, container, data);
                break;
            case 'kanban':
                this.renderKanbanData(lineId, container, data);
                break;
            case 'kpi':
                this.renderKpiData(container, data);
                break;
            default:
                this.renderError(lineId, "Type de données non supporté: " + data.type);
        }
    }

    async renderKanbanData(lineId, container, data) {
        if (this.kanbanApps[lineId]) {
            this.kanbanApps[lineId].destroy();
            delete this.kanbanApps[lineId];
        }

        container.innerHTML = '';
        container.className = "dashboard-item h-100 o_kanban_dashboard_tile";

        try {
            const app = await mountComponent(DashboardOdooView, container, {
                env: this.env,
                props: {
                    type: "kanban",
                    resModel: data.model,
                    domain: data.domain || [],
                    context: data.context || {},
                    ungroup: !!data.ungroup,
                    orderBy: data.order_by || [],
                    limit: data.limit || null,
                    openRecord: (resId) => this.openKanbanRecord(data.model, resId),
                },
            });
            this.kanbanApps[lineId] = app;
        } catch (error) {
            this.renderError(lineId, "Erreur lors de l'affichage du Kanban: " + error.message);
        }
    }

    // Vue graphique ou tableau croisé d'Odoo (data.type), réglages de la ligne dans le contexte
    async renderReportView(lineId, container, data) {
        if (this.kanbanApps[lineId]) {
            this.kanbanApps[lineId].destroy();
            delete this.kanbanApps[lineId];
        }

        container.innerHTML = '';
        container.className = `dashboard-item h-100 o_${data.type}_dashboard_tile`;

        try {
            const app = await mountComponent(DashboardOdooView, container, {
                env: this.env,
                props: {
                    type: data.type,
                    resModel: data.model,
                    domain: data.domain || [],
                    context: data.context || {},
                },
            });
            this.kanbanApps[lineId] = app;
        } catch (error) {
            const label = data.type === 'graph' ? "du graphique" : "du tableau croisé";
            this.renderError(lineId, `Erreur lors de l'affichage ${label}: ` + error.message);
        }
    }

    // Indicateur : un chiffre en gros, texte dessous, couleur selon la valeur ; clic = plein écran en liste
    renderKpiData(container, data) {
        const value = this.formatKpiValue(data);
        const integer = (number) => formatFloat(number || 0, { digits: [16, 0] });
        const decimal = (number) => formatFloat(number || 0, { trailingZeros: false });
        let text = data.text || '';
        if (text) {
            text = text
                .replaceAll('{count}', integer(data.count))
                .replaceAll('{value}', value)
                .replaceAll('{numerator}', decimal(data.numerator))
                .replaceAll('{denominator}', decimal(data.denominator))
                .replaceAll('{periods}', integer(data.periods));
        } else if (data.show_count) {
            text = `${integer(data.count)} ${data.count === 1 ? 'enregistrement' : 'enregistrements'}`;
        }

        // Plages triées par valeur (vide en premier) : la dernière dont le début est atteint
        let color = null;
        if (data.value !== null && data.value !== undefined) {
            for (const range of data.ranges || []) {
                if (range.from === null || data.value >= range.from) {
                    color = range.color;
                }
            }
        }

        container.innerHTML = '';
        container.className = "dashboard-item h-100 o_kpi_dashboard_tile";
        container.title = "Ouvrir la liste des enregistrements";
        const valueEl = document.createElement('div');
        valueEl.className = 'o_kpi_value';
        valueEl.textContent = value;
        if (color) {
            valueEl.style.color = color;
        }
        container.appendChild(valueEl);
        if (text) {
            const textEl = document.createElement('div');
            textEl.className = 'o_kpi_text text-muted';
            textEl.textContent = text;
            container.appendChild(textEl);
        }
        container.onclick = () => this.openFilterFullScreen(data.line_id);
    }

    formatKpiValue(data) {
        const value = data.value;
        if (value === null || value === undefined) {
            return '–';
        }
        if (data.kind === 'ratio') {
            return `${formatFloat(value, { digits: [16, 1], trailingZeros: false })} %`;
        }
        let text;
        const million = Math.abs(value) >= 1000000;
        if (million) {
            text = `${formatFloat(value / 1000000, { digits: [16, 2] })} M`;
        } else if (data.kind === 'float' && Math.abs(value) < 100) {
            text = formatFloat(value, { digits: [16, 1], trailingZeros: false });
        } else {
            text = formatFloat(Math.round(value), { digits: [16, 0] });
        }
        if (data.kind === 'monetary' && data.currency) {
            const { symbol, position } = data.currency;
            if (position === 'before') {
                return `${symbol} ${text}`;
            }
            return million ? `${text}${symbol}` : `${text} ${symbol}`;
        }
        return text;
    }

    openKanbanRecord(resModel, resId) {
        this.actionService.doAction({
            type: 'ir.actions.act_window',
            res_model: resModel,
            res_id: resId,
            views: [[false, 'form']],
            target: 'current',
        });
    }

    renderListData(container, data) {
        if (!data.data || data.data.length === 0) {
            container.innerHTML = '<div class="alert alert-info m-2">Aucune donnée à afficher</div>';
            return;
        }
        
        // Filtrer les champs invalides
        const validFields = (data.fields || []).filter(f => f !== null && f !== undefined);
        
        if (validFields.length === 0) {
            container.innerHTML = '<div class="alert alert-warning m-2">Aucun champ à afficher</div>';
            return;
        }
        
        // Détecter si c'est une liste groupée
        const isGrouped = data.is_grouped === true;
        
        let html = '<div class="table-responsive h-100"><table class="table table-sm mb-0">';
        
        // En-têtes
        html += '<thead class="table-light"><tr>';
        for (const f of validFields) {
            const label = typeof f === 'string' ? f : (f?.string || f?.name || 'Sans nom');
            const fieldType = f?.type || 'char';
            const isNumeric = ['integer', 'float', 'monetary'].includes(fieldType);
            const isAggregate = f?.is_aggregate === true;
            const alignClass = isNumeric ? 'text-end' : '';
            // Style spécial pour les colonnes d'agrégation
            const headerStyle = isAggregate ? 'background-color: #e3f2fd;' : '';
            html += `<th class="${alignClass}" style="white-space: nowrap; font-size: 0.875rem; overflow: hidden; text-overflow: ellipsis; max-width: 200px; padding: 0.25rem 0.5rem; ${headerStyle}" title="${label}">${label}</th>`;
        }
        html += '</tr></thead>';
        
        // Données
        html += '<tbody>';
        for (const row of data.data) {
            // Détecter si c'est une ligne d'en-tête de groupe (total de niveau 1)
            const isGroupHeader = row._is_group_header === true;
            const groupLevel = row._group_level || 1;
            
            // Style de la ligne selon le niveau
            let rowClass = '';
            let rowStyle = '';
            if (isGroupHeader) {
                // Ligne de total de groupe : fond coloré et texte en gras
                rowClass = 'table-primary';
                rowStyle = 'font-weight: 600;';
            } else if (groupLevel === 2) {
                // Ligne de détail niveau 2 : légèrement indentée visuellement
                rowStyle = 'background-color: #fafbfc;';
            }
            
            html += `<tr class="${rowClass}" style="${rowStyle}">`;
            for (const f of validFields) {
                const name = typeof f === 'string' ? f : (f?.name || '');
                const fieldType = f?.type || 'char';
                const digits = f?.digits;
                const isAggregate = f?.is_aggregate === true;
                const isGroupby = f?.is_groupby === true;
                let val = row[name];
                let displayVal = '';
                let alignClass = '';
                let cellStyle = '';
                
                // Style spécial pour les cellules d'agrégation
                if (isAggregate && !isGroupHeader) {
                    cellStyle = 'background-color: #f5faff;';
                }
                
                // Traitement selon le type de champ
                if (fieldType === 'integer' && val !== null && val !== undefined && val !== false && val !== '') {
                    // Entier avec séparateur de milliers
                    alignClass = 'text-end';
                    displayVal = parseInt(val).toLocaleString('fr-FR');
                } else if ((fieldType === 'float' || fieldType === 'monetary') && val !== null && val !== undefined && val !== false && val !== '') {
                    // Décimal avec séparateur de milliers et respect des décimales
                    alignClass = 'text-end';
                    const numDigits = digits !== undefined ? digits : 2;
                    displayVal = parseFloat(val).toLocaleString('fr-FR', {
                        minimumFractionDigits: numDigits,
                        maximumFractionDigits: numDigits
                    });
                } else if (Array.isArray(val)) {
                    // many2one: [id, display]
                    displayVal = val.length > 1 ? val[1] : val[0];
                } else if (val && typeof val === 'object') {
                    // divers formats -> stringify propre
                    displayVal = val.display_name || val.name || JSON.stringify(val);
                } else if (val !== null && val !== undefined && val !== false) {
                    // Valeur simple
                    displayVal = val;
                }
                
                html += `<td class="${alignClass}" style="${cellStyle}">${displayVal}</td>`;
            }
            html += '</tr>';
        }
        html += '</tbody>';
        
        html += `</table></div>`;
        
        // Afficher le compteur seulement si show_record_count est True
        if (data.show_record_count !== false && data.count !== undefined) {
            const countLabel = isGrouped ? 'Total enregistrements' : 'Total';
            html += `<div class="text-muted small p-2 border-top">${countLabel}: ${data.count} enregistrement(s)</div>`;
        }
        
        container.innerHTML = html;
        container.className = "dashboard-item h-100 d-flex flex-column";
    }

    formatNumber(value) {
        if (value === null || value === undefined) return '0';
        // Formater avec séparateur de milliers en nombres entiers uniquement
        const num = parseFloat(value);
        if (isNaN(num)) return value;
        // Arrondir à l'entier le plus proche
        const rounded = Math.round(num);
        return rounded.toLocaleString('fr-FR');
    }

    renderError(lineId, message) {
        const container = document.getElementById(`dashboard_item_${lineId}`);
        if (container) {
            container.innerHTML = `<div class="alert alert-warning m-2 h-100 d-flex align-items-center justify-content-center text-center">${message}</div>`;
            container.className = "dashboard-item h-100";
        }
    }
}

// Enregistrer le contrôleur personnalisé pour remplacer le contrôleur form standard
// quand nous sommes en mode dashboard
const originalFormController = registry.category("views").get("form");

registry.category("views").add("form", {
    ...originalFormController,
    Controller: class extends originalFormController.Controller {
        setup() {
            // Toujours initialiser le contrôleur parent
            super.setup();
            // Puis si dashboard, déclencher la logique spécifique
            if (this.isDashboard()) {
                try {
                    DashboardFormController.prototype.setup.call(this);
                } catch (e) {
                    console.error("Erreur setup dashboard:", e);
                }
            }
        }

        isDashboard() {
            // Vérification du contexte
            const contextMode = this.props.context?.dashboard_mode;
            
            // Vérification de l'arch (XML de la vue)
            let archMode = false;
            try {
                if (this.props.arch) {
                    const arch = this.props.arch;
                    // Cas 1: Element XML (DOM)
                    if (typeof arch.getAttribute === 'function') {
                        const className = arch.getAttribute('class');
                        if (className) {
                            archMode = className.includes('o_dashboard_form');
                        }
                    }
                    // Cas 2: Objet JS avec attrs
                    else if (arch.attrs && arch.attrs.class) {
                        archMode = arch.attrs.class.includes('o_dashboard_form');
                    }
                }
            } catch(e) {
                // Ignorer les erreurs
            }
            
            return contextMode || archMode;
        }
        
        // Déléguer les autres méthodes si nécessaire
        async checkUserPermissions() {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.checkUserPermissions.call(this);
            }
        }
        
        async setupDashboard() {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.setupDashboard.call(this);
            }
        }
        
        createFilterInputs() {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.createFilterInputs.call(this);
            }
        }
        
        showFilterHelp(icon) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.showFilterHelp.call(this, icon);
            }
        }
        
        applyFilters() {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.applyFilters.call(this);
            }
        }
        
        async loadSavedFilters() {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.loadSavedFilters.call(this);
            }
        }
        
        async saveFilters(filtersDict) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.saveFilters.call(this, filtersDict);
            }
        }
        
        getFiltersValues() {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.getFiltersValues.call(this);
            }
            return {};
        }
        
        createDashboardLayout() {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.createDashboardLayout.call(this);
            }
        }
        
        async loadDashboardItems() {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.loadDashboardItems.call(this);
            }
        }
        
        async loadLineData(lineId, backendLineId, overrides) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.loadLineData.call(this, lineId, backendLineId, overrides);
            }
        }
        
        renderFilterData(lineId, data) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.renderFilterData.call(this, lineId, data);
            }
        }
        
        renderListData(container, data) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.renderListData.call(this, container, data);
            }
        }
        
        async renderReportView(lineId, container, data) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.renderReportView.call(this, lineId, container, data);
            }
        }

        async renderKanbanData(lineId, container, data) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.renderKanbanData.call(this, lineId, container, data);
            }
        }

        renderKpiData(container, data) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.renderKpiData.call(this, container, data);
            }
        }

        formatKpiValue(data) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.formatKpiValue.call(this, data);
            }
        }

        // Grille et « Disposer »
        setupArrange() {
            return DashboardFormController.prototype.setupArrange.call(this);
        }

        toggleArrange(button) {
            return DashboardFormController.prototype.toggleArrange.call(this, button);
        }

        updateGridHeight() {
            return DashboardFormController.prototype.updateGridHeight.call(this);
        }

        onTileDragStart(ev) {
            return DashboardFormController.prototype.onTileDragStart.call(this, ev);
        }

        dropCell(ev) {
            return DashboardFormController.prototype.dropCell.call(this, ev);
        }

        onGridDragOver(ev) {
            return DashboardFormController.prototype.onGridDragOver.call(this, ev);
        }

        onGridDrop(ev) {
            return DashboardFormController.prototype.onGridDrop.call(this, ev);
        }

        endTileDrag() {
            return DashboardFormController.prototype.endTileDrag.call(this);
        }

        applyGridLayout() {
            return DashboardFormController.prototype.applyGridLayout.call(this);
        }

        openKanbanRecord(resModel, resId) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.openKanbanRecord.call(this, resModel, resId);
            }
        }

        destroyKanbanApps() {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.destroyKanbanApps.call(this);
            }
        }

        renderError(lineId, message) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.renderError.call(this, lineId, message);
            }
        }
        
        attachOpenFilterLinks() {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.attachOpenFilterLinks.call(this);
            }
        }
        
        attachEditLineLinks() {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.attachEditLineLinks.call(this);
            }
        }
        
        async openFilterFullScreen(lineId) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.openFilterFullScreen.call(this, lineId);
            }
        }
        
        async editLine(lineId) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.editLine.call(this, lineId);
            }
        }
        
        formatNumber(value) {
            if (this.isDashboard()) {
                return DashboardFormController.prototype.formatNumber.call(this, value);
            }
            // Fallback si pas en mode dashboard
            if (value === null || value === undefined) return '0';
            const num = parseFloat(value);
            if (isNaN(num)) return value;
            if (Number.isInteger(num)) {
                return num.toLocaleString('fr-FR');
            }
            return num.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        }
    }
}, { force: true });
