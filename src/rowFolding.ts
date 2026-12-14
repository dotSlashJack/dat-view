import type { RowKind } from "./interactions.js";

export interface FoldDivider {
    groupId: number;       // startRasterY of this contiguous hidden group
    displayY: number;      // boundary in display-row coordinates (0..visibleCount)
    startRasterY: number;  // inclusive
    endRasterY: number;    // inclusive
    count: number;
}

export interface VisibleSpan {
    displayStart: number;
    rasterStart: number;
    length: number;
}

export class RowFoldMap {
    private readonly rowKinds: RowKind[];
    private hideXfer = false;
    private hideOther = false;
    private expandedGroups = new Set<number>();

    private visibleRows: number[] = [];
    private rasterToDisplay = new Map<number, number>();
    private dividers: FoldDivider[] = [];
    private spans: VisibleSpan[] = [];

    constructor(rowKinds: RowKind[]) {
        this.rowKinds = rowKinds;
        this.rebuild();
    }

    get totalRows(): number {
        return this.rowKinds.length;
    }

    get visibleCount(): number {
        return this.visibleRows.length;
    }

    setFilters(hideXfer: boolean, hideOther: boolean): void {
        this.hideXfer = hideXfer;
        this.hideOther = hideOther;
        this.expandedGroups.clear();
        this.rebuild();
    }

    expandGroup(groupId: number): void {
        this.expandedGroups.add(groupId);
        this.rebuild();
    }

    collapseAll(): void {
        this.expandedGroups.clear();
        this.rebuild();
    }

    displayToRasterY(displayY: number): number | null {
        const y = this.visibleRows[displayY];
        return y !== undefined ? y : null;
    }

    rasterToDisplayY(rasterY: number): number | null {
        const d = this.rasterToDisplay.get(rasterY);
        return d !== undefined ? d : null;
    }

    getDividers(): readonly FoldDivider[] {
        return this.dividers;
    }

    getVisibleSpans(): readonly VisibleSpan[] {
        return this.spans;
    }

    private isBaseHidden(y: number): boolean {
        const kind = this.rowKinds[y];
        if (kind === "xfer") return this.hideXfer;
        if (kind === "other") return this.hideOther;
        return false;
    }

    private rebuild(): void {
        this.visibleRows = [];
        this.rasterToDisplay.clear();
        this.dividers = [];
        this.spans = [];

        let y = 0;
        while (y < this.rowKinds.length) {
            if (!this.isBaseHidden(y)) {
                this.rasterToDisplay.set(y, this.visibleRows.length);
                this.visibleRows.push(y);
                y++;
                continue;
            }

            const startY = y;
            while (y < this.rowKinds.length && this.isBaseHidden(y)) {
                y++;
            }
            const endY = y - 1;

            if (this.expandedGroups.has(startY)) {
                for (let r = startY; r <= endY; r++) {
                    this.rasterToDisplay.set(r, this.visibleRows.length);
                    this.visibleRows.push(r);
                }
            } else {
                this.dividers.push({
                    groupId: startY,
                    displayY: this.visibleRows.length,
                    startRasterY: startY,
                    endRasterY: endY,
                    count: endY - startY + 1,
                });
            }
        }

        let i = 0;
        while (i < this.visibleRows.length) {
            const displayStart = i;
            const rasterStart = this.visibleRows[i]!;
            let len = 1;
            while (
                i + len < this.visibleRows.length &&
                this.visibleRows[i + len] === rasterStart + len
            ) {
                len++;
            }
            this.spans.push({ displayStart, rasterStart, length: len });
            i += len;
        }
    }
}