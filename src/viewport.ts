import { Raster, parseDatPixels } from './datParsing.js';
import { MIN_SCALE, MAX_SCALE } from './constants.js';
const DEFAULT_SCALE_VIEWPORT = 6;

export class Viewport {
    scale = DEFAULT_SCALE_VIEWPORT;
    screenOffsetX = 0;
    screenOffsetY = 0;

    screenToRasterPosition(x: number, y: number): { x: number; y: number } {
        //convert the mouse position on screen to an x,y position in the raster data pixel grid
        const xOfPixel = Math.floor((x - this.screenOffsetX) / this.scale);
        const yOfPixel = Math.floor((this.screenOffsetY - y) / this.scale);

        return {
            x: xOfPixel,
            y: yOfPixel
        }
    }

    lockZoomAtMousePosition(onScreenX: number, onScreenY: number, newZoomLevel: number): void {
        const clampedZoom = Math.max(MIN_SCALE, Math.min(MAX_SCALE, newZoomLevel)); // make it match 1-100 scale for zooming used in getScaler()
        if (clampedZoom === this.scale) return; //reached max scale factor, return now


        const rasterX = (onScreenX - this.screenOffsetX) / this.scale;
        const rasterY = (this.screenOffsetY - onScreenY) / this.scale;

        this.scale = clampedZoom;
        this.screenOffsetX = onScreenX - rasterX * this.scale;
        this.screenOffsetY = onScreenY + rasterY * this.scale;
    }

    pan(dx: number, dy: number): void {
        this.screenOffsetX = this.screenOffsetX + dx;
        this.screenOffsetY = this.screenOffsetY + dy;
    }

    center(rasterWidth: number, rasterHeight: number, viewWidth: number, viewHeight: number): void {
        this.screenOffsetX = (0.5 * viewWidth) - (0.5 * rasterWidth * this.scale);
        this.screenOffsetY = (0.5 * viewHeight) + (0.5 * rasterHeight * this.scale);
    }

    fitToView(rasterWidth: number, rasterHeight: number, viewWidth: number, viewHeight: number): void {
        const padding = 24;
        const scaleX = (viewWidth - padding * 2) / rasterWidth;
        const scaleY = (viewHeight - padding * 2) / rasterHeight;
        this.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Math.floor(Math.min(scaleX, scaleY))));
        this.center(rasterWidth, rasterHeight, viewWidth, viewHeight);
    }
}


