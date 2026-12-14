import { DatFileRenderer } from "./canvasRender.js";
import { MIN_SCALE, MAX_SCALE, OPTION_LINE_INFO } from "./constants.js";
import { Raster, parseDatPixels } from "./datParsing.js";
import {
  KnittingInspector,
  type ActiveFilter,
  type OptionLineCriterion,
} from "./interactions.js";
import { RowFoldMap, type FoldDivider } from "./rowFolding.js";
import { CanvasScrollbars } from "./scrollbars.js";
import { Viewport } from "./viewport.js";

const canvas = document.getElementById("canvas") as HTMLCanvasElement;
const canvasContainer = document.getElementById("canvasContainer") as HTMLDivElement;
const tooltip = document.getElementById("tooltip") as HTMLDivElement;
const scaleSlider = document.getElementById("scaleSlider") as HTMLInputElement;
const scaler = document.getElementById("scaler") as HTMLInputElement;
const fitBtn = document.getElementById("fitBtn") as HTMLButtonElement;
const fileInfo = document.getElementById("fileInfo") as HTMLSpanElement;
const statusInfo = document.getElementById("statusInfo") as HTMLSpanElement;
// const reloadBtn = document.getElementById("reloadBtn") as HTMLButtonElement;
const fileInput = document.getElementById("fileInput") as HTMLInputElement;
const togglePaneBtn = document.getElementById("togglePaneBtn") as HTMLButtonElement;
const sidePane = document.getElementById("sidePane") as HTMLElement;
const showDirectionToggle = document.getElementById("showDirectionToggle") as HTMLInputElement;
const hideXferToggle = document.getElementById("hideXferToggle") as HTMLInputElement;
const hideOtherToggle = document.getElementById("hideOtherToggle") as HTMLInputElement;
const recollapseBtn = document.getElementById("recollapseBtn") as HTMLButtonElement;
const optionLineSelect = document.getElementById("optionLineSelect") as HTMLSelectElement;
const optionValueSelect = document.getElementById("optionValueSelect") as HTMLSelectElement;
const addCriterionBtn = document.getElementById("addCriterionBtn") as HTMLButtonElement;
const clearCriteriaBtn = document.getElementById("clearCriteriaBtn") as HTMLButtonElement;
const criteriaList = document.getElementById("criteriaList") as HTMLDivElement;
const knitOnlyOptionFilter = document.getElementById("knitOnlyOptionFilter") as HTMLInputElement;
const stitchValueSelect = document.getElementById("stitchValueSelect") as HTMLSelectElement;
const applyOptionFilterBtn = document.getElementById("applyOptionFilterBtn") as HTMLButtonElement;
const clearRowHighlightBtn = document.getElementById("clearRowHighlightBtn") as HTMLButtonElement;
const criteriaCount = document.getElementById("criteriaCount") as HTMLSpanElement;
const applyStitchFilterBtn = document.getElementById("applyStitchFilterBtn") as HTMLButtonElement;
const clearPixelHighlightBtn = document.getElementById("clearPixelHighlightBtn") as HTMLButtonElement;
const dropTarget = document.getElementById("dropTarget") as HTMLDivElement;
const helpBtn = document.getElementById("helpBtn") as HTMLButtonElement;
const helpModal = document.getElementById("helpModal") as HTMLDivElement;
const vScrollbar = document.getElementById("vScrollbar") as HTMLDivElement;
const vThumb = document.getElementById("vThumb") as HTMLDivElement;
const hScrollbar = document.getElementById("hScrollbar") as HTMLDivElement;
const hThumb = document.getElementById("hThumb") as HTMLDivElement;

scaler.min = String(MIN_SCALE);
scaler.max = String(MAX_SCALE);
scaleSlider.min = String(MIN_SCALE);
scaleSlider.max = String(MAX_SCALE);

const viewport = new Viewport();
const renderer = new DatFileRenderer(canvas);

let currentFile: File | null = null;
let raster: Raster | null = null;
let inspector: KnittingInspector | null = null;
let foldMap: RowFoldMap | null = null;
let activeRowFilter: Set<number> | null = null;
let activeCellFilter: Map<number, Array<{ xStart: number; xEnd: number }>> | null = null;
let optionCriteria: OptionLineCriterion[] = [];
let hoverCell: { x: number; displayY: number } | null = null;
let hoveredDivider: FoldDivider | null = null;
let isDragging = false;
let didDrag = false;
let pointerDownPos = { x: 0, y: 0 };
let lastPointer = { x: 0, y: 0 };

