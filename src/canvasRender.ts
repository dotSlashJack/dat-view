import { SIDE_BAND_WIDTH } from "./constants.js";
import type { Raster } from "./datParsing.js";
import type { ActiveFilter, StrokeDirection } from "./interactions.js";
import type { FoldDivider, RowFoldMap } from "./rowFolding.js";
import type { Viewport } from "./viewport.js";

const DIM_OVERLAY_COLOR = "rgba(0, 0, 0, 0.72)";

export interface RowDirectionInfo {
  direction: StrokeDirection;
  color: string | null;
}

export class DatFileRenderer {
  private readonly context: CanvasRenderingContext2D;
  private readonly cachedCanvas = document.createElement("canvas");
  private readonly cachedContext: CanvasRenderingContext2D;
  private raster: Raster | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    const offCtx = this.cachedCanvas.getContext("2d");
    if (!context || !offCtx) {
      throw new Error("Unable to initialize canvas context.");
    }
    this.context = context;
    this.cachedContext = offCtx;
  }

  setRaster(raster: Raster | null): void {
    this.raster = raster;
    if (!raster) return;
    this.cachedCanvas.width = raster.width;
    this.cachedCanvas.height = raster.height;
    this.cachedContext.putImageData(raster.getImageDataFromPixels(), 0, 0);
  }

  render(
    viewport: Viewport,
    foldMap: RowFoldMap | null,
    filter: ActiveFilter | null,
    hover: { x: number; displayY: number } | null,
    hoveredDivider: FoldDivider | null,
    hoverDirection: RowDirectionInfo | null,
    getRowDirection: ((rasterY: number) => RowDirectionInfo) | null,
  ): void {
    const dpr = window.devicePixelRatio || 1;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width === 0 || height === 0) return;

    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    // 1. Background
    this.context.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.context.fillStyle = "#1e1e1e";
    this.context.fillRect(0, 0, width, height);

    if (!this.raster || !foldMap) {
      this.context.fillStyle = "#777";
      this.context.font = "15px system-ui, sans-serif";
      this.context.textAlign = "center";
      this.context.fillText("Click Load or drop a .dat file here", width / 2, height / 2);
      return;
    }

    const s = viewport.scale;
    const visibleHeight = foldMap.visibleCount;

    const minX = Math.max(0, Math.floor((0 - viewport.screenOffsetX) / s));
    const maxX = Math.min(this.raster.width, Math.ceil((width - viewport.screenOffsetX) / s));
    const minY = Math.max(0, Math.floor((viewport.screenOffsetY - height) / s));
    const maxY = Math.min(visibleHeight, Math.ceil((viewport.screenOffsetY - 0) / s));
    const visW = maxX - minX;
    const visH = maxY - minY;

    // 2. Cached raster (visible folded spans only)
    this.context.setTransform(
      s * dpr,
      0,
      0,
      -s * dpr,
      viewport.screenOffsetX * dpr,
      viewport.screenOffsetY * dpr,
    );
    this.context.imageSmoothingEnabled = false;

    if (visW > 0 && visH > 0) {
      for (const span of foldMap.getVisibleSpans()) {
        const spanEnd = span.displayStart + span.length;
        if (spanEnd <= minY || span.displayStart >= maxY) continue;

        const clipStart = Math.max(span.displayStart, minY);
        const clipEnd = Math.min(spanEnd, maxY);
        const clipLen = clipEnd - clipStart;
        const srcY = span.rasterStart + (clipStart - span.displayStart);

        this.context.drawImage(
          this.cachedCanvas,
          minX,
          srcY,
          visW,
          clipLen,
          minX,
          clipStart,
          visW,
          clipLen,
        );
      }
    }

    const pixelLine = 1 / (dpr * s);
    const nudge = 0.5 / (dpr * s);

    // 3. Pixel grid (visible region only)
    if (s > 10 && visW > 0 && visH > 0) {
      this.context.beginPath();
      for (let y = minY; y <= maxY; y++) {
        this.context.moveTo(minX, y + nudge);
        this.context.lineTo(maxX, y + nudge);
      }
      for (let x = minX; x <= maxX; x++) {
        this.context.moveTo(x + nudge, minY);
        this.context.lineTo(x + nudge, maxY);
      }
      this.context.lineWidth = pixelLine;
      this.context.strokeStyle = "rgba(180, 180, 180, 0.45)";
      this.context.stroke();
    }

    // 4. Dim non-matching rows/cells when a filter is active
    if (filter && (filter.matchedRows || filter.matchedSpansByRow) && visW > 0 && visH > 0) {
      this.context.fillStyle = DIM_OVERLAY_COLOR;

      for (let dy = minY; dy < maxY; dy++) {
        const rasterY = foldMap.displayToRasterY(dy);

        if (filter.matchedRows && (rasterY === null || !filter.matchedRows.has(rasterY))) {
          this.context.fillRect(minX, dy, visW, 1);
          continue;
        }

        if (filter.matchedSpansByRow) {
          const spans = rasterY !== null ? filter.matchedSpansByRow.get(rasterY) : undefined;
          if (!spans) {
            this.context.fillRect(minX, dy, visW, 1);
            continue;
          }
          let cursor = minX;
          for (const sp of spans) {
            if (sp.xEnd <= minX) continue;
            if (sp.xStart >= maxX) break;
            if (sp.xStart > cursor) {
              this.context.fillRect(cursor, dy, sp.xStart - cursor, 1);
            }
            cursor = Math.max(cursor, Math.min(sp.xEnd, maxX));
          }
          if (cursor < maxX) {
            this.context.fillRect(cursor, dy, maxX - cursor, 1);
          }
        }
      }
    }

    // 5. Per-row carriage direction arrows just inside the option-line boundary
    if (getRowDirection && visH > 0) {
      this.drawRowDirections(foldMap, getRowDirection, minY, maxY, s, dpr);
    }

    // 6. Hover crosshair + stroke arrow (suppressed when hovering a fold divider)
    if (
      hover &&
      !hoveredDivider &&
      s > 2 &&
      hover.x >= 0 &&
      hover.x < this.raster.width &&
      hover.displayY >= 0 &&
      hover.displayY < visibleHeight
    ) {
      this.context.beginPath();
      this.context.moveTo(0, hover.displayY - nudge);
      this.context.lineTo(this.raster.width, hover.displayY - nudge);
      this.context.moveTo(0, hover.displayY + 1 + nudge);
      this.context.lineTo(this.raster.width, hover.displayY + 1 + nudge);
      this.context.moveTo(hover.x - nudge, 0);
      this.context.lineTo(hover.x - nudge, visibleHeight);
      this.context.moveTo(hover.x + 1 + nudge, 0);
      this.context.lineTo(hover.x + 1 + nudge, visibleHeight);
      this.context.lineWidth = pixelLine;
      this.context.strokeStyle = "#fff";
      this.context.stroke();

      if (hoverDirection?.direction) {
        this.drawDirectionArrow(
          hover.x,
          hover.displayY,
          hoverDirection.direction,
          hoverDirection.color ?? "#fff",
          s,
          dpr,
        );
      }
    }

    // 7. Clickable fold divider lines
    this.drawFoldDividers(viewport, foldMap, hoveredDivider, width, height, dpr);
  }

  private drawRowDirections(
    foldMap: RowFoldMap,
    getRowDirection: (rasterY: number) => RowDirectionInfo,
    minY: number,
    maxY: number,
    scale: number,
    dpr: number,
  ): void {
    if (!this.raster || this.raster.width <= SIDE_BAND_WIDTH) return;

    // Drawn in raster space right inside the left option-line edge (x = SIDE_BAND_WIDTH)
    const spanPx = Math.max(8, Math.min(18, scale * 2.2));
    const spanRaster = spanPx / scale;
    const headRaster = Math.min(spanRaster * 0.35, 3.5 / scale);
    const arrowX0 = SIDE_BAND_WIDTH + 0.2;
    const arrowX1 = arrowX0 + spanRaster;

    this.context.lineCap = "round";
    this.context.lineJoin = "round";

    for (let dy = minY; dy < maxY; dy++) {
      const rasterY = foldMap.displayToRasterY(dy);
      if (rasterY === null) continue;

      const info = getRowDirection(rasterY);
      if (!info.direction) continue;

      const cy = dy + 0.5;
      const color = info.color ?? "rgba(220, 220, 220, 0.75)";

      // Subtle dark backing strip so carrier-colored arrows stand out against any stitch color
      this.context.fillStyle = "rgba(0, 0, 0, 0.55)";
      this.context.fillRect(SIDE_BAND_WIDTH, dy + 0.1, spanRaster + 0.3, 0.8);

      this.context.beginPath();
      this.context.moveTo(arrowX0, cy);
      this.context.lineTo(arrowX1, cy);
      if (info.direction === "right") {
        this.context.moveTo(arrowX1 - headRaster, cy + headRaster);
        this.context.lineTo(arrowX1, cy);
        this.context.lineTo(arrowX1 - headRaster, cy - headRaster);
      } else {
        this.context.moveTo(arrowX0 + headRaster, cy + headRaster);
        this.context.lineTo(arrowX0, cy);
        this.context.lineTo(arrowX0 + headRaster, cy - headRaster);
      }
      this.context.strokeStyle = color;
      this.context.lineWidth = Math.max(1.25, Math.min(2.25, scale * 0.18)) / (dpr * scale);
      this.context.stroke();
    }
  }

  private drawFoldDividers(
    viewport: Viewport,
    foldMap: RowFoldMap,
    hoveredDivider: FoldDivider | null,
    viewWidth: number,
    viewHeight: number,
    dpr: number,
  ): void {
    const dividers = foldMap.getDividers();
    if (dividers.length === 0 || !this.raster) return;

    this.context.setTransform(dpr, 0, 0, dpr, 0, 0);

    const leftX = Math.max(0, viewport.screenOffsetX);
    const rightX = Math.min(viewWidth, viewport.screenOffsetX + this.raster.width * viewport.scale);
    if (rightX <= leftX) return;

    const s = viewport.scale;
    const baseThickness = Math.max(1, Math.min(2, s * 0.25));
    const baseColor = s < 5 ? "rgba(205, 165, 95, 0.45)" : "rgba(215, 170, 90, 0.65)";

    this.context.font = "600 10px system-ui, sans-serif";
    this.context.textBaseline = "middle";

    for (const div of dividers) {
      const sy = viewport.screenOffsetY - div.displayY * s;
      if (sy < -10 || sy > viewHeight + 10) continue;

      const isHovered = hoveredDivider?.groupId === div.groupId;
      const thickness = isHovered ? Math.max(3, baseThickness + 1.5) : baseThickness;

      if (isHovered || s >= 6) {
        const backH = thickness + 2;
        this.context.fillStyle = isHovered ? "rgba(0, 0, 0, 0.75)" : "rgba(0, 0, 0, 0.4)";
        this.context.fillRect(leftX, sy - backH / 2, rightX - leftX, backH);
      }

      this.context.fillStyle = isHovered ? "#f2c464" : baseColor;
      this.context.fillRect(leftX, sy - thickness / 2, rightX - leftX, thickness);

      if (isHovered || s >= 10) {
        const label = `+${div.count}`;
        const badgeW = this.context.measureText(label).width + 8;
        const badgeH = 14;
        this.context.fillStyle = isHovered ? "#f2c464" : "rgba(215, 170, 90, 0.85)";
        this.context.fillRect(leftX, sy - badgeH / 2, badgeW, badgeH);
        this.context.fillStyle = "#1a1a1a";
        this.context.textAlign = "left";
        this.context.fillText(label, leftX + 4, sy + 0.5);
      }
    }
  }

  private drawDirectionArrow(
    x: number,
    y: number,
    direction: "left" | "right",
    color: string,
    scale: number,
    dpr: number,
  ): void {
    const w = 15 / scale;
    const h = 5 / scale;
    const dir = direction === "right" ? 1 : -1;
    const startX = direction === "right" ? x + 1 : x;

    this.context.beginPath();
    this.context.moveTo(startX, y + 0.5);
    this.context.lineTo(startX + dir * w, y + 0.5);
    this.context.moveTo(startX + dir * 0.5 * w, y + 0.5 + h);
    this.context.lineTo(startX + dir * w, y + 0.5);
    this.context.lineTo(startX + dir * 0.5 * w, y + 0.5 - h);
    this.context.strokeStyle = color;
    this.context.lineWidth = 3 / (dpr * scale);
    this.context.stroke();
  }
}