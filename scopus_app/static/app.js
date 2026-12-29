/**
 * Frontend Application & Aesthetic SVG/Canvas Visualization Engine
 * for Scopus Scientometrics Studio.
 */

const STATE = {
  settings: {},
  subjectAreas: [],
  institutions: [],
  comparisonRuns: [],
  harvestDatasets: [],
  activeComparison: null, // { run, items }
  activeDataset: null,    // { dataset, publications }
  activeWordcloud: [],    // [{ text, value }]
  selectedInstSet: new Set(),
  selectedMonthSet: new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
  activeJobId: null,
  jobPollTimer: null,
};

// Curated Color Palettes matching R packages (ggpomological/Bears, Solarized, RColorBrewer, Viridis)
const PALETTES = {
  pomological: [
    "#c89d7c", "#4b3832", "#6e2625", "#5a4f48", "#3b2f2f",
    "#854442", "#9e5a3c", "#b85d19", "#657459", "#4f6d7a",
    "#be9b7b", "#8c6d53", "#7a6f64", "#8b7d6b", "#c38d9e",
    "#5c6b73", "#9b6a6c", "#b09880", "#d4a373", "#7f5539"
  ],
  solarized: [
    "#b58900", "#cb4b16", "#dc322f", "#d33682", "#6c71c4",
    "#268bd2", "#2aa198", "#859900"
  ],
  paired: [
    "#ff7f00", "#1f78b4", "#33a02c", "#e31a1c", "#6a3d9a",
    "#a6cee3", "#b2df8a", "#fb9a99", "#fdbf6f", "#cab2d6"
  ],
  set2: [
    "#66c2a5", "#fc8d62", "#8da0cb", "#e78ac3", "#a6d854",
    "#ffd92f", "#e5c494", "#b3b3b3"
  ],
  editorial: [
    "#1e3a8a", "#0f766e", "#b91c1c", "#b45309", "#4338ca",
    "#15803d", "#6d28d9", "#334155"
  ],
  viridis: [
    "#440154", "#482878", "#3e4989", "#31688e", "#26828e",
    "#1f9e89", "#35b779", "#6ece58", "#b5de2b", "#fde725"
  ],
  dark2: [
    "#1b9e77", "#d95f02", "#7570b3", "#e7298a", "#66a61e",
    "#e6ab02", "#a6761d", "#666666"
  ]
};

const THEMES = {
  pomological: {
    outerBg: "#f6eedc",
    panelBg: "#fbf5e6",
    gridColor: "#eaddc5",
    textColor: "#4a3f35",
    mutedColor: "#7d6e5d",
    vlineColor: "#2b2520",
    palette: PALETTES.pomological,
    paintedDefault: true,
  },
  solarized_light: {
    outerBg: "#fdf6e3",
    panelBg: "#eee8d5",
    gridColor: "#fdf6e3",
    textColor: "#586e75",
    mutedColor: "#839496",
    vlineColor: "#333333",
    palette: PALETTES.solarized,
    paintedDefault: false,
  },
  solarized_dark: {
    outerBg: "#002b36",
    panelBg: "#073642",
    gridColor: "#0d4654",
    textColor: "#eee8d5",
    mutedColor: "#93a1a1",
    vlineColor: "#f59e0b",
    palette: PALETTES.solarized,
    paintedDefault: false,
  },
  editorial: {
    outerBg: "#ffffff",
    panelBg: "#f8fafc",
    gridColor: "#e2e8f0",
    textColor: "#0f172a",
    mutedColor: "#475569",
    vlineColor: "#dc2626",
    palette: PALETTES.editorial,
    paintedDefault: false,
  },
  sector_split: {
    outerBg: "#ffffff",
    panelBg: "#f8fafc",
    gridColor: "#e2e8f0",
    textColor: "#0f172a",
    mutedColor: "#475569",
    vlineColor: "#334155",
    palette: ["#0f766e", "#2563eb", "#d97706"],
    paintedDefault: false,
  },
  viridis: {
    outerBg: "#ffffff",
    panelBg: "#f4f6f9",
    gridColor: "#e2e8f0",
    textColor: "#1e293b",
    mutedColor: "#475569",
    vlineColor: "#e11d48",
    palette: PALETTES.viridis,
    paintedDefault: false,
  }
};

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function parseAfids(rawAfid) {
  if (!rawAfid) return [];
  return String(rawAfid)
    .split(/[;,\s]+/)
    .map((s) => s.replace(/^AF-?ID:?/i, "").trim())
    .filter((s) => /^\d{5,12}$/.test(s));
}

function formatPrimaryIdText(entity) {
  if (!entity) return "";
  const afids = parseAfids(entity.afid);
  if (afids.length > 0) {
    return `AF-ID:${afids[0]}`;
  }
  if (entity.ror_id) {
    return `ROR:${entity.ror_id}`;
  }
  return entity.entity_uid || "";
}

function renderAfidBadgesHtml(afidStr, afidStatus = "") {
  const afids = parseAfids(afidStr);
  if (afids.length > 0) {
    return afids
      .map(
        (fid) =>
          `<a class="id-pill id-pill-afid" href="https://www.scopus.com/pages/organization/${encodeURIComponent(fid)}" target="_blank" rel="noopener" title="Perfil Institucional Scopus AF-ID ${escapeXml(fid)}">AF-ID:${escapeXml(fid)}</a>`
      )
      .join(" ");
  }
  if (afidStatus === "unprofiled") {
    return `<span class="id-pill id-pill-pending" title="Entidad sin perfil 60xxxxxx curado en Scopus; se consulta mediante desambiguación ROR">Sin perfil 60x</span>`;
  }
  return `<span class="id-pill id-pill-pending" title="AF-ID pendiente de descubrir vía API de Scopus">AF-ID pendiente</span>`;
}

function renderRorBadgeHtml(rorId) {
  const clean = String(rorId || "").trim();
  if (clean) {
    return `<a class="id-pill id-pill-ror" href="https://ror.org/${encodeURIComponent(clean)}" target="_blank" rel="noopener" title="Registro oficial Research Organization Registry (ROR)">ROR:${escapeXml(clean)}</a>`;
  }
  return `<span class="id-pill id-pill-pending" title="Entidad nacional sin registro ROR independiente aún">Sin ROR</span>`;
}

function renderEntityIdBadgesHtml(entity) {
  if (!entity) return "—";
  const afids = parseAfids(entity.afid);
  const parts = [];
  if (afids.length > 0) {
    parts.push(renderAfidBadgesHtml(entity.afid, entity.afid_status));
  }
  if (entity.ror_id) {
    parts.push(renderRorBadgeHtml(entity.ror_id));
  }
  if (parts.length === 0) {
    const uid = entity.entity_uid || "—";
    parts.push(`<span class="id-pill id-pill-pending">${escapeXml(uid)}</span>`);
  }
  return `<div class="id-badges">${parts.join("")}</div>`;
}

function formatChartEntityLabel(item, mode = "name_acr") {
  if (!item) return "";
  if (item.category === "City") {
    return item.institution_name || "";
  }
  const acr = String(item.acronym || "").trim();
  const name = String(item.institution_name || item.name || "").trim();
  const idText = formatPrimaryIdText(item);

  if (mode === "id_only") {
    return idText || acr || name;
  }
  if (mode === "acr_id") {
    if (acr && idText) return `${acr} · ${idText}`;
    return idText || acr || name;
  }
  if (mode === "name") {
    return name || acr || idText;
  }
  // Default: "name_acr" -> Acronym — Canonical Label
  if (acr && name && acr.toLowerCase() !== name.toLowerCase()) {
    return `${acr} — ${name}`;
  }
  return name || acr || idText;
}

function formatCompactTimelineLabel(item, mode = "name_acr") {
  if (!item) return "";
  const acr = String(item.acronym || "").trim();
  const idText = formatPrimaryIdText(item);
  const name = String(item.institution_name || item.name || "").trim();
  if (mode === "id_only") return idText || acr || name;
  if (mode === "acr_id") return acr && idText ? `${acr} (${idText})` : (acr || idText || name);
  if (mode === "name") return name.length > 28 ? name.slice(0, 26) + "…" : (name || acr);
  if (acr) return acr;
  return name.length > 24 ? name.slice(0, 22) + "…" : (name || idText);
}

function parseYearsSpecJs(rawStr, maxYears = 40) {
  if (!rawStr) return [];
  const norm = String(rawStr)
    .trim()
    .replace(/\s*([-–—]|\.\.)\s*/g, "-");
  if (!norm || norm.toUpperCase() === "ALL") return [];
  const tokens = norm.split(/[,;\s]+/).filter(Boolean);
  const set = new Set();
  for (const tok of tokens) {
    const m = tok.match(/^(\d{4})-(\d{4})$/);
    if (m) {
      const y1 = parseInt(m[1], 10);
      const y2 = parseInt(m[2], 10);
      const lo = Math.min(y1, y2);
      const hi = Math.max(y1, y2);
      if (lo >= 1900 && hi <= 2100) {
        for (let y = lo; y <= Math.min(hi, lo + maxYears - 1); y++) {
          set.add(y);
        }
      }
    } else if (/^\d{4}$/.test(tok)) {
      const y = parseInt(tok, 10);
      if (y >= 1900 && y <= 2100) set.add(y);
    }
  }
  return Array.from(set).sort((a, b) => a - b).slice(0, maxYears);
}

function formatYearsLabelJs(years) {
  const clean = Array.from(new Set(years.map(Number).filter((y) => y >= 1900 && y <= 2100))).sort(
    (a, b) => a - b
  );
  if (clean.length === 0) return "";
  if (clean.length === 1) return String(clean[0]);
  const ranges = [];
  let start = clean[0];
  let prev = clean[0];
  for (let i = 1; i < clean.length; i++) {
    const y = clean[i];
    if (y === prev + 1) {
      prev = y;
    } else {
      ranges.push(prev > start ? `${start}-${prev}` : String(start));
      start = prev = y;
    }
  }
  ranges.push(prev > start ? `${start}-${prev}` : String(start));
  return ranges.join(", ");
}

const MONTH_ABBR_ES_JS = [
  "", "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"
];

function parseMonthsPresetJs(spec) {
  const m = String(spec || "1-12").match(/^(\d{1,2})-(\d{1,2})$/);
  if (!m) return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const lo = Math.max(1, parseInt(m[1], 10));
  const hi = Math.min(12, parseInt(m[2], 10));
  const out = [];
  for (let k = lo; k <= hi; k++) out.push(k);
  return out;
}

function formatMonthsLabelEsJs(monthsArr) {
  const clean = Array.from(new Set(monthsArr.map(Number).filter((m) => m >= 1 && m <= 12))).sort(
    (a, b) => a - b
  );
  if (!clean.length) return "";
  if (clean.length === 1) return MONTH_ABBR_ES_JS[clean[0]];
  const ranges = [];
  let start = clean[0];
  let prev = clean[0];
  for (let i = 1; i < clean.length; i++) {
    const m = clean[i];
    if (m === prev + 1) {
      prev = m;
    } else {
      ranges.push(
        prev > start ? `${MONTH_ABBR_ES_JS[start]}–${MONTH_ABBR_ES_JS[prev]}` : MONTH_ABBR_ES_JS[start]
      );
      start = prev = m;
    }
  }
  ranges.push(
    prev > start ? `${MONTH_ABBR_ES_JS[start]}–${MONTH_ABBR_ES_JS[prev]}` : MONTH_ABBR_ES_JS[start]
  );
  return ranges.join(", ");
}

function formatPeriodDisplayJs(pKey, compact = false) {
  const s = String(pKey || "").trim();
  const m = s.match(/^(\d{4})-(\d{2})$/);
  if (!m) return s;
  const yr = m[1];
  const mm = parseInt(m[2], 10);
  const mName = MONTH_ABBR_ES_JS[mm] || m[2];
  return compact ? `${mName} ${yr.slice(2)}` : `${mName} ${yr}`;
}

function getActivePeriods() {
  if (!STATE.activeComparison) return [];
  if (Array.isArray(STATE.activeComparison.periods) && STATE.activeComparison.periods.length > 0) {
    return STATE.activeComparison.periods.map(String);
  }
  return (STATE.activeComparison.years || []).map(String);
}

function getItemPeriodValue(item, pKey) {
  if (!item) return 0;
  if (item.period_counts && pKey in item.period_counts) {
    return Number(item.period_counts[pKey] ?? 0);
  }
  if (item.yearly_counts && pKey in item.yearly_counts) {
    return Number(item.yearly_counts[pKey] ?? 0);
  }
  return 0;
}

// ==================== INITIALIZATION ====================

document.addEventListener("DOMContentLoaded", async () => {
  bindTabNavigation();
  bindComparisonControls();
  bindHarvestControls();
  bindWordcloudControls();
  bindSettingsControls();
  await loadBootstrapData();
});

function bindTabNavigation() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      const target = document.getElementById(btn.dataset.tab);
      if (target) target.classList.add("active");
      if (btn.dataset.tab === "tab-wordcloud" && STATE.activeWordcloud.length === 0) {
        generateWordCloud();
      }
    });
  });
}

async function loadBootstrapData() {
  const res = await fetch("/api/bootstrap");
  const data = await res.json();
  STATE.settings = data.settings || {};
  STATE.subjectAreas = data.subject_areas || [];
  STATE.institutions = data.institutions || [];
  STATE.comparisonRuns = data.comparison_runs || [];
  STATE.harvestDatasets = data.harvest_datasets || [];

  if (data.app_version) {
    const vBadge = document.getElementById("appVersionBadge");
    if (vBadge) vBadge.textContent = `v${data.app_version.replace(/\.0$/, "")}`;
  }

  updateApiStatusPill();
  populateSubjectAreaSelects();
  renderYearSelectorChips();
  renderMonthSelectorChips();
  populateInstitutionChecklists();
  populateComparisonRunsDropdown();
  renderCombineRunsChecklist();
  populateHarvestDatasetsDropdown();
  populateSettingsTab();

  if (STATE.comparisonRuns.length > 0 && !STATE.activeComparison) {
    await loadComparisonRun(STATE.comparisonRuns[0].id);
  }
  if (STATE.harvestDatasets.length > 0 && !STATE.activeDataset) {
    await loadHarvestDataset(STATE.harvestDatasets[0].id);
  }
}

function updateApiStatusPill() {
  const dot = document.getElementById("apiStatusDot");
  const txt = document.getElementById("apiStatusText");
  if (STATE.settings.has_api_key) {
    dot.className = "status-dot ok";
    txt.textContent = `Scopus API Key Activa (${STATE.settings.masked_api_key.slice(0, 6)}...)`;
  } else {
    dot.className = "status-dot warn";
    txt.textContent = "Sin API Key configurada";
  }
}

function populateSubjectAreaSelects() {
  const html = STATE.subjectAreas
    .map((sa) => `<option value="${sa.code}">${sa.code} — ${sa.name_es}</option>`)
    .join("");
  document.getElementById("compQuerySubj").innerHTML = html;
  document.getElementById("harvestSubj").innerHTML = html;
}

// ==================== TAB 1: COMPARISON & AESTHETIC GRAPH STUDIO ====================

function populateComparisonRunsDropdown(selectId = null) {
  const sel = document.getElementById("selectComparisonRun");
  sel.innerHTML = STATE.comparisonRuns
    .map((r) => {
      const prefix = r.granularity === "month" ? "🗓️ " : r.is_multi_year ? "📈 " : "";
      return `<option value="${r.id}">${prefix}${escapeXml(r.title)} [${escapeXml(r.year)} · ${escapeXml(r.subj_area)} · ${r.institution_count} ent.]</option>`;
    })
    .join("");
  if (selectId) {
    sel.value = String(selectId);
  }
}

function isActiveRunMultiYear() {
  if (!STATE.activeComparison) return false;
  const periods = getActivePeriods();
  return Boolean(STATE.activeComparison.run?.is_multi_year) || periods.length > 1;
}

function syncChartControlVisibility() {
  const chartType = document.getElementById("chartTypeSelect").value;
  const isMulti = isActiveRunMultiYear();
  const timelineRow = document.getElementById("timelineOptionsRow");
  const sliceRow = document.getElementById("yearSliceRow");

  if (timelineRow) {
    timelineRow.classList.toggle("hidden", chartType !== "timeline");
  }
  const isRankingChart = ["lollipop", "hbar", "vbar", "radial", "city_summary"].includes(chartType);
  if (sliceRow) {
    sliceRow.classList.toggle("hidden", !(isMulti && isRankingChart));
  }
}