const scrollbars = new CanvasScrollbars(
  vScrollbar,
  vThumb,
  hScrollbar,
  hThumb,
  canvas,
  viewport,
  () => (raster && foldMap ? { width: raster.width, height: Math.max(1, foldMap.visibleCount) } : null),
  () => render(),
);

// Populate option line dropdown
for (const [id, desc] of Object.entries(OPTION_LINE_INFO)) {
  const opt = document.createElement("option");
  opt.value = id;
  opt.textContent = desc ? `${id} — ${desc}` : id;
  optionLineSelect.appendChild(opt);
}
optionLineSelect.value = "R3";

function formatOptionValue(val: number): string {
  return val === 0 ? "0 (none)" : String(val);
}

function updateCriteriaControls(): void {
  const count = optionCriteria.length;
  criteriaCount.textContent = `${count} ${count === 1 ? "criterion" : "criteria"}`;
  applyOptionFilterBtn.disabled = !inspector || count === 0;
  clearCriteriaBtn.disabled = count === 0;
}

function updateHighlightButtons(): void {
  const hasKnitOnly = knitOnlyOptionFilter.checked && inspector !== null;
  clearRowHighlightBtn.disabled = !activeRowFilter && !hasKnitOnly;
  clearPixelHighlightBtn.disabled = !activeCellFilter;
}

function getActiveFilter(): ActiveFilter | null {
  const activeInspector = knitOnlyOptionFilter.checked ? inspector : null;
  if (!activeRowFilter && !activeCellFilter && !activeInspector) return null;

  const filter: ActiveFilter = {};
  if (activeRowFilter && activeInspector) {
    const matchedRows = new Set<number>();
    for (const y of activeRowFilter) {
      if (activeInspector.getRowKind(y) === "knit") {
        matchedRows.add(y);
      }
    }
    filter.matchedRows = matchedRows;
  } else if (activeRowFilter) {
    filter.matchedRows = activeRowFilter;
  } else if (activeInspector) {
    filter.matchedRows = activeInspector.getKnitRows();
  }

  if (activeCellFilter) {
    filter.matchedSpansByRow = activeCellFilter;
  }
  return filter;
}

function renderCriteriaList(): void {
  criteriaList.innerHTML = "";
  optionCriteria.forEach((crit, index) => {
    const row = document.createElement("div");
    row.className = "criterion-item";

    const label = document.createElement("span");
    label.className = "criterion-line";
    label.textContent = `${crit.lineId} =`;

    const valueSelect = document.createElement("select");
    valueSelect.className = "criterion-value";
    valueSelect.setAttribute("aria-label", `Value for ${crit.lineId}`);

    const values = inspector
      ? inspector.getOptionLineValues(crit.lineId, knitOnlyOptionFilter.checked)
      : [];
    const displayValues = values.includes(crit.value)
      ? values
      : [...values, crit.value].sort((a, b) => a - b);

    for (const val of displayValues) {
      const opt = document.createElement("option");
      opt.value = String(val);
      opt.textContent = formatOptionValue(val);
      valueSelect.appendChild(opt);
    }
    valueSelect.value = String(crit.value);
    valueSelect.addEventListener("change", () => {
      crit.value = Number(valueSelect.value);
    });

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "criterion-remove";
    removeBtn.textContent = "×";
    removeBtn.title = "Remove criterion";
    removeBtn.addEventListener("click", () => {
      optionCriteria.splice(index, 1);
      renderCriteriaList();
    });

    row.append(label, valueSelect, removeBtn);
    criteriaList.appendChild(row);
  });
  updateCriteriaControls();
}

