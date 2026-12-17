// The isometric board. All art is drawn in code (decided Nov 6: art is made in-house),
// as flat-shaded isometric shapes in the Monument Valley-inspired style.
// It only reads World snapshots from the simulation; it never changes them.

import Phaser from 'phaser';
import { boardColors, mixColor, tipPoints } from '../rewards/looks';
import type { TipShape } from '../rewards/looks';
import type { Facing, PartnerName, Tile, World } from '../sim/types';
import { ahead, isWalkable, surfaceHeight } from '../sim/world';
import { webglRenderTargetsWork } from './webglProbe';
import { onMotionChange, reducedMotion } from '../a11y/motion';
import { moreContrast } from '../a11y/contrast';
import { boardRatio, FrameWatch, stepDown } from './quality';
import { CANDY_LIGHTS, colourfulOn, FLAVOURS, flavourOf } from '../colourful';
import { arc, bumpMs, glide, moveMs } from '../fx/feel';

const TW = 64; // tile width on screen
const TH = 32; // tile height on screen
const HU = 14; // pixels per height unit
const WALL_H = 0.8; // walls stand a little above the floor, low enough not to hide the path

// Lobby palette: warm sandstone floor, dusty violet walls, teal light for anything "on".
const C = {
  floorTop: 0xeedcbc,
  floorL: 0xcfae8a,
  floorR: 0xb08e70,
  floorEdge: 0xf8ecd6,
  wallTop: 0x8b7fb0,
  wallL: 0x675c8c,
  wallR: 0x524874,
  wallCap: 0xa89bcc,
  edge: 0x3b2f4a,
  exit: 0x3fd6c1,
  exitGlow: 0x9ff5e8,
  target: 0xf2b84b,
  switchOff: 0xe0706a,
  switchOn: 0x3fd6c1,
  door: 0xe0706a,
  doorL: 0xb85550,
  doorR: 0x9a4542,
  boxTop: 0xe39a63,
  boxL: 0xbf7848,
  boxR: 0xa0633b,
  cell: 0x7ff2e0,
  bot: 0xf7f3ea,
  botL: 0xd9d2c4,
  botR: 0xbdb5a6,
  visor: 0x2b2440,
  eye: 0x7ff2e0,
  crash: 0xff6b6b,
  void: 0x2a2140,
};
const LOBBY = { ...C };

/**
 * Each band of the tower has its own look (art list: 5 band palettes). Only the building
 * changes; LoopBot, crates and the "on" teal stay the same everywhere.
 */
const BANDS: Record<string, Partial<typeof C>> = {
  lobby: {},
  // Maintenance: brushed-steel walkways between teal duct walls, in a dim service light.
  maintenance: {
    floorTop: 0xc6d1da,
    floorL: 0x97a6b4,
    floorR: 0x7a8a99,
    floorEdge: 0xe3eaf0,
    wallTop: 0x3e7174,
    wallL: 0x2c5558,
    wallR: 0x214245,
    wallCap: 0x5f9a9c,
    edge: 0x18262d,
    void: 0x10202a,
  },
  // Workshop: oiled-oak benches between brick walls, under warm work lamps.
  workshop: {
    floorTop: 0xd9a86f,
    floorL: 0xa8784b,
    floorR: 0x86593a,
    floorEdge: 0xf2d3a4,
    wallTop: 0x8e4a3c,
    wallL: 0x6d382e,
    wallR: 0x552b24,
    wallCap: 0xb26654,
    edge: 0x2a1712,
    void: 0x1d120f,
  },
  // Control Room: cool glass-blue panels between slate consoles, lit by screens.
  control: {
    floorTop: 0xa9c4dc,
    floorL: 0x7b97b3,
    floorR: 0x5f7a96,
    floorEdge: 0xd9e8f5,
    wallTop: 0x3a4566,
    wallL: 0x2a3350,
    wallR: 0x20283f,
    wallCap: 0x5b6a96,
    edge: 0x111626,
    void: 0x0b1020,
  },
  // Rooftop: wet concrete and helipad paint under a night sky, with dark parapet walls.
  rooftop: {
    floorTop: 0x8f96a8,
    floorL: 0x666d80,
    floorR: 0x4f5566,
    floorEdge: 0xc4cad8,
    wallTop: 0x2f3443,
    wallL: 0x22262f,
    wallR: 0x1a1d25,
    wallCap: 0xe8b04a,
    edge: 0x0c0e14,
    void: 0x070912,
  },
  // Tower 2, Frostline (the Northstar Needle). Frost Gate: packed snow between pale stone walls.
  frostgate: {
    floorTop: 0xe9eef4,
    floorL: 0xbcc8d6,
    floorR: 0x9daabb,
    floorEdge: 0xffffff,
    wallTop: 0x7d8fa8,
    wallL: 0x5f6f87,
    wallR: 0x4b5a70,
    wallCap: 0xa9bbd3,
    edge: 0x26303f,
    void: 0x1a2232,
  },
  // Glacier Yard: blue-white glacier ice and deep crevasse-blue walls.
  glacier: {
    floorTop: 0xd3e6f2,
    floorL: 0x9fbdd2,
    floorR: 0x7f9fb7,
    floorEdge: 0xf2fbff,
    wallTop: 0x3f6f99,
    wallL: 0x2d5578,
    wallR: 0x22435f,
    wallCap: 0x6d9cc6,
    edge: 0x0f2233,
    void: 0x0a1726,
  },
  // Signal Hut: warm pine boards and red-painted timber, a lit hut in the snow.
  signal: {
    floorTop: 0xd8b98e,
    floorL: 0xa98a63,
    floorR: 0x8a6e4c,
    floorEdge: 0xf1dcb8,
    wallTop: 0x6e3b33,
    wallL: 0x552d27,
    wallR: 0x43231f,
    wallCap: 0xd9dee6,
    edge: 0x2b1512,
    void: 0x1e1a24,
  },
  // Aurora Lab: frosted glass floor under green and violet sky light.
  aurora: {
    floorTop: 0xbfe3d6,
    floorL: 0x8bb8aa,
    floorR: 0x6f998c,
    floorEdge: 0xe4fff4,
    wallTop: 0x4a3f7a,
    wallL: 0x37305e,
    wallR: 0x2a2549,
    wallCap: 0x7ef0b8,
    edge: 0x120f24,
    void: 0x0b0a1c,
  },
  // Tower 3, Heatwave (the Sandglass). Dune Gate: warm sandstone paving between ochre walls.
  dunegate: {
    floorTop: 0xf0d3a0,
    floorL: 0xcfa874,
    floorR: 0xb08a5a,
    floorEdge: 0xfff0d2,
    wallTop: 0xc9783f,
    wallL: 0xa65f30,
    wallR: 0x874c27,
    wallCap: 0xe8a165,
    edge: 0x3d2414,
    void: 0x2a160c,
  },
  // Furnace Hall: soot-dark iron floor plates and brick, lit red from below.
  furnace: {
    floorTop: 0x9a8a80,
    floorL: 0x6f625b,
    floorR: 0x584d47,
    floorEdge: 0xc9b6a8,
    wallTop: 0x7a2e22,
    wallL: 0x5e231a,
    wallR: 0x481b14,
    wallCap: 0xb4523a,
    edge: 0x1c0d09,
    void: 0x140806,
  },
  // Sky Bazaar: patterned tiles in turquoise and cream under striped awnings.
  bazaar: {
    floorTop: 0xe9dcc0,
    floorL: 0xbfae8e,
    floorR: 0x9f8f72,
    floorEdge: 0xfff6e2,
    wallTop: 0x2f8f8a,
    wallL: 0x23706c,
    wallR: 0x1b5754,
    wallCap: 0xf2b84b,
    edge: 0x1a2422,
    void: 0x2a1a22,
  },
  // Mirage Lab: pale shimmering glass over lilac walls.
  mirage: {
    floorTop: 0xf3e6e9,
    floorL: 0xcdb8c4,
    floorR: 0xae98a6,
    floorEdge: 0xffffff,
    wallTop: 0x8a6aa8,
    wallL: 0x6c5288,
    wallR: 0x55406c,
    wallCap: 0xc9a8e6,
    edge: 0x24162e,
    void: 0x1c1024,
  },
  // The Crown: polished gold mirrors and white stone, high in the sun.
  crown: {
    floorTop: 0xfaf2df,
    floorL: 0xd9cba8,
    floorR: 0xbcab86,
    floorEdge: 0xffffff,
    wallTop: 0xd9a53a,
    wallL: 0xb3842a,
    wallR: 0x8f6820,
    wallCap: 0xffd66b,
    edge: 0x3a2a10,
    void: 0x2a1c08,
  },
  // Tower 4, Twist (the Helix). Ferry Terrace: river granite and old teal railings.
  ferry: {
    floorTop: 0xe4e0d4,
    floorL: 0xbdb6a6,
    floorR: 0x9d9686,
    floorEdge: 0xfaf6ea,
    wallTop: 0x3f6f78,
    wallL: 0x2f5860,
    wallR: 0x24464d,
    wallCap: 0x7fb7b0,
    edge: 0x18262a,
    void: 0x0e1c22,
  },
  // Jade Garden: pale paving between clipped jade hedges.
  garden: {
    floorTop: 0xeef0e2,
    floorL: 0xc4c8b0,
    floorR: 0xa3a890,
    floorEdge: 0xffffff,
    wallTop: 0x2f7a5a,
    wallL: 0x235f46,
    wallR: 0x1a4a37,
    wallCap: 0x7ed0a0,
    edge: 0x10261f,
    void: 0x0b1a14,
  },
  // Silk Loom: cream floorboards and deep silk-red frames.
  loom: {
    floorTop: 0xf1e4d8,
    floorL: 0xcbb6a6,
    floorR: 0xab9686,
    floorEdge: 0xfff4ea,
    wallTop: 0xa8435a,
    wallL: 0x873448,
    wallR: 0x6b2939,
    wallCap: 0xf0a07a,
    edge: 0x2a1630,
    void: 0x1e0f22,
  },
  // Lantern Lab: slate at night, walls topped with glowing lantern red.
  lantern: {
    floorTop: 0x8a8aa6,
    floorL: 0x63637e,
    floorR: 0x4f4f68,
    floorEdge: 0xb4b4d4,
    wallTop: 0x3a2440,
    wallL: 0x2c1c32,
    wallR: 0x221628,
    wallCap: 0x7a3a4a,
    edge: 0x0a0d1e,
    void: 0x06080f,
  },
  // The Pinnacle: sky-blue glass and white steel, high above the river.
  pinnacle: {
    floorTop: 0xeef4fa,
    floorL: 0xc2d0de,
    floorR: 0xa2b2c4,
    floorEdge: 0xffffff,
    wallTop: 0x5c88b8,
    wallL: 0x48709a,
    wallR: 0x385a7e,
    wallCap: 0xa8d0f2,
    edge: 0x0f2a4a,
    void: 0x0a1a30,
  },
  // Tower 5, Dockyard (the Wavehouse). Container Quay: weathered concrete, rust-red containers, harbour water.
  quay: {
    floorTop: 0xe2ddd2,
    floorL: 0xb9b2a4,
    floorR: 0x989284,
    floorEdge: 0xf6f2ea,
    wallTop: 0xc0573a,
    wallL: 0x9c442d,
    wallR: 0x7e3624,
    wallCap: 0xe88a5e,
    edge: 0x14222e,
    void: 0x10283c,
  },
  // Crane Yard: steel plates under yellow crane gantries, grey sea.
  crane: {
    floorTop: 0xd4dbe0,
    floorL: 0xa8b2ba,
    floorR: 0x8a949c,
    floorEdge: 0xeef3f6,
    wallTop: 0xe0b23a,
    wallL: 0xb88e2a,
    wallR: 0x957220,
    wallCap: 0xffd76a,
    edge: 0x141c26,
    void: 0x18242e,
  },
  // Ropewalk: long timber floorboards and coils of tarred rope.
  ropewalk: {
    floorTop: 0xe8d2aa,
    floorL: 0xc4a87e,
    floorR: 0xa58b64,
    floorEdge: 0xfaeacc,
    wallTop: 0x6a4a30,
    wallL: 0x543a25,
    wallR: 0x432e1d,
    wallCap: 0xa8784a,
    edge: 0x24160e,
    void: 0x1c120a,
  },
  // Tally House: dark slate at night under brass lamps, navy containers.
  office: {
    floorTop: 0x9aa4b4,
    floorL: 0x707a8c,
    floorR: 0x5a6476,
    floorEdge: 0xc4ccd8,
    wallTop: 0x2f5a8a,
    wallL: 0x24486e,
    wallR: 0x1c3956,
    wallCap: 0xe8b04a,
    edge: 0x0a1020,
    void: 0x080e1a,
  },
  // The Crest: white glass on the wave-shaped roof, the sea far below.
  crest: {
    floorTop: 0xf2f7fb,
    floorL: 0xc6d4e0,
    floorR: 0xa6b6c6,
    floorEdge: 0xffffff,
    wallTop: 0x3f86b8,
    wallL: 0x326c96,
    wallR: 0x285676,
    wallCap: 0x9ad2f2,
    edge: 0x0e2a44,
    void: 0x0c2238,
  },
  // Tower 6, Twin Spires (the Skybridge). Twin Atrium: cream marble under brushed steel.
  atrium: {
    floorTop: 0xf1ebe0,
    floorL: 0xc9c0b0,
    floorR: 0xa9a090,
    floorEdge: 0xfffaf0,
    wallTop: 0x9aa8bc,
    wallL: 0x7a889c,
    wallR: 0x606c80,
    wallCap: 0xd6e0ee,
    edge: 0x1c2232,
    void: 0x141a28,
  },
  // Skybridge: pale glass walkway, steel girders, open sky below.
  skybridge: {
    floorTop: 0xdcecf6,
    floorL: 0xaac4d6,
    floorR: 0x8aa6ba,
    floorEdge: 0xf6fcff,
    wallTop: 0x6c7a8e,
    wallL: 0x566276,
    wallR: 0x444e60,
    wallCap: 0xb4c4d8,
    edge: 0x10202e,
    void: 0x1a3450,
  },
  // Batik Gallery: warm ochre boards, indigo-dyed cloth panels.
  batik: {
    floorTop: 0xeed8b0,
    floorL: 0xcaae84,
    floorR: 0xa88e66,
    floorEdge: 0xfff0d4,
    wallTop: 0x3a4a8a,
    wallL: 0x2e3c70,
    wallR: 0x243058,
    wallCap: 0xd89a4a,
    edge: 0x1e1612,
    void: 0x1a1426,
  },
  // Mirror Hall: silvered floor tiles, deep violet glass.
  mirror: {
    floorTop: 0xd6dae6,
    floorL: 0xa8aec0,
    floorR: 0x8890a4,
    floorEdge: 0xf4f6fc,
    wallTop: 0x4e3e7a,
    wallL: 0x3e3064,
    wallR: 0x30264e,
    wallCap: 0xa894e0,
    edge: 0x100c1e,
    void: 0x0c0a18,
  },
  // Twin Tops: steel crowns at night, lit gold.
  twintops: {
    floorTop: 0xe6e8ee,
    floorL: 0xb6bac6,
    floorR: 0x969aa8,
    floorEdge: 0xffffff,
    wallTop: 0x2c3448,
    wallL: 0x222838,
    wallR: 0x1a1f2c,
    wallCap: 0xe8c46a,
    edge: 0x0a0c14,
    void: 0x070910,
  },
  // Tower 7, Fractal (the Fernwork). Tessera Plaza: warm sandstone, broken-tile walls.
  tessera: {
    floorTop: 0xf2dcb8,
    floorL: 0xd0b48c,
    floorR: 0xae946e,
    floorEdge: 0xfff2dc,
    wallTop: 0x3a7ea8,
    wallL: 0x2e6688,
    wallR: 0x24506c,
    wallCap: 0xe8643c,
    edge: 0x1e140c,
    void: 0x1a1220,
  },
  // Fern Hall: green stone columns branching like trees.
  fernhall: {
    floorTop: 0xe4ead2,
    floorL: 0xbcc6a6,
    floorR: 0x98a486,
    floorEdge: 0xf6fae8,
    wallTop: 0x3e7a4a,
    wallL: 0x30623a,
    wallR: 0x244c2c,
    wallCap: 0xa8d46a,
    edge: 0x10180e,
    void: 0x0e140e,
  },
  // The Cloister: pale arches around a courtyard, two walks that meet.
  cloister: {
    floorTop: 0xeee6d8,
    floorL: 0xcac0ae,
    floorR: 0xa89e8c,
    floorEdge: 0xfffaf0,
    wallTop: 0x8a5a8a,
    wallL: 0x704870,
    wallR: 0x583858,
    wallCap: 0xf2c14e,
    edge: 0x1a1218,
    void: 0x140e16,
  },
  // Nautilus Stair: a shell-pink spiral, deep sea glass.
  nautilus: {
    floorTop: 0xf6dcd2,
    floorL: 0xd4b4a8,
    floorR: 0xb09086,
    floorEdge: 0xfff0ea,
    wallTop: 0x1e5a6e,
    wallL: 0x184858,
    wallR: 0x123844,
    wallCap: 0x5ad0c8,
    edge: 0x0c1418,
    void: 0x081014,
  },
  // The Canopy: spires like a forest at sunset, every top a tiny tower.
  canopy: {
    floorTop: 0xf4e6c4,
    floorL: 0xd2c09c,
    floorR: 0xb09e7c,
    floorEdge: 0xfffae6,
    wallTop: 0x5a3a6e,
    wallL: 0x482e58,
    wallR: 0x382244,
    wallCap: 0xff9a4a,
    edge: 0x140c18,
    void: 0x100a14,
  },
  // Tower 8, Precinct 404 (the Watchhouse). The Front Desk: worn blue lino, painted cinderblock.
  frontdesk: {
    floorTop: 0xdde4ee,
    floorL: 0xb2bccc,
    floorR: 0x919cae,
    floorEdge: 0xf4f8ff,
    wallTop: 0x34507e,
    wallL: 0x2a4266,
    wallR: 0x203450,
    wallCap: 0xe8c24a,
    edge: 0x0e1422,
    void: 0x0a101c,
  },
  // Evidence Locker: steel shelving, tagged crates, caution yellow.
  evidence: {
    floorTop: 0xd2d6d8,
    floorL: 0xa8aeb2,
    floorR: 0x888e94,
    floorEdge: 0xeef0f2,
    wallTop: 0x4a5258,
    wallL: 0x3c4348,
    wallR: 0x2e3438,
    wallCap: 0xf2c230,
    edge: 0x101214,
    void: 0x0c0e10,
  },
  // Briefing Room: wood panelling and a corkboard full of red string.
  briefing: {
    floorTop: 0xead6b4,
    floorL: 0xc6b08c,
    floorR: 0xa48e6c,
    floorEdge: 0xfff0d6,
    wallTop: 0x6e4a2e,
    wallL: 0x5a3c24,
    wallR: 0x462e1c,
    wallCap: 0xd8463a,
    edge: 0x1a120c,
    void: 0x140e0a,
  },
  // Holding Cells: cold tile and bars, one flickering light.
  cells: {
    floorTop: 0xc8d4dc,
    floorL: 0x9eacb6,
    floorR: 0x7e8c96,
    floorEdge: 0xe6eef4,
    wallTop: 0x2e3a46,
    wallL: 0x24303a,
    wallR: 0x1c262e,
    wallCap: 0x8ab0c8,
    edge: 0x0a0e12,
    void: 0x080a0e,
  },
  // The Watchtower: the rooftop at night, the searchlight sweeping red and blue.
  watchtower: {
    floorTop: 0xe2e6f2,
    floorL: 0xb4bad0,
    floorR: 0x9298b0,
    floorEdge: 0xfafcff,
    wallTop: 0x1e2850,
    wallL: 0x182040,
    wallR: 0x121832,
    wallCap: 0xff4a5a,
    edge: 0x060812,
    void: 0x04060e,
  },
  // Tower 9, Misadventure (the Wonky Keep). The Crypt: mossy flagstones, candlelit purple stone.
  crypt: {
    floorTop: 0xd8d0c4,
    floorL: 0xb0a898,
    floorR: 0x8e8676,
    floorEdge: 0xf0eade,
    wallTop: 0x4a3a62,
    wallL: 0x3a2e4e,
    wallR: 0x2c223c,
    wallCap: 0x9ad06a,
    edge: 0x120e18,
    void: 0x0e0a14,
  },
  // The Train: polished carriage boards between red velvet walls.
  train: {
    floorTop: 0xe6c89a,
    floorL: 0xc0a274,
    floorR: 0x9c8058,
    floorEdge: 0xfae4bc,
    wallTop: 0x9a3a3a,
    wallL: 0x7c2e2e,
    wallR: 0x602222,
    wallCap: 0xf2c24a,
    edge: 0x1e100c,
    void: 0x180c0a,
  },
  // The Mountain: snowy rock paths, slate cliffs, a bright sky.
  mountain: {
    floorTop: 0xeef4f8,
    floorL: 0xc4d0d8,
    floorR: 0xa0aeb8,
    floorEdge: 0xffffff,
    wallTop: 0x5a6a7a,
    wallL: 0x4a5866,
    wallR: 0x3a4652,
    wallCap: 0x9ad0f2,
    edge: 0x101820,
    void: 0x0c141c,
  },
  // The Hedge Maze: clipped lawn paths between tall green hedges.
  maze: {
    floorTop: 0xd4ec9e,
    floorL: 0xaac878,
    floorR: 0x88a65a,
    floorEdge: 0xeefac8,
    wallTop: 0x3a8a40,
    wallL: 0x2e7034,
    wallR: 0x225828,
    wallCap: 0xf28ab4,
    edge: 0x0c1a0c,
    void: 0x0a160a,
  },
  // The Finale: the studio stage under hot pink and amber lights.
  finale: {
    floorTop: 0xf4e2d8,
    floorL: 0xd0bcb0,
    floorR: 0xae9a8e,
    floorEdge: 0xfff4ee,
    wallTop: 0x5a2a6e,
    wallL: 0x48225a,
    wallR: 0x381a46,
    wallCap: 0xffc94d,
    edge: 0x140a18,
    void: 0x10081a,
  },
  // Overflow, the tower of Babel. The Brickyard: sun-dried mudbrick, kiln-dark walls.
  brickyard: {
    floorTop: 0xe6c591,
    floorL: 0xc29a62,
    floorR: 0x9e7a48,
    floorEdge: 0xf8e2b8,
    wallTop: 0x9a5a36,
    wallL: 0x7c462a,
    wallR: 0x623620,
    wallCap: 0xd8a24a,
    edge: 0x2a170c,
    void: 0x2a1a10,
  },
  // The Lapis Gate: cream paving between walls of blue glazed brick, trimmed in gold.
  lapisgate: {
    floorTop: 0xf0e2c2,
    floorL: 0xcdb98e,
    floorR: 0xaa966c,
    floorEdge: 0xfff4da,
    wallTop: 0x2f5fb3,
    wallL: 0x244a8c,
    wallR: 0x1b386a,
    wallCap: 0xf2c24a,
    edge: 0x0c1428,
    void: 0x0c1630,
  },
  // The hanging gardens: pale stone terraces between walls of green.
  gardens: {
    floorTop: 0xe8e4d2,
    floorL: 0xc2bca4,
    floorR: 0x9e9882,
    floorEdge: 0xfaf8ec,
    wallTop: 0x4e9a58,
    wallL: 0x3c7c46,
    wallR: 0x2e6036,
    wallCap: 0xff8fb0,
    edge: 0x10200f,
    void: 0x0e2418,
  },
  // The Star Stair: lavender stone under a night sky, walls of deep indigo.
  starstair: {
    floorTop: 0xd8d0ee,
    floorL: 0xaea4cc,
    floorR: 0x8c82aa,
    floorEdge: 0xf2eeff,
    wallTop: 0x3c3080,
    wallL: 0x302666,
    wallR: 0x241c4e,
    wallCap: 0xf6d36a,
    edge: 0x0a0818,
    void: 0x0a0820,
  },
  // The Cloud Top: white marble above the weather, the tower still going.
  cloudtop: {
    floorTop: 0xfbfaff,
    floorL: 0xd4d2ea,
    floorR: 0xb2b0cc,
    floorEdge: 0xffffff,
    wallTop: 0x8a9ad8,
    wallL: 0x6e7cb8,
    wallR: 0x56629a,
    wallCap: 0xf2c46a,
    edge: 0x161a30,
    void: 0x3a4a8a,
  },
  // Summit: wind-scoured snow and dark rock, the beacon glowing gold.
  summit: {
    floorTop: 0xf3f6fa,
    floorL: 0xc3cddb,
    floorR: 0xa1aec0,
    floorEdge: 0xffffff,
    wallTop: 0x39404f,
    wallL: 0x2a303c,
    wallR: 0x1f242e,
    wallCap: 0x5a6377,
    edge: 0x0b0e14,
    void: 0x060810,
  },
};