async function loadComparisonRun(runId) {
  const res = await fetch(`/api/comparisons/${runId}`);
  if (!res.ok) return;
  const data = await res.json();
  STATE.activeComparison = data;

  const { run, items } = data;
  const periods = getActivePeriods();
  const isMonthly = data.granularity === "month" || run.granularity === "month";
  const isMulti = Boolean(run.is_multi_year) || periods.length > 1;

  document.getElementById("selectComparisonRun").value = String(run.id);
  document.getElementById("chartTitleInput").value = run.title || "";
  document.getElementById("chartSubtitleInput").value = run.subtitle || "";
  document.getElementById("chartRefLineVal").value = run.reference_line || 0;

  // Populate city filter from items
  const cities = Array.from(new Set(items.map((i) => i.city).filter(Boolean))).sort();
  const citySel = document.getElementById("chartCityFilter");
  citySel.innerHTML = `<option value="ALL">Todas (${cities.length})</option>` +
    cities.map((c) => `<option value="${escapeXml(c)}">${escapeXml(c)}</option>`).join("");

  // Populate temporal slice selector for multi-period datasets
  const sliceSel = document.getElementById("chartYearSliceSelect");
  if (sliceSel) {
    sliceSel.innerHTML =
      `<option value="TOTAL">Total acumulado (${escapeXml(run.year)})</option>` +
      periods
        .map((p) => {
          const disp = isMonthly ? formatPeriodDisplayJs(p, false) : `Año ${p}`;
          return `<option value="${escapeXml(p)}">${escapeXml(disp)}</option>`;
        })
        .join("");
    sliceSel.value = "TOTAL";
  }

  const chartTypeSel = document.getElementById("chartTypeSelect");
  if (isMulti) {
    chartTypeSel.value = "timeline";
    document.getElementById("chartAspectSelect").value = "wide";
    document.getElementById("chartTopN").value = items.length > 12 ? "10" : "999";
    document.getElementById("chartXLabelInput").value = isMonthly
      ? `Mes de publicación Scopus (${run.year})`
      : `Año de publicación Scopus (${run.year})`;
    document.getElementById("chartYLabelInput").value = "Número de publicaciones Scopus";
  } else {
    if (["timeline", "heatmap", "yearly_bars"].includes(chartTypeSel.value)) {
      chartTypeSel.value = "lollipop";
    }
    document.getElementById("chartTopN").value = "999";
    if (items.length > 25) {
      document.getElementById("chartAspectSelect").value = "tall";
      document.getElementById("chartYLabelInput").value = "Universidades e Institutos de Educación Superior";
    } else {
      document.getElementById("chartAspectSelect").value = "golden";
      document.getElementById("chartYLabelInput").value = "Institutos públicos de investigación / Universidades";
    }
    document.getElementById("chartXLabelInput").value = `Número de publicaciones Scopus (${run.year})`;
  }

  // Update export links
  document.getElementById("btnExportCompCsv").href = `/api/export/comparison/${run.id}?format=csv`;
  document.getElementById("btnExportCompXlsx").href = `/api/export/comparison/${run.id}?format=xlsx`;
  const longBtn = document.getElementById("btnExportCompLongCsv");
  if (longBtn) {
    longBtn.href = `/api/export/comparison/${run.id}?format=csv&layout=long`;
    longBtn.classList.toggle("hidden", !isMulti);
  }

  const totalPubs = items.reduce((acc, it) => acc + (it.total_results || 0), 0);
  const modeTag = isMulti
    ? isMonthly
      ? `<span class="timeline-tag">🗓️ Serie Mensual (${periods.length} meses)</span>`
      : `<span class="timeline-tag">📈 Serie Temporal (${periods.length} años)</span>`
    : "";
  document.getElementById("comparisonRunMeta").innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
      <span><strong>Periodo:</strong> ${escapeXml(run.year)} &nbsp;|&nbsp; <strong>Área:</strong> ${escapeXml(run.subj_area)}</span>
      ${modeTag}
    </div>
    <div><strong>Entidades:</strong> ${items.length} &nbsp;|&nbsp; <strong>Total Publicaciones:</strong> ${totalPubs.toLocaleString()}</div>
    <div><strong>Fuente:</strong> ${escapeXml(run.source)}</div>
  `;

  syncChartControlVisibility();
  renderComparisonStage();
}

function getFilteredComparisonItems() {
  if (!STATE.activeComparison) return [];
  const chartType = document.getElementById("chartTypeSelect").value;
  const isMulti = isActiveRunMultiYear();
  const periodSlice = document.getElementById("chartYearSliceSelect")?.value || "TOTAL";
  const isRankingChart = ["lollipop", "hbar", "vbar", "radial", "city_summary"].includes(chartType);

  let items = STATE.activeComparison.items.map((orig) => {
    if (isMulti && isRankingChart && periodSlice !== "TOTAL") {
      return {
        ...orig,
        total_results: getItemPeriodValue(orig, periodSlice),
      };
    }
    return { ...orig };
  });

  const sector = document.getElementById("chartSectorFilter").value;
  const city = document.getElementById("chartCityFilter").value;
  const hideZero = document.getElementById("chartHideZero").checked;
  const topN = parseInt(document.getElementById("chartTopN").value || "999", 10);
  const focusRaw = (document.getElementById("chartEntityFocusInput")?.value || "").trim();

  if (sector !== "ALL") {
    items = items.filter((i) => i.inst_type === sector);
  }
  if (city !== "ALL") {
    items = items.filter((i) => i.city === city);
  }
  if (focusRaw) {
    const focusTokens = focusRaw
      .split(/[,;]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (focusTokens.length > 0) {
      items = items.filter((it) => {
        const acr = (it.acronym || "").toLowerCase();
        const ror = (it.ror_id || "").toLowerCase();
        const afid = (it.afid || "").toLowerCase();
        const uid = (it.entity_uid || "").toLowerCase();
        const nm = (it.institution_name || "").toLowerCase();
        return focusTokens.some(
          (tok) =>
            acr === tok ||
            ror === tok ||
            uid === tok ||
            afid.includes(tok) ||
            (tok.length >= 3 && nm.includes(tok))
        );
      });
    }
  }
  if (hideZero) {
    items = items.filter((i) => (i.total_results || 0) > 0);
  }

  items.sort((a, b) => (b.total_results || 0) - (a.total_results || 0));
  if (focusRaw) {
    return items;
  }
  return items.slice(0, topN);
}

function renderComparisonStage() {
  syncChartControlVisibility();
  const items = getFilteredComparisonItems();
  renderComparisonKpis(items);
  renderComparisonChartSvg(items);
  renderComparisonTable(items);
}

function renderComparisonKpis(items) {
  const total = items.reduce((s, i) => s + (i.total_results || 0), 0);
  const maxItem = items[0];
  const mean = items.length ? (total / items.length).toFixed(1) : "0";
  const sortedVals = items.map((i) => i.total_results || 0).sort((a, b) => a - b);
  const median = sortedVals.length
    ? sortedVals[Math.floor(sortedVals.length / 2)]
    : 0;
  const labelMode = document.getElementById("chartLabelModeSelect")?.value || "name_acr";
  const leaderLabel = maxItem
    ? formatChartEntityLabel(maxItem, labelMode === "name" ? "name" : "acr_id")
    : "";

  const periods = getActivePeriods();
  const isMonthly = STATE.activeComparison?.granularity === "month" || STATE.activeComparison?.run?.granularity === "month";
  const isMulti = isActiveRunMultiYear();
  let extraMultiKpi = "";
  if (isMulti && periods.length >= 2) {
    const pFirst = periods[0];
    const pLast = periods[periods.length - 1];
    const sumFirst = items.reduce((s, it) => s + getItemPeriodValue(it, pFirst), 0);
    const sumLast = items.reduce((s, it) => s + getItemPeriodValue(it, pLast), 0);
    const delta = sumLast - sumFirst;
    const pctStr = sumFirst > 0 ? ` (${delta >= 0 ? "+" : ""}${((delta / sumFirst) * 100).toFixed(1)}%)` : "";
    const dispF = formatPeriodDisplayJs(pFirst, true);
    const dispL = formatPeriodDisplayJs(pLast, true);
    extraMultiKpi = `<div class="kpi-chip">Variación ${escapeXml(dispF)}→${escapeXml(dispL)}: <strong>${delta >= 0 ? "+" : ""}${delta.toLocaleString()}${pctStr}</strong></div>`;
  }

  const periodChipHtml = isMulti
    ? `<div class="kpi-chip">${isMonthly ? "Meses" : "Años"}: <strong>${periods.length} (${escapeXml(formatPeriodDisplayJs(periods[0], true))}–${escapeXml(formatPeriodDisplayJs(periods[periods.length - 1], true))})</strong></div>`
    : "";

  document.getElementById("comparisonKpiStrip").innerHTML = `
    <div class="kpi-chip">Entidades graficadas: <strong>${items.length}</strong></div>
    ${periodChipHtml}
    <div class="kpi-chip">Suma publicaciones: <strong>${total.toLocaleString()}</strong></div>
    ${isMulti ? extraMultiKpi : `<div class="kpi-chip">Promedio: <strong>${mean}</strong></div><div class="kpi-chip">Mediana: <strong>${median}</strong></div>`}
    ${maxItem ? `<div class="kpi-chip">Líder: <strong>${escapeXml(leaderLabel)} (${maxItem.total_results.toLocaleString()})</strong></div>` : ""}
  `;
}

function computeActiveReferenceValue(items) {
  const mode = document.getElementById("chartRefLineMode").value;
  if (mode === "none" || items.length === 0) return null;
  if (mode === "custom") {
    const val = parseFloat(document.getElementById("chartRefLineVal").value);
    return isNaN(val) || val <= 0 ? null : val;
  }
  const vals = items.map((i) => i.total_results || 0).sort((a, b) => a - b);
  if (mode === "max") return vals[vals.length - 1];
  if (mode === "mean") {
    const sum = vals.reduce((a, b) => a + b, 0);
    const mean = Math.round(sum / vals.length);
    document.getElementById("chartRefLineVal").value = mean;
    return mean;
  }
  if (mode === "median") {
    const med = vals[Math.floor(vals.length / 2)];
    document.getElementById("chartRefLineVal").value = med;
    return med;
  }
  return null;
}

function getItemColor(item, idx, themeKey, themeObj) {
  if (themeKey === "sector_split") {
    if (item.category === "Research Institute") return "#d97706";
    return item.inst_type === "Public" ? "#0f766e" : "#2563eb";
  }
  const pal = themeObj.palette;
  return pal[idx % pal.length];
}

function renderComparisonChartSvg(items) {
  const container = document.getElementById("chartCanvasContainer");
  if (!items.length) {
    container.innerHTML = `<div style="padding:40px;color:#64748b;">No hay datos que coincidan con los filtros seleccionados.</div>`;
    return;
  }

  const chartType = document.getElementById("chartTypeSelect").value;
  const themeKey = document.getElementById("chartThemeSelect").value;
  const theme = THEMES[themeKey] || THEMES.pomological;
  const labelMode = document.getElementById("chartLabelModeSelect")?.value || "name_acr";
  const fontFamily = document.getElementById("chartFontSelect").value;
  const showValues = document.getElementById("chartShowValues").checked;
  const paintedEffect = document.getElementById("chartPaintedEffect").checked && themeKey === "pomological";
  const aspect = document.getElementById("chartAspectSelect").value;

  const title = document.getElementById("chartTitleInput").value;
  const subtitle = document.getElementById("chartSubtitleInput").value;
  const xLabel = document.getElementById("chartXLabelInput").value;
  const yLabel = document.getElementById("chartYLabelInput").value;
  const refValue = computeActiveReferenceValue(items);
  const periods = getActivePeriods();

  if (["timeline", "heatmap", "yearly_bars"].includes(chartType)) {
    if (periods.length < 2) {
      container.innerHTML = `
        <div class="empty-chart-cta">
          <h3>📈 Este gráfico requiere una serie temporal (2 o más años o meses)</h3>
          <p>La evaluación activa (<strong>${escapeXml(STATE.activeComparison?.run?.year || "")}</strong>) contiene un solo periodo. Puedes lanzar una nueva consulta multianual o atomizada por meses (ej. <code>2025</code> con meses <code>Ene–Dic</code>) o combinar evaluaciones guardadas.</p>
          <div class="btn-row" style="justify-content:center;">
            <button type="button" class="btn btn-sm btn-primary" id="btnCtaNewMultiYear">+ Nueva Consulta Temporal (Años / Meses)</button>
            <button type="button" class="btn btn-sm btn-outline" id="btnCtaCombineRuns">🔗 Combinar Evaluaciones Guardadas</button>
          </div>
        </div>
      `;
      document.getElementById("btnCtaNewMultiYear")?.addEventListener("click", () => {
        document.getElementById("newComparisonCard").classList.remove("hidden");
        document.getElementById("compQueryYear").value = "2022-2026";
        document.getElementById("compTimelineBreakdown").checked = true;
        renderYearSelectorChips();
        renderMonthSelectorChips();
        updateQueryPreview();
        document.getElementById("compQueryYear").focus();
      });
      document.getElementById("btnCtaCombineRuns")?.addEventListener("click", () => {
        renderCombineRunsChecklist();
        document.getElementById("combineRunsCard").classList.remove("hidden");
      });
      return;
    }

    if (chartType === "timeline") {
      const timelineMetric = document.getElementById("timelineMetricSelect")?.value || "annual";
      const timelineCurve = document.getElementById("timelineCurveSelect")?.value || "monotone";
      container.innerHTML = buildTimelineChartSvg(items, periods, {
        themeKey, theme, labelMode, fontFamily, showValues, paintedEffect, aspect,
        title, subtitle, xLabel, yLabel, refValue, timelineMetric, timelineCurve
      });
      return;
    }

    if (chartType === "heatmap") {
      container.innerHTML = buildTemporalHeatmapSvg(items, periods, {
        themeKey, theme, labelMode, fontFamily, showValues, paintedEffect, aspect,
        title, subtitle, xLabel, yLabel
      });
      return;
    }

    if (chartType === "yearly_bars") {
      container.innerHTML = buildYearlyAggregateBarsSvg(items, periods, {
        themeKey, theme, fontFamily, showValues, paintedEffect, aspect,
        title, subtitle, xLabel, yLabel
      });
      return;
    }
  }

  if (chartType === "radial") {
    container.innerHTML = buildRadialChartSvg(items, {
      themeKey, theme, labelMode, fontFamily, showValues, paintedEffect, title, subtitle
    });
    return;
  }

  if (chartType === "vbar") {
    container.innerHTML = buildVerticalBarSvg(items, {
      themeKey, theme, labelMode, fontFamily, showValues, paintedEffect, title, subtitle, xLabel, yLabel, refValue
    });
    return;
  }

  if (chartType === "city_summary") {
    const cityMap = new Map();
    for (const it of items) {
      const c = it.city || "Otra";
      cityMap.set(c, (cityMap.get(c) || 0) + (it.total_results || 0));
    }
    const cityItems = Array.from(cityMap.entries())
      .map(([c, total]) => ({
        institution_name: c,
        total_results: total,
        inst_type: "Public",
        category: "City",
      }))
      .sort((a, b) => b.total_results - a.total_results);
    container.innerHTML = buildHorizontalChartSvg(cityItems, {
      chartType: "hbar",
      themeKey, theme, labelMode: "name", fontFamily, showValues, paintedEffect, aspect: "golden",
      title: `${title} — Por Ciudad`,
      subtitle,
      xLabel,
      yLabel: "Ciudad",
      refValue: null,
    });
    return;
  }

  container.innerHTML = buildHorizontalChartSvg(items, {
    chartType, themeKey, theme, labelMode, fontFamily, showValues, paintedEffect, aspect,
    title, subtitle, xLabel, yLabel, refValue
  });
}

function buildSvgFilterDefs(paintedEffect, outerBg) {
  if (!paintedEffect) return "";
  return `
    <defs>
      <!-- Pomological Painted Watercolor & Parchment Texture Filter -->
      <filter id="pomologicalPaint" x="-2%" y="-2%" width="104%" height="104%">
        <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="3" result="noise" seed="7"/>
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.6" xChannelSelector="R" yChannelSelector="G" result="displaced"/>
      </filter>
      <filter id="paperGrain" x="0%" y="0%" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" result="fineNoise"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0.82  0 0 0 0 0.76  0 0 0 0 0.65  0 0 0 0.08 0" in="fineNoise" result="tintedNoise"/>
        <feBlend mode="multiply" in="SourceGraphic" in2="tintedNoise"/>
      </filter>
    </defs>
  `;
}

function buildHorizontalChartSvg(items, opts) {
  const {
    chartType, themeKey, theme, labelMode = "name_acr", fontFamily, showValues, paintedEffect, aspect,
    title, subtitle, xLabel, yLabel, refValue
  } = opts;

  const n = items.length;
  const itemLabels = items.map((i) => formatChartEntityLabel(i, labelMode));
  let width = 1080;
  let rowHeight = n > 35 ? 19 : n > 18 ? 26 : 48;
  let minHeight = aspect === "golden" ? 668 : aspect === "wide" ? 608 : aspect === "square" ? 960 : 720;
  const marginTop = subtitle ? 76 : 58;
  const marginBottom = 72;
  const maxNameLen = Math.max(...itemLabels.map((lbl) => lbl.length), 20);
  const marginLeft = Math.min(460, Math.max(220, maxNameLen * 6.3 + 42));
  const marginRight = 70;

  const height = Math.max(minHeight, marginTop + marginBottom + n * rowHeight + 20);
  const plotW = width - marginLeft - marginRight;
  const plotH = height - marginTop - marginBottom;

  const maxDataVal = Math.max(...items.map((i) => i.total_results || 0), refValue || 0, 10);
  const xMax = maxDataVal * 1.08;
  const xScale = (v) => marginLeft + (v / xMax) * plotW;

  // Nice X ticks
  const tickCount = 5;
  const rawStep = maxDataVal / tickCount;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep || 1)));
  const residual = rawStep / mag;
  const niceStep = residual > 5 ? 10 * mag : residual > 2 ? 5 * mag : residual > 1 ? 2 * mag : mag;
  const ticks = [];
  for (let t = 0; t <= xMax; t += niceStep) {
    ticks.push(Math.round(t));
  }

  const filterAttr = paintedEffect ? `filter="url(#pomologicalPaint)"` : "";
  const labelFontSize = n > 40 ? 11.2 : n > 20 ? 12.5 : 13.5;

  let svg = `<svg id="mainRenderedSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family: ${escapeXml(fontFamily)};">`;
  svg += buildSvgFilterDefs(paintedEffect, theme.outerBg);

  // Outer background
  svg += `<rect x="0" y="0" width="${width}" height="${height}" fill="${theme.outerBg}"/>`;
  // Plot panel background
  svg += `<rect x="${marginLeft}" y="${marginTop}" width="${plotW}" height="${plotH}" fill="${theme.panelBg}" rx="3"/>`;

  // Horizontal & Vertical Gridlines
  for (const t of ticks) {
    const x = xScale(t).toFixed(1);
    svg += `<line x1="${x}" y1="${marginTop}" x2="${x}" y2="${marginTop + plotH}" stroke="${theme.gridColor}" stroke-width="1.2"/>`;
    svg += `<text x="${x}" y="${marginTop + plotH + 22}" text-anchor="middle" fill="${theme.mutedColor}" font-size="12.5">${t.toLocaleString()}</text>`;
  }

  const stepY = plotH / n;
  svg += `<g ${filterAttr}>`;

  items.forEach((item, idx) => {
    const cy = marginTop + stepY * (idx + 0.5);
    const val = item.total_results || 0;
    const xEnd = xScale(val);
    const xStart = xScale(0);
    const color = getItemColor(item, idx, themeKey, theme);

    // Subtle horizontal guide line
    svg += `<line x1="${marginLeft}" y1="${cy.toFixed(1)}" x2="${marginLeft + plotW}" y2="${cy.toFixed(1)}" stroke="${theme.gridColor}" stroke-width="0.9"/>`;

    if (chartType === "lollipop") {
      const strokeW = n > 40 ? 5.2 : n > 20 ? 6.8 : 8.5;
      const radius = n > 40 ? 4.8 : n > 20 ? 6.2 : 8.0;
      svg += `<line x1="${xStart.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${xEnd.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${color}" stroke-width="${strokeW}" stroke-linecap="butt"/>`;
      svg += `<circle cx="${xEnd.toFixed(1)}" cy="${cy.toFixed(1)}" r="${radius}" fill="${color}" stroke="${theme.panelBg}" stroke-width="1"/>`;
    } else {
      const barH = Math.max(6, stepY * 0.68);
      const barW = Math.max(2, xEnd - xStart);
      svg += `<rect x="${xStart.toFixed(1)}" y="${(cy - barH / 2).toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" fill="${color}" rx="2.5"/>`;
    }

    if (showValues) {
      const valX = xEnd + (n > 40 ? 8 : 11);
      svg += `<text x="${valX.toFixed(1)}" y="${(cy + labelFontSize * 0.34).toFixed(1)}" fill="${theme.textColor}" font-size="${labelFontSize - 0.5}" font-weight="600">${val.toLocaleString()}</text>`;
    }
  });

  // Reference vertical dashed line (geom_vline)
  if (refValue !== null && refValue >= 0 && refValue <= xMax) {
    const rx = xScale(refValue).toFixed(1);
    svg += `<line x1="${rx}" y1="${marginTop}" x2="${rx}" y2="${marginTop + plotH}" stroke="${theme.vlineColor}" stroke-width="1.6" stroke-dasharray="6,6"/>`;
    svg += `<text x="${(parseFloat(rx) - 6).toFixed(1)}" y="${marginTop + 16}" text-anchor="end" fill="${theme.vlineColor}" font-size="11.5" font-weight="700">Ref: ${refValue.toLocaleString()}</text>`;
  }

  svg += `</g>`;

  // Entity Y-axis Labels
  items.forEach((_item, idx) => {
    const cy = marginTop + stepY * (idx + 0.5);
    const yText = itemLabels[idx].length > 66 ? itemLabels[idx].slice(0, 64) + "…" : itemLabels[idx];
    svg += `<line x1="${marginLeft - 4}" y1="${cy.toFixed(1)}" x2="${marginLeft}" y2="${cy.toFixed(1)}" stroke="${theme.mutedColor}" stroke-width="1"/>`;
    svg += `<text x="${marginLeft - 8}" y="${(cy + labelFontSize * 0.34).toFixed(1)}" text-anchor="end" fill="${theme.mutedColor}" font-size="${labelFontSize}">${escapeXml(yText)}</text>`;
  });

  // Titles & Axis Labels
  svg += `<text x="${marginLeft}" y="32" fill="${theme.textColor}" font-size="20" font-weight="700">${escapeXml(title)}</text>`;
  if (subtitle) {
    svg += `<text x="${marginLeft}" y="53" fill="${theme.mutedColor}" font-size="13.5">${escapeXml(subtitle)}</text>`;
  }

  // X-axis Title
  svg += `<text x="${(marginLeft + plotW / 2).toFixed(1)}" y="${height - 20}" text-anchor="middle" fill="${theme.textColor}" font-size="14.5" font-weight="600">${escapeXml(xLabel)}</text>`;

  // Y-axis Rotated Title
  const yTitleY = (marginTop + plotH / 2).toFixed(1);
  svg += `<text transform="translate(22, ${yTitleY}) rotate(-90)" text-anchor="middle" fill="${theme.textColor}" font-size="14.5" font-weight="600">${escapeXml(yLabel)}</text>`;

  // Legend if sector_split theme is active
  if (themeKey === "sector_split") {
    svg += `
      <g transform="translate(${width - marginRight - 225}, 5)">
        <circle cx="8" cy="7" r="4.5" fill="#0f766e"/><text x="17" y="11" fill="${theme.textColor}" font-size="11.5">Pública</text>
        <circle cx="78" cy="7" r="4.5" fill="#2563eb"/><text x="87" y="11" fill="${theme.textColor}" font-size="11.5">Privada</text>
        <circle cx="148" cy="7" r="4.5" fill="#d97706"/><text x="157" y="11" fill="${theme.textColor}" font-size="11.5">Instituto</text>
      </g>
    `;
  }

  svg += `</svg>`;
  return svg;
}


function buildVerticalBarSvg(items, opts) {
  const {
    themeKey, theme, labelMode = "name_acr", fontFamily, showValues, paintedEffect,
    title, subtitle, xLabel, yLabel, refValue
  } = opts;

  const displayItems = items.slice(0, 25); // Keep vertical bars readable
  const n = displayItems.length;
  const width = Math.max(920, n * 54 + 180);
  const height = 680;
  const marginTop = subtitle ? 76 : 56;
  const marginBottom = 185;
  const marginLeft = 90;
  const marginRight = 40;

  const plotW = width - marginLeft - marginRight;
  const plotH = height - marginTop - marginBottom;

  const maxDataVal = Math.max(...displayItems.map((i) => i.total_results || 0), refValue || 0, 10);
  const yMax = maxDataVal * 1.1;
  const yScale = (v) => marginTop + plotH - (v / yMax) * plotH;

  let svg = `<svg id="mainRenderedSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family: ${escapeXml(fontFamily)};">`;
  svg += buildSvgFilterDefs(paintedEffect, theme.outerBg);
  svg += `<rect x="0" y="0" width="${width}" height="${height}" fill="${theme.outerBg}"/>`;
  svg += `<rect x="${marginLeft}" y="${marginTop}" width="${plotW}" height="${plotH}" fill="${theme.panelBg}" rx="3"/>`;

  // Y gridlines
  for (let i = 0; i <= 5; i++) {
    const val = Math.round((maxDataVal / 5) * i);
    const y = yScale(val).toFixed(1);
    svg += `<line x1="${marginLeft}" y1="${y}" x2="${marginLeft + plotW}" y2="${y}" stroke="${theme.gridColor}" stroke-width="1.2"/>`;
    svg += `<text x="${marginLeft - 10}" y="${(parseFloat(y) + 4).toFixed(1)}" text-anchor="end" fill="${theme.mutedColor}" font-size="12">${val.toLocaleString()}</text>`;
  }

  const colW = plotW / n;
  const barW = Math.min(58, colW * 0.68);

  displayItems.forEach((item, idx) => {
    const cx = marginLeft + colW * (idx + 0.5);
    const val = item.total_results || 0;
    const yTop = yScale(val);
    const barH = Math.max(2, marginTop + plotH - yTop);
    const color = themeKey === "solarized_light" ? "#69b3a2" : getItemColor(item, idx, themeKey, theme);

    svg += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${yTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" fill="${color}" rx="2"/>`;
    if (showValues) {
      svg += `<text x="${cx.toFixed(1)}" y="${(yTop - 7).toFixed(1)}" text-anchor="middle" fill="${theme.textColor}" font-size="11.5" font-weight="600">${val.toLocaleString()}</text>`;
    }

    // Rotated 40-degree wrapped label
    const rawLabel = formatChartEntityLabel(item, labelMode);
    const shortName = rawLabel.length > 36
      ? rawLabel.slice(0, 34) + "…"
      : rawLabel;
    svg += `<text transform="translate(${cx.toFixed(1)}, ${marginTop + plotH + 16}) rotate(-40)" text-anchor="end" fill="${theme.mutedColor}" font-size="11.5">${escapeXml(shortName)}</text>`;
  });

  svg += `<text x="${marginLeft + plotW / 2}" y="34" text-anchor="middle" fill="${theme.textColor}" font-size="20" font-weight="700">${escapeXml(title)}</text>`;
  if (subtitle) {
    svg += `<text x="${marginLeft + plotW / 2}" y="54" text-anchor="middle" fill="${theme.mutedColor}" font-size="13">${escapeXml(subtitle)}</text>`;
  }
  svg += `<text x="${marginLeft + plotW / 2}" y="${height - 16}" text-anchor="middle" fill="${theme.textColor}" font-size="14" font-weight="600">${escapeXml(yLabel)}</text>`;
  svg += `<text transform="translate(24, ${marginTop + plotH / 2}) rotate(-90)" text-anchor="middle" fill="${theme.textColor}" font-size="14" font-weight="600">${escapeXml(xLabel)}</text>`;
  svg += `</svg>`;
  return svg;
}


