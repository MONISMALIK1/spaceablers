// Spaceablers — reference data: space types, cost bands, interior styles.
// Cost bands are AED per sq ft of fit-out, gathered from 2026 Dubai market
// guides (see notes in index.html). They are indicative, not quotes.
(function (g) {
  'use strict';

  var TYPES = {
    office: {
      label: 'Office', cap: 'Staff', capHint: 'people working here',
      def: { w: 18, d: 12, cap: 16 }, capMin: 1, capMax: 200,
      rate: { standard: [220, 350], premium: [350, 550], luxury: [550, 800] }
    },
    retail: {
      label: 'Retail shop', cap: 'Fitting rooms', capHint: 'changing cubicles',
      def: { w: 14, d: 10, cap: 3 }, capMin: 0, capMax: 12,
      rate: { standard: [350, 450], premium: [450, 600], luxury: [600, 800] }
    },
    cafe: {
      label: 'Café / restaurant', cap: 'Seats', capHint: 'covers in the dining area',
      def: { w: 16, d: 12, cap: 40 }, capMin: 4, capMax: 300,
      rate: { standard: [400, 600], premium: [600, 1000], luxury: [1000, 1500] }
    },
    clinic: {
      label: 'Clinic', cap: 'Consult rooms', capHint: 'doctor rooms',
      def: { w: 20, d: 14, cap: 4 }, capMin: 1, capMax: 16,
      rate: { standard: [300, 450], premium: [450, 650], luxury: [650, 900] },
      rateAssumed: 'Clinic cost band is an estimate. No published Dubai clinic fit-out range was found, so it sits between office and F&B rates.'
    },
    salon: {
      label: 'Beauty salon', cap: 'Styling stations', capHint: 'chairs with a mirror',
      def: { w: 12, d: 10, cap: 8 }, capMin: 2, capMax: 30,
      rate: { standard: [300, 450], premium: [450, 650], luxury: [650, 1000] },
      rateAssumed: 'Salon cost band is an estimate. Published Dubai figures are project totals (about AED 30K–350K), so it is set near mall retail rates plus plumbing for wash basins.'
    },
    gym: {
      label: 'Gym / fitness studio', cap: 'Peak users', capHint: 'people training at the busiest hour',
      def: { w: 22, d: 16, cap: 35 }, capMin: 10, capMax: 200,
      rate: { standard: [110, 180], premium: [180, 280], luxury: [280, 450] },
      rateAssumed: 'Gym cost band is an estimate from published commercial rates of AED 750–2,500 per m² (about AED 70–230 per sq ft) and an AED 1,200 per m² average. Equipment is not included.'
    },
    pharmacy: {
      label: 'Pharmacy', cap: 'Pharmacists on duty', capHint: 'dispensing stations at the counter',
      def: { w: 10, d: 8, cap: 2 }, capMin: 1, capMax: 6,
      rate: { standard: [250, 350], premium: [350, 500], luxury: [500, 700] },
      rateAssumed: 'Pharmacy cost band is an estimate based on retail fit-out rates. Shelving, refrigeration and the consultation room are included; stock is not.'
    },
    apartment: {
      label: 'Apartment', cap: 'Bedrooms', capHint: '1 to 4',
      def: { w: 14, d: 10, cap: 2 }, capMin: 1, capMax: 4,
      rate: { standard: [100, 200], premium: [200, 350], luxury: [350, 600] }
    },
    villa: {
      label: 'Villa (ground floor)', cap: 'Bedrooms', capHint: '1 to 5',
      def: { w: 22, d: 16, cap: 3 }, capMin: 1, capMax: 5,
      rate: { standard: [75, 250], premium: [200, 400], luxury: [600, 1200] }
    }
  };

  // Room kind -> finish category
  var CAT = {
    workspace: 'work', office: 'work', meeting: 'work', consult: 'work', procedure: 'work',
    reception: 'public', waiting: 'public', sales: 'public', dining: 'public', living: 'public',
    majlis: 'public', foyer: 'public', counter: 'public', salon: 'public', gymfloor: 'public', pharmfloor: 'public', dispense: 'public',
    studio: 'work', treat: 'work', counsel: 'work', wash: 'wet', changing: 'wet',
    wc: 'wet', bath: 'wet', ensuite: 'wet', kitchen: 'wet', kitchen_res: 'wet', pantry: 'wet',
    laundry: 'wet', steril: 'wet',
    bed_master: 'private', bed: 'private', maid: 'private',
    store: 'service', staff: 'service', fitting: 'service'
  };

  // colors: floors per category, wall, and furniture material roles
  var STYLES = {
    modern: {
      label: 'Modern minimal',
      floor: { work: 'Carpet tile, charcoal', public: 'Porcelain tile 120×60, warm grey', wet: 'Anti-slip porcelain 60×60', private: 'Engineered oak, light', service: 'Vinyl sheet, grey' },
      wall: { dry: 'Matte emulsion, off-white', wet: 'Porcelain wall tile to 2.4 m' },
      ceiling: 'Gypsum, flush with linear LED (4000 K)',
      notes: ['Handle-less joinery in matt white lacquer', 'Black metal detailing on lights and frames', 'One accent wall in deep teal at the entrance'],
      c: { work: '#6f7479', public: '#cfccc6', wet: '#d9dbdc', private: '#c8ae86', service: '#b9bcbd', wall: '#f1f0ec', wood: '#c6a77d', fabric: '#59656e', metal: '#2e3438', accent: '#3d6b73', stone: '#e4e2dd', white: '#f7f7f5' }
    },
    arabic: {
      label: 'Arabian contemporary',
      floor: { work: 'Carpet tile, geometric pattern', public: 'Marble-look porcelain, beige', wet: 'Marble-look porcelain, honed', private: 'Engineered walnut', service: 'Vinyl sheet, sand' },
      wall: { dry: 'Textured plaster, sand', wet: 'Marble-look wall tile to 2.4 m' },
      ceiling: 'Gypsum with cove lighting (3000 K)',
      notes: ['Mashrabiya-pattern timber screens at reception and majlis', 'Brass trims and lantern-style pendants', 'Deep teal and sand textiles'],
      c: { work: '#8c6f58', public: '#e6dccb', wet: '#e9e2d6', private: '#8a5d3b', service: '#c2b8a8', wall: '#efe5d6', wood: '#7f5536', fabric: '#b48455', metal: '#a5834b', accent: '#1f5560', stone: '#ebe3d4', white: '#f6f2ea' }
    },
    industrial: {
      label: 'Industrial',
      floor: { work: 'Polished concrete', public: 'Polished concrete', wet: 'Terrazzo tile', private: 'Reclaimed timber boards', service: 'Sealed concrete' },
      wall: { dry: 'Concrete-effect paint, brick-slip feature', wet: 'Metro tile to 2.4 m' },
      ceiling: 'Exposed soffit painted dark, track lighting (3500 K)',
      notes: ['Black steel frames and open shelving', 'Leather and canvas upholstery', 'Exposed services painted matt black'],
      c: { work: '#a8a5a0', public: '#a8a5a0', wet: '#c9c6c0', private: '#7b5a3c', service: '#9b9893', wall: '#d4d1cc', wood: '#6e4b2e', fabric: '#7a5c45', metal: '#34363a', accent: '#8c4a2f', stone: '#bdb9b2', white: '#eeece8' }
    },
    scandi: {
      label: 'Scandinavian',
      floor: { work: 'Acoustic carpet tile, light grey', public: 'Oak boards, white oiled', wet: 'Matte porcelain, pale grey', private: 'Oak boards, white oiled', service: 'Vinyl sheet, pale grey' },
      wall: { dry: 'Matte emulsion, warm white', wet: 'Matte porcelain wall tile to 2.4 m' },
      ceiling: 'Gypsum, paper pendants and downlights (3000 K)',
      notes: ['Light oak furniture with rounded edges', 'Wool and linen textiles in sage and oat', 'Plenty of planting near windows'],
      c: { work: '#b9bdb8', public: '#dcc59e', wet: '#e3e4e1', private: '#dcc59e', service: '#cfd1cc', wall: '#f6f4ef', wood: '#d6bb8f', fabric: '#c5c9c2', metal: '#3b4043', accent: '#6c8c78', stone: '#e7e5df', white: '#fbfaf7' }
    },
    luxury: {
      label: 'Luxury',
      floor: { work: 'Wool-blend carpet, navy', public: 'Marble-look porcelain slab 160×80', wet: 'Natural marble, honed', private: 'Herringbone walnut', service: 'Porcelain tile, greige' },
      wall: { dry: 'Fabric wall panels and satin emulsion', wet: 'Natural marble to ceiling' },
      ceiling: 'Gypsum with recessed cove and crystal feature pendant',
      notes: ['Walnut veneer joinery with brass inlay', 'Navy velvet and bouclé upholstery', 'Statement chandelier over dining or reception'],
      c: { work: '#3f4757', public: '#efebe5', wet: '#e9e5df', private: '#6b4630', service: '#c9c3ba', wall: '#ebe5dc', wood: '#5a3a26', fabric: '#2e3a4b', metal: '#b08d57', accent: '#8a6f3e', stone: '#f2eee8', white: '#f8f6f2' }
    }
  };

  // Furniture kind -> [material role, height in m]
  var ITEM = {
    desk: ['wood', 0.75], chair: ['fabric', 0.85], table: ['wood', 0.75], sofa: ['fabric', 0.8],
    bed: ['fabric', 0.55], wardrobe: ['wood', 2.2], counter: ['stone', 0.95], shelf: ['metal', 2.0],
    wc: ['white', 0.42], basin: ['white', 0.85], shower: ['stone', 0.06], fridge: ['metal', 1.85],
    appliance: ['white', 0.9], cabinet: ['wood', 1.1], podium: ['accent', 0.45], rack: ['metal', 1.5],
    rug: ['accent', 0.02], couch: ['white', 0.65], screen: ['metal', 1.3], tv: ['wood', 0.5],
    plant: ['plant', 1.2], nightstand: ['wood', 0.5], bench: ['fabric', 0.45], island: ['stone', 0.95],
    locker: ['metal', 1.8], booth: ['fabric', 2.0], station: ['stone', 0.85], washunit: ['white', 0.9],
    cardio: ['metal', 1.4], weights: ['metal', 1.2], mat: ['accent', 0.03]
  };

  var RESIDENTIAL = { apartment: 1, villa: 1 };

  // Occupant load factors, m² per person, from IBC 2021 Table 1004.5 (the model code
  // most fire codes follow). 0 = not counted (toilets, wet rooms). Indicative only:
  // Dubai Civil Defence applies the UAE Fire & Life Safety Code table.
  var OLF = {
    workspace: 13.9, office: 13.9, reception: 13.9, staff: 13.9, pantry: 13.9, salon: 13.9, wash: 13.9, treat: 13.9, counsel: 13.9,
    meeting: 1.4, dining: 1.4,
    sales: 5.6, pharmfloor: 5.6, dispense: 5.6, fitting: 5.6,
    counter: 18.6, kitchen: 18.6, store: 27.9, laundry: 27.9,
    consult: 22.3, procedure: 22.3, steril: 22.3, waiting: 22.3,
    gymfloor: 4.6, studio: 4.6, changing: 4.6
  };

  // Typical Dubai fit-out approval path. Area authority decides who issues the permit.
  var AUTH = {
    dm: { label: 'Dubai Municipality (mainland)', permit: 'Dubai Municipality fit-out permit' },
    dda: { label: 'DDA (e.g. Media City, Internet City, d3)', permit: 'Dubai Development Authority fit-out permit' },
    trakhees: { label: 'Trakhees (e.g. JAFZA, Nakheel areas)', permit: 'Trakhees fit-out permit (EHS)' }
  };
  var EXTRA = {
    cafe: 'Dubai Municipality Food Safety approval of the kitchen layout before the trade licence is issued.',
    clinic: 'DHA health facility licensing and pre-opening inspection.',
    pharmacy: 'DHA pharmacy checklist: at least 30 m² for a community pharmacy and a ceiling of at least 2.70 m.',
    salon: 'Dubai Municipality public health approval for beauty salons (layout and hygiene).',
    gym: 'Dubai Sports Council registration for the fitness centre.'
  };

  g.SPACE_DATA = { TYPES: TYPES, CAT: CAT, STYLES: STYLES, ITEM: ITEM, SQFT: 10.7639, RESIDENTIAL: RESIDENTIAL, OLF: OLF, AUTH: AUTH, EXTRA: EXTRA };
})(window);