/** Switches the board to a band's palette. Call before the board draws a floor. */
/** The antenna tip LoopBot wears (src/rewards/looks.ts). */
let tipShape: TipShape = 'ball';
/** A LoopBot Plus eye glows between its colour and this one (null for a steady eye). */
let eyeGlow: { from: number; to: number; style: 'pulse' | 'shimmer' } | null = null;

/** Colourful mode: the second pastel of the two-tone floor (null when the floor is one colour). */
let floorTop2: number | null = null;
/** Colourful mode: the dark shaft inside a gap, matched to the flavour. */
let gapDeep = 0x1a1430;

export function setBand(band: string) {
  // the player's chosen paint and eye colour ride on top of the band's palette
  const look = boardColors();
  // Colourful mode (src/colourful.ts) swaps the building for a candy flavour; LoopBot keeps its own look.
  const candy = colourfulOn() ? FLAVOURS[flavourOf(band)] : null;
  const { name: _name, floorTop2: top2, ...flavour } = candy ?? { name: '', floorTop2: null };
  Object.assign(C, LOBBY, BANDS[band] ?? {}, candy ? { ...flavour, ...CANDY_LIGHTS } : {}, { bot: look.bot, botL: look.botL, botR: look.botR, eye: look.eye });
  floorTop2 = top2;
  gapDeep = candy ? mixColor(candy.void, 0x000000, 0.45) : 0x1a1430;
  tipShape = look.tip;
  eyeGlow = look.glow ? { from: look.eye, to: look.glow.to, style: look.glow.style } : null;
}

/** Tiles for the dotted path preview, and where the run would stop with an error. */
export interface PathDots {
  tiles: { x: number; y: number }[];
  /** With `facing`, the cross sits on the edge LoopBot would bump into. */
  crashAt: { x: number; y: number; facing?: Facing } | null;
  /** Floors 1 and 2: the way on to the exit, drawn as fainter, smaller dots (its first tile is where the program stops). */
  ghost?: { x: number; y: number }[];
}

export interface BoardUpdate {
  world: World;
  /** The action that produced this world, so the bot can animate it. */
  action?: string;
  crashed?: boolean;
  cleared?: boolean;
  /** Stars earned when the floor is cleared: LoopBot celebrates more for more stars. */
  stars?: number;
  /** The program ran out before the exit: LoopBot shrugs. */
  ended?: boolean;
  /** A clear at par (3 stars): the perfect-run beat (a short slow-mo and zoom as the floor lights up). */
  perfect?: boolean;
  /** A clear under par: LoopBot strikes a proud pose after its dance. */
  underPar?: boolean;
  /** Milliseconds per step at the current speed. */
  stepMs: number;
  /** Twin Spires: which bot crashed, when the run crashed (LoopBot unless it says Echo). */
  crashWho?: 'bot' | 'twin';
  /** Twin Spires: what Echo did this step, so it can animate it. */
  twinAction?: string;
}

/** Echo's paint (Twin Spires): lilac, so it never reads as LoopBot whatever look the player picks. */
const ECHO = { body: 0xc4b2ff, l: 0x9a86e0, r: 0x7a68c0, visor: 0x2a2244, eye: 0xfff1a8 };

/**
 * Precinct 404's partners (CR-PARTNER): DASH in police blue with a gold badge, LEDGER in captain's
 * charcoal with a red one. Each wears a peaked cap where Echo has antennae.
 */
const PARTNER_PAINT: Record<PartnerName, typeof ECHO & { badge: number; cap: number }> = {
  DASH: { body: 0x4a7ae8, l: 0x3560c0, r: 0x264896, visor: 0x0e1630, eye: 0xffd24a, badge: 0xffd24a, cap: 0x1c2c58 },
  LEDGER: { body: 0x6c7180, l: 0x565a68, r: 0x41444f, visor: 0x14151a, eye: 0xcfe6ff, badge: 0xe8464a, cap: 0x23252c },
};

/** The world seen from Echo: Echo in LoopBot's place, so the position and arrow helpers work for it. */
function echoView(w: World): World {
  return { ...w, bot: w.twin!, twin: w.bot };
}