function buildRadialChartSvg(items, opts) {
  const { themeKey, theme, labelMode = "name_acr", fontFamily, showValues, title, subtitle } = opts;
  const displayItems = items.slice(0, 30);
  const n = displayItems.length;
  const width = 920;
  const height = 820;
  const cx = width / 2;
  const cy = height / 2 + 25;
  const innerR = 105;
  const maxOuterR = 305;

  const maxVal = Math.max(...displayItems.map((i) => i.total_results || 0), 10);

  let svg = `<svg id="mainRenderedSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family: ${escapeXml(fontFamily)};">`;
  svg += `<rect x="0" y="0" width="${width}" height="${height}" fill="${theme.outerBg}"/>`;

  // Concentric reference rings
  [0.25, 0.5, 0.75, 1.0].forEach((frac) => {
    const r = innerR + frac * (maxOuterR - innerR);
    const ringVal = Math.round(maxVal * frac);
    svg += `<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="none" stroke="${theme.gridColor}" stroke-dasharray="4,4" stroke-width="1.1"/>`;
    svg += `<text x="${cx}" y="${(cy - r + 12).toFixed(1)}" text-anchor="middle" fill="${theme.mutedColor}" font-size="10">${ringVal}</text>`;
  });

  const angleStep = (2 * Math.PI) / n;

  displayItems.forEach((item, idx) => {
    const val = item.total_results || 0;
    const angle = idx * angleStep - Math.PI / 2;
    const barLen = Math.max(6, (val / maxVal) * (maxOuterR - innerR));
    const rEnd = innerR + barLen;
    const color = getItemColor(item, idx, themeKey, theme);

    const x1 = cx + innerR * Math.cos(angle);
    const y1 = cy + innerR * Math.sin(angle);
    const x2 = cx + rEnd * Math.cos(angle);
    const y2 = cy + rEnd * Math.sin(angle);

    svg += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="${Math.max(5, Math.min(16, 260 / n))}" stroke-linecap="round"/>`;
    svg += `<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="4.5" fill="${color}"/>`;

    const labelR = rEnd + 12;
    const lx = cx + labelR * Math.cos(angle);
    const ly = cy + labelR * Math.sin(angle);
    const deg = (angle * 180) / Math.PI;
    const flip = deg > 90 && deg < 270;
    const rot = flip ? deg + 180 : deg;
    const anchor = flip ? "end" : "start";
    const rawLabel = formatChartEntityLabel(item, labelMode);
    const shortName = rawLabel.replace(/Universidad /gi, "U. ").slice(0, 28);
    const labelText = showValues ? `${shortName} (${val})` : shortName;

    svg += `<text transform="translate(${lx.toFixed(1)}, ${ly.toFixed(1)}) rotate(${rot.toFixed(1)})" text-anchor="${anchor}" alignment-baseline="middle" fill="${theme.textColor}" font-size="10.5" font-weight="500">${escapeXml(labelText)}</text>`;
  });

  svg += `<circle cx="${cx}" cy="${cy}" r="${innerR - 4}" fill="${theme.panelBg}" stroke="${theme.gridColor}"/>`;
  svg += `<text x="${cx}" y="${cy - 6}" text-anchor="middle" fill="${theme.textColor}" font-size="14" font-weight="700">SCOPUS</text>`;
  svg += `<text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="${theme.mutedColor}" font-size="11">Top ${n} Entidades</text>`;

  svg += `<text x="${cx}" y="38" text-anchor="middle" fill="${theme.textColor}" font-size="20" font-weight="700">${escapeXml(title)}</text>`;
  if (subtitle) {
    svg += `<text x="${cx}" y="60" text-anchor="middle" fill="${theme.mutedColor}" font-size="13">${escapeXml(subtitle)}</text>`;
  }
  svg += `</svg>`;
  return svg;
}

// ==================== V1.1 MULTI-YEAR TIMELINE, HEATMAP & EVOLUTION CHARTS ====================

function buildMonotoneCubicPath(pts) {
  if (!pts || pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  if (pts.length === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  const k = pts.length;
  const dx = [];
  const dy = [];
  const delta = [];
  for (let i = 0; i < k - 1; i++) {
    const dxi = pts[i + 1].x - pts[i].x || 1;
    const dyi = pts[i + 1].y - pts[i].y;
    dx.push(dxi);
    dy.push(dyi);
    delta.push(dyi / dxi);
  }

  const m = new Array(k).fill(0);
  m[0] = delta[0];
  m[k - 1] = delta[k - 2];
  for (let i = 1; i < k - 1; i++) {
    if (delta[i - 1] * delta[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = (delta[i - 1] + delta[i]) / 2;
    }
  }

  for (let i = 0; i < k - 1; i++) {
    if (delta[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const alpha = m[i] / delta[i];
      const beta = m[i + 1] / delta[i];
      const hyp = Math.hypot(alpha, beta);
      if (hyp > 3) {
        const tau = 3 / hyp;
        m[i] = tau * alpha * delta[i];
        m[i + 1] = tau * beta * delta[i];
      }
    }
  }

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < k - 1; i++) {
    const c1x = pts[i].x + dx[i] / 3;
    const c1y = pts[i].y + (m[i] * dx[i]) / 3;
    const c2x = pts[i + 1].x - dx[i] / 3;
    const c2y = pts[i + 1].y - (m[i + 1] * dx[i]) / 3;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
  }
  return d;
}

function relaxVerticalPositions(entries, minY, maxY, minGap = 16) {
  const sorted = [...entries].sort((a, b) => a.yTarget - b.yTarget);
  sorted.forEach((e) => {
    e.yPlaced = Math.max(minY, Math.min(maxY, e.yTarget));
  });
  for (let iter = 0; iter < 50; iter++) {
    let moved = false;
    for (let i = 1; i < sorted.length; i++) {
      const overlap = sorted[i - 1].yPlaced + minGap - sorted[i].yPlaced;
      if (overlap > 0.1) {
        sorted[i - 1].yPlaced -= overlap * 0.5;
        sorted[i].yPlaced += overlap * 0.5;
        moved = true;
      }
    }
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i].yPlaced < minY) sorted[i].yPlaced = minY;
      if (sorted[i].yPlaced > maxY) sorted[i].yPlaced = maxY;
    }
    if (!moved) break;
  }
  return sorted;
}

function buildTimelineChartSvg(items, periods, opts) {
  const {
    themeKey, theme, labelMode = "name_acr", fontFamily, showValues, paintedEffect, aspect,
    title, subtitle, xLabel, yLabel, refValue, timelineMetric = "annual", timelineCurve = "monotone"
  } = opts;

  const periodKeys = periods.map(String);
  const isMonthlySeries = periodKeys.some((p) => p.includes("-"));
  const periodGroupTotals = {};
  for (const pk of periodKeys) {
    periodGroupTotals[pk] = items.reduce((s, it) => s + getItemPeriodValue(it, pk), 0);
  }

  // Build transformed series per entity
  const seriesList = items.map((item, idx) => {
    let running = 0;
    const rawVals = periodKeys.map((pk) => getItemPeriodValue(item, pk));
    const firstNonZero = rawVals.find((v) => v > 0) || 1;
    const values = periodKeys.map((pk, pIdx) => {
      const raw = rawVals[pIdx];
      running += raw;
      if (timelineMetric === "cumulative") return running;
      if (timelineMetric === "share") {
        const denom = periodGroupTotals[pk] || 1;
        return Number(((raw / denom) * 100).toFixed(1));
      }
      if (timelineMetric === "index100") {
        return Number(((raw / firstNonZero) * 100).toFixed(1));
      }
      return raw;
    });
    return {
      item,
      idx,
      color: getItemColor(item, idx, themeKey, theme),
      label: formatCompactTimelineLabel(item, labelMode),
      values,
      rawVals,
    };
  });

  const rotateXTicks = periodKeys.length > 10 && isMonthlySeries;
  const width = periodKeys.length > 24 ? 1220 : 1140;
  const baseHeight = aspect === "wide" ? 640 : aspect === "square" ? 940 : aspect === "tall" ? 840 : 700;
  const marginTop = subtitle ? 82 : 62;
  const marginBottom = rotateXTicks ? 96 : 76;
  const marginLeft = 88;
  const marginRight = 250;
  const height = Math.max(baseHeight, marginTop + marginBottom + Math.min(seriesList.length, 32) * 18);

  const plotW = width - marginLeft - marginRight;
  const plotH = height - marginTop - marginBottom;

  const allVals = seriesList.flatMap((s) => s.values);
  const maxSeriesVal = Math.max(...allVals, timelineMetric === "annual" ? (refValue || 0) : 0, 5);
  const yMax = maxSeriesVal * 1.1;

  const xPad = Math.min(34, plotW * 0.04);
  const innerW = Math.max(100, plotW - xPad * 2);
  const xScale = (pIdx) =>
    marginLeft + xPad + (periodKeys.length > 1 ? (pIdx / (periodKeys.length - 1)) * innerW : innerW / 2);
  const yScale = (v) => marginTop + plotH - (v / (yMax || 1)) * plotH;

  // Nice Y ticks
  const tickCount = 5;
  const rawStep = maxSeriesVal / tickCount;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep || 1)));
  const residual = rawStep / mag;
  const niceStep = residual > 5 ? 10 * mag : residual > 2 ? 5 * mag : residual > 1 ? 2 * mag : mag;
  const yTicks = [];
  for (let t = 0; t <= yMax + niceStep * 0.01; t += niceStep) {
    if (t <= yMax * 1.02) yTicks.push(Number(t.toFixed(1)));
  }

  const filterAttr = paintedEffect ? `filter="url(#pomologicalPaint)"` : "";
  const unitSuffix = timelineMetric === "share" ? "%" : "";

  let svg = `<svg id="mainRenderedSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family: ${escapeXml(fontFamily)};">`;
  svg += buildSvgFilterDefs(paintedEffect, theme.outerBg);
  svg += `<rect x="0" y="0" width="${width}" height="${height}" fill="${theme.outerBg}"/>`;
  svg += `<rect x="${marginLeft}" y="${marginTop}" width="${plotW}" height="${plotH}" fill="${theme.panelBg}" rx="4"/>`;

  // Horizontal Y gridlines & labels
  for (const yt of yTicks) {
    const yPos = yScale(yt).toFixed(1);
    svg += `<line x1="${marginLeft}" y1="${yPos}" x2="${marginLeft + plotW}" y2="${yPos}" stroke="${theme.gridColor}" stroke-width="1.2"/>`;
    svg += `<text x="${marginLeft - 10}" y="${(parseFloat(yPos) + 4).toFixed(1)}" text-anchor="end" fill="${theme.mutedColor}" font-size="12">${yt.toLocaleString()}${unitSuffix}</text>`;
  }

  // Vertical Period gridlines & X-axis Period ticks (with January year-boundary emphasis on multi-year monthly plots)
  const xLabelStride = periodKeys.length > 24 ? Math.ceil(periodKeys.length / 18) : 1;
  periodKeys.forEach((pk, pIdx) => {
    const xPos = xScale(pIdx).toFixed(1);
    const isJanBoundary = isMonthlySeries && pIdx > 0 && pk.endsWith("-01");
    const gridW = isJanBoundary ? "1.6" : "1";
    const gridDash = isJanBoundary ? "none" : "3,4";
    svg += `<line x1="${xPos}" y1="${marginTop}" x2="${xPos}" y2="${marginTop + plotH}" stroke="${theme.gridColor}" stroke-width="${gridW}" stroke-dasharray="${gridDash}"/>`;
    if (pIdx % xLabelStride === 0 || pIdx === periodKeys.length - 1 || isJanBoundary) {
      const disp = formatPeriodDisplayJs(pk, periodKeys.length > 12);
      svg += `<line x1="${xPos}" y1="${marginTop + plotH}" x2="${xPos}" y2="${marginTop + plotH + 6}" stroke="${theme.mutedColor}" stroke-width="1.2"/>`;
      if (rotateXTicks) {
        svg += `<text transform="translate(${xPos}, ${marginTop + plotH + 13}) rotate(-38)" text-anchor="end" fill="${theme.textColor}" font-size="11.2" font-weight="600">${escapeXml(disp)}</text>`;
      } else {
        svg += `<text x="${xPos}" y="${marginTop + plotH + 23}" text-anchor="middle" fill="${theme.textColor}" font-size="12" font-weight="600">${escapeXml(disp)}</text>`;
      }
    }
  });

  // Optional horizontal reference threshold line (for raw period counts)
  if (timelineMetric === "annual" && refValue !== null && refValue > 0 && refValue <= yMax) {
    const ry = yScale(refValue).toFixed(1);
    svg += `<line x1="${marginLeft}" y1="${ry}" x2="${marginLeft + plotW}" y2="${ry}" stroke="${theme.vlineColor}" stroke-width="1.5" stroke-dasharray="6,6"/>`;
    svg += `<text x="${marginLeft + 8}" y="${(parseFloat(ry) - 6).toFixed(1)}" fill="${theme.vlineColor}" font-size="11.5" font-weight="700">Ref: ${refValue.toLocaleString()}</text>`;
  }

  svg += `<g ${filterAttr}>`;

  const strokeWidth = seriesList.length > 20 ? 2.0 : seriesList.length > 10 ? 2.5 : 3.1;
  const dotRadius = periodKeys.length > 24 ? 3.2 : seriesList.length > 20 ? 3.5 : seriesList.length > 10 ? 4.3 : 5.0;
  const dashPatterns = ["", "7,4", "3,3"];

  // Draw back-to-front so rank #1 is rendered crispest on top
  const endLabelCandidates = [];
  for (let sIdx = seriesList.length - 1; sIdx >= 0; sIdx--) {
    const s = seriesList[sIdx];
    const pts = s.values.map((v, pIdx) => ({
      x: xScale(pIdx),
      y: yScale(v),
      val: v,
      raw: s.rawVals[pIdx],
      pk: periodKeys[pIdx],
    }));

    const pathD =
      timelineCurve === "linear"
        ? pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ")
        : buildMonotoneCubicPath(pts);
    const dash = themeKey === "sector_split" && s.item.category === "Research Institute"
      ? `stroke-dasharray="6,3"`
      : seriesList.length > 10 && s.idx >= 8
      ? `stroke-dasharray="${dashPatterns[s.idx % dashPatterns.length]}"`
      : "";

    svg += `<path d="${pathD}" fill="none" stroke="${s.color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" opacity="0.92" ${dash}/>`;

    const showPointLabels =
      showValues &&
      ((seriesList.length <= 6 && periodKeys.length <= 14) || periodKeys.length <= 8);

    pts.forEach((p, pIdx) => {
      const dispPeriod = formatPeriodDisplayJs(p.pk, false);
      const tip = `${s.item.acronym || s.item.institution_name} (${formatPrimaryIdText(s.item)}) · ${dispPeriod}: ${p.val.toLocaleString()}${unitSuffix}`;
      svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${dotRadius}" fill="${s.color}" stroke="${theme.panelBg}" stroke-width="1.4"><title>${escapeXml(tip)}</title></circle>`;
      if (showPointLabels || (showValues && (pIdx === 0 || pIdx === periodKeys.length - 1) && seriesList.length <= 10)) {
        svg += `<text x="${p.x.toFixed(1)}" y="${(p.y - dotRadius - 5).toFixed(1)}" text-anchor="middle" fill="${s.color}" font-size="10.2" font-weight="700">${p.val.toLocaleString()}${unitSuffix}</text>`;
      }
    });

    const lastPt = pts[pts.length - 1];
    endLabelCandidates.push({
      series: s,
      xEnd: lastPt.x,
      yTarget: lastPt.y,
      lastVal: lastPt.val,
    });
  }

  svg += `</g>`;

  // Direct collision-free end-of-line entity labels on right margin (max 28 labels for readability)
  const maxDirectLabels = 28;
  const visibleEndLabels = [...endLabelCandidates]
    .sort((a, b) => a.series.idx - b.series.idx)
    .slice(0, maxDirectLabels);
  const relaxed = relaxVerticalPositions(
    visibleEndLabels,
    marginTop + 10,
    marginTop + plotH - 6,
    seriesList.length > 18 ? 14 : 17
  );

  const labelStartX = marginLeft + plotW + 12;
  relaxed.forEach((el) => {
    const s = el.series;
    const valTag = `${el.lastVal.toLocaleString()}${unitSuffix}`;
    const txt = `${s.label} (${valTag})`;
    const shortTxt = txt.length > 32 ? txt.slice(0, 30) + "…" : txt;
    svg += `<polyline points="${(el.xEnd + 5).toFixed(1)},${el.yTarget.toFixed(1)} ${(marginLeft + plotW + 3).toFixed(1)},${el.yPlaced.toFixed(1)} ${(labelStartX - 3).toFixed(1)},${el.yPlaced.toFixed(1)}" fill="none" stroke="${s.color}" stroke-width="1" opacity="0.65"/>`;
    svg += `<circle cx="${(labelStartX + 3).toFixed(1)}" cy="${(el.yPlaced - 3.5).toFixed(1)}" r="3.8" fill="${s.color}"/>`;
    svg += `<text x="${(labelStartX + 11).toFixed(1)}" y="${el.yPlaced.toFixed(1)}" fill="${theme.textColor}" font-size="11.5" font-weight="600">${escapeXml(shortTxt)}</text>`;
  });

  // Titles & Axis Labels
  svg += `<text x="${marginLeft}" y="32" fill="${theme.textColor}" font-size="20" font-weight="700">${escapeXml(title)}</text>`;
  if (subtitle) {
    svg += `<text x="${marginLeft}" y="53" fill="${theme.mutedColor}" font-size="13.5">${escapeXml(subtitle)}</text>`;
  }

  const effectiveYLabel =
    timelineMetric === "cumulative"
      ? `${yLabel} (Acumulado)`
      : timelineMetric === "share"
      ? "Participación del grupo (%)"
      : timelineMetric === "index100"
      ? "Índice de crecimiento (Base = 100)"
      : yLabel;

  svg += `<text x="${(marginLeft + plotW / 2).toFixed(1)}" y="${height - 16}" text-anchor="middle" fill="${theme.textColor}" font-size="14" font-weight="600">${escapeXml(xLabel)}</text>`;
  svg += `<text transform="translate(24, ${(marginTop + plotH / 2).toFixed(1)}) rotate(-90)" text-anchor="middle" fill="${theme.textColor}" font-size="14" font-weight="600">${escapeXml(effectiveYLabel)}</text>`;

  if (themeKey === "sector_split") {
    svg += `
      <g transform="translate(${width - marginRight - 235}, 20)">
        <circle cx="8" cy="8" r="5" fill="#0f766e"/><text x="18" y="12" fill="${theme.textColor}" font-size="12">Pública</text>
        <circle cx="82" cy="8" r="5" fill="#2563eb"/><text x="92" y="12" fill="${theme.textColor}" font-size="12">Privada</text>
        <circle cx="156" cy="8" r="5" fill="#d97706"/><text x="166" y="12" fill="${theme.textColor}" font-size="12">Instituto</text>
      </g>
    `;
  }

  svg += `</svg>`;
  return svg;
}

