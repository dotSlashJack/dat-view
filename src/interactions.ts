import type { Raster } from "./datParsing.js";
import {
    BOTTOM_METADATA_ROWS,
    DIRECTION_COLUMN_X,
    KNIT_STITCH_VALUES,
    OPTION_LINE_COUNT,
    OPTION_LINE_INFO,
    OPTION_LINE_WIDTH,
    SIDE_BAND_WIDTH,
    STITCH_NAMES,
    TOP_METADATA_ROWS,
    XFER_STITCH_VALUES,
} from "./constants.js";

export type StrokeDirection = "left" | "right" | null;
export type RowKind = "knit" | "xfer" | "other";

export interface OptionLineCriterion {
    lineId: string;
    value: number;
}

export interface ActiveFilter {
    matchedRows?: Set<number>;
    matchedSpansByRow?: Map<number, Array<{ xStart: number; xEnd: number }>>;
}

export interface CellInspection {
    x: number;
    y: number;
    value: number;
    stitchName?: string;
    optionLine?: { id: string; description: string };
    needle?: number;
    pass?: number;
    direction: StrokeDirection;
    rowKind: RowKind;
}

export class KnittingInspector {
    private readonly rowKinds: RowKind[];

    constructor(private readonly raster: Raster) {
        this.rowKinds = this.computeRowKinds();
    }

    getRowKinds(): RowKind[] {
        return this.rowKinds;
    }

    getRowKind(y: number): RowKind {
        return this.rowKinds[y] ?? "other";
    }

    getKnitRows(): Set<number> {
        const knitRows = new Set<number>();
        for (let y = 0; y < this.rowKinds.length; y++) {
            if (this.rowKinds[y] === "knit") {
                knitRows.add(y);
            }
        }
        return knitRows;
    }

    private computeRowKinds(): RowKind[] {
        const kinds: RowKind[] = new Array(this.raster.height);
        const bodyStart = SIDE_BAND_WIDTH;
        const bodyEnd = this.raster.width - SIDE_BAND_WIDTH;

        for (let y = 0; y < this.raster.height; y++) {
            if (y < BOTTOM_METADATA_ROWS || y >= this.raster.height - TOP_METADATA_ROWS) {
                kinds[y] = "other";
                continue;
            }

            let hasKnit = false;
            let hasXfer = false;

            for (let x = bodyStart; x < bodyEnd; x++) {
                const val = this.raster.getByteAtLoaction(x, y);
                if (val === null || val === 0) continue;
                if (KNIT_STITCH_VALUES.has(val)) {
                    hasKnit = true;
                    break;
                }
                if (XFER_STITCH_VALUES.has(val)) {
                    hasXfer = true;
                }
            }

            kinds[y] = hasKnit ? "knit" : hasXfer ? "xfer" : "other";
        }

        return kinds;
    }

    getStrokeDirection(y: number): StrokeDirection {
        const val = this.raster.getByteAtLoaction(DIRECTION_COLUMN_X, y);
        if (val === 6) return "right";
        if (val === 7) return "left";
        return null;
    }

    getOptionLineColumns(lineId: string): [number, number] | null {
        const side = lineId[0];
        const num = Number(lineId.slice(1));
        if (!Number.isInteger(num) || num < 1 || num > OPTION_LINE_COUNT) return null;

        if (side === "L") {
            const start = SIDE_BAND_WIDTH - num * OPTION_LINE_WIDTH;
            return [start, start + 1];
        }
        if (side === "R") {
            const start = this.raster.width - SIDE_BAND_WIDTH + (num - 1) * OPTION_LINE_WIDTH;
            return [start, start + 1];
        }
        return null;
    }

    getOptionLineValues(lineId: string, knitRowsOnly = false): number[] {
        const cols = this.getOptionLineColumns(lineId);
        if (!cols) return [];

        const values = new Set<number>();
        const yMin = BOTTOM_METADATA_ROWS;
        const yMax = this.raster.height - TOP_METADATA_ROWS;

        for (let y = yMin; y < yMax; y++) {
            if (knitRowsOnly && this.rowKinds[y] !== "knit") continue;
            let allZero = true;
            for (const col of cols) {
                const val = this.raster.getByteAtLoaction(col, y);
                if (val !== null && val !== 0) {
                    values.add(val);
                    allZero = false;
                }
            }
            if (allZero) {
                values.add(0);
            }
        }

        return Array.from(values).sort((a, b) => a - b);
    }

    private rowMatchesOptionLine(cols: [number, number], targetValue: number, y: number): boolean {
        if (targetValue === 0) {
            return cols.every((col) => this.raster.getByteAtLoaction(col, y) === 0);
        }
        return cols.some((col) => this.raster.getByteAtLoaction(col, y) === targetValue);
    }

    getAvailableStitchValues(): Array<{ value: number; name: string }> {
        const seen = new Map<number, string>();
        const bodyStart = SIDE_BAND_WIDTH;
        const bodyEnd = this.raster.width - SIDE_BAND_WIDTH;
        const yMin = BOTTOM_METADATA_ROWS;
        const yMax = this.raster.height - TOP_METADATA_ROWS;

        for (let y = yMin; y < yMax; y++) {
            for (let x = bodyStart; x < bodyEnd; x++) {
                const val = this.raster.getByteAtLoaction(x, y);
                if (val === null || seen.has(val)) continue;
                const name = STITCH_NAMES[val];
                if (name !== undefined) {
                    seen.set(val, name);
                }
            }
        }

        return Array.from(seen.entries())
            .sort(([a], [b]) => a - b)
            .map(([value, name]) => ({ value, name }));
    }

