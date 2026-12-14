import type { Viewport } from "./viewport.js";

const MIN_THUMB_PX = 24;

export class CanvasScrollbars {
    constructor(
        private readonly vTrack: HTMLDivElement,
        private readonly vThumb: HTMLDivElement,
        private readonly hTrack: HTMLDivElement,
        private readonly hThumb: HTMLDivElement,
        private readonly canvas: HTMLCanvasElement,
        private readonly viewport: Viewport,
        private readonly getVisibleSize: () => { width: number; height: number } | null,
        private readonly onScroll: () => void,
    ) {
        this.bindAxis("x", this.hTrack, this.hThumb);
        this.bindAxis("y", this.vTrack, this.vThumb);
    }

    update(): void {
        const size = this.getVisibleSize();
        if (!size) {
            this.hThumb.style.width = "100%";
            this.hThumb.style.left = "0px";
            this.vThumb.style.height = "100%";
            this.vThumb.style.top = "0px";
            return;
        }

        const viewW = this.canvas.clientWidth;
        const viewH = this.canvas.clientHeight;
        const contentW = size.width * this.viewport.scale;
        const contentH = size.height * this.viewport.scale;

        const hTrackW = this.hTrack.clientWidth;
        const hThumbW = Math.max(MIN_THUMB_PX, Math.min(hTrackW, (viewW / (contentW + viewW)) * hTrackW));
        const scrollX = 0.5 * viewW - this.viewport.screenOffsetX;
        const ratioX = contentW > 0 ? Math.max(0, Math.min(1, scrollX / contentW)) : 0.5;
        this.hThumb.style.width = `${hThumbW}px`;
        this.hThumb.style.left = `${ratioX * (hTrackW - hThumbW)}px`;

        const vTrackH = this.vTrack.clientHeight;
        const vThumbH = Math.max(MIN_THUMB_PX, Math.min(vTrackH, (viewH / (contentH + viewH)) * vTrackH));
        const scrollY = 0.5 * viewH + contentH - this.viewport.screenOffsetY;
        const ratioY = contentH > 0 ? Math.max(0, Math.min(1, scrollY / contentH)) : 0.5;
        this.vThumb.style.height = `${vThumbH}px`;
        this.vThumb.style.top = `${ratioY * (vTrackH - vThumbH)}px`;
    }

    private bindAxis(axis: "x" | "y", track: HTMLDivElement, thumb: HTMLDivElement): void {
        let dragging = false;
        let dragOffset = 0;

        const moveToTrackPos = (clientPos: number): void => {
            const size = this.getVisibleSize();
            if (!size) return;

            const trackRect = track.getBoundingClientRect();
            const trackSize = axis === "x" ? trackRect.width : trackRect.height;
            const thumbSize = axis === "x" ? thumb.offsetWidth : thumb.offsetHeight;
            const maxThumbPos = Math.max(1, trackSize - thumbSize);
            const pos = clientPos - (axis === "x" ? trackRect.left : trackRect.top) - dragOffset;
            const ratio = Math.max(0, Math.min(1, pos / maxThumbPos));

            if (axis === "x") {
                const contentW = size.width * this.viewport.scale;
                this.viewport.screenOffsetX = 0.5 * this.canvas.clientWidth - ratio * contentW;
            } else {
                const contentH = size.height * this.viewport.scale;
                this.viewport.screenOffsetY = 0.5 * this.canvas.clientHeight + contentH - ratio * contentH;
            }
            this.onScroll();
        };

        thumb.addEventListener("pointerdown", (e) => {
            e.stopPropagation();
            dragging = true;
            thumb.classList.add("active");
            thumb.setPointerCapture(e.pointerId);
            const rect = thumb.getBoundingClientRect();
            dragOffset = axis === "x" ? e.clientX - rect.left : e.clientY - rect.top;
        });

        thumb.addEventListener("pointermove", (e) => {
            if (!dragging) return;
            moveToTrackPos(axis === "x" ? e.clientX : e.clientY);
        });

        thumb.addEventListener("pointerup", () => {
            dragging = false;
            thumb.classList.remove("active");
        });

        track.addEventListener("pointerdown", (e) => {
            if (e.target === thumb) return;
            dragOffset = (axis === "x" ? thumb.offsetWidth : thumb.offsetHeight) / 2;
            moveToTrackPos(axis === "x" ? e.clientX : e.clientY);
        });
    }
}