function lerpRgb(c1, c2, t) {
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * t);
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * t);
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * t);
  return { css: `rgb(${r},${g},${b})`, lum: 0.299 * r + 0.587 * g + 0.114 * b };
}

function getHeatmapCellColor(val, maxVal, themeKey) {
  const t = maxVal <= 0 || val <= 0 ? 0 : Math.pow(Math.min(1, val / maxVal), 0.65);
  const ramps = {
    pomological: [[251, 245, 230], [217, 155, 102], [110, 38, 37]],
    solarized_dark: [[7, 54, 66], [38, 139, 210], [251, 191, 36]],
    viridis: [[244, 246, 249], [33, 145, 140], [68, 1, 84]],
    default: [[248, 250, 252], [56, 189, 248], [15, 118, 110]],
  };
  const ramp = ramps[themeKey] || ramps.default;
  if (t <= 0.5) {
    return lerpRgb(ramp[0], ramp[1], t * 2);
  }
  return lerpRgb(ramp[1], ramp[2], (t - 0.5) * 2);
}

function buildTemporalHeatmapSvg(items, periods, opts) {
  const { themeKey, theme, labelMode = "name_acr", fontFamily, showValues, title, subtitle } = opts;
  const periodKeys = periods.map(String);
  const n = items.length;
  const itemLabels = items.map((i) => formatChartEntityLabel(i, labelMode));
  const maxLblLen = Math.max(...itemLabels.map((s) => s.length), 18);

  const rotateHeaders = periodKeys.length > 10 && periodKeys.some((p) => p.includes("-"));
  const marginLeft = Math.min(430, Math.max(220, maxLblLen * 6.2 + 36));
  const marginRight = 95;
  const marginTop = (subtitle ? 92 : 74) + (rotateHeaders ? 24 : 0);
  const marginBottom = 46;
  const cellW = Math.max(36, Math.min(90, Math.floor(720 / Math.max(1, periodKeys.length))));
  const rowH = n > 35 ? 22 : n > 18 ? 27 : 34;

  const plotW = cellW * periodKeys.length;
  const plotH = rowH * n;
  const width = Math.max(920, marginLeft + plotW + marginRight);
  const height = marginTop + plotH + marginBottom;

  let maxCellVal = 1;
  items.forEach((it) => {
    periodKeys.forEach((pk) => {
      const v = getItemPeriodValue(it, pk);
      if (v > maxCellVal) maxCellVal = v;
    });
  });

  let svg = `<svg id="mainRenderedSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family: ${escapeXml(fontFamily)};">`;
  svg += `<rect x="0" y="0" width="${width}" height="${height}" fill="${theme.outerBg}"/>`;

  // Column period headers
  periodKeys.forEach((pk, pIdx) => {
    const cx = marginLeft + pIdx * cellW + cellW / 2;
    const disp = formatPeriodDisplayJs(pk, true);
    if (rotateHeaders) {
      svg += `<text transform="translate(${cx.toFixed(1)}, ${marginTop - 8}) rotate(-38)" text-anchor="start" fill="${theme.textColor}" font-size="11" font-weight="700">${escapeXml(disp)}</text>`;
    } else {
      svg += `<text x="${cx.toFixed(1)}" y="${marginTop - 10}" text-anchor="middle" fill="${theme.textColor}" font-size="12" font-weight="700">${escapeXml(disp)}</text>`;
    }
  });
  svg += `<text x="${(marginLeft + plotW + 42).toFixed(1)}" y="${marginTop - 10}" text-anchor="middle" fill="${theme.textColor}" font-size="12.5" font-weight="700">Total</text>`;

  const fontSize = n > 35 ? 10.8 : 12;
  const cellFont = cellW < 44 ? 9.8 : fontSize - 0.5;
  items.forEach((it, rIdx) => {
    const ry = marginTop + rIdx * rowH;
    const yText = itemLabels[rIdx].length > 62 ? itemLabels[rIdx].slice(0, 60) + "…" : itemLabels[rIdx];
    svg += `<text x="${marginLeft - 10}" y="${(ry + rowH * 0.64).toFixed(1)}" text-anchor="end" fill="${theme.mutedColor}" font-size="${fontSize}">${escapeXml(yText)}</text>`;

    let rowSum = 0;
    periodKeys.forEach((pk, pIdx) => {
      const val = getItemPeriodValue(it, pk);
      rowSum += val;
      const cx = marginLeft + pIdx * cellW;
      const cellCol = getHeatmapCellColor(val, maxCellVal, themeKey);
      const txtFill = cellCol.lum < 140 ? "#ffffff" : "#0f172a";
      svg += `<rect x="${(cx + 1).toFixed(1)}" y="${(ry + 1).toFixed(1)}" width="${(cellW - 2).toFixed(1)}" height="${(rowH - 2).toFixed(1)}" fill="${cellCol.css}" rx="3"><title>${escapeXml(it.acronym || it.institution_name)} (${formatPeriodDisplayJs(pk, false)}): ${val.toLocaleString()}</title></rect>`;
      if (showValues && (cellW >= 34 || val > 0)) {
        svg += `<text x="${(cx + cellW / 2).toFixed(1)}" y="${(ry + rowH * 0.65).toFixed(1)}" text-anchor="middle" fill="${txtFill}" font-size="${cellFont}" font-weight="${val > 0 ? 600 : 400}">${val.toLocaleString()}</text>`;
      }
    });

    svg += `<text x="${(marginLeft + plotW + 42).toFixed(1)}" y="${(ry + rowH * 0.65).toFixed(1)}" text-anchor="middle" fill="${theme.textColor}" font-size="${fontSize}" font-weight="700">${rowSum.toLocaleString()}</text>`;
  });

  svg += `<text x="${marginLeft}" y="30" fill="${theme.textColor}" font-size="20" font-weight="700">${escapeXml(title)}</text>`;
  if (subtitle) {
    svg += `<text x="${marginLeft}" y="50" fill="${theme.mutedColor}" font-size="13">${escapeXml(subtitle)}</text>`;
  }
  svg += `</svg>`;
  return svg;
}

