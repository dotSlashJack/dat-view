import { MAGIC_NUMBER, HEADER_SIZE, START_PIXEL_DATA } from './constants.js';

type rgbData = {
    r: number | undefined;
    g: number | undefined;
    b: number | undefined;
}

export interface IndividualPixel {
    column: number;
    row: number;
    val: number;
    rgb: rgbData;
}

export interface Header {
    width: number;
    height: number;
}

export interface HeaderPalette {
    r: Uint8Array;
    g: Uint8Array;
    b: Uint8Array;
}

function swapBytes(bytes: Uint8Array): Uint8Array {
    const swapped = new Uint8Array(bytes.length);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const outView = new DataView(swapped.buffer, swapped.byteOffset, swapped.byteLength);

    for (let i = 0; i + 1 < bytes.length; i += 2) {
        const value = view.getUint16(i, false);
        outView.setUint16(i, value, true);
    }
    return swapped;
}

export class Raster {
    constructor(
        public readonly width: number,
        public readonly height: number,
        private readonly data: Uint8Array,
        private readonly paletteRed: Uint8Array,
        private readonly paletteGreen: Uint8Array,
        private readonly paletteBlue: Uint8Array,
    ) { }

    isInBounds(x: number, y: number): boolean {
        return x >= 0 && x < this.width && y >= 0 && y < this.height;
    }

    getByteAtLoaction(x: number, y: number): number | null {
        if (!this.isInBounds(x, y)) return null;
        const byte = this.data[y * this.width + x];
        if (byte === undefined) {
            return null;
        } else {
            return byte;
        }
        // return this.data[y * this.width + x];
    }

    getValueAtLocation(row: number, col: number): IndividualPixel | null {
        if (row < 0 || col < 0 || row > this.width || col > this.height) {
            return null;
        } else {
            const val = this.data[col * this.width + row]; //getting what is equivalent to row and column location (data input is RLE)
            if (val === undefined) {
                return null;
            }
            const rgb: rgbData = {
                r: this.paletteRed[val],
                g: this.paletteGreen[val],
                b: this.paletteBlue[val]
            }
            return { row: row, column: col, val: val, rgb: rgb };
        }
    }

    // converts the pixel data to a useful format for rendering the canvas/saving time
    getImageDataFromPixels(): ImageData {
        const imagePixels = new Uint8ClampedArray(this.width * this.height * 4); // *4 bc 4 consecutive slots needed for rgba in ImageData type
        for (let i = 0; i < this.data.length; i++) {
            const idx = this.data[i];
            const start = i * 4;
            if (idx === undefined || this.paletteRed[idx] === undefined || this.paletteGreen[idx] === undefined || this.paletteBlue[idx] === undefined) {
                throw new Error('unknown error in getImageDataFromPixels, this.data index invalid');
                // return null;
            }
            imagePixels[start] = this.paletteRed[idx];
            imagePixels[start + 1] = this.paletteGreen[idx];
            imagePixels[start + 2] = this.paletteBlue[idx];
            imagePixels[start + 3] = 0xff;
        }

        return new ImageData(imagePixels, this.width, this.height);
    }

    getRgb(value: number): [number, number, number] | null {
        const r = this.paletteRed[value];
        const g = this.paletteGreen[value];
        const b = this.paletteBlue[value];
        if (r === undefined || g === undefined || b === undefined) return null;
        return [r, g, b];
    }
}

function parseHeader(buffer: ArrayBuffer): Header {
    if (buffer.byteLength < HEADER_SIZE) {
        //TODO: populate error on UI
        throw new Error("Invalid file, header contents probably missing bytes.");
    }

    const contents = new DataView(buffer);

    let magicNum = contents.getUint16(0x008, true);
    if (magicNum !== MAGIC_NUMBER) {
        throw new Error("Invalid magic numbers in header, possibly corrupted file");
    }
    magicNum = contents.getUint16(0x010, true);
    if (magicNum !== MAGIC_NUMBER) {
        throw new Error("Invalid magic numbers in header, possibly corrupted file");
    }

    // dat contents are in little endian format
    const minX = contents.getUint16(0x000, true);
    const minY = contents.getUint16(0x002, true);
    const maxX = contents.getUint16(0x004, true);
    const maxY = contents.getUint16(0x006, true);

    if (maxX < minX || maxY < minY) {
        throw new Error(`Invalid dat dimensions found in header: X(${minX}..${maxX}), Y(${minY}..${maxY}), possibly corrupted file`);
    }

    const w = maxX - minX + 1;
    const h = maxY - minY + 1

    return {
        width: w,
        height: h
    }

}

function parseColorPalette(buffer: ArrayBuffer): HeaderPalette {
    return {
        r: swapBytes(new Uint8Array(buffer, 0x200, 256)),
        g: swapBytes(new Uint8Array(buffer, 0x300, 256)),
        b: swapBytes(new Uint8Array(buffer, 0x400, 256)),
    };
}

export function parseDatPixels(buffer: ArrayBuffer): Raster {
    const { width, height } = parseHeader(buffer);
    const numPixels = width * height;
    const colorPalette = parseColorPalette(buffer);

    const rasterData = new Uint8Array(buffer, START_PIXEL_DATA);
    const raster = new Uint8Array(numPixels);

    let idx = 0;
    // go through RLE encoded data about colors of pixels
    for (let i = 0; i + 1 < rasterData.length && idx < numPixels; i += 2) {
        const colorVal = rasterData[i];
        const numRepeatsOfColor = rasterData[i + 1];
        if (colorVal === undefined || numRepeatsOfColor === undefined) {
            throw new Error("error parsing dat into color pixels, color value or run length possibly corrupted");
        }
        const endRun = Math.min(idx + numRepeatsOfColor, numPixels);
        raster.fill(colorVal, idx, endRun);
        idx = endRun;
    }

    return new Raster(
        width,
        height,
        raster,
        colorPalette.r,
        colorPalette.g,
        colorPalette.b);
}
