// The arm of a character (character-3d.js) that holds something the game moves: a racket. The hand is where the
// racket is; what is left to choose is where the elbow goes and how the fist lies round the handle. Both are
// remembered from frame to frame here, so that no joint snaps to another place, and the elbow goes round the body.
//
//   const arm = SH.characterArm(THREE, c)
//   arm.hold(dt, 'armR', point, turn, { want, stretch, shoulder })   as c.hold, point and turn in the figure's own space.
//        want: which way the elbow would like to be (Vector3, figure space). Answers how far the hand is still away.
//        After it: arm.far, how far the hand is out: 1 is a straight arm of its own length; arm.sunk, how deep the forearm still is in the body
//   arm.depth(point)      metres inside trunk or head, 0: outside. In the pose of the last arm.look()
//   arm.before(point)     metres the body has to go back until the point is in front of it; negative: it is; -9: beside or behind it
//   arm.cramped(limb, point)  the same for a hand: metres back until it is not at its own shoulder, where an elbow has no place
//   arm.look()            takes the pose of trunk and head for depth; hold does it too
//   arm.cut()             the game has put it somewhere else: nothing to remember
(function () {
  'use strict';

  var CELL = 0.05, NX = 30, NY = 48, X0 = -NX * CELL / 2, Y0 = -0.1;
  var TURN = 11, SPEED = 2.6, SLIP = 14;                     // the elbow goes round the arm: radians and metres a second; the fist round the handle
  var NEAR = 0.55;                                           // of an arm's length: closer than this no hand comes to its shoulder
  var TRIES = [0, 0.4, -0.4, 0.9, -0.9, 1.5, -1.5, 2.2, -2.2];
  var LIMB = /^(shoulder|arm|elbow|hand|fingers|side|leg|knee|foot|ear|ant|feeler|tail|wing|fin|cape|plume|crest|flame|hair|mane|tuft)/, TRUNK = /^(hips|spine|chest|belly)/;
  var solids = {};                                           // id -> what is front and back of the body, seen from before
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /** Trunk and head as sculpted: for every place seen from the front, where the body begins and ends. */
  function solidOf(c) {
    if (solids[c.id]) return solids[c.id];
    var g = c.mesh.geometry, p = g.attributes.position.array, s = g.attributes.skin.array, ix = g.index.array, names = Object.keys(c.bones);
    var maps = [0, 1].map(function () { return { front: new Float32Array(NX * NY).fill(-9), back: new Float32Array(NX * NY).fill(9) }; });
    var part = names.map(function (n) { return LIMB.test(n) ? -1 : TRUNK.test(n) ? 0 : 1; });
    var of = function (i) { var b = s[i * 4 + 2] >= 128 ? s[i * 4] : s[i * 4 + 1]; return b < part.length ? part[b] : -1; };
    var put = function (m, x, y, z) {
      var i = Math.floor((x - X0) / CELL), j = Math.floor((y - Y0) / CELL);
      if (i < 0 || j < 0 || i >= NX || j >= NY) return;
      i += j * NX;
      if (z > m.front[i]) m.front[i] = z;
      if (z < m.back[i]) m.back[i] = z;
    };
    for (var t = 0; t < ix.length; t += 3) {
      var a = ix[t], b = ix[t + 1], d = ix[t + 2], k = of(a);
      if (k < 0 || of(b) < 0 || of(d) < 0) continue;
      for (var u = 0; u <= 3; u++) for (var v = 0; v <= 3 - u; v++) {
        var ka = u / 3, kb = v / 3, kd = 1 - ka - kb;
        put(maps[k], p[a * 3] * ka + p[b * 3] * kb + p[d * 3] * kd, p[a * 3 + 1] * ka + p[b * 3 + 1] * kb + p[d * 3 + 1] * kd, p[a * 3 + 2] * ka + p[b * 3 + 2] * kb + p[d * 3 + 2] * kd);
      }
    }
    return solids[c.id] = maps;
  }

  function characterArm(THREE, c) {
    var V = function () { return new THREE.Vector3(); }, Q = function () { return new THREE.Quaternion(); }, M = function () { return new THREE.Matrix4(); };
    var maps = solidOf(c), grip = c.grip, trunk = M(), head = M(), restT = c.rest.chest, restH = c.rest.head;
    var m = M(), p = V(), S = V(), W = V(), T = V(), was = V(), E = V(), side = V(), want = V(), other = V(), q1 = Q(), q2 = Q(), turnQ = Q(), h = V(), by = V(), bz = V(), bx = V(), elbow = V(), wrist = V(), inv = Q(), u = V();
    var opts = { pole: E, turn: turnQ, stretch: 1, shoulder: 0 }, limb = '', lie = 0;

    function look() { c.where('chest', trunk).invert(); c.where('head', head).invert(); }
    function inside(map, local, rest) {
      var x = Math.floor((local.x + rest.x - X0) / CELL), y = Math.floor((local.y + rest.y - Y0) / CELL), z = local.z + rest.z;
      if (x < 0 || y < 0 || x >= NX || y >= NY) return 0;
      x += y * NX;
      return map.front[x] < -8 ? 0 : Math.max(0, Math.min(map.front[x] - z, z - map.back[x]));
    }
    function depth(point) {
      return Math.max(inside(maps[0], p.copy(point).applyMatrix4(trunk), restT), inside(maps[1], p.copy(point).applyMatrix4(head), restH));
    }
    function ahead(map, local, rest) {
      var x = Math.floor((local.x + rest.x - X0) / CELL), y = Math.floor((local.y + rest.y - Y0) / CELL), z = local.z + rest.z;
      if (x < 0 || y < 0 || x >= NX || y >= NY) return -9;
      x += y * NX;
      return map.front[x] < -8 || z < map.back[x] ? -9 : map.front[x] - z;
    }
    function before(point) {
      return Math.max(ahead(maps[0], p.copy(point).applyMatrix4(trunk), restT), ahead(maps[1], p.copy(point).applyMatrix4(head), restH));
    }
    function cramped(name, point) {
      var e = c.where(name, m).elements, least = (c.length[name] + c.length['elbow' + name.slice(-1)]) * NEAR, near;
      p.copy(point).add(wrist);                              // the wrist, not the handle
      near = Math.hypot(p.x - e[12], p.y - e[13]);
      return near < least ? Math.sqrt(least * least - near * near) - p.z + e[14] : -9;
    }
    /** A turn with y along a and z as near f as it can be. */
    function frame(out, a, f) {
      by.copy(a).normalize(); bz.copy(f).addScaledVector(by, -f.dot(by)).normalize(); bx.crossVectors(by, bz);
      return out.setFromRotationMatrix(m.makeBasis(bx, by, bz));
    }

    function hold(dt, name, point, turn, o) {
      if (!grip) return c.hold(name, point, turn, o);
      var fresh = name !== limb, k = name === 'armR' ? 1 : -1, S1 = k > 0 ? 'R' : 'L', from = c.from[name];
      limb = name;
      look();
      c.where(from, m);
      S.copy(c.rest[name]).sub(c.rest[from]).applyMatrix4(m);

      // --- The fist: the fingers go on the way the arm comes, but do not slip round the handle in one frame
      inv.copy(turn).invert();
      u.copy(point).sub(S).normalize().applyQuaternion(inv);
      var flat = Math.hypot(u.x, u.z), angle = Math.atan2(u.x, u.z), d;
      if (fresh) lie = angle;
      else { d = angle - lie; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; lie += clamp(d, -dt * SLIP, dt * SLIP) * clamp(flat * 3, 0, 1); }
      frame(q1, h.set(grip.thumb[0] * k, grip.thumb[1], grip.thumb[2]), W.set(grip.fingers[0] * k, grip.fingers[1], grip.fingers[2])).invert();
      h.set(0, 1, 0); W.set(Math.sin(lie), 0, Math.cos(lie));
      frame(q2, h, W);
      turnQ.copy(turn).multiply(q2).multiply(q1);
      W.copy(point).sub(h.set(grip.at[0] * k, grip.at[1], grip.at[2]).applyQuaternion(turnQ));
      wrist.copy(W).sub(point);

      // --- The elbow lies on a circle round the line from shoulder to hand: E says where on it
      T.copy(W).sub(S);
      var l1 = c.length[name], l2 = c.length['elbow' + S1], most = l1 + l2, far = T.length() || 1e-4, give = Math.min(o.shoulder === undefined ? 0.09 : o.shoulder, Math.max(0, far - most * 0.97));
      arm.far = far / most;
      T.divideScalar(far);
      S.addScaledVector(T, give); far -= give;
      var grow = clamp(far / (most * 0.999), 1, o.stretch || 2.5);
      l1 *= grow; l2 *= grow;
      far = clamp(far, Math.abs(l1 - l2) + 0.001, (l1 + l2) * 0.9995);
      var cos = clamp((l1 * l1 + far * far - l2 * l2) / (2 * l1 * far), -1, 1), sin = Math.sqrt(1 - cos * cos);
      want.copy(o.want).normalize(); want.addScaledVector(T, -want.dot(T));
      var clear = want.length();                             // small: the hand is where the elbow wants to be, and any side will do
      if (clear > 1e-4) want.divideScalar(clear);
      if (fresh || !E.lengthSq()) E.copy(want);
      else {                                                 // goes along with the arm; folded up it stays where it points
        side.copy(E).addScaledVector(T, -E.dot(T));
        E.applyQuaternion(q1.setFromUnitVectors(was, T)).lerp(side, clamp(2 - arm.far * 3.3, 0, 1) * side.length());
      }
      was.copy(T);
      E.addScaledVector(T, -E.dot(T));
      if (E.lengthSq() < 1e-6) E.set(T.y, -T.x, 0.01).addScaledVector(T, -0.01 * T.z);
      E.normalize();
      other.crossVectors(T, E);
      var goal = Math.atan2(want.dot(other), want.dot(E)), best = 0, least = 1e9, n = TRIES.length + 1;
      for (var i = 0; i < n; i++) {
        var a = i ? TRIES[i - 1] : goal;
        side.copy(E).multiplyScalar(Math.cos(a)).addScaledVector(other, Math.sin(a));
        elbow.copy(S).addScaledVector(T, l1 * cos).addScaledVector(side, l1 * sin);
        var cost = depth(elbow) + depth(u.copy(elbow).lerp(W, 0.35)) * 1.2 + depth(u.copy(elbow).lerp(W, 0.7));
        cost = Math.max(0, cost - 0.03) * 8 + (1 - side.dot(want)) * 0.5 * clear + Math.abs(a) * 0.07 + (i ? 0.05 : 0);
        if (cost < least) { least = cost; best = a; }
      }
      if (!fresh) { d = dt * Math.min(TURN, SPEED / (l1 * sin + 0.01)); best = clamp(best, -d, d); }
      E.multiplyScalar(Math.cos(best)).addScaledVector(other, Math.sin(best));
      elbow.copy(S).addScaledVector(T, l1 * cos).addScaledVector(E, l1 * sin);
      arm.sunk = Math.max(depth(u.copy(elbow).lerp(W, 0.4)), depth(u.copy(elbow).lerp(W, 0.7)), depth(W));
      opts.stretch = o.stretch || 2.5; opts.shoulder = o.shoulder === undefined ? 0.09 : o.shoulder;
      return c.reach(name, W, opts);
    }

    var arm = { hold: hold, depth: depth, before: before, cramped: cramped, look: look, far: 0, sunk: 0, cut: function () { limb = ''; } };
    return arm;
  }

  if (typeof SH !== 'undefined') SH.characterArm = characterArm;
})();