type Grid = { rx: number; ry: number };

/** Everything drawStatic reads that can change during a run: crates, switches, doors, cracks and lit mosaics. */
function staticKey(w: World): string {
  return `${w.boxes.map((r) => r.join('')).join('/')}|${Object.values(w.switches).join()}|${Object.values(w.doors).join()}|${Object.values(w.cracked ?? {}).join()}|${Object.values(w.lit ?? {}).join()}${w.ventCycle ? `|${w.clock % w.ventCycle}` : ''}|${(w.revealed ?? []).join()}|${Object.values(w.bonked ?? {}).join()}`;
}

/** How LoopBot's eye looks right now. */
type Mood = 'idle' | 'happy' | 'crash' | 'nervous' | 'shrug';

const FACINGS: Facing[] = ['north', 'east', 'south', 'west'];

export class BoardScene extends Phaser.Scene {
  /** Canvas pixels per CSS pixel (see pixelRatio below). */
  pxRatio = 1;
  private rot = 0;
  private world: World | null = null;
  private layer!: Phaser.GameObjects.Container;
  private bot!: Phaser.GameObjects.Container;
  private botBody!: Phaser.GameObjects.Graphics;
  private botInner!: Phaser.GameObjects.Container;
  private botShadow!: Phaser.GameObjects.Ellipse;
  /** Holds the body for hops and tilts, separate from the idle bob on botInner. */
  private botPose!: Phaser.GameObjects.Container;
  private botEye!: Phaser.GameObjects.Graphics;
  /** The antenna pivots at its base, so it can wobble and lag behind moves. */
  private antenna!: Phaser.GameObjects.Container;
  private antennaG!: Phaser.GameObjects.Graphics;
  /** Little extras around LoopBot's head: the shrug's "?", the dizzy stars, the proud sparkle. */
  private botProps!: Phaser.GameObjects.Container;
  /** The perfect-run beat's camera zoom, stopped whenever the board refits. */
  private beat: Phaser.Tweens.Tween | null = null;
  private mood: Mood = 'idle';
  /** 0 = eye open, 1 = shut. */
  private blink = 0;
  /** Sideways glance, -1 to 1. */
  private look = 0;
  /** Facing drawn right now, in quarter turns from north (east = 1); differs from the world's while LoopBot turns or twirls. */
  private shownAngle = 0;
  private crashedNow = false;
  /** Reduce motion (Settings or the device), read fresh each time: it can change mid-floor. */
  private get reduced() {
    return reducedMotion();
  }
  /** The facing arrow on the floor, drawn under LoopBot inside its container. */
  private botArrow!: Phaser.GameObjects.Graphics;
  /** A curved arrow over LoopBot's head that sweeps round while it turns in place. Drawn above the board, so walls never hide it. */
  private turnRing!: Phaser.GameObjects.Graphics;
  /** The facing arrow when it lies on the next tile (facing away, or facing a crate, step or wall): drawn in the board layer at that tile's depth, so what stands there never hides it. */
  private botArrowAhead!: Phaser.GameObjects.Graphics;
  private echoArrowAhead!: Phaser.GameObjects.Graphics;
  private ready = false;
  private pending: BoardUpdate | null = null;
  /** Twin Spires: Echo, the second bot (CR-TWIN). Hidden on every other floor. */
  private echo!: Phaser.GameObjects.Container;
  private echoBody!: Phaser.GameObjects.Graphics;
  private echoArrow!: Phaser.GameObjects.Graphics;
  private echoPose!: Phaser.GameObjects.Container;
  /** What the static layer was last drawn from; most steps (moves, turns) leave it unchanged. */
  private drawnKey = '';
  private drawnTiles: World['tiles'] | null = null;

  constructor() {
    super('board');
  }

  create() {
    this.layer = this.add.container(0, 0);
    this.botBody = this.add.graphics();
    this.botShadow = this.add.ellipse(0, 0, TW * 0.42, TH * 0.42, 0x2b2440, 0.28);
    this.botArrow = this.add.graphics();
    this.turnRing = this.add.graphics().setDepth(1000);
    this.botEye = this.add.graphics();
    this.antennaG = this.add.graphics();
    this.antenna = this.add.container(0, -36, [this.antennaG]);
    this.botInner = this.add.container(0, 0, [this.botBody, this.botEye, this.antenna]);
    this.botProps = this.add.container(0, 0);
    this.botPose = this.add.container(0, 0, [this.botInner, this.botProps]);
    this.bot = this.add.container(0, 0, [this.botShadow, this.botArrow, this.botPose]);
    // idle bob: LoopBot hovers gently, like a toy
    this.bob(this.botInner, 0);
    this.layer.add(this.bot);
    this.botArrowAhead = this.add.graphics();
    this.echoArrowAhead = this.add.graphics();
    this.layer.add([this.botArrowAhead, this.echoArrowAhead]);
    this.echoBody = this.add.graphics();
    this.echoArrow = this.add.graphics();
    const echoInner = this.add.container(0, 0, [this.echoBody]);
    this.echoPose = this.add.container(0, 0, [echoInner]);
    this.echo = this.add.container(0, 0, [this.add.ellipse(0, 0, TW * 0.42, TH * 0.42, 0x2b2440, 0.28), this.echoArrow, this.echoPose]);
    this.echo.setVisible(false);
    // Echo bobs a little out of step with LoopBot, so the two never look like one sprite twice
    this.bob(echoInner, 450);
    this.layer.add(this.echo);
    this.idleLife();
    this.glowEye();
    // Reduce motion switched in Settings while the floor is open: stop or restart the bobbing.
    const off = onMotionChange(() => {
      this.bob(this.botInner, 0);
      this.bob(echoInner, 450);
      if (this.reduced && eyeGlow) {
        C.eye = eyeGlow.from;
        this.drawEye();
        this.drawAntenna();
      }
    });
    this.events.once('destroy', off);
    this.sys.game.events.once('destroy', off);
    this.scale.on('resize', () => this.fit());
    this.ready = true;
    if (this.pending) this.show(this.pending);
  }