    inspectCell(x: number, y: number): CellInspection | null {
        const value = this.raster.getByteAtLoaction(x, y);
        if (value === null) return null;

        const inspection: CellInspection = {
            x,
            y,
            value,
            direction: this.getStrokeDirection(y),
            rowKind: this.getRowKind(y),
        };

        const stitchName = STITCH_NAMES[value];
        if (stitchName !== undefined) {
            inspection.stitchName = stitchName;
        }

        const leftLine = Math.floor((SIDE_BAND_WIDTH + 1 - x) / OPTION_LINE_WIDTH);
        const rightLine = Math.floor((x - (this.raster.width - SIDE_BAND_WIDTH - 2)) / OPTION_LINE_WIDTH);
        if (leftLine >= 1 && leftLine <= OPTION_LINE_COUNT) {
            const id = `L${leftLine}`;
            inspection.optionLine = { id, description: OPTION_LINE_INFO[id] ?? "" };
        } else if (rightLine >= 1 && rightLine <= OPTION_LINE_COUNT) {
            const id = `R${rightLine}`;
            inspection.optionLine = { id, description: OPTION_LINE_INFO[id] ?? "" };
        }

        if (this.raster.height >= 7 && this.raster.width > 48) {
            const hundreds = this.raster.getByteAtLoaction(48, this.raster.height - 6) ?? 0;
            const ones = this.raster.getByteAtLoaction(48, this.raster.height - 7) ?? 0;
            const leftNeedle = 100 * hundreds + ones;

            if (
                x >= SIDE_BAND_WIDTH &&
                x < this.raster.width - SIDE_BAND_WIDTH &&
                y >= BOTTOM_METADATA_ROWS &&
                y < this.raster.height - TOP_METADATA_ROWS
            ) {
                inspection.needle = leftNeedle + x - SIDE_BAND_WIDTH;
                inspection.pass = y - 4;
            }
        }

        return inspection;
    }

    findRowsByOptionLine(
        lineId: string,
        targetValue: number,
        knitRowsOnly = false,
    ): ActiveFilter {
        const cols = this.getOptionLineColumns(lineId);
        const matchedRows = new Set<number>();
        if (!cols) return { matchedRows };

        const yMin = BOTTOM_METADATA_ROWS;
        const yMax = this.raster.height - TOP_METADATA_ROWS;

        for (let y = yMin; y < yMax; y++) {
            if (knitRowsOnly && this.rowKinds[y] !== "knit") continue;

            if (this.rowMatchesOptionLine(cols, targetValue, y)) {
                matchedRows.add(y);
            }
        }
        return { matchedRows };
    }

    findCellsByValue(targetValue: number): ActiveFilter {
        const matchedSpansByRow = new Map<number, Array<{ xStart: number; xEnd: number }>>();
        for (let y = 0; y < this.raster.height; y++) {
            const rowSpans: Array<{ xStart: number; xEnd: number }> = [];
            let x = 0;
            while (x < this.raster.width) {
                if (this.raster.getByteAtLoaction(x, y) === targetValue) {
                    const xStart = x;
                    while (x < this.raster.width && this.raster.getByteAtLoaction(x, y) === targetValue) {
                        x++;
                    }
                    rowSpans.push({ xStart, xEnd: x });
                } else {
                    x++;
                }
            }
            if (rowSpans.length > 0) {
                matchedSpansByRow.set(y, rowSpans);
            }
        }
        return { matchedSpansByRow };
    }

    getRowCarrierColor(y: number): string | null {
        const cols = this.getOptionLineColumns("R3");
        if (!cols) return null;

        let carrierVal = 0;
        for (const col of cols) {
            const val = this.raster.getByteAtLoaction(col, y);
            if (val !== null && val !== 0) {
                carrierVal = val;
                break;
            }
        }

        if (carrierVal === 0) return null;
        const rgb = this.raster.getRgb(carrierVal);
        if (!rgb) return null;
        return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    }

    findRowsByOptionCriteria(
        criteria: readonly OptionLineCriterion[],
        knitRowsOnly = false,
    ): ActiveFilter {
        const matchedRows = new Set<number>();
        if (criteria.length === 0) return { matchedRows };

        const seenByLine = new Map<string, number>();
        const resolved: Array<{ cols: [number, number]; value: number }> = [];

        for (const c of criteria) {
            const cols = this.getOptionLineColumns(c.lineId);
            if (!cols) return { matchedRows };

            const prev = seenByLine.get(c.lineId);
            if (prev !== undefined && prev !== c.value) {
                return { matchedRows };
            }
            if (prev === undefined) {
                seenByLine.set(c.lineId, c.value);
                resolved.push({ cols, value: c.value });
            }
        }

        const yMin = BOTTOM_METADATA_ROWS;
        const yMax = this.raster.height - TOP_METADATA_ROWS;

        for (let y = yMin; y < yMax; y++) {
            if (knitRowsOnly && this.rowKinds[y] !== "knit") continue;

            const rowMatches = resolved.every(({ cols, value }) =>
                this.rowMatchesOptionLine(cols, value, y),
            );

            if (rowMatches) {
                matchedRows.add(y);
            }
        }

        return { matchedRows };
    }
}