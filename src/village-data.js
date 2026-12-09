// Ported 1:1 from the original Devil's Stone game (devilsstone-site/game.html),
// the Dawn Village / "Aušros kaimelis" starting zone — coordinates, building
// footprints, roof colors/types and NPC names/roles/positions are copied
// verbatim from the source arrays (BUILDINGS, NPCS, TOWN, START). Nothing
// here is invented; this file only re-expresses the same data for Three.js.
//
// The original game's TOWN center is (13.5, 13.5) in its own tile-grid
// coordinates. We recenter that point to our world's origin (0,0) so the
// ported village sits where our character already spawns; TOWN_OFFSET is
// what every position below has had subtracted from it.
export const TOWN_OFFSET = { x: 13.5, y: 13.5 };

// original: START = {x:14.5, y:14.8}
export const VILLAGE_START = { x: 14.5 - TOWN_OFFSET.x, z: 14.8 - TOWN_OFFSET.y };

// original: BUILDINGS array (x,y = top-left tile corner, w,d = footprint in
// tiles). roof/roofD are the roof's lit/shaded colors; sign is the shop-type
// emoji used in the 2D game's UI; v2/thatch/tower/log/chim are the original
// render flags for a taller two-story look, a thatched vs. shingled roof,
// the mage's tower, log-cabin walls, and a chimney.
export const VILLAGE_BUILDINGS = [
  { x: 27, y: 7, w: 3, d: 2, roof: '#6e665c', roofD: '#4a443c', v2: true, chim: true, log: true },
  { x: 23, y: 11, w: 2, d: 2, roof: '#8a5a2a', roofD: '#5e3c1a', v2: true, thatch: true, log: true },
  { x: 5, y: 5, w: 3, d: 3, roof: '#5e5850', roofD: '#403c36', sign: 'smith', chim: true, v2: true, log: true },
  { x: 9, y: 5, w: 3, d: 3, roof: '#6a6258', roofD: '#46413a', sign: 'armor', v2: true, log: true },
  { x: 17, y: 5, w: 3, d: 2, roof: '#6f7d33', roofD: '#4c5722', sign: 'herb', v2: true, thatch: true, log: true },
  { x: 5, y: 10, w: 2, d: 2, roof: '#4f2a80', roofD: '#341a58', sign: 'scroll', tower: true, v2: true },
  { x: 5, y: 15, w: 3, d: 2, roof: '#8a5a2a', roofD: '#5e3c1a', sign: 'tailor', v2: true, thatch: true, log: true },
  { x: 27, y: 18, w: 3, d: 2, roof: '#8a6a34', roofD: '#5e4620', v2: true, thatch: true, log: true, stork: true },
  { x: 73, y: 72, w: 3, d: 2, roof: '#6a5a2a', roofD: '#4a3e1a', v2: true, thatch: true, chim: true, log: true, sign: 'herb2' },
];

// original: NPCS array — name/role are [Lithuanian, English]; shop is the
// original shop-type key (what each NPC sells/teaches).
export const VILLAGE_NPCS = [
  { name: ['Girininkas Barzdius', 'Barzdius the Forester'], role: ['Eliksyrai ir užduotys', 'Potions & quests'], x: 74.5, y: 75.6, shop: 'forest' },
  { name: ['Kalvis Andrius', 'Andrius the Blacksmith'], role: ['Ginklai', 'Weapons'], x: 6.5, y: 8.6, shop: 'smith' },
  { name: ['Šarvų meistrė Rūta', 'Ruta the Armorer'], role: ['Šarvai', 'Armor'], x: 10.5, y: 8.6, shop: 'armor' },
  { name: ['Žolininkė Ona', 'Ona the Herbalist'], role: ['Eliksyrai', 'Potions'], x: 18.5, y: 7.6, shop: 'herb' },
  { name: ['Burtininkas Vaidotas', 'Vaidotas the Wizard'], role: ['Ritiniai ir papuošalai', 'Scrolls & jewelry'], x: 6, y: 12.6, shop: 'mage' },
  { name: ['Seniūnas Kazimieras', 'Elder Kazimieras'], role: ['Užduotys', 'Quests'], x: 15.5, y: 12.4, shop: 'quest' },
  { name: ['Meistras Jurgis', 'Jurgis the Craftsman'], role: ['Šarvų gamyba', 'Armor crafting'], x: 6.5, y: 17.6, shop: 'craft' },
];

// original landmarks: fountain O_FOUNT at (13,13), shadoof at (27,11), shrine at (30,16)
export const VILLAGE_LANDMARKS = [
  { kind: 'fountain', x: 13.5, y: 13.5 },
  { kind: 'shadoof', x: 27.5, y: 11.5 },
  { kind: 'shrine', x: 30.5, y: 16.5 },
];