function buildYearlyAggregateBarsSvg(items, periods, opts) {
  const { theme, fontFamily, showValues, paintedEffect, title, subtitle, xLabel, yLabel } = opts;
  const periodKeys = periods.map(String);
  const rotateXTicks = periodKeys.length > 10 && periodKeys.some((p) => p.includes("-"));
  const width = Math.max(1040, periodKeys.length * 34 + 160);
  const height = rotateXTicks ? 670 : 640;
  const marginTop = subtitle ? 84 : 64;
  const marginBottom = rotateXTicks ? 96 : 74;
  const marginLeft = 88;
  const marginRight = 50;
  const plotW = width - marginLeft - marginRight;
  const plotH = height - marginTop - marginBottom;

  const periodStats = periodKeys.map((pk) => {
    let pubUniv = 0;
    let privUniv = 0;
    let pubInst = 0;
    items.forEach((it) => {
      const v = getItemPeriodValue(it, pk);
      if (it.category === "Research Institute") pubInst += v;
      else if (it.inst_type === "Private") privUniv += v;
      else pubUniv += v;
    });
    return { pk, pubUniv, privUniv, pubInst, total: pubUniv + privUniv + pubInst };
  });

  const maxTot = Math.max(...periodStats.map((s) => s.total), 10);
  const yMax = maxTot * 1.12;
  const yScale = (v) => marginTop + plotH - (v / yMax) * plotH;

  let svg = `<svg id="mainRenderedSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family: ${escapeXml(fontFamily)};">`;
  svg += buildSvgFilterDefs(paintedEffect, theme.outerBg);
  svg += `<rect x="0" y="0" width="${width}" height="${height}" fill="${theme.outerBg}"/>`;
  svg += `<rect x="${marginLeft}" y="${marginTop}" width="${plotW}" height="${plotH}" fill="${theme.panelBg}" rx="4"/>`;

  for (let i = 0; i <= 5; i++) {
    const val = Math.round((maxTot / 5) * i);
    const y = yScale(val).toFixed(1);
    svg += `<line x1="${marginLeft}" y1="${y}" x2="${marginLeft + plotW}" y2="${y}" stroke="${theme.gridColor}" stroke-width="1.2"/>`;
    svg += `<text x="${marginLeft - 10}" y="${(parseFloat(y) + 4).toFixed(1)}" text-anchor="end" fill="${theme.mutedColor}" font-size="12">${val.toLocaleString()}</text>`;
  }

  const colW = plotW / periodKeys.length;
  const barW = Math.min(68, Math.max(12, colW * 0.65));
  const trendPts = [];

  periodStats.forEach((st, idx) => {
    const cx = marginLeft + colW * (idx + 0.5);
    const base = marginTop + plotH;
    const hPub = (st.pubUniv / yMax) * plotH;
    const hPriv = (st.privUniv / yMax) * plotH;
    const hInst = (st.pubInst / yMax) * plotH;

    let curY = base;
    if (hPub > 0) {
      curY -= hPub;
      svg += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${curY.toFixed(1)}" width="${barW.toFixed(1)}" height="${hPub.toFixed(1)}" fill="#0f766e"/>`;
    }
    if (hPriv > 0) {
      curY -= hPriv;
      svg += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${curY.toFixed(1)}" width="${barW.toFixed(1)}" height="${hPriv.toFixed(1)}" fill="#2563eb"/>`;
    }
    if (hInst > 0) {
      curY -= hInst;
      svg += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${curY.toFixed(1)}" width="${barW.toFixed(1)}" height="${hInst.toFixed(1)}" fill="#d97706"/>`;
    }

    trendPts.push({ x: cx, y: yScale(st.total) });
    if (showValues) {
      svg += `<text x="${cx.toFixed(1)}" y="${(yScale(st.total) - 8).toFixed(1)}" text-anchor="middle" fill="${theme.textColor}" font-size="${periodKeys.length > 20 ? 10 : 12}" font-weight="700">${st.total.toLocaleString()}</text>`;
    }
    const disp = formatPeriodDisplayJs(st.pk, periodKeys.length > 10);
    if (rotateXTicks) {
      svg += `<text transform="translate(${cx.toFixed(1)}, ${marginTop + plotH + 14}) rotate(-38)" text-anchor="end" fill="${theme.textColor}" font-size="11.2" font-weight="600">${escapeXml(disp)}</text>`;
    } else {
      svg += `<text x="${cx.toFixed(1)}" y="${marginTop + plotH + 22}" text-anchor="middle" fill="${theme.textColor}" font-size="12" font-weight="600">${escapeXml(disp)}</text>`;
    }
  });

  if (trendPts.length >= 2) {
    const trendD = buildMonotoneCubicPath(trendPts);
    svg += `<path d="${trendD}" fill="none" stroke="${theme.vlineColor}" stroke-width="2.2" stroke-dasharray="5,4"/>`;
    trendPts.forEach((p) => {
      svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.6" fill="${theme.vlineColor}"/>`;
    });
  }

  // Sector legend
  svg += `
    <g transform="translate(${width - marginRight - 300}, 20)">
      <rect x="0" y="2" width="11" height="11" rx="2" fill="#0f766e"/><text x="15" y="12" fill="${theme.textColor}" font-size="11.5">Univ. Pública</text>
      <rect x="102" y="2" width="11" height="11" rx="2" fill="#2563eb"/><text x="117" y="12" fill="${theme.textColor}" font-size="11.5">Univ. Privada</text>
      <rect x="206" y="2" width="11" height="11" rx="2" fill="#d97706"/><text x="221" y="12" fill="${theme.textColor}" font-size="11.5">Inst. Público</text>
    </g>
  `;

  svg += `<text x="${marginLeft}" y="32" fill="${theme.textColor}" font-size="20" font-weight="700">${escapeXml(title)}</text>`;
  if (subtitle) {
    svg += `<text x="${marginLeft}" y="52" fill="${theme.mutedColor}" font-size="13">${escapeXml(subtitle)}</text>`;
  }
  svg += `<text x="${marginLeft + plotW / 2}" y="${height - 16}" text-anchor="middle" fill="${theme.textColor}" font-size="14" font-weight="600">${escapeXml(xLabel)}</text>`;
  svg += `<text transform="translate(24, ${marginTop + plotH / 2}) rotate(-90)" text-anchor="middle" fill="${theme.textColor}" font-size="14" font-weight="600">${escapeXml(yLabel)}</text>`;
  svg += `</svg>`;
  return svg;
}