function populateOptionValues(): void {
  optionValueSelect.innerHTML = "";

  if (!inspector) {
    optionValueSelect.disabled = true;
    addCriterionBtn.disabled = true;
    updateCriteriaControls();
    return;
  }

  const lineId = optionLineSelect.value;
  const values = inspector.getOptionLineValues(lineId, knitOnlyOptionFilter.checked);

  if (values.length === 0) {
    const opt = document.createElement("option");
    opt.textContent = "None";
    optionValueSelect.appendChild(opt);
    optionValueSelect.disabled = true;
    addCriterionBtn.disabled = true;
    updateCriteriaControls();
    return;
  }

  for (const val of values) {
    const opt = document.createElement("option");
    opt.value = String(val);
    opt.textContent = formatOptionValue(val);
    optionValueSelect.appendChild(opt);
  }

  const firstNonZero = values.find((v) => v !== 0);
  if (firstNonZero !== undefined) {
    optionValueSelect.value = String(firstNonZero);
  }

  optionValueSelect.disabled = false;
  addCriterionBtn.disabled = false;
  updateCriteriaControls();
}

populateOptionValues();

function populateStitchValues(): void {
  stitchValueSelect.innerHTML = "";

  if (!inspector) {
    stitchValueSelect.disabled = true;
    applyStitchFilterBtn.disabled = true;
    return;
  }

  const stitches = inspector.getAvailableStitchValues();

  if (stitches.length === 0) {
    const opt = document.createElement("option");
    opt.textContent = "None";
    stitchValueSelect.appendChild(opt);
    stitchValueSelect.disabled = true;
    applyStitchFilterBtn.disabled = true;
    return;
  }

  for (const { value, name } of stitches) {
    const opt = document.createElement("option");
    opt.value = String(value);
    opt.textContent = `${name} (${value})`;
    stitchValueSelect.appendChild(opt);
  }

  stitchValueSelect.disabled = false;
  applyStitchFilterBtn.disabled = false;
}

populateStitchValues();

function syncScaleInputs(): void {
  const rounded = String(Math.round(viewport.scale * 10) / 10);
  scaler.value = rounded;
  scaleSlider.value = rounded;
}

function render(): void {
  const rasterY =
    hoverCell && foldMap ? foldMap.displayToRasterY(hoverCell.displayY) : null;
  const hoverDirection =
    rasterY !== null && inspector
      ? {
          direction: inspector.getStrokeDirection(rasterY),
          color: inspector.getRowCarrierColor(rasterY),
        }
      : null;

  const getRowDirection =
    showDirectionToggle.checked && inspector
      ? (y: number) => ({
          direction: inspector!.getStrokeDirection(y),
          color: inspector!.getRowCarrierColor(y),
        })
      : null;

  renderer.render(
    viewport,
    foldMap,
    getActiveFilter(),
    hoverCell,
    hoveredDivider,
    hoverDirection,
    getRowDirection,
  );
  scrollbars.update();
  updateHighlightButtons();
}

function findHoveredDivider(sx: number, sy: number): FoldDivider | null {
  if (!raster || !foldMap) return null;
  const leftX = viewport.screenOffsetX;
  const rightX = viewport.screenOffsetX + raster.width * viewport.scale;
  if (sx < leftX || sx > rightX) return null;

  const HIT_TOLERANCE_PX = 6;
  let closest: FoldDivider | null = null;
  let bestDist = HIT_TOLERANCE_PX + 1;

  for (const div of foldMap.getDividers()) {
    const divY = viewport.screenOffsetY - div.displayY * viewport.scale;
    const dist = Math.abs(sy - divY);
    if (dist <= HIT_TOLERANCE_PX && dist < bestDist) {
      bestDist = dist;
      closest = div;
    }
  }
  return closest;
}

function updateTooltip(screenX: number, screenY: number): void {
  if (!hoverCell || !inspector || !foldMap) {
    tooltip.hidden = true;
    return;
  }

  const rasterY = foldMap.displayToRasterY(hoverCell.displayY);
  if (rasterY === null) {
    tooltip.hidden = true;
    return;
  }

  const info = inspector.inspectCell(hoverCell.x, rasterY);
  if (!info) {
    tooltip.hidden = true;
    return;
  }

  const lines: string[] = [];
  let posLine = `(${info.x}, ${info.y})`;
  if (info.needle !== undefined && info.pass !== undefined) {
    posLine += `  n${info.needle} p${info.pass}`;
  }
  lines.push(posLine);

  if (info.optionLine) {
    const desc = info.optionLine.description ? `: ${info.optionLine.description}` : "";
    lines.push(`${info.optionLine.id}${desc}`);
  }

  const stitch = info.stitchName ? ` (${info.stitchName})` : "";
  lines.push(`Value: ${info.value}${stitch}`);

  tooltip.textContent = lines.join("\n");
  tooltip.style.left = `${screenX + 14}px`;
  tooltip.style.top = `${screenY + 14}px`;
  tooltip.hidden = false;
}

