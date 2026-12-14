export const MAGIC_NUMBER = 1000;
export const HEADER_SIZE = 0x600; //header and color pallete
export const START_PIXEL_DATA = HEADER_SIZE; //0x600 is where actual pixel data occurs

export const MIN_SCALE = 1;
export const MAX_SCALE = 25; //set at 15 because zooming in much more causes you to only see black

export const MARGIN = 10;
export const OPTION_LINE_COUNT = 20;
export const OPTION_LINE_WIDTH = 2;
export const SIDE_BAND_WIDTH = MARGIN + OPTION_LINE_COUNT * OPTION_LINE_WIDTH; // 50
export const DIRECTION_COLUMN_X = SIDE_BAND_WIDTH - 1; // 49 (inner edge of L1)

export const OPTION_LINE_INFO: Record<string, string> = {
    L20: "",
    L19: "",
    L18: "",
    L17: "racking adjustment",
    L16: "",
    L15: "",
    L14: "elastic yarn advance",
    L13: "transfer/holding",
    L12: "A-miss, split-to-hook, etc.",
    L11: "Roller speed (xfer)",
    L10: "Roller speed (knit)",
    L9: "DSCS",
    L8: "",
    L7: "reset adjust, optional stop, or stroke adjust",
    L6: "speed (xfer)",
    L5: "speed (knit)",
    L4: "racking (left/right)",
    L3: "racking (aligned/offset)",
    L2: "racking (pitch)",
    L1: "special process",
    R1: "jump (inner)",
    R2: "jump (outer)",
    R3: "yarn carrier combination",
    R4: "",
    R5: "knit cancel",
    R6: "stitch number",
    R7: "drop failure, sinker reset",
    R8: "yarn in/out",
    R9: "links process ignore",
    R10: "yarn holding hook",
    R11: "fabric presser",
    R12: "",
    R13: "stitch range, xfer cam stuff",
    R14: "",
    R15: "yarn inserting hook",
    R16: "cleaner, disable leading xfer",
    R17: "",
    R18: "",
    R19: "",
    R20: "",
};

export const STITCH_NAMES: Record<number, string> = {
    3: "knit frontback",
    11: "tuck front",
    12: "tuck back",
    16: "miss",
    20: "xfer to back",
    30: "xfer to front",
    41: "knit front, tuck back",
    42: "tuck front, knit back",
    51: "knit front",
    52: "knit back",
    88: "tuck front, tuck back",
    101: "split to back",
    102: "split to front",
    106: "front split, return -1",
    107: "front split, return +1",
    108: "back split, return -1",
    109: "back split, return +1",
    126: "front split, return -2",
    127: "front split, return +2",
    128: "back split, return -2",
    129: "back split, return +2",
    146: "front split, return -4",
    147: "front split, return +4",
    148: "back split, return -4",
    149: "back split, return +4",
    216: "miss front",
    217: "miss back",
};

export const BOTTOM_METADATA_ROWS = 5; // y = 0..4
export const TOP_METADATA_ROWS = 8;    // y = height-8..height-1

export const KNIT_STITCH_VALUES: ReadonlySet<number> = new Set([
  3, 11, 12, 41, 42, 51, 52, 88,
  101, 102, 106, 107, 108, 109,
  126, 127, 128, 129, 146, 147, 148, 149,
]);

export const XFER_STITCH_VALUES: ReadonlySet<number> = new Set([20, 30]);