  /** A picture of the board as it is now, for the share image. Transparent where the sky is. */
  snapshot(): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      try {
        this.game.renderer.snapshot((img) => resolve(img instanceof HTMLImageElement ? img : null));
      } catch {
        resolve(null);
      }
    });
  }

  /** Redraw every tile (after setBand, when Colourful mode is switched mid-floor). */
  repaint() {
    this.drawnKey = '';
    if (this.world) this.show({ world: this.world, stepMs: 0 });
  }

  /** Rotate the view 90 degrees (the board turns in 90-degree steps only). */
  rotate() {
    this.rot = (this.rot + 1) % 4;
    if (this.world) this.show({ world: this.world, stepMs: 0 });
  }

  /** The dotted path preview (first floors only): where the program would take LoopBot. */
  private preview: PathDots | null = null;
  private previewObjs: Phaser.GameObjects.Graphics[] = [];

  setPreview(p: PathDots | null) {
    this.preview = p;
    if (this.ready && this.world) this.drawPreview(this.world);
  }

  private drawPreview(w: World) {
    for (const o of this.previewObjs) if (o.scene) o.destroy();
    this.previewObjs = [];
    const p = this.preview;
    if (!p || (p.tiles.length === 0 && !p.ghost?.length)) return;
    const at = (x: number, y: number) => {
      const grid = this.toGrid(w, x, y);
      const h = w.tiles[y]?.[x] ? surfaceHeight(w, { x, y }) : 0;
      return { ...this.screen(grid, h), depth: (grid.rx + grid.ry) * 10 + 1 };
    };
    const dot = (sx: number, sy: number, depth: number, r: number, colour: number, alpha: number) => {
      const g = this.add.graphics().setDepth(depth);
      g.fillStyle(0x2b2440, alpha * 0.5);
      g.fillEllipse(sx, sy + 1.4, r * 2.9, r * 1.7);
      g.fillStyle(colour, alpha);
      g.fillEllipse(sx, sy, r * 2.4, r * 1.4);
      this.layer.add(g);
      this.previewObjs.push(g);
      return g;
    };
    for (let i = 1; i < p.tiles.length; i++) {
      const a = at(p.tiles[i - 1].x, p.tiles[i - 1].y);
      const b = at(p.tiles[i].x, p.tiles[i].y);
      // a small dot at the edge between the tiles, a bigger one on the tile
      dot((a.sx + b.sx) / 2, (a.sy + b.sy) / 2, Math.max(a.depth, b.depth), 3, C.eye, 0.6);
      dot(b.sx, b.sy, b.depth, i === p.tiles.length - 1 ? 5.6 : 4.4, C.eye, 0.9);
    }
    // The ghost route on to the exit: the same dots, smaller and see-through, so it reads as "the
    // way to go" and never as where the program goes.
    const ghost = p.ghost ?? [];
    for (let i = 1; i < ghost.length; i++) {
      const a = at(ghost[i - 1].x, ghost[i - 1].y);
      const b = at(ghost[i].x, ghost[i].y);
      dot((a.sx + b.sx) / 2, (a.sy + b.sy) / 2, Math.max(a.depth, b.depth), 2.2, C.eye, 0.28);
      dot(b.sx, b.sy, b.depth, 3.2, C.eye, 0.4);
    }
    if (p.crashAt) {
      const c = at(p.crashAt.x, p.crashAt.y);
      const edge = p.crashAt.facing ? this.screenFacing(p.crashAt.facing) : { fx: 0, fy: 0 };
      const cx = c.sx + edge.fx * 0.75;
      const cy = c.sy + edge.fy * 0.75;
      // above the wall it would hit (one tile further back), so the cross is never hidden
      const g = this.add.graphics().setDepth(c.depth + 15);
      g.lineStyle(5.5, 0x2b2440, 0.5);
      g.lineBetween(cx - 6, cy - 3.5, cx + 6, cy + 3.5);
      g.lineBetween(cx - 6, cy + 3.5, cx + 6, cy - 3.5);
      g.lineStyle(3.5, C.crash, 1);
      g.lineBetween(cx - 6, cy - 3.5, cx + 6, cy + 3.5);
      g.lineBetween(cx - 6, cy + 3.5, cx + 6, cy - 3.5);
      this.layer.add(g);
      this.previewObjs.push(g);
    }
    this.layer.sort('depth');
  }

  show(u: BoardUpdate) {
    if (!this.ready) {
      this.pending = u;
      return;
    }
    const prev = this.world;
    this.world = u.world;
    // Rebuilding every tile is the costly part of a step, so only do it when the floor itself changed.
    const key = `${this.rot}|${staticKey(u.world)}`;
    if (key !== this.drawnKey || u.world.tiles !== this.drawnTiles) {
      this.drawStatic(u.world);
      this.drawnKey = key;
      this.drawnTiles = u.world.tiles;
    }
    this.fit();
    this.drawPreview(u.world);
    // Twin Spires: only the bot that crashed looks crashed
    this.moveBot(prev, u.crashWho === 'twin' ? { ...u, crashed: false } : u);
    this.moveEcho(prev, u);
  }

  // --- projection ---

  private toGrid(w: World, x: number, y: number): Grid {
    let dx = x - (w.w - 1) / 2;
    let dy = y - (w.h - 1) / 2;
    for (let i = 0; i < this.rot; i++) [dx, dy] = [-dy, dx];
    return { rx: dx, ry: dy };
  }

  private screen(g: Grid, h: number) {
    return { sx: ((g.rx - g.ry) * TW) / 2, sy: ((g.rx + g.ry) * TH) / 2 - h * HU };
  }

  private fit() {
    if (!this.world) return;
    this.endBeat();
    const w = this.world;
    const cam = this.cameras.main;
    // The board's real isometric outline: a w x h diamond is (w + h) / 2 tiles across and down,
    // whichever way it's turned. Long thin floors no longer fit as if they were square, so they
    // fill the frame instead of floating small in the middle (most of all on tablets).
    const half = (w.w + w.h) / 2;
    let top = 0;
    for (const row of w.tiles) for (const t of row) top = Math.max(top, t.height + (t.type === 'wall' ? WALL_H : 0));
    const worldW = half * TW + TW * 0.5;
    const up = (half * TH) / 2 + (top + 3.2) * HU; // tallest tile plus LoopBot and its antenna
    const down = (half * TH) / 2 + HU * 1.2; // the board's thickness
    // leave room for the step counter above and PATCH's line below
    // (The canvas has pxRatio pixels per screen pixel, so the cap and the nudge scale with it.)
    const zoom = Math.min((cam.width * 0.92) / worldW, (cam.height * 0.84) / (up + down), 2.6 * this.pxRatio);
    cam.setZoom(zoom);
    cam.centerOn(0, (down - up) / 2 + (8 * this.pxRatio) / zoom);
  }

  // --- drawing ---

  private prism(g: Phaser.GameObjects.Graphics, sx: number, sy: number, hPx: number, top: number, l: number, r: number, scale = 1) {
    const hw = (TW / 2) * scale;
    const hh = (TH / 2) * scale;
    // left face
    g.fillStyle(l, 1);
    g.fillPoints(
      [
        new Phaser.Math.Vector2(sx - hw, sy),
        new Phaser.Math.Vector2(sx, sy + hh),
        new Phaser.Math.Vector2(sx, sy + hh + hPx),
        new Phaser.Math.Vector2(sx - hw, sy + hPx),
      ],
      true,
    );
    // right face
    g.fillStyle(r, 1);
    g.fillPoints(
      [
        new Phaser.Math.Vector2(sx + hw, sy),
        new Phaser.Math.Vector2(sx, sy + hh),
        new Phaser.Math.Vector2(sx, sy + hh + hPx),
        new Phaser.Math.Vector2(sx + hw, sy + hPx),
      ],
      true,
    );
    // top face
    this.diamond(g, sx, sy, top, scale);
  }

  /** The Wonky Keep: a prop in the way, drawn by kind. A bonked cutout lies flat and can be walked over. */
  private prop(g: Phaser.GameObjects.Graphics, sx: number, sy: number, kind: Tile['prop'], flat: boolean) {
    const h = WALL_H * HU;
    const v = (x: number, y: number) => new Phaser.Math.Vector2(x, y);
    switch (kind) {
      case 'cutout': {
        if (flat) {
          // knocked over: a cardboard sheet lying on the floor, its painted face to the sky
          this.diamond(g, sx, sy, 0xc9a46a, 0.7, 1);
          this.diamond(g, sx, sy, 0xf2e2c0, 0.5, 1);
          g.fillStyle(0x2a2030, 0.8);
          g.fillCircle(sx - 4, sy - 1, 1.6);
          g.fillCircle(sx + 4, sy - 1, 1.6);
          return;
        }
        // a cardboard cutout of a monster on a little prop stand
        g.fillStyle(0x8a6a44, 1);
        g.fillRect(sx - 1.5, sy - 8, 3, 10);
        g.fillStyle(0xc9a46a, 1);
        g.fillRoundedRect(sx - TW * 0.2, sy - h - 2, TW * 0.4, h - 4, 6);
        g.fillStyle(0xf2e2c0, 1);
        g.fillRoundedRect(sx - TW * 0.17, sy - h + 1, TW * 0.34, h - 10, 5);
        g.fillStyle(0x2a2030, 0.9);
        g.fillCircle(sx - 5, sy - h * 0.62, 2.4);
        g.fillCircle(sx + 5, sy - h * 0.62, 2.4);
        g.lineStyle(2, 0x2a2030, 0.9);
        g.lineBetween(sx - 6, sy - h * 0.38, sx + 6, sy - h * 0.38);
        return;
      }
      case 'boulder': {
        g.fillStyle(0x000000, 0.2);
        g.fillEllipse(sx, sy + 2, TW * 0.6, TH * 0.5);
        g.fillStyle(0x7c7a84, 1);
        g.fillCircle(sx, sy - h * 0.42, TW * 0.27);
        g.fillStyle(0x9c9aa6, 1);
        g.fillCircle(sx - 4, sy - h * 0.5, TW * 0.18);
        g.fillStyle(0xc4c2cc, 0.8);
        g.fillCircle(sx - 7, sy - h * 0.58, TW * 0.06);
        return;
      }
      case 'topiary':
      case 'hedge': {
        // a hedge block, or a topiary monster with two round leafy heads
        this.prism(g, sx, sy - h * 0.55, h * 0.55, 0x4cae52, 0x3a8c40, 0x2c6e32, 0.8);
        if (kind === 'topiary') {
          g.fillStyle(0x56bc5c, 1);
          g.fillCircle(sx, sy - h * 0.82, TW * 0.2);
          g.fillStyle(0x2a2030, 0.85);
          g.fillCircle(sx - 4, sy - h * 0.86, 1.8);
          g.fillCircle(sx + 4, sy - h * 0.86, 1.8);
        }
        return;
      }
      case 'crate': {
        this.prism(g, sx, sy - h * 0.5, h * 0.5, 0xd8a862, 0xb4864a, 0x946c38, 0.7);
        g.lineStyle(1.5, 0x6e4e26, 0.8);
        g.strokePoints([v(sx - TW * 0.35, sy - h * 0.5), v(sx, sy - h * 0.5 + TH * 0.35), v(sx, sy + TH * 0.35), v(sx - TW * 0.35, sy)], true);
        return;
      }
      case 'track': {
        // a runaway carriage, painted red with a gold stripe
        this.prism(g, sx, sy - h * 0.6, h * 0.6, 0xe0584a, 0xb8443a, 0x94342c, 0.82);
        g.lineStyle(2, 0xf2c24a, 0.9);
        g.lineBetween(sx - TW * 0.41, sy - h * 0.3, sx, sy - h * 0.3 + TH * 0.41);
        g.lineBetween(sx, sy - h * 0.3 + TH * 0.41, sx + TW * 0.41, sy - h * 0.3);
        return;
      }
      default: {
        // a coffin (and its lid), or anything else that stands in the way
        this.prism(g, sx, sy - h * 0.45, h * 0.45, 0x9a6a46, 0x7a5032, 0x5e3c24, 0.72);
        g.lineStyle(2, 0xe8d0a0, 0.7);
        g.lineBetween(sx, sy - h * 0.45 - TH * 0.18, sx, sy - h * 0.45 + TH * 0.18);
        g.lineBetween(sx - TW * 0.08, sy - h * 0.45 - TH * 0.06, sx + TW * 0.08, sy - h * 0.45 - TH * 0.06);
      }
    }
  }

  /** The Wonky Keep: a "?" on a tile a surprise could still change. */
  private danger(sx: number, sy: number, depth: number) {
    const g = this.add.graphics();
    g.setDepth(depth);
    g.lineStyle(2, 0xffc94d, 0.9);
    g.strokePoints(
      [new Phaser.Math.Vector2(sx, sy - TH * 0.3), new Phaser.Math.Vector2(sx + TW * 0.3, sy), new Phaser.Math.Vector2(sx, sy + TH * 0.3), new Phaser.Math.Vector2(sx - TW * 0.3, sy)],
      true,
    );
    this.layer.add(g);
    const q = this.add.text(sx, sy - 1, '?', { fontFamily: 'system-ui, sans-serif', fontSize: '18px', fontStyle: 'bold', color: '#ffc94d' }).setOrigin(0.5).setResolution(this.pxRatio);
    q.setDepth(depth);
    this.layer.add(q);
  }

  private diamond(g: Phaser.GameObjects.Graphics, sx: number, sy: number, color: number, scale = 1, alpha = 1) {
    const hw = (TW / 2) * scale;
    const hh = (TH / 2) * scale;
    const pts = [
      new Phaser.Math.Vector2(sx, sy - hh),
      new Phaser.Math.Vector2(sx + hw, sy),
      new Phaser.Math.Vector2(sx, sy + hh),
      new Phaser.Math.Vector2(sx - hw, sy),
    ];
    g.fillStyle(color, alpha);
    g.fillPoints(pts, true);
    g.lineStyle(1, C.edge, 0.18);
    g.strokePoints(pts, true);
  }

  /** A thin light line along the two front top edges, which gives tiles a crisp bevel. */
  /**
   * A shape on each coloured tile, so the colours can be told apart without seeing colour:
   * red a circle, green a triangle, blue a square, yellow a plus (matches COLOUR_GLYPH).
   */
  private colourMark(g: Phaser.GameObjects.Graphics, sx: number, sy: number, colour: string) {
    const s = TW * 0.095;
    const k = TH / TW; // flatten onto the floor like the tile itself
    g.fillStyle(0x1b1c2b, 0.72);
    if (colour === 'r') g.fillEllipse(sx, sy, s * 2.1, s * 2.1 * k);
    else if (colour === 'g') g.fillTriangle(sx, sy - s * 1.15 * k, sx + s * 1.15, sy + s * 0.75 * k, sx - s * 1.15, sy + s * 0.75 * k);
    else if (colour === 'b') g.fillRect(sx - s * 0.9, sy - s * 0.9 * k, s * 1.8, s * 1.8 * k);
    else if (colour === 'y') {
      g.fillRect(sx - s * 1.1, sy - s * 0.32 * k, s * 2.2, s * 0.64 * k);
      g.fillRect(sx - s * 0.32, sy - s * 1.1 * k, s * 0.64, s * 2.2 * k);
    }
  }

  private rim(g: Phaser.GameObjects.Graphics, sx: number, sy: number, color: number, scale = 1) {
    const hw = (TW / 2) * scale;
    const hh = (TH / 2) * scale;
    g.lineStyle(1.5, color, 0.9);
    g.beginPath();
    g.moveTo(sx - hw, sy);
    g.lineTo(sx, sy + hh);
    g.lineTo(sx + hw, sy);
    g.strokePath();
  }

  /** A crate carrying a power cell: warm box, glowing cyan band on the two visible faces. */
  private crate(g: Phaser.GameObjects.Graphics, sx: number, sy: number, scale: number) {
    const hPx = (HU - 2) * (scale / 0.72);
    this.prism(g, sx, sy, hPx, C.boxTop, C.boxL, C.boxR, scale);
    const hw = (TW / 2) * scale;
    const hh = (TH / 2) * scale;
    const mid = hPx * 0.5;
    g.lineStyle(2, C.cell, 0.95);
    g.beginPath();
    g.moveTo(sx - hw, sy + mid);
    g.lineTo(sx, sy + hh + mid);
    g.lineTo(sx + hw, sy + mid);
    g.strokePath();
    this.rim(g, sx, sy, 0xf6c49a, scale);
  }

  /**
   * A Heatwave vent (CR-VENT): a dark grate with a row of embers that light up as its blast comes
   * round (all lit = blasting now), and a plume of fire while it blasts. A crate on top plugs it.
   */
  private vent(g: Phaser.GameObjects.Graphics, sx: number, sy: number, w: World, x: number, y: number, depth: number) {
    const cycle = w.ventCycle || 2;
    const phase = w.tiles[y][x].phase ?? 0;
    const plugged = w.boxes[y][x] > 0;
    const wait = (((phase - w.clock) % cycle) + cycle) % cycle; // steps until it blasts; 0 = blasting now
    const hot = !plugged && wait === 0;
    const next = !plugged && wait === 1;
    this.diamond(g, sx, sy, hot ? 0xff7a2e : next ? 0x9a3b22 : 0x3a2c2a, 0.86, 1);
    this.diamond(g, sx, sy, hot ? 0xffd27a : 0x22191a, 0.62, hot ? 0.9 : 1);
    // grate slats across the opening
    g.lineStyle(2, hot ? 0xffe9b8 : 0x5c4842, 0.9);
    for (const k of [-1, 0, 1]) {
      const cx = sx + k * TW * 0.12;
      const cy = sy - k * TH * 0.12;
      g.lineBetween(cx - TW * 0.15, cy - TH * 0.15, cx + TW * 0.15, cy + TH * 0.15);
    }
    // the countdown: one ember per beat of the cycle, lit as the blast gets closer
    const lit = plugged ? 0 : cycle - wait;
    for (let i = 0; i < cycle; i++) {
      const ex = sx - TW * 0.3 + (TW * 0.6 * (i + 0.5)) / cycle;
      const ey = sy + TH * 0.3;
      g.fillStyle(i < lit ? (hot ? 0xfff1c2 : 0xff8a3d) : 0x1a1212, i < lit ? 1 : 0.7);
      g.fillEllipse(ex, ey, TW * 0.075, TH * 0.075);
    }
    if (next) {
      const warn = this.add.graphics();
      warn.setDepth(depth);
      this.diamond(warn, sx, sy, 0xff6a2a, 0.62, 0.35);
      this.layer.add(warn);
      if (!this.reduced) this.tweens.add({ targets: warn, alpha: 0.15, yoyo: true, repeat: -1, duration: 420, ease: 'Sine.easeInOut' });
    }
    if (hot) {
      // a plume of fire: layered flame tongues, flickering
      const plume = this.add.graphics();
      plume.setDepth(depth);
      const tongue = (cx: number, h: number, half: number, color: number, alpha: number) => {
        plume.fillStyle(color, alpha);
        plume.fillTriangle(cx - half, sy, cx + half, sy, cx, sy - h);
      };
      tongue(sx, 62, TW * 0.28, 0xff5a1f, 0.55);
      tongue(sx - TW * 0.1, 46, TW * 0.16, 0xff8c2a, 0.75);
      tongue(sx + TW * 0.1, 50, TW * 0.16, 0xff8c2a, 0.75);
      tongue(sx, 34, TW * 0.13, 0xffd36a, 0.9);
      this.layer.add(plume);
      if (!this.reduced) this.tweens.add({ targets: plume, alpha: 0.7, yoyo: true, repeat: -1, duration: 160, ease: 'Sine.easeInOut' });
    }
  }

  /**
   * A Twist turntable (CR-SPIN): a brass disc set into the floor with a curved arrow that shows
   * which way it turns LoopBot, and a bright bead that circles that way. Clockwise on the board is
   * clockwise on screen from every view, so the arrow never lies. A crate on top jams it.
   */
  private spinner(g: Phaser.GameObjects.Graphics, sx: number, sy: number, dir: 1 | -1, jammed: boolean, depth: number) {
    const a = TW * 0.33;
    const b = TH * 0.33;
    g.fillStyle(0x2b2440, 0.3);
    g.fillEllipse(sx, sy + 2, a * 2.1, b * 2.1);
    g.fillStyle(jammed ? 0x9a8a6a : 0xd9a94a, 1);
    g.fillEllipse(sx, sy, a * 2, b * 2);
    g.fillStyle(jammed ? 0xb8aa8a : 0xf3d58a, 1);
    g.fillEllipse(sx, sy - 1, a * 1.7, b * 1.7);
    // the arrow: three quarters of the way round, then a head pointing the way it turns
    const r = 0.62;
    const at = (th: number, k = r) => new Phaser.Geom.Point(sx + Math.cos(th) * a * k, sy - 1 + Math.sin(th) * b * k);
    const start = dir === 1 ? -Math.PI * 0.9 : -Math.PI * 0.1;
    const sweep = dir * Math.PI * 1.4;
    const pts: Phaser.Geom.Point[] = [];
    for (let i = 0; i <= 18; i++) pts.push(at(start + (sweep * i) / 18));
    const ink = jammed ? 0x6a5f4c : 0x5a3a12;
    g.lineStyle(2.5, ink, 0.95);
    g.strokePoints(pts, false);
    const end = start + sweep;
    g.fillStyle(ink, 0.95);
    g.fillPoints([at(end + dir * 0.55), at(end, r * 1.45), at(end, r * 0.55)], true);
    if (jammed || this.reduced) return;
    const bead = this.add.graphics();
    bead.setDepth(depth);
    bead.fillStyle(0xfff6d8, 0.95);
    bead.fillEllipse(0, 0, TW * 0.07, TH * 0.07);
    this.layer.add(bead);
    const place = (th: number) => bead.setPosition(sx + Math.cos(th) * a * 0.85, sy - 1 + Math.sin(th) * b * 0.85);
    place(0);
    this.tweens.addCounter({ from: 0, to: Math.PI * 2, duration: 2600, repeat: -1, onUpdate: (tw) => place(dir * (tw.getValue() ?? 0)) });
  }

  /**
   * A Fractal mosaic (CR-MOSAIC): broken-tile pieces set into the floor around a star. Dark and
   * dusty until LoopBot stands on it, then the pieces light up in warm colours and stay lit. The
   * star is drawn either way, so a lit tile differs in shape as well as colour (ED-16).
   */
  private mosaic(g: Phaser.GameObjects.Graphics, sx: number, sy: number, x: number, y: number, lit: boolean, depth: number) {
    const P = (u: number, v: number) => new Phaser.Math.Vector2(sx + (u - v) * TW * 0.5, sy + (u + v) * TH * 0.5);
    g.fillStyle(lit ? 0xfff3d6 : 0x2c2638, 1);
    g.fillPoints([P(-0.42, -0.42), P(0.42, -0.42), P(0.42, 0.42), P(-0.42, 0.42)], true);
    // a ring of shards, each a quad in tile space, coloured from a small palette by position
    const LIT = [0xe8643c, 0x2f9fd0, 0xf2c14e, 0x5cb85c, 0x9b6fd6, 0xe86fa0];
    const DARK = [0x4a4258, 0x3e3850, 0x544a62];
    const cells: Array<[number, number]> = [[-0.3, -0.3], [0, -0.32], [0.3, -0.3], [0.32, 0], [0.3, 0.3], [0, 0.32], [-0.3, 0.3], [-0.32, 0]];
    cells.forEach(([u, v], i) => {
      const k = (i + x * 3 + y * 5) % LIT.length;
      const r = 0.11 + ((i * 7 + x + y) % 3) * 0.015;
      g.fillStyle(lit ? LIT[k] : DARK[i % DARK.length], 1);
      g.fillPoints([P(u - r, v - r * 0.7), P(u + r * 0.8, v - r), P(u + r, v + r * 0.8), P(u - r * 0.7, v + r)], true);
    });
    // the star in the middle: eight points, solid when lit, an outline when dark
    const star: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < 16; i++) {
      const th = (i / 16) * Math.PI * 2;
      const rr = i % 2 ? 0.08 : 0.18;
      star.push(P(Math.cos(th) * rr, Math.sin(th) * rr));
    }
    if (lit) {
      g.fillStyle(0xffd34a, 1);
      g.fillPoints(star, true);
      g.lineStyle(1, 0xa8641c, 0.9);
      g.strokePoints(star, true);
      if (this.reduced) return;
      const glow = this.add.graphics();
      glow.setDepth(depth);
      glow.fillStyle(0xffe38a, 0.35);
      glow.fillPoints([P(-0.46, -0.46), P(0.46, -0.46), P(0.46, 0.46), P(-0.46, 0.46)], true);
      this.layer.add(glow);
      this.tweens.add({ targets: glow, alpha: 0.05, yoyo: true, repeat: -1, duration: 1300, ease: 'Sine.easeInOut' });
    } else {
      g.lineStyle(1.5, 0x8a80a0, 0.9);
      g.strokePoints(star, true);
    }
  }

  private drawStatic(w: World) {
    for (const child of [...this.layer.list]) {
      if (child === this.bot || child === this.echo || child === this.botArrowAhead || child === this.echoArrowAhead) continue;
      this.tweens.killTweensOf(child);
      child.destroy();
    }
    const key = (x: number, y: number) => `${x},${y}`;
    // The Wonky Keep: every tile a surprise that hasn't gone off yet could change wears a "?"
    const danger = new Set<string>();
    w.surprises?.forEach((s, i) => {
      if (w.revealed?.[i]) return;
      danger.add(key(s.x, s.y));
      for (const side of s.sides) for (const c of side.set ?? []) danger.add(key(c.x, c.y));
    });
    for (let y = 0; y < w.h; y++) {
      for (let x = 0; x < w.w; x++) {
        const t = w.tiles[y][x];
        const grid = this.toGrid(w, x, y);
        const g = this.add.graphics();
        g.setDepth((grid.rx + grid.ry) * 10);
        const base = HU * 0.6; // every tile has a little thickness so the board reads as a diorama
        if (t.type === 'gap') {
          // a dark shaft with a sliver of the drop visible
          const { sx, sy } = this.screen(grid, 0);
          this.diamond(g, sx, sy + 6, C.void, 0.92, 0.9);
          this.diamond(g, sx, sy + 12, gapDeep, 0.6, 0.9);
        } else if (t.type === 'wall') {
          const { sx, sy } = this.screen(grid, t.height + WALL_H);
          this.prism(g, sx, sy, (t.height + WALL_H) * HU + base, C.wallTop, C.wallL, C.wallR);
          this.diamond(g, sx, sy, C.wallCap, 0.7, 0.55);
          this.rim(g, sx, sy, C.wallCap);
        } else {
          const { sx, sy } = this.screen(grid, t.height);
          // Colourful mode lays the floor in two pastels, like a sweet-shop tray (fixed to the tile, not the view)
          const top = floorTop2 !== null && (x + y) % 2 === 1 ? floorTop2 : C.floorTop;
          this.prism(g, sx, sy, t.height * HU + base, top, C.floorL, C.floorR);
          this.rim(g, sx, sy, C.floorEdge);
          // faint inset so the floor reads as laid stone
          g.lineStyle(1, C.floorL, 0.35);
          g.strokePoints(
            [
              new Phaser.Math.Vector2(sx, sy - TH * 0.36),
              new Phaser.Math.Vector2(sx + TW * 0.36, sy),
              new Phaser.Math.Vector2(sx, sy + TH * 0.36),
              new Phaser.Math.Vector2(sx - TW * 0.36, sy),
            ],
            true,
          );
          if (t.type === 'thin' && w.cracked?.[key(x, y)]) {
            // thin ice that LoopBot already crossed: broken through to dark water, with floating shards
            this.diamond(g, sx, sy, 0x1d3d5c, 0.9, 0.95);
            this.diamond(g, sx, sy, 0x0e2640, 0.6, 0.65);
            g.fillStyle(0xd6f2ff, 0.85);
            g.fillTriangle(sx - TW * 0.26, sy - TH * 0.02, sx - TW * 0.12, sy - TH * 0.16, sx - TW * 0.08, sy + TH * 0.06);
            g.fillTriangle(sx + TW * 0.1, sy + TH * 0.06, sx + TW * 0.26, sy - TH * 0.04, sx + TW * 0.2, sy + TH * 0.16);
            g.fillTriangle(sx - TW * 0.02, sy - TH * 0.26, sx + TW * 0.1, sy - TH * 0.2, sx + TW * 0.02, sy - TH * 0.1);
          } else if (t.type === 'thin') {
            // thin ice: a paler, see-through sheet with hairline cracks, so it reads as fragile
            this.diamond(g, sx, sy, 0xe8f7ff, 0.9, 0.7);
            this.diamond(g, sx, sy, 0x9fd0ee, 0.5, 0.35);
            g.lineStyle(1.2, 0x5f9cc4, 0.8);
            g.beginPath();
            g.moveTo(sx - TW * 0.28, sy + TH * 0.02);
            g.lineTo(sx - TW * 0.08, sy - TH * 0.04);
            g.lineTo(sx + TW * 0.04, sy + TH * 0.12);
            g.lineTo(sx + TW * 0.22, sy + TH * 0.06);
            g.moveTo(sx - TW * 0.08, sy - TH * 0.04);
            g.lineTo(sx + TW * 0.02, sy - TH * 0.24);
            g.strokePath();
          } else if (t.type === 'ice') {
            // Frostline ice: a glassy pale-blue sheet with two bright streaks of glare
            this.diamond(g, sx, sy, 0xd6f2ff, 0.9, 0.95);
            this.diamond(g, sx, sy, 0xb7e3fb, 0.55, 0.6);
            g.lineStyle(2, 0xffffff, 0.75);
            g.lineBetween(sx - TW * 0.2, sy - TH * 0.02, sx - TW * 0.04, sy - TH * 0.2);
            g.lineStyle(1.5, 0xffffff, 0.55);
            g.lineBetween(sx + TW * 0.02, sy + TH * 0.16, sx + TW * 0.16, sy + TH * 0.01);
          } else if (t.type === 'vent') {
            this.vent(g, sx, sy, w, x, y, (grid.rx + grid.ry) * 10 + 6);
          } else if (t.type === 'spinner') {
            this.spinner(g, sx, sy, t.spin ?? 1, w.boxes[y][x] > 0, (grid.rx + grid.ry) * 10 + 1);
          } else if (t.type === 'mosaic') {
            this.mosaic(g, sx, sy, x, y, !!w.lit?.[key(x, y)], (grid.rx + grid.ry) * 10 + 1);
          } else if (t.type === 'exit') {
            // the service lift: a glowing pad with a soft beam that pulses
            this.diamond(g, sx, sy, C.exit, 0.8);
            this.diamond(g, sx, sy, C.exitGlow, 0.5);
            this.diamond(g, sx, sy, C.exit, 0.25);
            const beam = this.add.graphics();
            beam.setDepth((grid.rx + grid.ry) * 10 + 1);
            beam.fillStyle(C.exitGlow, 0.22);
            beam.fillPoints(
              [
                new Phaser.Math.Vector2(sx - TW * 0.3, sy),
                new Phaser.Math.Vector2(sx - TW * 0.18, sy - 52),
                new Phaser.Math.Vector2(sx + TW * 0.18, sy - 52),
                new Phaser.Math.Vector2(sx + TW * 0.3, sy),
              ],
              true,
            );
            this.layer.add(beam);
            this.tweens.add({ targets: beam, alpha: 0.35, yoyo: true, repeat: -1, duration: 1100, ease: 'Sine.easeInOut' });
          } else if (t.type === 'switch') {
            const on = w.switches[key(x, y)];
            g.fillStyle(C.edge, 0.25);
            g.fillEllipse(sx, sy + 2, TW * 0.4, TH * 0.4);
            g.fillStyle(on ? C.switchOn : C.switchOff, 1);
            g.fillEllipse(sx, sy - (on ? 0 : 2), TW * 0.34, TH * 0.34);
            g.fillStyle(0xffffff, 0.35);
            g.fillEllipse(sx - 3, sy - (on ? 2 : 4), TW * 0.12, TH * 0.1);
          } else if (t.type === 'door') {
            if (!w.doors[key(x, y)]) {
              const dh = WALL_H * HU + 4;
              this.prism(g, sx, sy - dh, dh, C.door, C.doorL, C.doorR, 0.86);
              // warning stripes on the visible faces
              g.lineStyle(2, 0xf8e3c0, 0.6);
              for (const f of [0.3, 0.65]) {
                g.beginPath();
                g.moveTo(sx - (TW / 2) * 0.86, sy - dh + dh * f);
                g.lineTo(sx, sy - dh + (TH / 2) * 0.86 + dh * f);
                g.lineTo(sx + (TW / 2) * 0.86, sy - dh + dh * f);
                g.strokePath();
              }
            } else {
              this.diamond(g, sx, sy, C.void, 0.8, 0.55);
              this.rim(g, sx, sy, C.door, 0.86);
            }
          }
          if (t.type === 'prop') this.prop(g, sx, sy, t.prop, !!w.bonked?.[key(x, y)]);
          if (danger.has(key(x, y)) && t.type !== 'prop') this.danger(sx, sy, (grid.rx + grid.ry) * 10 + 2);
          if (t.colour) {
            const col = { r: 0xe0605a, g: 0x6cc56c, b: 0x5b8ee6, y: 0xf2d24e }[t.colour];
            this.diamond(g, sx, sy, col, 0.55, 0.85);
            this.colourMark(g, sx, sy, t.colour);
          }
        }
        // targets: a yellow square-in-diamond outline (shape as well as colour, ED-16)
        const target = w.targets.find((tt) => tt.x === x && tt.y === y);
        if (target) {
          const { sx, sy } = this.screen(grid, t.height);
          const filled = w.boxes[y][x] >= target.count;
          g.fillStyle(filled ? C.exit : C.target, 0.18);
          g.fillPoints(
            [
              new Phaser.Math.Vector2(sx, sy - (TH / 2) * 0.62),
              new Phaser.Math.Vector2(sx + (TW / 2) * 0.62, sy),
              new Phaser.Math.Vector2(sx, sy + (TH / 2) * 0.62),
              new Phaser.Math.Vector2(sx - (TW / 2) * 0.62, sy),
            ],
            true,
          );
          g.lineStyle(3, filled ? C.exit : C.target, 1);
          const s = 0.62;
          g.strokePoints(
            [
              new Phaser.Math.Vector2(sx, sy - (TH / 2) * s),
              new Phaser.Math.Vector2(sx + (TW / 2) * s, sy),
              new Phaser.Math.Vector2(sx, sy + (TH / 2) * s),
              new Phaser.Math.Vector2(sx - (TW / 2) * s, sy),
            ],
            true,
          );
        }
        // box stacks
        for (let i = 0; i < w.boxes[y][x]; i++) {
          const bg = this.add.graphics();
          bg.setDepth((grid.rx + grid.ry) * 10 + 2 + i);
          const { sx, sy } = this.screen(grid, t.height + i + 1);
          this.crate(bg, sx, sy + 2, 0.72);
          this.layer.add(bg);
        }
        this.layer.add(g);
      }
    }
    this.layer.sort('depth');
  }

  private botPos(w: World) {
    const grid = this.toGrid(w, w.bot.x, w.bot.y);
    const h = w.tiles[w.bot.y][w.bot.x].height + w.boxes[w.bot.y][w.bot.x];
    return { ...this.screen(grid, h), depth: (grid.rx + grid.ry) * 10 + 6 };
  }

  /** Screen offset from a tile's centre to the middle of its edge on the side the bot faces, plus the sideways vector along that edge. */
  private screenFacing(f: Facing | number) {
    // Facing as quarter turns from north; in between values come up while LoopBot is turning.
    const a = ((typeof f === 'number' ? f : FACINGS.indexOf(f)) + this.rot) * (Math.PI / 2);
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const iso = (x: number, y: number) => ({ x: ((x - y) * TW) / 4, y: ((x + y) * TH) / 4 });
    const fwd = iso(dx, dy);
    const side = iso(-dy, dx);
    return { fx: fwd.x, fy: fwd.y, sx: side.x, sy: side.y };
  }

  /**
   * A small glowing chevron on the floor in front of LoopBot. It lies flat, so it points the
   * right way from all four views, and a dark rim keeps it readable on pale floors, ice and candy
   * colours alike. It lies on the next tile, on top of whatever is there (floor, a crate, a step,
   * a wall top): the thing a forward or a pick up would meet, and clear of LoopBot's body, which
   * hid it on its own tile. Over a gap or the edge while facing the camera, it stays on
   * LoopBot's own tile; while turning, too, so it swings round with the body.
   */
  private drawArrow(w: World, crashed: boolean, angle: number = FACINGS.indexOf(w.bot.facing), echo = false) {
    const own = echo ? this.echoArrow : this.botArrow;
    const fore = echo ? this.echoArrowAhead : this.botArrowAhead;
    own.clear();
    fore.clear();
    const { fx, fy, sx, sy } = this.screenFacing(angle);
    const turning = Math.abs(angle - Math.round(angle)) > 0.001;
    let lift = 0;
    let onNext = false;
    if (!turning) {
      const next = ahead(w);
      const inside = next.x >= 0 && next.y >= 0 && next.x < w.w && next.y < w.h;
      const tile = inside ? w.tiles[next.y][next.x] : null;
      const solid = !!tile && tile.type !== 'gap';
      if (solid) {
        const top = surfaceHeight(w, next) + (tile.type === 'wall' ? WALL_H : 0);
        lift = (top - surfaceHeight(w, { x: w.bot.x, y: w.bot.y })) * HU;
      }
      // Facing the camera over a gap or the board's edge, it stays on LoopBot's own tile.
      onNext = fy < 0 || solid;
      if (onNext) {
        // over everything on the next tile (crates stack at +2, +3, ...), under the row after it
        const grid = this.toGrid(w, next.x, next.y);
        const at = this.botPos(w);
        fore.setPosition(at.sx, at.sy).setDepth((grid.rx + grid.ry) * 10 + 9);
      }
    }
    if (!onNext) lift = 0;
    const g = onNext ? fore : own;
    const [from, to] = !onNext ? [0.46, 0.98] : fy < 0 ? [1.28, 1.8] : lift > 0 ? [1.5, 2.02] : [1.1, 1.62];
    const at = (along: number, across: number, down = 0) =>
      new Phaser.Geom.Point(fx * along + sx * across, fy * along + sy * across - lift + down);
    const shape = (down = 0) => [at(to, 0, down), at(from, 0.42, down), at(from + 0.16, 0, down), at(from, -0.42, down)];
    const strong = moreContrast();
    // a soft dark drop under the chevron lifts it off the floor colour
    g.fillStyle(C.visor, strong ? 0.6 : 0.4);
    g.fillPoints(shape(1.6), true);
    g.fillStyle(crashed ? C.crash : C.eye, 1);
    g.fillPoints(shape(), true);
    g.lineStyle(strong ? 2 : 1.5, C.visor, strong ? 1 : 0.85);
    g.strokePoints(shape(), true);
  }

  /**
   * A short nudge of the facing arrow, forward and back twice, when a floor opens and after each
   * turn, so the eye goes to it. Off with reduce motion: the arrow just stays put.
   */
  private nudgeArrow(delay = 0) {
    if (this.reduced) return;
    const { fx, fy } = this.screenFacing(this.shownAngle);
    for (const g of [this.botArrow, this.botArrowAhead]) {
      this.tweens.add({ targets: g, x: `+=${fx * 0.2}`, y: `+=${fy * 0.2}`, duration: 200, yoyo: true, repeat: 1, delay, ease: 'Sine.easeInOut' });
    }
  }

  private drawBot(w: World, crashed: boolean, facing: Facing | number = w.bot.facing) {
    const g = this.botBody;
    g.clear();
    this.shownAngle = typeof facing === 'number' ? facing : FACINGS.indexOf(facing);
    this.crashedNow = crashed;
    const body = crashed ? C.crash : C.bot;
    const { fx, fy } = this.screenFacing(this.shownAngle);
    this.drawArrow(w, crashed, this.shownAngle);
    // body: a rounded little block
    this.prism(g, 0, -16, 12, body, C.botL, C.botR, 0.44);
    // a warm status light on the body: LoopBot's "heart"
    g.fillStyle(0xf2b84b, crashed ? 0.4 : 1);
    g.fillCircle(-5, -5, 1.6);
    // head
    this.prism(g, 0, -30, 10, body, C.botL, C.botR, 0.36);
    // visor on the side LoopBot faces: the facing reads at a glance
    g.fillStyle(C.visor, 1);
    g.fillEllipse(fx * 0.34, -27 + fy * 0.34, 13.5, 8.5);
    if (w.bot.carrying) this.crate(g, 0, -56, 0.5);
    this.drawEye();
    this.drawAntenna();
  }

  /** The eye carries LoopBot's mood: open and blinking, happy arcs, a dizzy cross, or wide with worry. */
  private drawEye() {
    const g = this.botEye;
    g.clear();
    const { fx, fy, sx, sy } = this.screenFacing(this.shownAngle);
    // Facing away from the camera the eye is on the far side of the head: dim it so it does not read as facing us.
    const alpha = fy < 0 ? 0.35 : 1;
    const ex = fx * 0.4 + sx * 0.12 * this.look;
    const ey = -27 + fy * 0.4 + sy * 0.12 * this.look;
    const color = this.mood === 'crash' ? C.crash : C.eye;
    if (this.mood === 'happy') {
      g.lineStyle(2, color, alpha);
      g.beginPath();
      g.moveTo(ex - 3.6, ey + 1.5);
      g.lineTo(ex, ey - 1.8);
      g.lineTo(ex + 3.6, ey + 1.5);
      g.strokePath();
    } else if (this.mood === 'shrug') {
      // a flat "meh" eye, one end a little lower: puzzled, not upset
      g.lineStyle(2, color, alpha);
      g.lineBetween(ex - 3.2, ey - 0.4, ex + 3.2, ey + 0.8);
    } else if (this.mood === 'crash') {
      g.lineStyle(1.8, color, alpha);
      g.lineBetween(ex - 2.6, ey - 2.2, ex + 2.6, ey + 2.2);
      g.lineBetween(ex - 2.6, ey + 2.2, ex + 2.6, ey - 2.2);
    } else {
      const wide = this.mood === 'nervous' ? 1.2 : 1;
      const h = Math.max(0.6, 4.4 * wide * (1 - this.blink));
      g.fillStyle(color, alpha);
      g.fillEllipse(ex, ey, 6.4 * wide, h);
      if (this.mood === 'nervous' && this.blink < 0.5) {
        g.fillStyle(C.visor, alpha);
        g.fillCircle(ex, ey, 1.2);
      }
    }
  }

  private drawAntenna() {
    const g = this.antennaG;
    g.clear();
    g.lineStyle(1.5, C.botR, 1);
    g.lineBetween(0, 0, 0, -8);
    const lit = this.mood === 'crash' || this.crashedNow ? C.crash : this.mood === 'happy' ? 0xf2b84b : C.eye;
    if (tipShape === 'ball') {
      g.fillStyle(lit, 1);
      g.fillCircle(0, -9, 2.4);
    } else if (tipShape === 'ring') {
      g.lineStyle(1.4, lit, 1);
      g.strokeCircle(0, -9.5, 2.4);
    } else {
      g.fillStyle(lit, 1);
      g.fillPoints(tipPoints(tipShape, 0, -9.5, 2.8).map(([x, y]) => new Phaser.Geom.Point(x, y)), true);
    }
  }

  /** Small things LoopBot does while you build: blinks, glances, antenna twitches. */
  private idleLife() {
    const next = () => this.time.delayedCall(1800 + Math.random() * 2600, act);
    const act = () => {
      if (this.mood === 'idle' || this.mood === 'nervous') {
        const r = Math.random();
        if (r < 0.55) this.doBlink();
        else if (r < 0.85 && this.mood === 'idle') this.glance();
        else this.wiggleAntenna(10);
      }
      next();
    };
    next();
  }

  /** The idle hover, off with reduce motion. Calling it again restarts or stops it. */
  private bob(target: Phaser.GameObjects.Container, delay: number) {
    this.tweens.killTweensOf(target);
    target.y = 0;
    if (!this.reduced) this.tweens.add({ targets: target, y: -2.5, yoyo: true, repeat: -1, duration: 900, delay, ease: 'Sine.easeInOut' });
  }

  /**
   * A LoopBot Plus eye glows: 'pulse' breathes slowly like a tower's warning lamp, 'shimmer' rests
   * on its colour and glints now and then like light on ice. Steady eyes skip the redraws.
   */
  private glowEye() {
    let t = 0;
    this.time.addEvent({
      delay: 50,
      loop: true,
      callback: () => {
        if (!eyeGlow || this.mood === 'crash' || this.crashedNow || this.reduced) return;
        t += 50;
        let k: number;
        if (eyeGlow.style === 'pulse') k = (1 - Math.cos((t / 2400) * Math.PI * 2)) / 2;
        else {
          const p = (t % 2600) / 2600;
          k = p < 0.6 ? 0 : Math.sin(((p - 0.6) / 0.4) * Math.PI);
        }
        C.eye = mixColor(eyeGlow.from, eyeGlow.to, k);
        this.drawEye();
        this.drawAntenna();
      },
    });
  }

  private doBlink() {
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 70,
      yoyo: true,
      onUpdate: (tw) => {
        this.blink = tw.getValue() ?? 0;
        this.drawEye();
      },
      onComplete: () => {
        this.blink = 0;
        this.drawEye();
      },
    });
  }

  private glance() {
    if (this.reduced) return this.doBlink();
    const side = Math.random() < 0.5 ? -1 : 1;
    this.tweens.addCounter({
      from: 0,
      to: side,
      duration: 180,
      hold: 600,
      yoyo: true,
      ease: 'Sine.easeInOut',
      onUpdate: (tw) => {
        this.look = tw.getValue() ?? 0;
        this.drawEye();
      },
      onComplete: () => {
        this.look = 0;
        this.drawEye();
      },
    });
  }

  private wiggleAntenna(deg: number) {
    if (this.reduced) return;
    this.tweens.killTweensOf(this.antenna);
    this.antenna.angle = 0;
    this.tweens.add({ targets: this.antenna, angle: { from: deg, to: 0 }, duration: 520, ease: 'Elastic.easeOut', easeParams: [1.4, 0.35] });
  }

  private setMood(m: Mood) {
    this.mood = m;
    this.drawEye();
    this.drawAntenna();
  }

  /** True when the floor right in front of LoopBot drops away or is a gap. */
  private atLedge(w: World) {
    const n = ahead(w);
    if (n.x < 0 || n.y < 0 || n.x >= w.w || n.y >= w.h) return true;
    const t = w.tiles[n.y][n.x];
    return t.type === 'gap' || (isWalkable(w, n) && surfaceHeight(w, n) < surfaceHeight(w, { x: w.bot.x, y: w.bot.y }));
  }

  /** Tap LoopBot on the board and it answers. Coordinates are canvas pixels. Returns true on a hit. */
  poke(x: number, y: number): boolean {
    if (!this.ready || !this.world) return false;
    const p = this.cameras.main.getWorldPoint(x, y);
    const dx = p.x - this.bot.x;
    const dy = p.y - (this.bot.y - 24);
    if (dx * dx + dy * dy > 26 * 26) return false;
    if (this.mood === 'crash') return true;
    const before = this.mood;
    this.setMood('happy');
    this.wiggleAntenna(18);
    this.hop(8, 1);
    this.time.delayedCall(700, () => this.mood === 'happy' && this.setMood(before === 'happy' ? 'happy' : 'idle'));
    return true;
  }

  private hop(height: number, times: number, delay = 0) {
    if (this.reduced) return;
    this.tweens.killTweensOf(this.botPose);
    this.botPose.y = 0;
    this.tweens.add({ targets: this.botPose, y: -height, duration: 150, yoyo: true, repeat: times - 1, delay, ease: 'Quad.easeOut' });
    this.tweens.add({ targets: this.botShadow, scale: 0.7, duration: 150, yoyo: true, repeat: times - 1, delay, ease: 'Quad.easeOut' });
  }

  /**
   * A turn in place, shown so it cannot be missed: LoopBot swings smoothly from its old facing to
   * the new one while a curved arrow sweeps round it on the floor, then the arrow fades.
   * Turning never moves LoopBot, and this makes that visible even at 4x.
   */
  private animateTurn(w: World, crashed: boolean, fromAngle: number, dir: 1 | -1, dur: number) {
    const ring = this.turnRing;
    ring.setAlpha(1);
    const draw = (t: number) => this.drawTurnRing(fromAngle, dir, t, crashed);
    if (this.reduced || dur === 0) {
      draw(1);
    } else {
      this.drawBot(w, crashed, fromAngle);
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: dur,
        ease: 'Sine.easeInOut',
        onUpdate: (tw) => {
          if (this.world !== w) return;
          const t = tw.getValue() ?? 0;
          this.drawBot(w, crashed, fromAngle + dir * t);
          draw(t);
        },
        onComplete: () => {
          if (this.world !== w) return;
          this.drawBot(w, crashed);
          this.nudgeArrow();
        },
      });
    }
    this.tweens.add({ targets: ring, alpha: 0, delay: dur + 260, duration: 420, onComplete: () => ring.clear() });
  }

  /**
   * The curved arrow for a turn: a flat ring segment just over LoopBot's head, from behind the old
   * facing round to the new one, with a head. It uses the same flat projection as the facing
   * arrow, so it reads clockwise for turn right and anticlockwise for turn left from any view.
   */
  private drawTurnRing(fromAngle: number, dir: 1 | -1, t: number, crashed: boolean) {
    const g = this.turnRing;
    g.clear();
    g.setPosition(this.bot.x, this.bot.y - 48);
    const r = 1.4;
    const pt = (a: number, rr = r) => {
      const { fx, fy } = this.screenFacing(a);
      return new Phaser.Geom.Point(fx * rr, fy * rr);
    };
    const start = fromAngle - dir * 0.45;
    const end = start + dir * (0.25 + 1.1 * t);
    const pts: Phaser.Geom.Point[] = [];
    const n = 20;
    for (let i = 0; i <= n; i++) pts.push(pt(start + ((end - start) * i) / n));
    const colour = crashed ? C.crash : C.eye;
    g.lineStyle(6, 0x2b2440, 0.45);
    g.strokePoints(pts, false);
    g.lineStyle(3.5, colour, 1);
    g.strokePoints(pts, false);
    // arrowhead at the moving end, pointing along the curve
    const tip = pt(end + dir * 0.22);
    const outer = pt(end, r * 1.32);
    const inner = pt(end, r * 0.68);
    g.lineStyle(1.5, 0x2b2440, 0.6);
    g.fillStyle(colour, 1);
    g.fillPoints([tip, outer, inner], true);
    g.strokePoints([tip, outer, inner], true);
  }

  /** A full spin on the spot: LoopBot shows each side in turn, then faces the way it really faces. */
  private twirl(w: World, delay: number) {
    if (this.reduced) return;
    const from = FACINGS.indexOf(w.bot.facing);
    for (let i = 1; i <= 4; i++) {
      this.time.delayedCall(delay + i * 90, () => {
        if (this.world !== w) return;
        this.drawBot(w, false, FACINGS[(from + i) % 4]);
      });
    }
  }

  private moveBot(prev: World | null, u: BoardUpdate) {
    const w = u.world;
    const to = this.botPos(w);
    const fresh = !prev || u.stepMs === 0;
    const moved = prev && (prev.bot.x !== w.bot.x || prev.bot.y !== w.bot.y);
    // A blocked forward or jump turns red at the bump, not as it sets off (src/fx/feel.ts).
    const bump = u.crashed ? bumpMs(u.stepMs, moved || fresh ? undefined : u.action, this.reduced) : 0;
    const hurt = !!u.crashed && bump === 0;
    this.mood = hurt ? 'crash' : u.cleared ? 'happy' : this.atLedge(w) && !u.crashed ? 'nervous' : 'idle';
    this.clearProps();
    this.tweens.timeScale = 1;
    this.tweens.killTweensOf(this.botPose);
    this.botPose.setPosition(0, 0).setAngle(0).setScale(1);
    this.tweens.killTweensOf(this.botShadow);
    this.botShadow.setScale(1);
    if (fresh) this.look = 0;
    this.tweens.killTweensOf(this.turnRing);
    this.turnRing.clear();
    this.tweens.killTweensOf([this.botArrow, this.botArrowAhead]);
    this.botArrow.setPosition(0, 0);
    this.drawBot(w, hurt);
    // A floor opening, or a reset that puts LoopBot back: point out which way it faces.
    if (!prev || (fresh && (prev.bot.x !== w.bot.x || prev.bot.y !== w.bot.y || prev.bot.facing !== w.bot.facing))) this.nudgeArrow(350);
    this.tweens.killTweensOf(this.bot);
    this.bot.setScale(1);
    const dur = moveMs(u.stepMs);
    const lively = !this.reduced && dur > 0;
    if (prev && !fresh && (u.action === 'turn_left' || u.action === 'turn_right') && prev.bot.facing !== w.bot.facing) {
      this.animateTurn(w, !!u.crashed, FACINGS.indexOf(prev.bot.facing), u.action === 'turn_right' ? 1 : -1, dur);
    }
    // A turntable (Twist) turned LoopBot as it arrived: walk in still facing the old way, then swing round.
    if (prev && !fresh && moved && prev.bot.facing !== w.bot.facing && w.tiles[w.bot.y][w.bot.x].type === 'spinner') {
      const from = FACINGS.indexOf(prev.bot.facing);
      const dir = (FACINGS.indexOf(w.bot.facing) - from + 4) % 4 === 1 ? 1 : -1;
      this.drawBot(w, !!u.crashed, from);
      this.time.delayedCall(dur * 0.6, () => {
        if (this.world === w) this.animateTurn(w, !!u.crashed, from, dir, dur * 0.4);
      });
    }
    if (!prev || dur === 0 || !moved) {
      this.bot.setPosition(to.sx, to.sy);
    } else {
      const from = this.botPos(prev);
      this.bot.setPosition(from.sx, from.sy);
      // More than one tile in one step means LoopBot slid on ice: a flat, steady glide.
      const slid = Math.abs(prev.bot.x - w.bot.x) + Math.abs(prev.bot.y - w.bot.y) > 1;
      const jumped = !slid && u.action === 'jump';
      const lift = slid ? 0 : jumped ? 22 : 4;
      // The antenna lags behind the move, then springs back.
      this.wiggleAntenna(to.sx > from.sx ? -16 : to.sx < from.sx ? 16 : jumped ? 20 : 8);
      // One eased value moves both screen x and y, so the path across the diamond stays straight
      // (easing x alone bent every step into a slight S). The hop lifts the body, not the shadow,
      // and the shadow shrinks while LoopBot is in the air.
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: dur,
        ease: slid ? 'Quad.easeOut' : 'Linear',
        onUpdate: (tw) => {
          const t = tw.getValue() ?? 0;
          const g = slid ? t : glide(t);
          this.bot.x = from.sx + (to.sx - from.sx) * g;
          this.bot.y = from.sy + (to.sy - from.sy) * g;
          const up = lift ? arc(t) : 0;
          this.botPose.y = -up * lift;
          this.botShadow.setScale(1 - up * (jumped ? 0.35 : 0.08));
          if (lively && jumped) {
            // crouch before take-off, stretch tall in the air
            const crouch = t < 0.16 ? Math.sin((t / 0.16) * Math.PI) : 0;
            this.botPose.setScale(1 + crouch * 0.08 - up * 0.04, 1 - crouch * 0.14 + up * 0.08);
          }
        },
        onComplete: () => {
          this.botPose.y = 0;
          this.botShadow.setScale(1);
          if (lively && !slid) this.land(jumped ? 1 : 0.45, to.sx, to.sy);
        },
      });
    }
    // At a ledge LoopBot teeters for a moment, peering over the edge.
    if (this.mood === 'nervous' && lively && !u.crashed && prev && !fresh) {
      const lean = this.screenFacing(w.bot.facing).fx >= 0 ? 1 : -1;
      this.tweens.chain({
        targets: this.botPose,
        tweens: [
          { angle: 7 * lean, duration: 110, delay: dur + 40, ease: 'Sine.easeOut' },
          { angle: -3 * lean, duration: 120, ease: 'Sine.easeInOut' },
          { angle: 4 * lean, duration: 110, ease: 'Sine.easeInOut' },
          { angle: 0, duration: 140, ease: 'Sine.easeIn' },
        ],
      });
    }
    // Bot is drawn over the tile it is on and the one it came from.
    this.bot.setDepth(Math.max(to.depth, prev ? this.botPos(prev).depth : 0));
    this.layer.sort('depth');

    if (u.crashed) {
      // A blocked forward or jump: LoopBot leans into the tile it wanted, bumps, and springs back.
      // The bump, the shake, the crash sound and the buzz all happen at bumpMs (src/fx/feel.ts).
      if (bump > 0) {
        this.time.delayedCall(bump, () => {
          if (this.world !== w) return;
          this.drawBot(w, true);
          this.setMood('crash');
        });
        // fx, fy reach the middle of the tile's edge, so 0.6 leans 30% of the way into the next tile
        const { fx: ax, fy: ay } = this.screenFacing(w.bot.facing);
        const reach = u.action === 'jump' ? 0.5 : 0.6;
        this.tweens.chain({
          targets: this.bot,
          tweens: [
            { x: to.sx + ax * reach, y: to.sy + ay * reach - (u.action === 'jump' ? 6 : 0), duration: bump, ease: 'Quad.easeIn' },
            { x: to.sx, y: to.sy, duration: 160, ease: 'Back.easeOut' },
          ],
        });
        this.tweens.chain({
          targets: this.botPose,
          tweens: [
            { scaleX: 0.86, scaleY: 1.1, duration: 50, delay: bump, ease: 'Quad.easeOut' },
            { scaleX: 1, scaleY: 1, duration: 200, ease: 'Back.easeOut' },
          ],
        });
      }
      this.time.delayedCall(bump, () => {
        if (this.world !== w) return;
        this.cameras.main.shake(180, 0.006);
        // The rattle starts once LoopBot has settled on its tile: after the spring back from a bump,
        // or after the move for a crash on arrival (a vent's scorch). It always rattles round to.sx, so
        // it can never leave LoopBot stranded where the move began, half sunk into the next tile.
        const settle = bump > 0 ? 160 : moved && !fresh ? dur : 0;
        this.tweens.add({ targets: this.bot, x: { from: to.sx, to: to.sx + 3 }, yoyo: true, repeat: 3, duration: 40, delay: settle });
      });
      // a dizzy wobble after the bump
      if (!this.reduced) {
        const after = Math.max(bump + 200, bump > 0 ? 0 : dur);
        this.tweens.chain({
          targets: this.botPose,
          tweens: [
            { angle: -12, duration: 90, delay: after + 120 },
            { angle: 9, duration: 120 },
            { angle: -5, duration: 120 },
            { angle: 0, duration: 140 },
          ],
        });
        this.time.delayedCall(after + 120, () => this.wiggleAntenna(24));
      }
      // little stars circle LoopBot's head: a bump is funny, not a telling-off
      this.time.delayedCall(Math.max(bump + 200, bump > 0 ? 0 : dur), () => this.world === w && this.dizzy());
    } else if (u.cleared) {
      const n = u.stars ?? 1;
      this.tweens.add({ targets: this.bot, scale: 1.18, yoyo: true, duration: 180, delay: dur, ease: 'Back.easeOut' });
      // More stars, bigger joy: 1 star is a nod, 2 a hop, 3 a double hop and a spin.
      if (n >= 2) this.time.delayedCall(dur + 200, () => this.hop(n >= 3 ? 14 : 10, n >= 3 ? 2 : 1));
      if (n >= 3) this.twirl(w, dur + 260);
      this.time.delayedCall(dur + 200, () => this.wiggleAntenna(22));
      // the victory dance: a happy sway side to side, more of it for more stars
      this.dance(w, dur + 220, n >= 3 ? 3 : 2);
      if (u.underPar) this.time.delayedCall(dur + (this.reduced ? 300 : 1250), () => this.world === w && this.proud());
      if (u.perfect) this.perfectBeat(w, dur);
      this.lightUp(w, dur);
    } else if (u.ended) {
      // the program ran out before the exit: a shrug and a "?", not a red light
      this.time.delayedCall(dur + 120, () => this.world === w && this.shrug());
    } else if (u.action === 'turn_left' || u.action === 'turn_right' || u.action === 'pick_up' || u.action === 'drop' || u.action === 'activate' || u.action === 'wait') {
      // a little dip for an action done on the spot
      if (!this.reduced) this.tweens.add({ targets: this.botPose, scaleY: 0.9, scaleX: 1.05, yoyo: true, duration: Math.min(90, dur / 2 || 90), ease: 'Quad.easeOut' });
    }
  }

  /** Takes away the "?", dizzy stars and sparkle. */
  private clearProps() {
    for (const c of this.botProps.list.slice()) {
      this.tweens.killTweensOf(c);
      c.destroy();
    }
  }

  /** A five-point star centred on (x, y). */
  private star(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, colour: number, alpha = 1) {
    const pts: Phaser.Geom.Point[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const k = i % 2 === 0 ? r : r * 0.45;
      pts.push(new Phaser.Geom.Point(x + Math.cos(a) * k, y + Math.sin(a) * k));
    }
    g.fillStyle(colour, alpha);
    g.fillPoints(pts, true);
  }

  /**
   * The victory dance: LoopBot sways side to side with its antenna swinging. `beats` sways each way.
   * With reduce motion it holds one happy lean instead.
   */
  private dance(w: World, delay: number, beats: number) {
    if (this.reduced) {
      this.time.delayedCall(delay, () => this.world === w && this.botPose.setAngle(-6));
      return;
    }
    const sway = [];
    for (let i = 0; i < beats; i++) sway.push({ angle: -11, duration: 130, ease: 'Sine.easeInOut' }, { angle: 11, duration: 130, ease: 'Sine.easeInOut' });
    this.tweens.chain({ targets: this.botPose, delay, tweens: [...sway, { angle: 0, duration: 150, ease: 'Back.easeOut' }] });
    for (let i = 0; i < beats; i++) this.time.delayedCall(delay + i * 260, () => this.world === w && this.wiggleAntenna(i % 2 ? -18 : 18));
  }

  /** Under par: LoopBot puffs up and leans back, and a gold star pops over its antenna. */
  private proud() {
    this.setMood('happy');
    const g = this.add.graphics();
    this.star(g, 0, 0, 6.5, 0xffd24a);
    this.star(g, 0, 0, 3, 0xfff6c8);
    g.setPosition(9, -58);
    this.botProps.add(g);
    if (this.reduced) {
      this.botPose.setAngle(-5).setScale(1.06);
      return;
    }
    g.setScale(0);
    this.tweens.add({ targets: g, scale: 1, duration: 260, ease: 'Back.easeOut' });
    this.tweens.add({ targets: g, angle: 72, duration: 1400, ease: 'Sine.easeInOut', yoyo: true, repeat: -1 });
    this.tweens.add({ targets: this.botPose, scaleX: 1.08, scaleY: 1.1, angle: -6, duration: 220, ease: 'Back.easeOut' });
    this.wiggleAntenna(14);
  }

  /** A run that stopped short: shoulders up, a flat "meh" eye, a drooping antenna and a "?" over its head. */
  private shrug() {
    this.setMood('shrug');
    const q = this.add
      .text(0, -60, '?', { fontFamily: 'system-ui, -apple-system, sans-serif', fontSize: '18px', fontStyle: 'bold', color: '#ffffff', stroke: '#2b2440', strokeThickness: 4 })
      .setOrigin(0.5)
      .setResolution(Math.max(1, Math.ceil(this.cameras.main.zoom)));
    this.botProps.add(q);
    if (this.reduced) return;
    q.setScale(0.2).setAlpha(0);
    this.tweens.add({ targets: q, scale: 1, alpha: 1, y: -64, duration: 260, ease: 'Back.easeOut' });
    this.tweens.add({ targets: q, angle: { from: -8, to: 8 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: 260 });
    // shoulders up, hold, down: twice, like a little "dunno"
    this.tweens.chain({
      targets: this.botPose,
      tweens: [
        { scaleY: 1.1, scaleX: 0.95, y: -2, duration: 140, ease: 'Quad.easeOut' },
        { scaleY: 1, scaleX: 1, y: 0, duration: 160, delay: 180, ease: 'Quad.easeIn' },
        { scaleY: 1.08, scaleX: 0.96, y: -2, duration: 120, ease: 'Quad.easeOut' },
        { scaleY: 1, scaleX: 1, y: 0, duration: 180, delay: 120, ease: 'Back.easeOut' },
      ],
    });
    this.tweens.killTweensOf(this.antenna);
    this.tweens.add({ targets: this.antenna, angle: 26, duration: 260, ease: 'Sine.easeOut', yoyo: true, hold: 500 });
  }

  /** After a bump: three little stars circle LoopBot's head for a moment (still, with reduce motion). */
  private dizzy() {
    const stars = [0, 1, 2].map(() => {
      const g = this.add.graphics();
      this.star(g, 0, 0, 3.4, 0xffd24a);
      this.botProps.add(g);
      return g;
    });
    const place = (t: number) =>
      stars.forEach((g, i) => {
        const a = t * Math.PI * 2 + (i * Math.PI * 2) / 3;
        g.setPosition(Math.cos(a) * 11, -42 + Math.sin(a) * 3.5);
      });
    place(0);
    if (this.reduced) {
      this.time.delayedCall(1200, () => stars.forEach((g) => g.scene && g.destroy()));
      return;
    }
    const spin = { t: 0 };
    this.tweens.add({ targets: spin, t: 2, duration: 1500, onUpdate: () => place(spin.t) });
    this.tweens.add({ targets: stars, alpha: 0, delay: 1200, duration: 300, onComplete: () => stars.forEach((g) => g.scene && g.destroy()) });
  }

  /**
   * The perfect-run beat: as LoopBot lands, everything on the board slows to a third for a moment
   * while the camera leans in, a ring of light spreads from LoopBot, then it all eases back. Skipped
   * with reduce motion (the floor still lights up and the chord still plays).
   */
  private perfectBeat(w: World, delay: number) {
    if (this.reduced) return;
    const cam = this.cameras.main;
    this.time.delayedCall(delay, () => {
      if (this.world !== w) return;
      const base = cam.zoom;
      this.tweens.timeScale = 0.35;
      const ring = this.add.graphics().setDepth(this.bot.depth + 1);
      this.layer.add(ring);
      const grow = { t: 0 };
      this.beat = this.tweens.addCounter({
        from: 0,
        to: 1,
        // counted in the slowed clock (x0.35): in and out takes about 900 ms on screen
        duration: 140,
        yoyo: true,
        hold: 35,
        ease: 'Sine.easeInOut',
        onUpdate: (tw) => {
          const k = tw.getValue() ?? 0;
          cam.setZoom(base * (1 + 0.08 * k));
          grow.t = Math.min(1, grow.t + 0.05);
          ring.clear();
          ring.lineStyle(3, 0xffffff, 0.7 * (1 - grow.t));
          ring.strokeEllipse(this.bot.x, this.bot.y, TW * (0.4 + 2.2 * grow.t), TH * (0.4 + 2.2 * grow.t));
        },
        onComplete: () => this.endBeat(),
      });
      this.beat.once('stop', () => ring.destroy());
      this.beat.once('complete', () => ring.destroy());
    });
  }

  /** Ends the perfect-run beat at once: normal speed, and the camera back where fit() puts it. */
  private endBeat() {
    this.tweens.timeScale = 1;
    const b = this.beat;
    this.beat = null;
    if (b && b.isPlaying()) {
      b.stop();
      this.fit();
    }
  }

  /**
   * Touching down after a move: a quick squash that springs back, and for a jump a puff of dust.
   * `force` is 1 for a jump and smaller for a walk. Not called with Reduce motion.
   */
  private land(force: number, sx: number, sy: number) {
    this.tweens.chain({
      targets: this.botPose,
      tweens: [
        { scaleX: 1 + 0.12 * force, scaleY: 1 - 0.16 * force, duration: 55, ease: 'Quad.easeOut' },
        { scaleX: 1, scaleY: 1, duration: 170 + 60 * force, ease: 'Back.easeOut' },
      ],
    });
    if (force < 1) return;
    const dust = this.add.graphics().setPosition(sx, sy).setDepth(this.bot.depth - 1);
    this.layer.add(dust);
    this.layer.sort('depth');
    const puff = { t: 0 };
    this.tweens.add({
      targets: puff,
      t: 1,
      duration: 360,
      ease: 'Quad.easeOut',
      onUpdate: () => {
        dust.clear();
        const r = TW * (0.16 + 0.22 * puff.t);
        dust.fillStyle(0xffffff, 0.35 * (1 - puff.t));
        for (const side of [-1, 1]) {
          dust.fillEllipse(side * r, -2 * puff.t, 7 * (1 - puff.t * 0.4), 4 * (1 - puff.t * 0.4));
          dust.fillEllipse(side * r * 0.55, TH * 0.12 * puff.t, 5, 3);
        }
      },
      onComplete: () => dust.destroy(),
    });
  }

  /**
   * Echo (Twin Spires): LoopBot's shape in lilac with two short antennae, a visor and an eye on
   * the side it faces, and its own facing arrow. `w` is the world as Echo sees it (echoView).
   */
  private drawEcho(w: World, crashed: boolean, angle: number) {
    const g = this.echoBody;
    g.clear();
    const { fx, fy } = this.screenFacing(angle);
    this.drawArrow(w, crashed, angle, true);
    const paint = w.partner ? PARTNER_PAINT[w.partner] : null;
    const P = paint ?? ECHO;
    const body = crashed ? C.crash : P.body;
    this.prism(g, 0, -16, 12, body, P.l, P.r, 0.44);
    g.fillStyle(paint ? paint.badge : 0x9ff0ff, crashed ? 0.4 : 1);
    if (paint) {
      // a little shield badge on the chest
      g.fillTriangle(3, -8, 7, -8, 5, -3.5);
      g.fillRect(3, -10, 4, 2.4);
    } else g.fillCircle(5, -5, 1.6);
    this.prism(g, 0, -30, 10, body, P.l, P.r, 0.36);
    g.fillStyle(P.visor, 1);
    g.fillEllipse(fx * 0.34, -27 + fy * 0.34, 13.5, 8.5);
    const ex = fx * 0.4;
    const ey = -27 + fy * 0.4;
    g.fillStyle(crashed ? C.crash : P.eye, fy < 0 ? 0.35 : 1);
    g.fillEllipse(ex, ey, 6.4, 4.4);
    if (paint) {
      // a peaked cap: a flat crown with a brim that points the way the bot faces
      g.fillStyle(paint.cap, 1);
      g.fillEllipse(0, -36, 17, 7);
      g.fillRect(-7, -41, 14, 5);
      g.fillEllipse(0, -41, 14, 5);
      g.fillStyle(paint.badge, 1);
      g.fillCircle(0, -39, 1.6);
      g.fillStyle(paint.cap, 1);
      g.fillEllipse(fx * 0.5, -35 + fy * 0.3, 9, 3.6);
      if (w.bot.carrying) this.crate(g, 0, -56, 0.5);
      return;
    }
    // two short antennae, where LoopBot has one
    g.lineStyle(1.5, ECHO.r, 1);
    g.lineBetween(-3.5, -36, -4.5, -42);
    g.lineBetween(3.5, -36, 4.5, -42);
    g.fillStyle(crashed ? C.crash : 0x9ff0ff, 1);
    g.fillCircle(-4.6, -43, 1.9);
    g.fillCircle(4.6, -43, 1.9);
    if (w.bot.carrying) this.crate(g, 0, -56, 0.5);
  }

  /** Echo's step (Twin Spires): a glide or hop to its new tile, a swing for a turn, a shake for a crash. */
  private moveEcho(prev: World | null, u: BoardUpdate) {
    const w = u.world;
    this.tweens.killTweensOf(this.echo);
    this.tweens.killTweensOf(this.echoPose);
    this.echoPose.setPosition(0, 0).setAngle(0);
    this.echo.setScale(1);
    if (!w.twin) {
      this.echo.setVisible(false);
      this.echoArrowAhead.clear();
      return;
    }
    this.echo.setVisible(true);
    const view = echoView(w);
    const crashed = !!u.crashed && u.crashWho === 'twin';
    const to = this.botPos(view);
    const before = prev?.twin ? echoView(prev) : null;
    const fresh = !before || u.stepMs === 0;
    const dur = moveMs(u.stepMs);
    const angle = FACINGS.indexOf(w.twin.facing);
    this.drawEcho(view, crashed, angle);
    if (!fresh && before!.bot.facing !== w.twin.facing && !this.reduced && dur > 0) {
      const from = FACINGS.indexOf(before!.bot.facing);
      const dir = (angle - from + 4) % 4 === 1 ? 1 : -1;
      this.drawEcho(view, crashed, from);
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: dur,
        ease: 'Sine.easeInOut',
        onUpdate: (tw) => this.world === w && this.drawEcho(view, crashed, from + dir * (tw.getValue() ?? 0)),
        onComplete: () => this.world === w && this.drawEcho(view, crashed, angle),
      });
    }
    const moved = before && (before.bot.x !== w.twin.x || before.bot.y !== w.twin.y);
    if (fresh || !moved || dur === 0) {
      this.echo.setPosition(to.sx, to.sy);
    } else {
      const from = this.botPos(before!);
      this.echo.setPosition(from.sx, from.sy);
      const lift = u.twinAction === 'jump' ? 22 : 4;
      this.tweens.add({ targets: this.echo, x: to.sx, duration: dur, ease: 'Sine.easeInOut' });
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: dur,
        onUpdate: (tw) => {
          const t = tw.getValue() ?? 0;
          this.echo.y = from.sy + (to.sy - from.sy) * t - Math.sin(Math.PI * t) * lift;
        },
      });
    }
    this.echo.setDepth(Math.max(to.depth, before ? this.botPos(before).depth : 0));
    this.layer.sort('depth');
    if (crashed) {
      this.cameras.main.shake(180, 0.006);
      this.tweens.add({ targets: this.echo, x: { from: to.sx, to: to.sx + 3 }, yoyo: true, repeat: 3, duration: 40, delay: dur });
      if (!this.reduced) this.tweens.chain({ targets: this.echoPose, tweens: [{ angle: 12, duration: 90, delay: dur + 120 }, { angle: -9, duration: 120 }, { angle: 0, duration: 140 }] });
    } else if (u.cleared) {
      this.tweens.add({ targets: this.echo, scale: 1.18, yoyo: true, duration: 180, delay: dur + 90, ease: 'Back.easeOut' });
      if (!this.reduced && (u.stars ?? 1) >= 2) this.tweens.add({ targets: this.echoPose, y: -10, yoyo: true, duration: 150, delay: dur + 320, ease: 'Quad.easeOut' });
    }
  }

  /** Clearing a floor transforms it: a wave of light runs out from the bot across every walkable tile. */
  private lightUp(w: World, delay: number) {
    const reduced = this.reduced;
    for (let y = 0; y < w.h; y++) {
      for (let x = 0; x < w.w; x++) {
        const t = w.tiles[y][x];
        if (t.type === 'wall' || t.type === 'gap') continue;
        const grid = this.toGrid(w, x, y);
        const { sx, sy } = this.screen(grid, t.height + w.boxes[y][x]);
        const g = this.add.graphics();
        g.setDepth((grid.rx + grid.ry) * 10 + 5);
        this.diamond(g, sx, sy, C.exit, 0.95, 1);
        g.setAlpha(0);
        this.layer.add(g);
        const dist = Math.abs(x - w.bot.x) + Math.abs(y - w.bot.y);
        this.tweens.add({
          targets: g,
          alpha: { from: 0, to: 0.55 },
          yoyo: true,
          hold: reduced ? 400 : 120,
          duration: reduced ? 1 : 220,
          delay: delay + (reduced ? 0 : dist * 70),
          onComplete: () => g.destroy(),
        });
      }
    }
    this.layer.sort('depth');
  }
}