async function loadFile(file: File): Promise<void> {
  fileInfo.textContent = file.name;
  statusInfo.textContent = "[loading...]";
  document.title = `${file.name} -- dat viewer`;

  try {
    const buffer = await file.arrayBuffer();
    raster = parseDatPixels(buffer);
    inspector = new KnittingInspector(raster);
    foldMap = new RowFoldMap(inspector.getRowKinds());
    foldMap.setFilters(hideXferToggle.checked, hideOtherToggle.checked);
    currentFile = file;
    activeRowFilter = null;
    activeCellFilter = null;
    optionCriteria = [];
    hoverCell = null;
    hoveredDivider = null;

    renderCriteriaList();
    populateOptionValues();
    populateStitchValues();
    renderer.setRaster(raster);
    viewport.fitToView(
      raster.width,
      Math.max(1, foldMap.visibleCount),
      canvas.clientWidth,
      canvas.clientHeight,
    );
    syncScaleInputs();

    const mod = new Date(file.lastModified);
    statusInfo.textContent = `[${mod.toLocaleTimeString()} ${mod.toLocaleDateString()}]`;
    // reloadBtn.disabled = false;
  } catch (err) {
    raster = null;
    inspector = null;
    foldMap = null;
    activeRowFilter = null;
    activeCellFilter = null;
    optionCriteria = [];
    renderCriteriaList();
    populateOptionValues();
    populateStitchValues();
    renderer.setRaster(null);
    statusInfo.textContent = `[error: ${err instanceof Error ? err.message : String(err)}]`;
  }

  render();
}

// File loading & drag-and-drop
fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (file) void loadFile(file);
  fileInput.value = "";
});

// reloadBtn.addEventListener("click", () => {
//   if (currentFile) void loadFile(currentFile);
// });

document.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropTarget.hidden = false;
});

dropTarget.addEventListener("dragleave", () => {
  dropTarget.hidden = true;
});

dropTarget.addEventListener("drop", (e) => {
  e.preventDefault();
  dropTarget.hidden = true;
  const file = e.dataTransfer?.files[0];
  if (file) void loadFile(file);
});

// Direct canvas pan, zoom, divider expand, and hover
canvas.addEventListener("pointerdown", (e) => {
  isDragging = true;
  didDrag = false;
  pointerDownPos = { x: e.clientX, y: e.clientY };
  lastPointer = { x: e.clientX, y: e.clientY };
  canvas.classList.add("dragging");
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener("pointermove", (e) => {
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;

  if (isDragging) {
    if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 4) {
      didDrag = true;
    }
    viewport.pan(e.clientX - lastPointer.x, e.clientY - lastPointer.y);
    lastPointer = { x: e.clientX, y: e.clientY };
    tooltip.hidden = true;
    render();
    return;
  }

  if (!raster || !foldMap) return;

  hoveredDivider = findHoveredDivider(sx, sy);
  if (hoveredDivider) {
    hoverCell = null;
    canvas.style.cursor = "pointer";
    tooltip.textContent = `${hoveredDivider.count} hidden row(s) (y ${hoveredDivider.startRasterY}–${hoveredDivider.endRasterY})\nClick to expand`;
    tooltip.style.left = `${sx + 14}px`;
    tooltip.style.top = `${sy + 14}px`;
    tooltip.hidden = false;
    render();
    return;
  }

  canvas.style.cursor = "";
  const cell = viewport.screenToRasterPosition(sx, sy);
  const rasterY = foldMap.displayToRasterY(cell.y);
  hoverCell =
    rasterY !== null && cell.x >= 0 && cell.x < raster.width
      ? { x: cell.x, displayY: cell.y }
      : null;

  updateTooltip(sx, sy);
  render();
});

canvas.addEventListener("pointerup", (e) => {
  isDragging = false;
  canvas.classList.remove("dragging");

  if (!didDrag && foldMap) {
    const rect = canvas.getBoundingClientRect();
    const clickedDiv = findHoveredDivider(e.clientX - rect.left, e.clientY - rect.top);
    if (clickedDiv) {
      foldMap.expandGroup(clickedDiv.groupId);
      hoveredDivider = null;
      tooltip.hidden = true;
      render();
    }
  }
});

canvas.addEventListener("pointerleave", () => {
  hoverCell = null;
  hoveredDivider = null;
  canvas.style.cursor = "";
  tooltip.hidden = true;
  render();
});

canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (e.deltaY === 0) return;
    const rect = canvas.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    viewport.lockZoomAtMousePosition(
      e.clientX - rect.left,
      e.clientY - rect.top,
      viewport.scale * factor,
    );
    syncScaleInputs();
    render();
  },
  { passive: false },
);