function buildMiniSparklineSvg(vals, color = "#0f766e") {
  if (!vals || vals.length < 2) return "";
  const w = 58;
  const h = 18;
  const maxV = Math.max(...vals, 1);
  const minV = Math.min(...vals, 0);
  const span = maxV - minV || 1;
  const pts = vals
    .map((v, i) => {
      const x = 2 + (i / (vals.length - 1)) * (w - 4);
      const y = h - 3 - ((v - minV) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const lastY = (h - 3 - ((vals[vals.length - 1] - minV) / span) * (h - 6)).toFixed(1);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="vertical-align:middle;margin-right:5px;"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${w - 2}" cy="${lastY}" r="2.2" fill="${color}"/></svg>`;
}

function renderComparisonTable(items) {
  const search = (document.getElementById("compTableSearch").value || "").toLowerCase().trim();
  const totalSum = items.reduce((s, i) => s + (i.total_results || 0), 0) || 1;
  const thead = document.getElementById("comparisonTableHead");
  const tbody = document.querySelector("#comparisonDataTable tbody");
  const periods = getActivePeriods();
  const isMulti = isActiveRunMultiYear() && periods.length > 1;

  const filtered = search
    ? items.filter(
        (i) =>
          (i.afid || "").toLowerCase().includes(search) ||
          (i.ror_id || "").toLowerCase().includes(search) ||
          (i.entity_uid || "").toLowerCase().includes(search) ||
          (i.acronym || "").toLowerCase().includes(search) ||
          (i.institution_name || "").toLowerCase().includes(search) ||
          (i.city || "").toLowerCase().includes(search)
      )
    : items;

  if (isMulti) {
    const compactHdr = periods.length > 8;
    if (thead) {
      const pHeaders = periods
        .map((p) => `<th class="num-col" style="white-space:nowrap;">${escapeXml(formatPeriodDisplayJs(p, compactHdr))}</th>`)
        .join("");
      const firstLbl = formatPeriodDisplayJs(periods[0], true);
      const lastLbl = formatPeriodDisplayJs(periods[periods.length - 1], true);
      thead.innerHTML = `
        <tr>
          <th>#</th>
          <th>Identificadores (AF-ID / ROR)</th>
          <th>Acrónimo</th>
          <th>Entidad</th>
          <th>Sector</th>
          ${pHeaders}
          <th class="num-col">Total</th>
          <th>Tendencia (${escapeXml(firstLbl)}→${escapeXml(lastLbl)})</th>
        </tr>
      `;
    }

    tbody.innerHTML = filtered
      .map((item, idx) => {
        const badgeClass =
          item.category === "Research Institute"
            ? "badge-institute"
            : item.inst_type === "Public"
            ? "badge-public"
            : "badge-private";
        const acrHtml = item.acronym
          ? `<span class="acr-badge">${escapeXml(item.acronym)}</span>`
          : "—";
        const pVals = periods.map((p) => getItemPeriodValue(item, p));
        const rowTotal = pVals.reduce((a, b) => a + b, 0);
        const vFirst = pVals[0] ?? 0;
        const vLast = pVals[pVals.length - 1] ?? 0;
        const delta = vLast - vFirst;
        const pctText =
          vFirst > 0
            ? ` (${delta >= 0 ? "+" : ""}${((delta / vFirst) * 100).toFixed(0)}%)`
            : vLast > 0
            ? " (nuevo)"
            : "";
        const growthClass = delta > 0 ? "growth-pos" : delta < 0 ? "growth-neg" : "growth-flat";
        const sparkColor = delta > 0 ? "#15803d" : delta < 0 ? "#b91c1c" : "#64748b";
        const sparkSvg = buildMiniSparklineSvg(pVals, sparkColor);
        const pCols = pVals
          .map((v) => `<td class="num-col">${v.toLocaleString()}</td>`)
          .join("");

        return `
          <tr>
            <td>${idx + 1}</td>
            <td>${renderEntityIdBadgesHtml(item)}</td>
            <td>${acrHtml}</td>
            <td><strong>${escapeXml(item.institution_name)}</strong></td>
            <td><span class="badge ${badgeClass}">${escapeXml(item.inst_type)}</span></td>
            ${pCols}
            <td class="num-col"><strong>${rowTotal.toLocaleString()}</strong></td>
            <td style="white-space:nowrap;">${sparkSvg}<span class="${growthClass}">${delta >= 0 ? "+" : ""}${delta.toLocaleString()}${pctText}</span></td>
          </tr>
        `;
      })
      .join("");
    return;
  }

  if (thead) {
    thead.innerHTML = `
      <tr>
        <th>#</th>
        <th>Identificadores (AF-ID / ROR)</th>
        <th>Acrónimo</th>
        <th>Entidad</th>
        <th>Categoría</th>
        <th>Sector</th>
        <th>Ciudad</th>
        <th class="num-col">Publicaciones</th>
        <th class="num-col">% del Total</th>
        <th>Consulta Scopus</th>
      </tr>
    `;
  }

  tbody.innerHTML = filtered
    .map((item, idx) => {
      const pct = (((item.total_results || 0) / totalSum) * 100).toFixed(1);
      const badgeClass =
        item.category === "Research Institute"
          ? "badge-institute"
          : item.inst_type === "Public"
          ? "badge-public"
          : "badge-private";
      const acrHtml = item.acronym
        ? `<span class="acr-badge">${escapeXml(item.acronym)}</span>`
        : "—";
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>${renderEntityIdBadgesHtml(item)}</td>
          <td>${acrHtml}</td>
          <td><strong>${escapeXml(item.institution_name)}</strong></td>
          <td>${escapeXml(item.category)}</td>
          <td><span class="badge ${badgeClass}">${escapeXml(item.inst_type)}</span></td>
          <td>${escapeXml(item.city || "—")}</td>
          <td class="num-col">${(item.total_results || 0).toLocaleString()}</td>
          <td class="num-col">${pct}%</td>
          <td><code style="font-size:0.72rem;color:#475569;">${escapeXml(item.query_used)}</code></td>
        </tr>
      `;
    })
    .join("");
}

function bindComparisonControls() {
  document.getElementById("selectComparisonRun").addEventListener("change", (e) => {
    loadComparisonRun(parseInt(e.target.value, 10));
  });

  // Live reactive graph controls
  [
    "chartTypeSelect", "chartThemeSelect", "chartLabelModeSelect",
    "timelineMetricSelect", "timelineCurveSelect", "chartYearSliceSelect",
    "chartEntityFocusInput",
    "chartTitleInput", "chartSubtitleInput", "chartXLabelInput", "chartYLabelInput",
    "chartTopN", "chartSectorFilter", "chartCityFilter", "chartRefLineMode",
    "chartRefLineVal", "chartAspectSelect", "chartFontSelect", "chartShowValues",
    "chartPaintedEffect", "chartHideZero"
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", () => renderComparisonStage());
      el.addEventListener("change", () => renderComparisonStage());
    }
  });

  document.getElementById("compTableSearch").addEventListener("input", () => {
    renderComparisonTable(getFilteredComparisonItems());
  });

  // Toggle New Comparison Query Builder & Combine Saved Runs Cards
  document.getElementById("btnOpenNewComparison").addEventListener("click", () => {
    document.getElementById("combineRunsCard")?.classList.add("hidden");
    document.getElementById("newComparisonCard").classList.remove("hidden");
    renderYearSelectorChips();
  });
  document.getElementById("btnCloseNewComparison").addEventListener("click", () => {
    document.getElementById("newComparisonCard").classList.add("hidden");
  });

  document.getElementById("btnOpenCombineRuns")?.addEventListener("click", () => {
    document.getElementById("newComparisonCard").classList.add("hidden");
    renderCombineRunsChecklist();
    document.getElementById("combineRunsCard").classList.remove("hidden");
  });
  document.getElementById("btnCloseCombineRuns")?.addEventListener("click", () => {
    document.getElementById("combineRunsCard").classList.add("hidden");
  });
  document.getElementById("btnExecuteCombineRuns")?.addEventListener("click", executeCombineRuns);

  // Institution preset selection pills
  document.querySelectorAll(".pill-btn[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => applyInstitutionPreset(btn.dataset.preset));
  });

  // Year preset selection pills
  document.querySelectorAll(".year-preset-btn[data-ypreset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ySpec = btn.dataset.ypreset;
      document.getElementById("compQueryYear").value = ySpec;
      const yrs = parseYearsSpecJs(ySpec);
      const monthsOn = Boolean(document.getElementById("compEnableMonths")?.checked);
      const totalPts = monthsOn ? yrs.length * STATE.selectedMonthSet.size : yrs.length;
      document.getElementById("compTimelineBreakdown").checked = totalPts > 1;
      renderYearSelectorChips();
      renderMonthSelectorChips();
      updateQueryPreview();
    });
  });

  // Month toggle & Month preset selection pills
  document.getElementById("compEnableMonths")?.addEventListener("change", (e) => {
    const monthsOn = e.target.checked;
    const yrs = parseYearsSpecJs(document.getElementById("compQueryYear").value);
    const totalPts = monthsOn ? yrs.length * STATE.selectedMonthSet.size : yrs.length;
    document.getElementById("compTimelineBreakdown").checked = totalPts > 1;
    renderMonthSelectorChips();
    updateQueryPreview();
  });

  document.querySelectorAll(".month-preset-btn[data-mpreset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mList = parseMonthsPresetJs(btn.dataset.mpreset);
      STATE.selectedMonthSet = new Set(mList);
      const yrs = parseYearsSpecJs(document.getElementById("compQueryYear").value);
      const totalPts = yrs.length * STATE.selectedMonthSet.size;
      document.getElementById("compTimelineBreakdown").checked = totalPts > 1;
      renderMonthSelectorChips();
      updateQueryPreview();
    });
  });

  document.getElementById("instFilterSearch").addEventListener("input", () => {
    renderInstitutionChecklistItems();
  });

  document.getElementById("compQueryYear").addEventListener("input", () => {
    const yrs = parseYearsSpecJs(document.getElementById("compQueryYear").value);
    const monthsOn = Boolean(document.getElementById("compEnableMonths")?.checked);
    const totalPts = monthsOn ? yrs.length * STATE.selectedMonthSet.size : yrs.length;
    document.getElementById("compTimelineBreakdown").checked = totalPts > 1;
    renderYearSelectorChips();
    renderMonthSelectorChips();
    updateQueryPreview();
  });

  ["compQuerySubj", "compQueryOA", "compTimelineBreakdown"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", updateQueryPreview);
      el.addEventListener("change", updateQueryPreview);
    }
  });

  document.getElementById("btnRunComparisonJob").addEventListener("click", launchComparisonJob);

  document.getElementById("btnDeleteCompRun").addEventListener("click", async () => {
    if (!STATE.activeComparison) return;
    if (!confirm(`¿Eliminar la evaluación "${STATE.activeComparison.run.title}"?`)) return;
    await fetch(`/api/comparisons/${STATE.activeComparison.run.id}`, { method: "DELETE" });
    STATE.activeComparison = null;
    await loadBootstrapData();
  });

  // Export SVG & 300-DPI PNG
  document.getElementById("btnDownloadSvg").addEventListener("click", () => {
    const svgEl = document.getElementById("mainRenderedSvg");
    if (!svgEl) return;
    downloadSvgElement(svgEl, `Scopus_Graph_${Date.now()}.svg`);
  });

  document.getElementById("btnDownloadPng").addEventListener("click", () => {
    const svgEl = document.getElementById("mainRenderedSvg");
    if (!svgEl) return;
    downloadSvgAsPng(svgEl, `Scopus_Graph_300DPI_${Date.now()}.png`, 3.0);
  });
}

function populateInstitutionChecklists() {
  const instCount = STATE.institutions.filter((i) => i.category === "Research Institute").length;
  const univCount = STATE.institutions.filter((i) => i.category === "University").length;
  const instBtn = document.getElementById("presetInstitutesBtn");
  const univBtn = document.getElementById("presetAllUnivBtn");
  if (instBtn) instBtn.textContent = `Institutos Públicos (${instCount})`;
  if (univBtn) univBtn.textContent = `${univCount} Universidades`;

  const validUids = new Set(STATE.institutions.map((i) => i.entity_uid));
  const keptSelection = Array.from(STATE.selectedInstSet).filter((uid) => validUids.has(uid));
  STATE.selectedInstSet.clear();
  if (keptSelection.length > 0) {
    keptSelection.forEach((uid) => STATE.selectedInstSet.add(uid));
  } else {
    // Default preset: All Public Research Institutes (including IPIAP) by canonical UID
    STATE.institutions
      .filter((i) => i.category === "Research Institute")
      .forEach((i) => STATE.selectedInstSet.add(i.entity_uid));
  }

  renderInstitutionChecklistItems();
  updateQueryPreview();

  // Populate Harvester entity dropdown keyed strictly by canonical entity_uid
  const harvSel = document.getElementById("harvestInstSelect");
  const prevHarvVal = harvSel.value;
  harvSel.innerHTML = STATE.institutions
    .map((i) => {
      const idTag = formatPrimaryIdText(i);
      const acr = i.acronym ? `[${i.acronym}] ` : "";
      return `<option value="${escapeXml(i.entity_uid)}">${escapeXml(acr)}${escapeXml(idTag)} — ${escapeXml(i.name)}</option>`;
    })
    .join("");

  if (prevHarvVal && validUids.has(prevHarvVal)) {
    harvSel.value = prevHarvVal;
  } else {
    const defaultHarv =
      STATE.institutions.find((i) => i.ror_id === "02veev176") || STATE.institutions[0];
    if (defaultHarv) {
      harvSel.value = defaultHarv.entity_uid;
    }
  }
}

const AGRI6_CANONICAL_RORS = new Set([
  "02qztda51", // PUCE
  "05j136930", // ESPE
  "05xedqd83", // IKIAM
  "02veev176", // INABIO
  "0198j4566", // UDLA
  "01r2c3v86", // USFQ
]);

function applyInstitutionPreset(preset) {
  STATE.selectedInstSet.clear();
  if (preset === "institutes") {
    STATE.institutions
      .filter((i) => i.category === "Research Institute")
      .forEach((i) => STATE.selectedInstSet.add(i.entity_uid));
  } else if (preset === "agri6") {
    STATE.institutions
      .filter((i) => AGRI6_CANONICAL_RORS.has(i.ror_id))
      .forEach((i) => STATE.selectedInstSet.add(i.entity_uid));
  } else if (preset === "public_univ") {
    STATE.institutions
      .filter((i) => i.category === "University" && i.inst_type === "Public")
      .forEach((i) => STATE.selectedInstSet.add(i.entity_uid));
  } else if (preset === "private_univ") {
    STATE.institutions
      .filter((i) => i.category === "University" && i.inst_type === "Private")
      .forEach((i) => STATE.selectedInstSet.add(i.entity_uid));
  } else if (preset === "all_univ") {
    STATE.institutions
      .filter((i) => i.category === "University")
      .forEach((i) => STATE.selectedInstSet.add(i.entity_uid));
  }
  renderInstitutionChecklistItems();
  updateQueryPreview();
}

function renderInstitutionChecklistItems() {
  const filter = (document.getElementById("instFilterSearch").value || "").toLowerCase().trim();
  const box = document.getElementById("instChecklist");
  document.getElementById("selectedInstCount").textContent = String(STATE.selectedInstSet.size);

  const list = filter
    ? STATE.institutions.filter(
        (i) =>
          (i.afid || "").toLowerCase().includes(filter) ||
          (i.ror_id || "").toLowerCase().includes(filter) ||
          (i.entity_uid || "").toLowerCase().includes(filter) ||
          (i.acronym || "").toLowerCase().includes(filter) ||
          (i.name || "").toLowerCase().includes(filter) ||
          (i.city || "").toLowerCase().includes(filter)
      )
    : STATE.institutions;

  box.innerHTML = list
    .map((inst) => {
      const checked = STATE.selectedInstSet.has(inst.entity_uid) ? "checked" : "";
      const idText = formatPrimaryIdText(inst);
      const pillClass = parseAfids(inst.afid).length > 0
        ? "id-pill-afid"
        : inst.ror_id
        ? "id-pill-ror"
        : "id-pill-pending";
      return `
        <div class="checklist-item">
          <label title="${escapeXml(inst.name)} (${escapeXml(inst.city || inst.category)})">
            <input type="checkbox" data-entity-uid="${escapeXml(inst.entity_uid)}" ${checked} />
            ${inst.acronym ? `<span class="acr-badge">${escapeXml(inst.acronym)}</span>` : ""}
            <span class="checklist-item-text">${escapeXml(inst.name)}</span>
          </label>
          <span class="id-pill ${pillClass}">${escapeXml(idText)}</span>
        </div>
      `;
    })
    .join("");

  box.querySelectorAll("input[type=checkbox]").forEach((cb) => {
    cb.addEventListener("change", () => {
      const uid = cb.dataset.entityUid;
      if (cb.checked) STATE.selectedInstSet.add(uid);
      else STATE.selectedInstSet.delete(uid);
      document.getElementById("selectedInstCount").textContent = String(STATE.selectedInstSet.size);
      updateQueryPreview();
    });
  });
}

const SELECTABLE_CHIP_YEARS = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];

function renderYearSelectorChips() {
  const container = document.getElementById("yearChipsContainer");
  if (!container) return;
  const rawVal = document.getElementById("compQueryYear")?.value || "2022-2026";
  const activeYears = parseYearsSpecJs(rawVal);
  const activeSet = new Set(activeYears);

  const badge = document.getElementById("selectedYearsBadge");
  if (badge) {
    badge.textContent =
      activeYears.length === 1 ? `1 año (${activeYears[0]})` : `${activeYears.length} años`;
  }

  container.innerHTML = SELECTABLE_CHIP_YEARS.map((yr) => {
    const activeCls = activeSet.has(yr) ? "active" : "";
    return `<button type="button" class="year-chip ${activeCls}" data-chip-year="${yr}">${yr}</button>`;
  }).join("");

  container.querySelectorAll(".year-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const yr = parseInt(chip.dataset.chipYear, 10);
      const nextSet = new Set(parseYearsSpecJs(document.getElementById("compQueryYear").value));
      if (nextSet.has(yr)) {
        if (nextSet.size > 1) nextSet.delete(yr);
      } else {
        nextSet.add(yr);
      }
      const nextYears = Array.from(nextSet).sort((a, b) => a - b);
      document.getElementById("compQueryYear").value = formatYearsLabelJs(nextYears);
      const monthsOn = Boolean(document.getElementById("compEnableMonths")?.checked);
      const totalPts = monthsOn ? nextYears.length * STATE.selectedMonthSet.size : nextYears.length;
      document.getElementById("compTimelineBreakdown").checked = totalPts > 1;
      renderYearSelectorChips();
      renderMonthSelectorChips();
      updateQueryPreview();
    });
  });
}

function renderMonthSelectorChips() {
  const panel = document.getElementById("monthSelectorPanel");
  const container = document.getElementById("monthChipsContainer");
  const enabled = Boolean(document.getElementById("compEnableMonths")?.checked);
  if (panel) panel.classList.toggle("hidden", !enabled);
  if (!container) return;

  if (STATE.selectedMonthSet.size === 0) {
    for (let m = 1; m <= 12; m++) STATE.selectedMonthSet.add(m);
  }
  const monthsArr = Array.from(STATE.selectedMonthSet).sort((a, b) => a - b);
  const badge = document.getElementById("selectedMonthsBadge");
  if (badge) {
    const lbl = formatMonthsLabelEsJs(monthsArr);
    badge.textContent = `${monthsArr.length} ${monthsArr.length === 1 ? "mes" : "meses"}: ${lbl}`;
  }

  const yrs = parseYearsSpecJs(document.getElementById("compQueryYear")?.value || "2022-2026");
  const ptTag = document.getElementById("monthlyPointCountTag");
  if (ptTag) {
    const pts = Math.max(1, yrs.length) * monthsArr.length;
    ptTag.textContent = `${pts} ${pts === 1 ? "periodo" : "periodos"}`;
  }

  let html = "";
  for (let m = 1; m <= 12; m++) {
    const activeCls = STATE.selectedMonthSet.has(m) ? "active" : "";
    html += `<button type="button" class="month-chip ${activeCls}" data-chip-month="${m}">${MONTH_ABBR_ES_JS[m]}</button>`;
  }
  container.innerHTML = html;

  container.querySelectorAll(".month-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const m = parseInt(chip.dataset.chipMonth, 10);
      if (STATE.selectedMonthSet.has(m)) {
        if (STATE.selectedMonthSet.size > 1) STATE.selectedMonthSet.delete(m);
      } else {
        STATE.selectedMonthSet.add(m);
      }
      const curYrs = parseYearsSpecJs(document.getElementById("compQueryYear")?.value || "2025");
      document.getElementById("compTimelineBreakdown").checked =
        curYrs.length * STATE.selectedMonthSet.size > 1;
      renderMonthSelectorChips();
      updateQueryPreview();
    });
  });
}

function renderCombineRunsChecklist() {
  const box = document.getElementById("combineRunsChecklist");
  if (!box) return;
  if (!STATE.comparisonRuns.length) {
    box.innerHTML = `<div style="padding:8px;color:#64748b;">No hay evaluaciones guardadas aún.</div>`;
    return;
  }
  box.innerHTML = STATE.comparisonRuns
    .map((r) => {
      return `
        <div class="checklist-item">
          <label title="${escapeXml(r.title)}">
            <input type="checkbox" data-combine-run-id="${r.id}" />
            <span class="acr-badge">${escapeXml(r.year)}</span>
            <span class="checklist-item-text">${escapeXml(r.title)}</span>
          </label>
          <span class="city-tag">${escapeXml(r.subj_area)} · ${r.institution_count} ent.</span>
        </div>
      `;
    })
    .join("");
}

async function executeCombineRuns() {
  const box = document.getElementById("combineRunsChecklist");
  const alertBox = document.getElementById("combineRunsAlertBox");
  const checkedIds = Array.from(box.querySelectorAll("input[type=checkbox]:checked")).map((cb) =>
    parseInt(cb.dataset.combineRunId, 10)
  );
  if (checkedIds.length < 2) {
    alertBox.className = "alert-box error";
    alertBox.textContent = "Selecciona al menos 2 evaluaciones de distintos años para combinar.";
    alertBox.classList.remove("hidden");
    return;
  }

  const title = document.getElementById("combineRunsTitle").value.trim();
  const res = await fetch("/api/comparisons/combine", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ run_ids: checkedIds, title }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    alertBox.className = "alert-box error";
    alertBox.textContent = data.error || "No fue posible combinar las evaluaciones.";
    alertBox.classList.remove("hidden");
    return;
  }

  alertBox.classList.add("hidden");
  document.getElementById("combineRunsTitle").value = "";
  document.getElementById("combineRunsCard").classList.add("hidden");
  await loadBootstrapData();
  if (data.run_id) {
    await loadComparisonRun(data.run_id);
  }
}

let _previewReqSeq = 0;

async function updateQueryPreview() {
  const reqId = ++_previewReqSeq;
  const sampleUid =
    Array.from(STATE.selectedInstSet)[0] ||
    (STATE.institutions[0] && STATE.institutions[0].entity_uid) ||
    "60104441";
  const year = document.getElementById("compQueryYear").value || "2022-2026";
  const subj = document.getElementById("compQuerySubj").value || "ALL";
  const oa = document.getElementById("compQueryOA").checked;
  const enable_months = Boolean(document.getElementById("compEnableMonths")?.checked);
  const months = Array.from(STATE.selectedMonthSet).sort((a, b) => a - b);
  const timeline_breakdown = document.getElementById("compTimelineBreakdown")?.checked ?? true;

  try {
    const res = await fetch("/api/preview-query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entity_ref: sampleUid,
        year,
        enable_months,
        months,
        timeline_breakdown,
        subj_area: subj,
        open_access_only: oa,
      }),
    });
    if (!res.ok || reqId !== _previewReqSeq) return;
    const data = await res.json();
    if (data.query) {
      let extraNote = "";
      if (enable_months) {
        extraNote = `  /* Atomizado por mes (${data.months_label}): ${data.period_count} periodos YYYY-MM vía prism:coverDate */`;
      } else if (data.is_multi_year && data.parsed_years?.length > 1) {
        extraNote = `  /* Serie temporal: ${data.parsed_years.length} años (${data.years_label}) */`;
      }
      document.getElementById("compQueryPreview").textContent = `${data.query}${extraNote}`;
    }
  } catch (_err) {
    // Fallback preview if offline
  }
}

async function launchComparisonJob() {
  const entity_ids = Array.from(STATE.selectedInstSet);
  if (entity_ids.length === 0) {
    alert("Selecciona al menos una entidad (AF-ID / ROR) para consultar en Scopus.");
    return;
  }
  const rawYearStr = document.getElementById("compQueryYear").value || "2022-2026";
  const parsedYears = parseYearsSpecJs(rawYearStr);
  if (parsedYears.length === 0) {
    alert("Ingresa al menos un año válido de 4 dígitos (ej. 2025 o 2021-2026).");
    return;
  }
  const enable_months = Boolean(document.getElementById("compEnableMonths")?.checked);
  const months = Array.from(STATE.selectedMonthSet).sort((a, b) => a - b);
  const yearLabel = formatYearsLabelJs(parsedYears);
  const periodLabel = enable_months
    ? `${yearLabel} (${formatMonthsLabelEsJs(months)})`
    : yearLabel;
  const totalPeriods = enable_months ? parsedYears.length * months.length : parsedYears.length;
  const timeline_breakdown =
    totalPeriods > 1 && Boolean(document.getElementById("compTimelineBreakdown")?.checked);
  const subj_area = document.getElementById("compQuerySubj").value || "ALL";
  const open_access_only = document.getElementById("compQueryOA").checked;
  const sleep_time = parseFloat(document.getElementById("compSleepTime").value || "0.5");
  const defaultTitle = timeline_breakdown
    ? enable_months
      ? `Evolución Mensual Scopus (${periodLabel} — ${subj_area})`
      : `Evolución Temporal Scopus (${periodLabel} — ${subj_area})`
    : `Publicaciones Scopus (${periodLabel} — ${subj_area})`;
  const title = document.getElementById("compQueryTitle").value.trim() || defaultTitle;

  const res = await fetch("/api/jobs/comparison", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title,
      year: yearLabel,
      years: parsedYears,
      enable_months,
      months,
      timeline_breakdown,
      subj_area,
      open_access_only,
      sleep_time,
      entity_ids,
    }),
  });
  const data = await res.json();
  if (data.job_id) {
    startJobMonitoring(data.job_id);
  }
}

// ==================== TAB 2: HARVESTER & PUBLICATIONS CATALOG ====================

function populateHarvestDatasetsDropdown(selectId = null) {
  const html = STATE.harvestDatasets
    .map(
      (d) =>
        `<option value="${d.id}">${escapeXml(d.title)} [${d.total_records} artículos]</option>`
    )
    .join("");
  document.getElementById("selectHarvestDataset").innerHTML = html;
  document.getElementById("wcDatasetSelect").innerHTML = html;
  if (selectId) {
    document.getElementById("selectHarvestDataset").value = String(selectId);
    document.getElementById("wcDatasetSelect").value = String(selectId);
  }
}

async function loadHarvestDataset(dsId) {
  const res = await fetch(`/api/datasets/${dsId}`);
  if (!res.ok) return;
  const data = await res.json();
  STATE.activeDataset = data;

  const { dataset, publications } = data;
  document.getElementById("selectHarvestDataset").value = String(dataset.id);
  document.getElementById("wcDatasetSelect").value = String(dataset.id);

  document.getElementById("btnExportDatasetCsv").href = `/api/export/dataset/${dataset.id}?format=csv`;
  document.getElementById("btnExportDatasetXlsx").href = `/api/export/dataset/${dataset.id}?format=xlsx`;

  const acrTag = dataset.acronym
    ? `<span class="acr-badge">${escapeXml(dataset.acronym)}</span> `
    : "";
  document.getElementById("harvestDatasetMeta").innerHTML = `
    <div style="margin-bottom:4px;"><strong>Identificadores:</strong> ${renderEntityIdBadgesHtml(dataset)}</div>
    <div><strong>Entidad:</strong> ${acrTag}${escapeXml(dataset.institution_name)}</div>
    <div><strong>Año:</strong> ${escapeXml(dataset.year)} &nbsp;|&nbsp; <strong>Vista:</strong> ${escapeXml(dataset.view_mode)} &nbsp;|&nbsp; <strong>Artículos únicos:</strong> ${publications.length}</div>
    <div><strong>Consulta:</strong> <code>${escapeXml(dataset.query_used)}</code></div>
  `;

  renderDatasetJournalsChart(publications);
  renderPublicationsTable(publications);
}

function renderDatasetJournalsChart(publications) {
  const journalCounts = new Map();
  let withDoi = 0;
  for (const p of publications) {
    const j = (p.journal_name || "Sin Revista").trim();
    journalCounts.set(j, (journalCounts.get(j) || 0) + 1);
    if (p.doi) withDoi++;
  }
  const topJournals = Array.from(journalCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12);

  document.getElementById("datasetKpiPills").innerHTML = `
    <div class="kpi-chip">Total artículos: <strong>${publications.length}</strong></div>
    <div class="kpi-chip">Revistas distintas: <strong>${journalCounts.size}</strong></div>
    <div class="kpi-chip">Con DOI: <strong>${withDoi}</strong></div>
  `;

  if (topJournals.length === 0) {
    document.getElementById("datasetJournalsChart").innerHTML = "";
    return;
  }

  const maxCount = topJournals[0][1] || 1;
  const width = 940;
  const rowH = 26;
  const height = topJournals.length * rowH + 30;
  const leftM = 320;
  const barAreaW = width - leftM - 60;

  let svg = `<svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}">`;
  topJournals.forEach(([jName, count], idx) => {
    const y = idx * rowH + 16;
    const w = Math.max(4, (count / maxCount) * barAreaW);
    const color = PALETTES.paired[idx % PALETTES.paired.length];
    const shortJ = jName.length > 44 ? jName.slice(0, 42) + "…" : jName;
    svg += `<text x="${leftM - 10}" y="${y + 11}" text-anchor="end" font-size="11.5" fill="#334155">${escapeXml(shortJ)}</text>`;
    svg += `<rect x="${leftM}" y="${y}" width="${w.toFixed(1)}" height="15" rx="3" fill="${color}"/>`;
    svg += `<text x="${(leftM + w + 8).toFixed(1)}" y="${y + 12}" font-size="11.5" font-weight="700" fill="#0f172a">${count}</text>`;
  });
  svg += `</svg>`;
  document.getElementById("datasetJournalsChart").innerHTML = svg;
}

function renderPublicationsTable(publications) {
  const q = (document.getElementById("pubTableSearch").value || "").toLowerCase().trim();
  const tbody = document.querySelector("#publicationsDataTable tbody");

  const filtered = q
    ? publications.filter(
        (p) =>
          (p.article_name || "").toLowerCase().includes(q) ||
          (p.journal_name || "").toLowerCase().includes(q) ||
          (p.authors_list || "").toLowerCase().includes(q) ||
          (p.affiliations || "").toLowerCase().includes(q) ||
          (p.doi || "").toLowerCase().includes(q)
      )
    : publications;

  tbody.innerHTML = filtered
    .map((p, idx) => {
      const doiHtml = p.doi
        ? `<a class="doi-link" href="https://doi.org/${encodeURIComponent(p.doi)}" target="_blank" rel="noopener">${escapeXml(p.doi)}</a>`
        : "—";
      return `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeXml(p.article_name)}</strong></td>
          <td>${escapeXml(p.journal_name || "—")}</td>
          <td style="white-space:nowrap;">${escapeXml(p.date_publication || "—")}</td>
          <td>${escapeXml(p.issn_isbn || "—")}</td>
          <td>${escapeXml(p.authors_list || "—")}</td>
          <td style="font-size:0.75rem;color:#475569;">${escapeXml(p.affiliations || "—")}</td>
          <td>${doiHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function bindHarvestControls() {
  document.getElementById("selectHarvestDataset").addEventListener("change", (e) => {
    loadHarvestDataset(parseInt(e.target.value, 10));
  });

  document.getElementById("pubTableSearch").addEventListener("input", () => {
    if (STATE.activeDataset) {
      renderPublicationsTable(STATE.activeDataset.publications);
    }
  });

  document.getElementById("btnRunHarvestJob").addEventListener("click", async () => {
    const custom_identifier = document.getElementById("harvestCustomId").value.trim();
    const entity_ref = document.getElementById("harvestInstSelect").value;
    const year = document.getElementById("harvestYear").value.trim() || "2025";
    const subj_area = document.getElementById("harvestSubj").value || "ALL";
    const view_mode = document.getElementById("harvestViewMode").value || "STANDARD";
    const max_records = parseInt(document.getElementById("harvestMaxRecords").value || "500", 10);
    const extra_filter = document.getElementById("harvestExtraFilter").value.trim();
    const open_access_only = document.getElementById("harvestOAOnly").checked;

    const res = await fetch("/api/jobs/harvest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        custom_identifier,
        entity_ref,
        year,
        subj_area,
        view_mode,
        max_records,
        extra_filter,
        open_access_only,
      }),
    });
    const data = await res.json();
    if (data.job_id) {
      startJobMonitoring(data.job_id);
    }
  });

  document.getElementById("btnSendToWordcloud").addEventListener("click", () => {
    document.querySelector('.tab-btn[data-tab="tab-wordcloud"]').click();
    generateWordCloud();
  });

  document.getElementById("btnDeleteDataset").addEventListener("click", async () => {
    if (!STATE.activeDataset) return;
    if (!confirm(`¿Eliminar el dataset "${STATE.activeDataset.dataset.title}"?`)) return;
    await fetch(`/api/datasets/${STATE.activeDataset.dataset.id}`, { method: "DELETE" });
    STATE.activeDataset = null;
    await loadBootstrapData();
  });
}

// ==================== TAB 3: WORD CLOUD & TEXT ANALYTICS STUDIO ====================

function bindWordcloudControls() {
  document.getElementById("btnGenerateWordcloud").addEventListener("click", generateWordCloud);
  [
    "wcDatasetSelect", "wcSourceField", "wcPaletteSelect",
    "wcBgSelect", "wcMaxWords", "wcMinFreq", "wcRotPer"
  ].forEach((id) => {
    document.getElementById(id).addEventListener("change", generateWordCloud);
  });

  document.getElementById("btnDownloadWcSvg").addEventListener("click", () => {
    const svgEl = document.getElementById("wcRenderedSvg");
    if (svgEl) downloadSvgElement(svgEl, `Wordcloud_Scopus_${Date.now()}.svg`);
  });

  document.getElementById("btnDownloadWcPng").addEventListener("click", () => {
    const svgEl = document.getElementById("wcRenderedSvg");
    if (svgEl) downloadSvgAsPng(svgEl, `Wordcloud_Scopus_1200px_${Date.now()}.png`, 2.0);
  });
}

async function generateWordCloud() {
  const dsId = document.getElementById("wcDatasetSelect").value;
  if (!dsId) return;

  const source_field = document.getElementById("wcSourceField").value;
  const max_words = parseInt(document.getElementById("wcMaxWords").value || "110", 10);
  const min_freq = parseInt(document.getElementById("wcMinFreq").value || "1", 10);
  const extra_stopwords = document.getElementById("wcExtraStopwords").value || "";
  const split_mode = source_field === "affiliations" || source_field === "authors_list" ? "entities" : "words";

  const res = await fetch(`/api/datasets/${dsId}/wordcloud`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      source_field,
      max_words,
      min_freq,
      extra_stopwords,
      split_mode,
    }),
  });
  const data = await res.json();
  STATE.activeWordcloud = data.words || [];

  const fieldNames = {
    article_name: "Títulos de Artículos",
    journal_name: "Revistas Científicas (Journals)",
    affiliations: "Instituciones Coautoras",
    authors_list: "Autores e Investigadores",
  };
  document.getElementById("wcStageTitle").textContent = `Nube de Palabras — ${fieldNames[source_field] || source_field}`;
  document.getElementById("wcStageSubtitle").textContent = `${STATE.activeWordcloud.length} términos representados de ${data.total_documents || 0} publicaciones`;

  renderWordCloudSvg(STATE.activeWordcloud);
  renderWordCloudBarChart(STATE.activeWordcloud.slice(0, 25));
}

function renderWordCloudSvg(words) {
  const wrapper = document.getElementById("wordcloudCanvasWrapper");
  if (!words.length) {
    wrapper.innerHTML = `<div style="padding:40px;color:#64748b;">No hay términos que cumplan la frecuencia mínima.</div>`;
    return;
  }

  const palKey = document.getElementById("wcPaletteSelect").value;
  const palette = PALETTES[palKey] || PALETTES.paired;
  const bgColor = document.getElementById("wcBgSelect").value || "#ffffff";
  const rotPer = parseFloat(document.getElementById("wcRotPer").value || "12") / 100.0;

  const size = 760;
  const cx = size / 2;
  const cy = size / 2;

  const maxVal = words[0].value || 1;
  const minVal = words[words.length - 1].value || 1;

  // Deterministic pseudo-random helper so regeneration is clean
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const placedBoxes = [];
  const placedNodes = [];

  const intersects = (box) => {
    for (const b of placedBoxes) {
      if (
        box.x1 < b.x2 &&
        box.x2 > b.x1 &&
        box.y1 < b.y2 &&
        box.y2 > b.y1
      ) {
        return true;
      }
    }
    return false;
  };

  words.forEach((w, idx) => {
    const norm = maxVal === minVal ? 1 : (w.value - minVal) / (maxVal - minVal);
    const fontSize = Math.round(13 + Math.pow(norm, 0.78) * 58);
    const isVert = idx > 0 && rand() < rotPer;
    const displayWord = w.text.length > 34 ? w.text.slice(0, 32) + "…" : w.text;

    const approxW = displayWord.length * fontSize * 0.56 + 8;
    const approxH = fontSize * 1.05 + 6;
    const boxW = isVert ? approxH : approxW;
    const boxH = isVert ? approxW : approxH;

    // Archimedean spiral search from center (matching R wordcloud(random.order = FALSE))
    let placed = false;
    for (let step = 0; step < 2600; step++) {
      const theta = step * 0.35;
      const radius = 1.9 * theta;
      const x = cx + radius * Math.cos(theta);
      const y = cy + radius * Math.sin(theta);

      const candidate = {
        x1: x - boxW / 2,
        y1: y - boxH / 2,
        x2: x + boxW / 2,
        y2: y + boxH / 2,
      };

      if (
        candidate.x1 >= 16 &&
        candidate.x2 <= size - 16 &&
        candidate.y1 >= 16 &&
        candidate.y2 <= size - 16 &&
        !intersects(candidate)
      ) {
        placedBoxes.push(candidate);
        const color = palette[idx % palette.length];
        placedNodes.push({
          text: displayWord,
          value: w.value,
          x,
          y,
          fontSize,
          isVert,
          color,
        });
        placed = true;
        break;
      }
    }
  });

  let svg = `<svg id="wcRenderedSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;">`;
  svg += `<rect x="0" y="0" width="${size}" height="${size}" fill="${bgColor}"/>`;

  placedNodes.forEach((n) => {
    const transform = n.isVert
      ? `translate(${n.x.toFixed(1)}, ${n.y.toFixed(1)}) rotate(-90)`
      : `translate(${n.x.toFixed(1)}, ${n.y.toFixed(1)})`;
    svg += `<text transform="${transform}" text-anchor="middle" dominant-baseline="central" font-size="${n.fontSize}" font-weight="${n.fontSize > 34 ? 700 : 500}" fill="${n.color}"><title>${escapeXml(n.text)}: ${n.value}</title>${escapeXml(n.text)}</text>`;
  });

  svg += `</svg>`;
  wrapper.innerHTML = svg;
}

function renderWordCloudBarChart(topWords) {
  const container = document.getElementById("wcTopTermsBarChart");
  if (!topWords.length) {
    container.innerHTML = "";
    return;
  }
  const maxVal = topWords[0].value || 1;
  const width = 920;
  const rowH = 24;
  const height = topWords.length * rowH + 24;
  const leftM = 280;
  const barWMax = width - leftM - 70;
  const palKey = document.getElementById("wcPaletteSelect").value;
  const palette = PALETTES[palKey] || PALETTES.paired;

  let svg = `<svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}">`;
  topWords.forEach((w, idx) => {
    const y = idx * rowH + 12;
    const bw = Math.max(4, (w.value / maxVal) * barWMax);
    const color = palette[idx % palette.length];
    const shortT = w.text.length > 38 ? w.text.slice(0, 36) + "…" : w.text;
    svg += `<text x="${leftM - 10}" y="${y + 12}" text-anchor="end" font-size="11.5" fill="#334155">${escapeXml(shortT)}</text>`;
    svg += `<rect x="${leftM}" y="${y}" width="${bw.toFixed(1)}" height="15" rx="3" fill="${color}"/>`;
    svg += `<text x="${(leftM + bw + 8).toFixed(1)}" y="${y + 12}" font-size="11.5" font-weight="700" fill="#0f172a">${w.value}</text>`;
  });
  svg += `</svg>`;
  container.innerHTML = svg;
}

// ==================== TAB 4: INSTITUTIONS DIRECTORY & API SETTINGS ====================

function populateSettingsTab() {
  document.getElementById("settingsApiKey").value = STATE.settings.masked_api_key || "";
  document.getElementById("settingsInstToken").value = STATE.settings.inst_token || "";
  document.getElementById("settingsSleepTime").value = STATE.settings.sleep_time || "1.0";
  document.getElementById("settingsDefaultView").value = STATE.settings.default_view || "STANDARD";

  renderInstitutionsDirectoryTable();
}

function renderInstitutionsDirectoryTable() {
  const q = (document.getElementById("dirSearchInput").value || "").toLowerCase().trim();
  const list = q
    ? STATE.institutions.filter(
        (i) =>
          (i.afid || "").toLowerCase().includes(q) ||
          (i.ror_id || "").toLowerCase().includes(q) ||
          (i.entity_uid || "").toLowerCase().includes(q) ||
          (i.acronym || "").toLowerCase().includes(q) ||
          (i.name || "").toLowerCase().includes(q) ||
          (i.city || "").toLowerCase().includes(q) ||
          (i.category || "").toLowerCase().includes(q)
      )
    : STATE.institutions;

  document.getElementById("dirTotalCount").textContent = String(list.length);
  const tbody = document.querySelector("#institutionsDirTable tbody");
  tbody.innerHTML = list
    .map((inst) => {
      const badgeClass =
        inst.category === "Research Institute"
          ? "badge-institute"
          : inst.inst_type === "Public"
          ? "badge-public"
          : "badge-private";
      const acrHtml = inst.acronym
        ? `<span class="acr-badge">${escapeXml(inst.acronym)}</span>`
        : "—";
      return `
        <tr>
          <td>${renderAfidBadgesHtml(inst.afid, inst.afid_status)}</td>
          <td>${renderRorBadgeHtml(inst.ror_id)}</td>
          <td>${acrHtml}</td>
          <td><strong>${escapeXml(inst.name)}</strong></td>
          <td>${escapeXml(inst.category)}</td>
          <td><span class="badge ${badgeClass}">${escapeXml(inst.inst_type)}</span></td>
          <td>${escapeXml(inst.city || "—")}</td>
          <td>
            <div class="action-btns">
              <button class="btn btn-sm btn-outline" data-edit-inst="${inst.id}">Editar</button>
              <button class="btn btn-sm btn-ghost-danger" data-del-inst="${inst.id}">Eliminar</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll("[data-edit-inst]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = parseInt(btn.dataset.editInst, 10);
      const inst = STATE.institutions.find((i) => i.id === id);
      if (inst) startEditingInstitution(inst);
    });
  });

  tbody.querySelectorAll("[data-del-inst]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = parseInt(btn.dataset.delInst, 10);
      const inst = STATE.institutions.find((i) => i.id === id);
      const label = inst ? `${inst.acronym || ""} (${formatPrimaryIdText(inst)})`.trim() : `#${id}`;
      if (!confirm(`¿Eliminar la entidad ${label} del registro?`)) return;
      await fetch(`/api/institutions/${id}`, { method: "DELETE" });
      await loadBootstrapData();
    });
  });
}

function startEditingInstitution(inst) {
  document.getElementById("editInstId").value = String(inst.id);
  document.getElementById("newInstAfid").value = inst.afid || "";
  document.getElementById("newInstRor").value = inst.ror_id || "";
  document.getElementById("newInstAcronym").value = inst.acronym || "";
  document.getElementById("newInstCity").value = inst.city || "";
  document.getElementById("newInstName").value = inst.name || "";
  document.getElementById("newInstCategory").value = inst.category || "University";
  document.getElementById("newInstType").value = inst.inst_type || "Public";

  document.getElementById("instFormTitle").textContent = `Editar Entidad (${inst.acronym || formatPrimaryIdText(inst)})`;
  document.getElementById("btnAddInstitution").textContent = "💾 Actualizar Entidad";
  document.getElementById("btnCancelEditInst").classList.remove("hidden");
  document.getElementById("instFormAlertBox").classList.add("hidden");
  document.getElementById("newInstAfid").focus();
}

function resetInstitutionForm(clearAlert = true) {
  document.getElementById("editInstId").value = "";
  document.getElementById("newInstAfid").value = "";
  document.getElementById("newInstRor").value = "";
  document.getElementById("newInstAcronym").value = "";
  document.getElementById("newInstCity").value = "";
  document.getElementById("newInstName").value = "";
  document.getElementById("newInstCategory").value = "University";
  document.getElementById("newInstType").value = "Public";

  document.getElementById("instFormTitle").textContent = "Definir Entidad por Identificador";
  document.getElementById("btnAddInstitution").textContent = "+ Guardar Entidad";
  document.getElementById("btnCancelEditInst").classList.add("hidden");
  if (clearAlert) {
    document.getElementById("instFormAlertBox").classList.add("hidden");
  }
}

function bindSettingsControls() {
  document.getElementById("dirSearchInput").addEventListener("input", renderInstitutionsDirectoryTable);

  document.getElementById("btnSaveSettings").addEventListener("click", async () => {
    const api_key = document.getElementById("settingsApiKey").value.trim();
    const inst_token = document.getElementById("settingsInstToken").value.trim();
    const sleep_time = document.getElementById("settingsSleepTime").value;
    const default_view = document.getElementById("settingsDefaultView").value;

    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key, inst_token, sleep_time, default_view }),
    });
    const box = document.getElementById("apiTestResultBox");
    box.className = "alert-box success";
    box.textContent = "Configuración guardada correctamente.";
    box.classList.remove("hidden");
    await loadBootstrapData();
  });

  document.getElementById("btnTestApiKey").addEventListener("click", async () => {
    const box = document.getElementById("apiTestResultBox");
    box.className = "alert-box";
    box.textContent = "Conectando con api.elsevier.com...";
    box.classList.remove("hidden");

    const api_key = document.getElementById("settingsApiKey").value.trim();
    const inst_token = document.getElementById("settingsInstToken").value.trim();
    const res = await fetch("/api/test-key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key, inst_token }),
    });
    const data = await res.json();
    box.className = data.ok ? "alert-box success" : "alert-box error";
    box.textContent = data.message;
  });

  document.getElementById("btnCancelEditInst").addEventListener("click", () => {
    resetInstitutionForm(true);
  });

  document.getElementById("btnResolveEntityMeta").addEventListener("click", async () => {
    const afid = document.getElementById("newInstAfid").value.trim();
    const ror_id = document.getElementById("newInstRor").value.trim();
    const alertBox = document.getElementById("instFormAlertBox");

    if (!afid && !ror_id) {
      alertBox.className = "alert-box error";
      alertBox.textContent = "Ingresa primero un código Scopus AF-ID o ROR ID para consultar sus metadatos.";
      alertBox.classList.remove("hidden");
      return;
    }

    alertBox.className = "alert-box";
    alertBox.textContent = "Resolviendo metadatos oficiales desde ROR / Scopus API...";
    alertBox.classList.remove("hidden");

    try {
      const res = await fetch("/api/institutions/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ afid, ror_id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        alertBox.className = "alert-box error";
        alertBox.textContent = data.error || "No fue posible resolver el identificador.";
        return;
      }
      const ent = data.entity || {};
      if (ent.afid) document.getElementById("newInstAfid").value = ent.afid;
      if (ent.ror_id) document.getElementById("newInstRor").value = ent.ror_id;
      if (ent.acronym) document.getElementById("newInstAcronym").value = ent.acronym;
      if (ent.city) document.getElementById("newInstCity").value = ent.city;
      if (ent.name) document.getElementById("newInstName").value = ent.name;
      if (ent.category) document.getElementById("newInstCategory").value = ent.category;
      if (ent.inst_type) document.getElementById("newInstType").value = ent.inst_type;

      alertBox.className = "alert-box success";
      alertBox.textContent = `Metadatos resueltos: ${ent.acronym ? "[" + ent.acronym + "] " : ""}${ent.name || ent.afid || ent.ror_id}`;
    } catch (err) {
      alertBox.className = "alert-box error";
      alertBox.textContent = `Error al resolver metadatos: ${err}`;
    }
  });

  document.getElementById("btnAddInstitution").addEventListener("click", async () => {
    const editId = document.getElementById("editInstId").value.trim();
    const afid = document.getElementById("newInstAfid").value.trim();
    const ror_id = document.getElementById("newInstRor").value.trim();
    const acronym = document.getElementById("newInstAcronym").value.trim();
    const city = document.getElementById("newInstCity").value.trim();
    const name = document.getElementById("newInstName").value.trim();
    const category = document.getElementById("newInstCategory").value;
    const inst_type = document.getElementById("newInstType").value;
    const alertBox = document.getElementById("instFormAlertBox");

    if (!afid && !ror_id && !editId) {
      alertBox.className = "alert-box error";
      alertBox.textContent = "Debes definir la entidad por su Scopus AF-ID (ej. 60104441) y/o su ROR ID (ej. 0198j4566).";
      alertBox.classList.remove("hidden");
      return;
    }

    const res = await fetch("/api/institutions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editId ? parseInt(editId, 10) : null,
        afid,
        ror_id,
        acronym,
        name,
        category,
        inst_type,
        city,
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      alertBox.className = "alert-box error";
      alertBox.textContent = data.error || "Error al guardar la entidad.";
      alertBox.classList.remove("hidden");
      return;
    }

    resetInstitutionForm(false);
    alertBox.className = "alert-box success";
    alertBox.textContent = editId
      ? "Entidad actualizada correctamente."
      : "Entidad registrada correctamente por identificador.";
    alertBox.classList.remove("hidden");
    await loadBootstrapData();
  });

  document.getElementById("btnSyncScopusAfids").addEventListener("click", async () => {
    const res = await fetch("/api/jobs/sync-afids", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: false }),
    });
    const data = await res.json();
    if (data.job_id) {
      startJobMonitoring(data.job_id);
    }
  });
}

