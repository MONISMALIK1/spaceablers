// Spaceablers — furniture layouts per room kind.
// Each generator works in a local frame: u runs along the room's back wall,
// v runs from the back wall towards the door side. Sizes are real furniture
// footprints in metres. Every piece is then checked: it must sit inside its
// room, stay out of every door swing, and not overlap another piece.
(function (g) {
  'use strict';
  var EPS = 0.005;

  function I(kind, label, u, v, wl, dl) { return { kind: kind, label: label, u: u, v: v, wl: wl, dl: dl }; }

  // Row of chairs around a rectangular table (u,v = table corner)
  function seatsAround(out, u, v, tl, td, sides) {
    var k = Math.max(1, Math.floor(tl / 0.7)), step = tl / k;
    for (var i = 0; i < k; i++) {
      var cu = u + step * i + (step - 0.48) / 2;
      if (sides.top) out.push(I('chair', 'Chair', cu, v - 0.53, 0.48, 0.48));
      if (sides.bottom) out.push(I('chair', 'Chair', cu, v + td + 0.05, 0.48, 0.48));
    }
    if (sides.ends) {
      out.push(I('chair', 'Chair', u - 0.53, v + (td - 0.48) / 2, 0.48, 0.48));
      out.push(I('chair', 'Chair', u + tl + 0.05, v + (td - 0.48) / 2, 0.48, 0.48));
    }
  }

  var GEN = {
    workspace: function (L, P, c) {
      // Back-to-back desk pairs (2.6 m band) with 1.0 m aisles; a single-sided row when only 1.3 m is left.
      var o = [], placed = 0, u0 = 0.9, u1 = L - 0.9, v1 = P - 1.2;
      for (var v = 1.2; v + 1.3 <= v1 + EPS && placed < c.n;) {
        var dbl = v + 2.6 <= v1 + EPS, cnt = 0;
        for (var u = u0; u + 1.4 <= u1 + EPS && placed < c.n;) {
          o.push(I('desk', 'Workstation 1400×700', u, v + 0.6, 1.4, 0.7), I('chair', 'Task chair', u + 0.45, v, 0.5, 0.5)); placed++;
          if (dbl && placed < c.n) { o.push(I('desk', 'Workstation 1400×700', u, v + 1.3, 1.4, 0.7), I('chair', 'Task chair', u + 0.45, v + 2.1, 0.5, 0.5)); placed++; }
          cnt++; u += 1.4; if (cnt % 4 === 0) u += 1.2;
        }
        v += dbl ? 3.6 : 2.3;
      }
      o.push(I('plant', 'Planter', 0.3, 1.4, 0.45, 0.45), I('plant', 'Planter', L - 0.75, 1.4, 0.45, 0.45));
      return o;
    },
    dining: function (L, P, c) {
      var o = [], seats = 0;
      // tables 800×800, chairs 0.53 m out on each side, 0.9 m+ between chair backs
      for (var v = 1.55; v + 0.8 + 0.53 <= P - 1.0 + EPS && seats < c.n; v += 2.4) {
        for (var u = 1.15; u + 0.8 + 0.53 <= L - 0.6 + EPS && seats < c.n; u += 2.4) {
          var two = c.n - seats <= 2;
          o.push(I('table', two ? 'Table for 2' : 'Table for 4', u, v, 0.8, 0.8));
          o.push(I('chair', 'Dining chair', u + 0.16, v - 0.53, 0.48, 0.48), I('chair', 'Dining chair', u + 0.16, v + 0.85, 0.48, 0.48));
          if (!two) o.push(I('chair', 'Dining chair', u - 0.53, v + 0.16, 0.48, 0.48), I('chair', 'Dining chair', u + 0.85, v + 0.16, 0.48, 0.48));
          seats += two ? 2 : 4;
        }
      }
      o.push(I('plant', 'Planter', 0.3, P - 1.0, 0.5, 0.5));
      return o;
    },
    sales: function (L, P) {
      var o = [];
      for (var v = 1.5; v + 0.9 <= P - 2.6 + EPS; v += 2.4)
        for (var u = 1.2; u + 2.4 <= L - 1.2 + EPS; u += 3.8) o.push(I('rack', 'Display gondola', u, v, Math.min(3.6, L - 1.2 - u), 0.9));
      o.push(I('counter', 'Cash wrap', L - 3.4, P - 2.0, 2.2, 0.7));
      o.push(I('podium', 'Window display podium', 1.0, P - 1.9, 1.0, 1.0), I('podium', 'Window display podium', 2.4, P - 1.9, 1.0, 1.0));
      o.push(I('shelf', 'Wall shelving', 0.05, 1.4, 0.45, Math.max(0.5, P - 4.0)));
      return o;
    },
    waiting: function (L, P) {
      var o = [];
      for (var v = 1.6; v + 0.6 <= P - 1.6 + EPS; v += 1.8)
        for (var u = 1.0; u + 2.0 <= L - 1.0 + EPS; u += 3.0) o.push(I('bench', 'Linked seating (3)', u, v, 2.0, 0.6));
      o.push(I('plant', 'Planter', 0.3, 1.4, 0.45, 0.45), I('cabinet', 'Water point', L - 0.7, 1.4, 0.5, 0.4));
      return o;
    },
    living: function (L, P) {
      var o = [], u0 = 0.8, u1 = L - 0.8, v0 = 1.4, v1 = P - 1.4, mid = u0 + (u1 - u0) * 0.55;
      var lw = mid - u0, cx = u0 + lw / 2;
      o.push(I('tv', 'TV unit', cx - 0.9, v0, 1.8, 0.45));
      o.push(I('rug', 'Rug 2.4×1.7', cx - 1.2, v0 + 1.0, 2.4, 1.7));
      o.push(I('table', 'Coffee table', cx - 0.55, v0 + 1.5, 1.1, 0.6));
      o.push(I('sofa', '3-seat sofa', cx - 1.2, Math.min(v0 + 2.7, v1 - 0.9), 2.4, 0.9));
      o.push(I('sofa', 'Armchair', cx + 1.4, v0 + 1.4, 0.8, 0.8));
      var dw = u1 - mid, tl = Math.min(2.0, dw - 1.4), dc = mid + dw / 2, dv = v0 + 1.2;
      if (tl >= 1.2) { o.push(I('table', 'Dining table', dc - tl / 2, dv, tl, 0.9)); seatsAround(o, dc - tl / 2, dv, tl, 0.9, { top: 1, bottom: 1 }); }
      o.push(I('cabinet', 'Sideboard', dc - 0.8, 0.1, 1.6, 0.45));
      return o;
    },
    majlis: function (L, P) {
      var o = [I('sofa', 'Majlis seating', 0.4, 0.1, L - 0.8, 0.75)];
      o.push(I('sofa', 'Majlis seating', 0.1, 1.0, 0.75, Math.max(0.8, P - 2.4)));
      o.push(I('sofa', 'Majlis seating', L - 0.85, 1.0, 0.75, Math.max(0.8, P - 2.4)));
      o.push(I('rug', 'Hand-knotted rug', 1.2, 1.2, Math.max(0.8, L - 2.4), Math.max(0.8, P - 2.6)));
      o.push(I('table', 'Coffee table', L / 2 - 0.6, P / 2 - 0.5, 1.2, 0.6));
      return o;
    },
    reception: function (L, P) {
      var o = [], cl = Math.min(2.4, L - 1.8);
      o.push(I('counter', 'Reception counter', L - 0.3 - cl, 0.9, cl, 0.7));
      o.push(I('chair', 'Task chair', L - 0.3 - cl / 2 - 0.25, 0.25, 0.5, 0.5));
      for (var u = 1.4; u + 0.55 <= L - 0.3 - cl - 0.1 + EPS || u < 1.5; u += 0.65) o.push(I('chair', 'Lounge chair', u, P - 0.75, 0.55, 0.55));
      o.push(I('plant', 'Planter', L - 0.6, P - 0.6, 0.45, 0.45));
      return o;
    },
    foyer: function (L) {
      return [I('cabinet', 'Console with mirror', Math.max(0.1, L / 2 - 0.5), 0.05, 1.0, 0.35), I('cabinet', 'Shoe cabinet', Math.max(0.1, L - 1.2), 0.05, 1.0, 0.35)];
    },
    office: function (L, P) {
      var du = Math.max(0.3, (L - 0.6 - 1.6) / 2);
      var o = [I('desk', 'Executive desk 1600×800', du, 0.9, 1.6, 0.8), I('chair', 'Executive chair', du + 0.55, 0.25, 0.55, 0.55),
        I('chair', 'Guest chair', du + 0.2, 1.8, 0.5, 0.5), I('chair', 'Guest chair', du + 0.9, 1.8, 0.5, 0.5)];
      if (L - 0.5 - (du + 1.6) >= 0.1) o.push(I('cabinet', 'Filing cabinet', L - 0.5, 0.1, 0.45, 1.2));
      return o;
    },
    meeting: function (L, P) {
      var o = [], tl = Math.max(1.6, Math.min(5, L - 2.2)), td = Math.max(0.9, Math.min(1.4, P - 2.6));
      var u = (L - tl) / 2, v = Math.max(0.75, (P - td) / 2 - 0.2);
      o.push(I('screen', 'Display screen', L / 2 - 0.8, 0.02, 1.6, 0.1));
      o.push(I('table', 'Meeting table', u, v, tl, td));
      seatsAround(o, u, v, tl, td, { top: 1, bottom: 1 });
      return o;
    },
    pantry: function (L, P) {
      var o = [I('counter', 'Pantry counter + sink', 0.1, 0.05, Math.max(0.6, L - 1.0), 0.6), I('fridge', 'Fridge', L - 0.8, 0.05, 0.7, 0.7)];
      if (P >= 3.2) { o.push(I('table', 'Pantry table', L / 2 - 0.6, 1.6, 1.2, 0.8)); seatsAround(o, L / 2 - 0.6, 1.6, 1.2, 0.8, { top: 1, bottom: 1 }); }
      return o;
    },
    wc: function (L, P, c, r) {
      if (!r.multi) return [I('wc', 'WC pan', Math.max(0.05, L - 0.65), 0.05, 0.4, 0.65), I('basin', 'Basin', Math.min(0.15, L - 0.55), 0.05, 0.5, 0.4)];
      var o = [], k = Math.max(1, Math.floor((L - 0.1) / 1.0));
      for (var i = 0; i < k; i++) o.push(I('booth', 'WC cubicle', 0.05 + i * 1.0, 0.05, 0.95, 1.5));
      for (var j = 0; j < Math.min(4, Math.floor((L - 1.4) / 0.7)); j++) o.push(I('basin', 'Basin', L - 0.6 - j * 0.7, P - 0.45, 0.5, 0.4));
      return o;
    },
    bath: function (L) {
      return [I('shower', 'Shower 900×900', L - 0.95, 0.05, 0.9, 0.9), I('wc', 'WC pan', Math.max(0.05, L - 1.6), 0.05, 0.4, 0.65), I('basin', 'Vanity basin', 0.1, 0.05, 0.8, 0.5)];
    },
    laundry: function (L) {
      return [I('appliance', 'Washer', 0.1, 0.05, 0.6, 0.6), I('appliance', 'Dryer', 0.75, 0.05, 0.6, 0.6), I('basin', 'Utility sink', Math.min(L - 0.6, 1.45), 0.05, 0.5, 0.45)];
    },
    store: function (L, P) {
      var o = [I('shelf', 'Shelving', 0.1, 0.05, L - 0.2, 0.5)];
      if (L >= 2.2) o.push(I('shelf', 'Shelving', L - 0.55, 0.65, 0.5, Math.max(0.5, P - 1.9)));
      return o;
    },
    fitting: function (L, P, c, r) {
      var o = [], k = Math.min(r.count || 0, Math.floor((L - 0.2) / 1.05));
      for (var i = 0; i < k; i++) o.push(I('booth', 'Fitting cubicle', 0.1 + i * 1.05, 0.05, 1.0, 1.3));
      o.push(I('bench', 'Bench', L - 1.4, P - 1.3, 1.2, 0.4));
      return o;
    },
    staff: function (L, P) {
      var o = [I('locker', 'Lockers', 0.1, 0.05, Math.min(2.4, L - 0.2), 0.45)];
      if (P >= 2.8) { o.push(I('table', 'Staff table', L / 2 - 0.5, 1.2, 1.0, 0.7)); seatsAround(o, L / 2 - 0.5, 1.2, 1.0, 0.7, { top: 0, bottom: 1 }); }
      return o;
    },
    counter: function (L, P) {
      return [I('counter', 'Back counter + coffee machine', 0.2, 0.05, L - 0.4, 0.6), I('fridge', 'Display chiller', 0.2, P - 0.9, 1.0, 0.7),
        I('counter', 'Service counter', 1.3, P - 0.9, Math.max(0.6, L - 1.5), 0.7)];
    },
    kitchen: function (L, P) {
      var o = [I('counter', 'Cooking line under hood', 0.1, 0.05, L - 0.2, 0.8)];
      if (P >= 3.4) o.push(I('island', 'Prep table', L / 2 - 0.9, 1.6, 1.8, 0.8));
      o.push(I('fridge', 'Reach-in fridge', 0.1, 1.4, 0.8, 0.8), I('counter', 'Dishwash station', L - 0.8, 1.4, 0.7, Math.max(0.6, Math.min(1.8, P - 2.4))));
      return o;
    },
    kitchen_res: function (L, P, c, r) {
      var o = [I('counter', 'Kitchen run + sink + hob', 0.1, 0.05, Math.max(0.6, L - 1.0), 0.6), I('fridge', 'Fridge-freezer', L - 0.8, 0.05, 0.7, 0.7)];
      if (r.washer) o.push(I('appliance', 'Washer-dryer', L - 0.75, 0.8, 0.6, 0.6));
      if (P >= 3.2) o.push(I('island', 'Island', L / 2 - 0.8, 1.6, 1.6, 0.8));
      return o;
    },
    steril: function (L) {
      return [I('counter', 'Dirty-to-clean worktop', 0.1, 0.05, L - 0.2, 0.6), I('appliance', 'Autoclave', 0.2, 0.7, 0.6, 0.5)];
    },
    consult: function (L, P) {
      return [I('desk', 'Consult desk', 0.3, 0.8, 1.2, 0.6), I('chair', 'Doctor chair', 0.65, 0.2, 0.5, 0.5),
        I('chair', 'Patient chair', 0.4, 1.5, 0.5, 0.5), I('chair', 'Patient chair', 1.0, 1.5, 0.5, 0.5),
        I('couch', 'Examination couch', L - 0.8, 0.2, 0.7, 1.9), I('basin', 'Clinical hand-wash basin', Math.max(1.6, L - 1.5), 0.05, 0.5, 0.4)];
    },
    procedure: function (L, P) {
      return [I('couch', 'Procedure bed', L / 2 - 0.45, Math.max(0.6, P / 2 - 1.2), 0.9, 2.0), I('cabinet', 'Medical cabinets', 0.1, 0.05, Math.min(2.4, L - 0.2), 0.5),
        I('appliance', 'Instrument trolley', L / 2 + 0.7, Math.max(0.6, P / 2 - 0.6), 0.6, 0.4)];
    },
    bed_master: function (L, P) {
      var o = [], kb = L >= 4.2 ? 1.8 : 1.6, cu = (L - 0.7) / 2 - kb / 2;
      o.push(I('bed', kb === 1.8 ? 'King bed 1800×2000' : 'Queen bed 1600×2000', cu, 0.05, kb, 2.05));
      o.push(I('nightstand', 'Nightstand', cu - 0.5, 0.05, 0.45, 0.4), I('nightstand', 'Nightstand', cu + kb + 0.05, 0.05, 0.45, 0.4));
      o.push(I('wardrobe', 'Wardrobe', L - 0.62, 0.1, 0.6, Math.max(0.6, Math.min(2.4, P - 1.4))));
      return o;
    },
    bed: function (L, P) {
      var b = L >= 3.4 ? 1.4 : 1.0, cu = (L - 0.7) / 2 - b / 2;
      return [I('bed', b > 1 ? 'Double bed 1400×2000' : 'Single bed 1000×2000', cu, 0.05, b, 2.05),
        I('nightstand', 'Nightstand', cu - 0.5, 0.05, 0.45, 0.4),
        I('wardrobe', 'Wardrobe', L - 0.62, 0.1, 0.6, Math.max(0.6, Math.min(1.8, P - 1.6))),
        I('desk', 'Study desk', 0.1, Math.max(2.4, P - 1.6), 1.0, 0.5)];
    },
    maid: function (L, P) {
      return [I('bed', 'Single bed 900×1900', 0.1, 0.05, 0.9, 1.95), I('wardrobe', 'Wardrobe', L - 0.62, 0.1, 0.6, Math.min(1.2, P - 1.4))];
    },
    // ---- commercial: salon, gym, pharmacy
    salon: function (L, P, c) {
      // Mirror stations on the left wall, then back-to-back island rows; 1.5 m kept free by the entrance.
      var o = [], placed = 0, v1 = P - 1.6;
      for (var v = 1.2; v + 0.9 <= v1 + EPS && placed < c.n; v += 1.2, placed++)
        o.push(I('station', 'Styling station + mirror', 0.05, v, 0.45, 0.9), I('chair', 'Styling chair', 0.6, v + 0.15, 0.6, 0.6));
      for (var rv = 1.4; rv + 2.2 <= v1 + EPS && placed < c.n; rv += 3.4)
        for (var u = 2.4; u + 0.9 <= L - 0.6 + EPS && placed < c.n; u += 1.1) {
          o.push(I('station', 'Styling station + mirror', u, rv + 0.65, 0.9, 0.45), I('chair', 'Styling chair', u + 0.15, rv, 0.6, 0.6)); placed++;
          if (placed < c.n) { o.push(I('station', 'Styling station + mirror', u, rv + 1.1, 0.9, 0.45), I('chair', 'Styling chair', u + 0.15, rv + 1.6, 0.6, 0.6)); placed++; }
        }
      o.push(I('bench', 'Waiting bench', 0.4, P - 0.85, 1.8, 0.55), I('plant', 'Planter', 2.4, P - 0.75, 0.45, 0.45));
      return o;
    },
    wash: function (L, P, c, r) {
      var o = [], k = Math.min(r.count || 1, Math.floor((L - 0.4) / 0.8));
      for (var i = 0; i < k; i++) o.push(I('washunit', 'Backwash basin + chair', 0.3 + i * 0.8, 0.05, 0.7, 1.3));
      if (P >= 2.6) o.push(I('cabinet', 'Towel & product trolley', L - 0.6, P - 0.6, 0.5, 0.45));
      return o;
    },
    treat: function (L, P) {
      return [I('couch', 'Treatment bed', Math.max(0.3, L / 2 - 0.35), 0.3, 0.7, 1.9), I('cabinet', 'Product cabinet', 0.1, 0.05, Math.min(1.0, L / 2 - 0.5), 0.45),
        I('basin', 'Hand-wash basin', L - 0.6, 0.05, 0.5, 0.4), I('chair', 'Therapist stool', L - 0.85, 1.2, 0.45, 0.45)];
    },
    gymfloor: function (L, P) {
      // Cardio rows on the left part of the floor, strength stations on the right.
      var o = [], split = Math.max(3, L * 0.5), v1 = P - 1.5;
      for (var v = 1.3; v + 2.1 <= v1 + EPS; v += 3.1)
        for (var u = 0.9; u + 0.9 <= split + EPS; u += 1.4) o.push(I('cardio', 'Treadmill / cardio unit', u, v, 0.9, 2.1));
      for (var sv = 1.3; sv + 1.6 <= v1 + EPS; sv += 2.6)
        for (var su = split + 1.0; su + 2.6 <= L - 0.6 + EPS; su += 3.4) {
          o.push(I('weights', 'Power rack', su, sv, 1.4, 1.4), I('bench', 'Weight bench', su + 1.9, sv - 0.05, 0.6, 1.5));
        }
      if (L - split > 3.4) o.push(I('weights', 'Dumbbell rack', split + 1.0, Math.max(1.3, v1 - 0.6), Math.min(2.6, L - split - 1.6), 0.6));
      o.push(I('cabinet', 'Water station', 0.15, P - 1.1, 0.5, 0.45));
      return o;
    },
    studio: function (L, P) {
      var o = [I('screen', 'Mirror wall', 0.3, 0.02, L - 0.6, 0.08), I('cabinet', 'Sound & mat storage', L - 1.4, P - 0.6, 1.2, 0.5)];
      for (var v = 0.9; v + 0.6 <= P - 1.4 + EPS; v += 1.2)
        for (var u = 0.6; u + 1.8 <= L - 0.5 + EPS; u += 2.3) o.push(I('mat', 'Exercise mat', u, v, 1.8, 0.6));
      return o;
    },
    changing: function (L, P) {
      var o = [I('locker', 'Lockers', 0.1, 0.05, Math.max(0.6, L - 1.15), 0.45), I('shower', 'Shower 900×900', L - 0.95, 0.05, 0.9, 0.9),
        I('shower', 'Shower 900×900', L - 0.95, 1.05, 0.9, 0.9), I('bench', 'Changing bench', 0.3, 1.25, Math.min(1.8, Math.max(0.6, L - 1.7)), 0.4)];
      if (P >= 3.75) o.push(I('booth', 'WC cubicle', L - 1.0, 2.05, 0.95, 1.5));
      o.push(I('basin', 'Basin', L - 0.6, P - 0.45, 0.5, 0.4));
      return o;
    },
    pharmfloor: function (L, P) {
      var o = [I('shelf', 'Wall shelving', 0.05, 1.2, 0.45, Math.max(0.5, P - 3.0))];
      for (var v = 1.6; v + 0.9 <= P - 2.0 + EPS; v += 2.3)
        for (var u = 1.6; u + 1.8 <= L - 1.0 + EPS; u += 3.2) o.push(I('rack', 'Shelf gondola', u, v, Math.min(2.0, L - 1.0 - u), 0.9));
      o.push(I('bench', 'Waiting seat', L - 2.2, 1.0, 1.4, 0.5));
      return o;
    },
    dispense: function (L, P, c, r) {
      var o = [I('shelf', 'Dispensing shelves', 0.1, 0.05, L - 0.2, 0.5)];
      if (P >= 2.8) o.push(I('fridge', 'Medicine fridge', L - 0.8, 0.65, 0.7, 0.7));
      for (var i = 0; i < (r.count || 1); i++) o.push(I('station', 'Dispensing station', 0.3 + i * 1.2, P - 0.75, 1.1, 0.65));
      return o;
    },
    counsel: function (L, P) {
      return [I('desk', 'Counselling desk', 0.2, 0.65, 1.0, 0.6), I('chair', 'Pharmacist chair', 0.45, 0.1, 0.5, 0.5),
        I('chair', 'Patient chair', 0.45, 1.35, 0.5, 0.5), I('cabinet', 'Screening cabinet', L - 0.55, 0.05, 0.45, 0.6)];
    }
  };
  GEN.ensuite = GEN.bath;

  function toWorld(r, it) {
    if (r.side === 'W') return { x: r.x + r.w - it.v - it.dl, y: r.y + r.h - it.u - it.wl, w: it.dl, h: it.wl };
    return { x: r.x + it.u, y: r.y + it.v, w: it.wl, h: it.dl };
  }
  function hit(a, b) { return a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS; }

  g.SPACE_FURNISH = function (rooms, doors, ctx) {
    var keep = doors.map(function (d) {
      var xs = [d.hx, d.hx + d.ux * d.w + d.nx * d.w], ys = [d.hy, d.hy + d.uy * d.w + d.ny * d.w];
      var x = Math.min.apply(0, xs), y = Math.min.apply(0, ys);
      return { x: x, y: y, w: Math.max.apply(0, xs) - x || 0.05, h: Math.max.apply(0, ys) - y || 0.05 };
    });
    (ctx.clear || []).forEach(function (k) { keep.push(k); }); // exit door approach zones
    if (ctx.two) keep.push({ x: 0, y: ctx.dB, w: ctx.corr + 0.3, h: 1.2 }); // corridor passage landing
    var all = [];
    rooms.forEach(function (r) {
      var gen = GEN[r.kind]; if (!gen) return;
      var L = r.side === 'W' ? r.h : r.w, P = r.side === 'W' ? r.w : r.h, ok = [];
      gen(L, P, ctx, r).forEach(function (it) {
        if (!(it.wl > 0.05 && it.dl > 0.01)) return;
        var b = toWorld(r, it);
        if (b.x < r.x - EPS || b.y < r.y - EPS || b.x + b.w > r.x + r.w + EPS || b.y + b.h > r.y + r.h + EPS) return;
        if (keep.some(function (k) { return hit(k, b); })) return;
        if (it.kind !== 'rug' && ok.some(function (o) { return o.kind !== 'rug' && hit(o, b); })) return;
        b.kind = it.kind; b.label = it.label; b.room = r.id; b.back = r.side === 'W' ? 'E' : 'N'; ok.push(b);
      });
      all = all.concat(ok);
    });
    return all;
  };
})(window);