// Header controls
scaleSlider.addEventListener("input", () => {
  const val = Number(scaleSlider.value);
  if (!Number.isFinite(val)) return;
  viewport.lockZoomAtMousePosition(canvas.clientWidth / 2, canvas.clientHeight / 2, val);
  scaler.value = scaleSlider.value;
  render();
});

scaler.addEventListener("input", () => {
  const val = Number(scaler.value);
  if (!Number.isFinite(val)) return;
  viewport.lockZoomAtMousePosition(canvas.clientWidth / 2, canvas.clientHeight / 2, val);
  scaleSlider.value = String(viewport.scale);
  render();
});

fitBtn.addEventListener("click", () => {
  if (!raster || !foldMap) return;
  viewport.fitToView(
    raster.width,
    Math.max(1, foldMap.visibleCount),
    canvas.clientWidth,
    canvas.clientHeight,
  );
  syncScaleInputs();
  render();
});

togglePaneBtn.addEventListener("click", () => {
  sidePane.classList.toggle("collapsed");
});

helpBtn.addEventListener("click", () => {
  helpModal.hidden = !helpModal.hidden;
});
helpModal.addEventListener("click", () => {
  helpModal.hidden = true;
});

// Side-pane row visibility & carriage direction controls
showDirectionToggle.addEventListener("change", () => render());

function updateRowFolding(): void {
  if (!foldMap || !raster) return;
  foldMap.setFilters(hideXferToggle.checked, hideOtherToggle.checked);
  hoveredDivider = null;
  hoverCell = null;
  render();
}

hideXferToggle.addEventListener("change", updateRowFolding);
hideOtherToggle.addEventListener("change", updateRowFolding);

recollapseBtn.addEventListener("click", () => {
  if (!foldMap) return;
  foldMap.collapseAll();
  render();
});

// Side-pane focus filters (dims non-matches)
optionLineSelect.addEventListener("change", populateOptionValues);
knitOnlyOptionFilter.addEventListener("change", () => {
  populateOptionValues();
  renderCriteriaList();
  render();
});

addCriterionBtn.addEventListener("click", () => {
  if (!inspector || optionValueSelect.disabled) return;
  const lineId = optionLineSelect.value;
  const value = Number(optionValueSelect.value);
  const duplicate = optionCriteria.some((c) => c.lineId === lineId && c.value === value);
  if (!duplicate) {
    optionCriteria.push({ lineId, value });
    renderCriteriaList();
  }
});

clearCriteriaBtn.addEventListener("click", () => {
  optionCriteria = [];
  activeRowFilter = null;
  renderCriteriaList();
  render();
});

applyOptionFilterBtn.addEventListener("click", () => {
  if (!inspector || optionCriteria.length === 0) return;
  activeRowFilter =
    inspector.findRowsByOptionCriteria(optionCriteria, false).matchedRows ?? new Set();
  render();
});

clearRowHighlightBtn.addEventListener("click", () => {
  activeRowFilter = null;
  if (knitOnlyOptionFilter.checked) {
    knitOnlyOptionFilter.checked = false;
    populateOptionValues();
    renderCriteriaList();
  }
  render();
});

applyStitchFilterBtn.addEventListener("click", () => {
  if (!inspector || stitchValueSelect.disabled) return;
  const value = Number(stitchValueSelect.value);
  activeCellFilter = inspector.findCellsByValue(value).matchedSpansByRow ?? new Map();
  render();
});

clearPixelHighlightBtn.addEventListener("click", () => {
  activeCellFilter = null;
  render();
});

// Automatic resize whenever the window or side pane changes size
new ResizeObserver(() => render()).observe(canvasContainer);
render();