// ==================== BACKGROUND JOB MONITORING ====================

function startJobMonitoring(jobId) {
  STATE.activeJobId = jobId;
  const banner = document.getElementById("jobProgressBanner");
  banner.classList.remove("hidden");

  document.getElementById("jobCancelBtn").onclick = async () => {
    await fetch(`/api/jobs/${jobId}/cancel`, { method: "POST" });
  };

  if (STATE.jobPollTimer) clearInterval(STATE.jobPollTimer);
  STATE.jobPollTimer = setInterval(async () => {
    const res = await fetch(`/api/jobs/${jobId}`);
    if (!res.ok) return;
    const job = await res.json();

    document.getElementById("jobBannerTitle").textContent = job.title || "Consultando Scopus...";
    document.getElementById("jobBannerMessage").textContent = job.message || "";
    document.getElementById("jobBannerPercent").textContent = `${job.percent || 0}%`;
    document.getElementById("jobProgressBar").style.width = `${job.percent || 0}%`;
    document.getElementById("jobLogsConsole").textContent = (job.logs || []).join("\n");

    if (job.status === "completed" || job.status === "error" || job.status === "cancelled") {
      clearInterval(STATE.jobPollTimer);
      STATE.jobPollTimer = null;

      await loadBootstrapData();
      if (job.result_run_id) {
        document.getElementById("newComparisonCard").classList.add("hidden");
        await loadComparisonRun(job.result_run_id);
      }
      if (job.result_dataset_id) {
        await loadHarvestDataset(job.result_dataset_id);
      }
      setTimeout(() => {
        if (job.status === "completed") banner.classList.add("hidden");
      }, 3500);
    }
  }, 800);
}

// ==================== HIGH-RESOLUTION SVG & 300-DPI PNG EXPORT ====================

function downloadSvgElement(svgEl, filename) {
  const serializer = new XMLSerializer();
  let source = serializer.serializeToString(svgEl);
  if (!source.match(/^<svg[^>]+xmlns="http\:\/\/www\.w3\.org\/2000\/svg"/)) {
    source = source.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  const blob = new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + source], {
    type: "image/svg+xml;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function downloadSvgAsPng(svgEl, filename, scale = 3.0) {
  const serializer = new XMLSerializer();
  const svgStr = serializer.serializeToString(svgEl);
  const viewBox = (svgEl.getAttribute("viewBox") || "0 0 1000 700").split(/\s+/).map(Number);
  const w = viewBox[2] || 1000;
  const h = viewBox[3] || 700;

  const img = new Image();
  const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);

    canvas.toBlob((pngBlob) => {
      const pngUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement("a");
      a.href = pngUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(pngUrl);
    }, "image/png");
  };
  img.src = url;
}