/**
 * Canvas pixels per CSS pixel: the screen's pixel ratio times any interface scale (the PC's), so
 * the board is drawn at the screen's real sharpness instead of being stretched up from fewer pixels.
 * Kept within the device's pixel budget (src/board/quality.ts: smaller on low-end devices, and lower
 * still once the board was seen to stutter), the 4096-pixel canvas cap, and lower for the slow
 * Canvas fallback.
 */
function pixelRatio(parent: HTMLElement, canvasOnly: boolean): number {
  const w = parent.clientWidth || 360;
  const h = parent.clientHeight || 300;
  const shown = parent.getBoundingClientRect().width / w || 1; // CSS zoom on the page
  const want = (window.devicePixelRatio || 1) * shown;
  return Math.max(1, Math.min(boardRatio(want, w, h), canvasOnly ? 1.5 : 3, 4096 / w, 4096 / h));
}

export function createBoard(parent: HTMLElement, onReady: (scene: BoardScene) => void): Phaser.Game {
  const make = (type: number) => {
    const scene = new BoardScene();
    const canvasOnly = type === Phaser.CANVAS;
    let ratio = pixelRatio(parent, canvasOnly);
    scene.pxRatio = ratio;
    const game = new Phaser.Game({
      type,
      parent,
      transparent: true, // the sky gradient is CSS behind the canvas
      scale: {
        mode: Phaser.Scale.RESIZE,
        width: Math.round((parent.clientWidth || 360) * ratio),
        height: Math.round((parent.clientHeight || 300) * ratio),
        // Never let the board shrink to nothing. When the board area collapses for a moment (an
        // Android keyboard opening, a layout change), Phaser 3.90 rebuilds its WebGL render targets
        // at 0 pixels, which throws "Framebuffer status: Incomplete Attachment" inside the game loop
        // and freezes the board for good. The cap keeps sizes inside every phone GPU's texture limit.
        min: { width: 16, height: 16 },
        max: { width: 4096, height: 4096 },
      },
      scene,
      banner: false,
      render: { antialias: true },
      // The board never uses Phaser's built-in FX (glow, blur, bloom...). Phaser would otherwise
      // compile all of their shaders every time a floor opens, which is the slowest part of opening
      // a floor on a cheap phone's GPU.
      disablePreFX: true,
      disablePostFX: true,
      // 30 frames a second is plenty for a turn-based board and about halves the CPU (and battery) it uses.
      // The limit is set a touch above 30 on purpose. Phaser draws a frame once 1000/limit ms have
      // passed, counted in whole screen refreshes: with exactly 30, two refreshes of a 60 Hz screen
      // (or three at 90 Hz, four at 120 Hz) often add up to a hair under 33.3 ms, so it waited a
      // refresh longer, and moves stepped unevenly between 30 and 20 frames a second (worst on
      // tablets with less regular refresh timing). At 33 the same refreshes always count, so the
      // board draws a steady 30.
      fps: { target: 30, limit: 33 },
      input: { mouse: false, touch: false },
      // Sounds and music play through src/audio, so Phaser needs no AudioContext of its own (each
      // floor makes a new game, and phones limit how many contexts an app may open).
      audio: { noAudio: true },
    });
    // RESIZE mode makes the canvas as many pixels as the parent is CSS pixels. Report the parent
    // ratio times bigger instead; CSS stretches the canvas back over the parent (styles.css).
    const scale = game.scale;
    scale.getParentBounds = () => {
      ratio = pixelRatio(parent, canvasOnly);
      scene.pxRatio = ratio;
      const w = Math.round((parent.clientWidth || 1) * ratio);
      const h = Math.round((parent.clientHeight || 1) * ratio);
      if (scale.parentSize.width === w && scale.parentSize.height === h) return false;
      scale.parentSize.setSize(w, h);
      return true;
    };
    game.events.once(Phaser.Core.Events.READY, () => {
      scale.getParentBounds();
      scale.refresh();
      // Too few frames at this sharpness: drop a step (quality.ts) and redraw at the new size.
      const watch = new FrameWatch(performance.now(), () => {
        if (!stepDown(ratio)) return;
        if (scale.getParentBounds()) scale.refresh();
      });
      game.events.on(Phaser.Core.Events.POST_RENDER, () => watch.frame(performance.now()));
      onReady(scene);
    });
    return game;
  };
  const webgl = webglRenderTargetsWork(parent.clientWidth || 360, parent.clientHeight || 300);
  if (!webgl) console.warn('LoopBot: WebGL render targets unsupported here, drawing the board with Canvas');
  return make(webgl ? Phaser.AUTO : Phaser.CANVAS);
}
