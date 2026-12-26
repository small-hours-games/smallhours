// The characters of the TV games: sculpted bodies with skeletons, from public/characters/<id>.bin
// (made by scripts/characters). One draw call each, one shader for all (character-skin.js).
//
//   const kind = await SH.character.load(THREE, '🦊')     an avatar, a robot's name ('Nova-7') or an id ('fox')
//   const c = kind.create({ rim: '#38bdf8', far: false })  far: the light mesh, for figures that stay small
//   scene.add(c.group)                                     stands on y = 0, looks along +z, about 1.75 high
//   c.animate({ dt, side, ahead, mood, ... })              every frame: character-moves.js; ends with c.update()
//
// To move it yourself: turn c.bones.<name> (rest: no rotation; L is at -x, R at +x, as in avatarRig), then c.update().
//   c.reach('armR', point, { pole, turn, stretch })        hand or foot to a point in the figure's own space
//   c.hold('armR', point, turn)                            the fist round a handle: racket and hand agree
//   c.place('head', matrix)  c.place('head', null)         a bone exactly there (figure space), children follow; until taken back
//   c.attach('handR', object)                              a racket, a hat: the object's own place counts from the bone
//   c.where('handR', matrix)                               where the bone is now, in the figure's space
//   c.rest.<name>, c.length.<name>, c.size                 joints at rest, length to the next joint, { height, wide, deep }
//   c.fist('R', 0..1)                                      the fingers: 0 as sculpted, 1 shut, -0.7 spread (not every hand has them)
//   c.cut()                                                the game has put it somewhere else: that was not a step
//   c.look(x, y, cross)  c.lids(upper, lower, slant)  c.flash(0..1)  c.dispose()
//
// load never fails: without the file (or an old browser) kind.fallback is true, and create gives today's
// avatarRig with group, animate, bones, attach, flash and dispose; reach, hold and place answer false.
(function () {
  'use strict';

  var PATH = '/characters/', WAIT_MS = 6000;
  var waiting = {};                                          // id -> Promise of the file's contents

  // The lobby's robot avatars are the AI cast
  var CAST = { 'bot-nova': 'nova-7', 'bot-glitch': 'glitch', 'bot-brain': 'prof-byte', 'bot-rocket': 'turbo', 'bot-sat': 'echo' };

  function idOf(who) {
    var meta = SH.avatarMeta ? SH.avatarMeta(who) : null;
    if (meta && meta.id !== 'guest') return CAST[meta.id] || meta.id;
    var id = String(who || 'guest').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return CAST[id] || id;
  }

  // --- The file (written by pack() in scripts/characters/mesh.mjs)
  var CRC = null;
  function crc32(bytes, from) {
    if (!CRC) { CRC = new Int32Array(256); for (var n = 0; n < 256; n++) { var v = n; for (var k = 0; k < 8; k++) v = v & 1 ? v >>> 1 ^ 0xEDB88320 : v >>> 1; CRC[n] = v; } }
    var c = -1;
    for (var i = from; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ c >>> 8;
    return ~c >>> 0;
  }
  async function unpack(buffer) {
    var bytes = new Uint8Array(buffer);
    if (bytes.length < 12 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'SHC2') throw new Error('not a character');
    // Deflate has no checksum: a damaged file would unpack into torn triangles all over the screen
    if (new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true) !== crc32(bytes, 8)) throw new Error('damaged character');
    var stream = new Blob([bytes.subarray(8)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    var d = new Uint8Array(await new Response(stream).arrayBuffer());
    var len = new DataView(d.buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(d.subarray(4, 4 + len))), at = 4 + len;
    function plane(n, out, step, offset) { var v = 0; for (var i = 0; i < n; i++) { v = (v + d[at++]) & 255; out[i * step + offset] = v; } }
    head.meshes.forEach(function (m) {
      var n = m.corners, k, i, position = new Int16Array(n * 4), normal = new Int8Array(n * 4), tint = new Uint8Array(n * 4), skin = new Uint8Array(n * 4), kind = new Uint8Array(n);
      for (k = 0; k < 3; k++) {
        var v = 0;
        for (i = 0; i < n; i++) { var z = d[at + i] | d[at + n + i] << 8; v += z & 1 ? -(z + 1) / 2 : z / 2; position[i * 4 + k] = v; }
        at += n * 2;
      }
      for (k = 0; k < 3; k++) plane(n, normal, 4, k);
      plane(n, tint, 4, 3);
      for (k = 0; k < 3; k++) plane(n, tint, 4, k);
      plane(n, kind, 1, 0);
      for (k = 0; k < 3; k++) plane(n, skin, 4, k);
      var index = new Uint16Array(m.tris * 3), newest = 0;
      for (i = 0; i < index.length; i++) { index[i] = newest - (d[at + i] | d[at + index.length + i] << 8); if (index[i] === newest) newest++; }
      if (newest !== n) throw new Error('damaged character');
      at += index.length * 2;
      m.data = { position: position, normal: normal, tint: tint, skin: skin, kind: kind, index: index };
    });
    return head;
  }

  function fetchKind(id) {
    if (!waiting[id]) {
      waiting[id] = fetch(PATH + id + '.bin', { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('no character ' + id);
        return r.arrayBuffer();
      }).then(unpack);
      waiting[id].catch(function () { delete waiting[id]; });         // a hiccup now must not last all evening
    }
    return waiting[id];
  }

  function geometry(THREE, m) {
    if (m.geometry) return m.geometry;
    var g = m.geometry = new THREE.BufferGeometry(), d = m.data, look = SH.characterSkin.kinds(d.kind);
    // Metres, not the file's steps: floats, so that nothing that reads the mesh (raycasts, bounds) is surprised.
    var pos = new Float32Array(m.corners * 3);
    for (var i = 0; i < m.corners; i++) for (var k = 0; k < 3; k++) pos[i * 3 + k] = d.position[i * 4 + k] / 2048;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(d.normal, 4, true));
    g.setAttribute('tint', new THREE.BufferAttribute(d.tint, 4, true));
    g.setAttribute('skin', new THREE.BufferAttribute(d.skin, 4));
    g.setAttribute('matA', new THREE.BufferAttribute(look.matA, 4, true));
    g.setAttribute('matB', new THREE.BufferAttribute(look.matB, 4, true));
    g.setIndex(new THREE.BufferAttribute(d.index, 1));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1.3, -0.4, -1.3), new THREE.Vector3(1.3, 2.7, 1.3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.7);          // it moves: room for every pose
    m.data = { index: d.index };
    return g;
  }

  // --- One figure
  function create(THREE, head, o) {
    o = o || {};
    var mesh = head.meshes[o.far ? 1 : 0], N = head.bones.length, rows = new Float32Array(SH.characterSkin.MAX_BONES * 12);
    for (var r = 0; r < SH.characterSkin.MAX_BONES; r++) rows[r * 12] = rows[r * 12 + 5] = rows[r * 12 + 10] = 1;
    var material = SH.characterSkin.material(THREE, { rim: o.rim, iris: head.iris, lid: head.lid, bones: rows, more: o.more }), U = material.uniforms;
    var eye = head.eyes[0];
    U.uEye.value.set(head.irisSize, head.pupil, head.slit, eye ? eye.size[0] / eye.size[1] : 1);
    var grip = head.grip, knuckle = grip && new THREE.Vector3().fromArray(grip.thumb).normalize(), knuckleL = grip && new THREE.Vector3(-knuckle.x, knuckle.y, knuckle.z);

    var group = new THREE.Group(), body = new THREE.Mesh(geometry(THREE, mesh), material);
    group.add(body);
    var bones = {}, list = [], rest = {}, length = {}, index = {}, from = {};
    var M = [], Q = [], offset = [], parent = [], stretch = new Float32Array(N).fill(1), along = [], fixed = [], held = [], restAt = [];
    head.bones.forEach(function (b, i) {
      var bone = new THREE.Object3D(), p = b[1] < 0 ? null : rest[head.bones[b[1]][0]], at = new THREE.Vector3(b[2], b[3], b[4]);
      bone.name = b[0]; bone.rotation.order = 'YXZ';
      bones[b[0]] = bone; list.push(bone); restAt.push(at); rest[b[0]] = at; index[b[0]] = i; parent.push(b[1]); from[b[0]] = b[1] < 0 ? '' : head.bones[b[1]][0];
      offset.push(p ? at.clone().sub(p) : at.clone());
      bone.position.copy(offset[i]);
      M.push(new THREE.Matrix4()); Q.push(new THREE.Quaternion()); fixed.push(null); along.push(null);
      if (b[1] >= 0 && !along[b[1]]) { along[b[1]] = offset[i].clone().normalize(); length[head.bones[b[1]][0]] = offset[i].length(); }
    });
    var box = mesh.box, size = { height: box[1][1], wide: box[1][0] - box[0][0], deep: box[1][2] - box[0][2] };
    var S = new THREE.Matrix4(), V = function () { return new THREE.Vector3(); }, inv = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
    var to = V(), pole = V(), u1 = V(), u2 = V(), side = V(), bx = V(), by = V(), bz = V(), basis = new THREE.Matrix4(), flat = new THREE.Vector3();

    /** What reach needs of a limb, looked up once. */
    var LIMB = {};
    ['armL', 'armR', 'legL', 'legR'].forEach(function (limb) {
      var arm = limb[0] === 'a', s = limb.slice(-1), a = index[limb], b = index[(arm ? 'elbow' : 'knee') + s], h = index[(arm ? 'hand' : 'foot') + s];
      if (a !== undefined && b !== undefined && h !== undefined) LIMB[limb] = { arm: arm, k: s === 'R' ? 1 : -1, a: a, b: b, h: h, l1: offset[b].length(), l2: offset[h].length() };
    });

    /** The bone's matrix in the figure's space, from its parent's; turns: also as a quaternion, which reach needs. */
    function one(i, turns) {
      var out = M[i], o = out.elements, b = list[i], p = parent[i];
      if (fixed[i]) { out.copy(fixed[i]); if (turns) Q[i].setFromRotationMatrix(out); return; }
      var q = b.quaternion, at = b.position, sc = b.scale, x = q.x, y = q.y, z = q.z, w = q.w;
      var x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
      var a0 = (1 - yy - zz) * sc.x, a1 = (xy + wz) * sc.x, a2 = (xz - wy) * sc.x, b0 = (xy - wz) * sc.y, b1 = (1 - xx - zz) * sc.y, b2 = (yz + wx) * sc.y, c0 = (xz + wy) * sc.z, c1 = (yz - wx) * sc.z, c2 = (1 - xx - yy) * sc.z;
      if (p < 0) {
        o[0] = a0; o[1] = a1; o[2] = a2; o[4] = b0; o[5] = b1; o[6] = b2; o[8] = c0; o[9] = c1; o[10] = c2; o[12] = at.x; o[13] = at.y; o[14] = at.z;
      } else {
        var m = M[p].elements;
        for (var r = 0; r < 3; r++) {
          var m0 = m[r], m1 = m[4 + r], m2 = m[8 + r];
          o[r] = m0 * a0 + m1 * a1 + m2 * a2; o[4 + r] = m0 * b0 + m1 * b1 + m2 * b2; o[8 + r] = m0 * c0 + m1 * c1 + m2 * c2; o[12 + r] = m0 * at.x + m1 * at.y + m2 * at.z + m[12 + r];
        }
      }
      if (turns) { if (p < 0) Q[i].copy(q); else Q[i].multiplyQuaternions(Q[p], q); }
    }
    function chain(i) { if (i < 0) return; if (!fixed[i]) chain(parent[i]); one(i, true); }

    /** The turn that brings a rest direction d (its bend towards p) to the direction u (its bend towards w). */
    function swing(out, d, p, u, w) {
      by.copy(d).normalize(); bz.copy(p).addScaledVector(by, -p.dot(by)).normalize(); bx.crossVectors(by, bz);
      q0.setFromRotationMatrix(basis.makeBasis(bx, by, bz)).invert();
      by.copy(u); bz.copy(w).addScaledVector(by, -w.dot(by));
      if (bz.lengthSq() < 1e-8) bz.set(by.y, -by.x, 0.01); 
      bz.normalize(); bx.crossVectors(by, bz);
      return out.setFromRotationMatrix(basis.makeBasis(bx, by, bz)).multiply(q0);
    }

    var hy = V(), hf = V(), h1 = V(), h2 = V(), q3 = new THREE.Quaternion(), q4 = new THREE.Quaternion(), q5 = new THREE.Quaternion(), hold0 = new THREE.Matrix4(), held1 = {};
    /** A frame with y along a, and z as near f as it can be. */
    function basis2(out, a, f) {
      by.copy(a).normalize(); bz.copy(f).addScaledVector(by, -f.dot(by));
      if (bz.lengthSq() < 1e-8) bz.set(0.01, 0, 1).addScaledVector(by, -by.z);
      bz.normalize(); bx.crossVectors(by, bz);
      return out.makeBasis(bx, by, bz);
    }

    var c = {
      group: group, mesh: body, material: material, bones: bones, rest: rest, length: length, size: size, meta: o.meta, moves: head.moves || {}, id: head.id, name: head.name, fallback: false, grip: grip, eyes: head.eyes, from: from,
      triangles: mesh.tris,

      /** After the bones have been turned: the picture follows. Call once per frame, last. */
      update: function () {
        for (var i = 0; i < N; i++) {
          one(i, false);
          var m = M[i], R = restAt[i];
          if (stretch[i] !== 1) {                              // longer along itself, not thicker
            var d = along[i], k = stretch[i] - 1;
            S.set(1 + k * d.x * d.x, k * d.x * d.y, k * d.x * d.z, 0, k * d.x * d.y, 1 + k * d.y * d.y, k * d.y * d.z, 0, k * d.x * d.z, k * d.y * d.z, 1 + k * d.z * d.z, 0, 0, 0, 0, 1);
            m = S.premultiply(m);
          }
          var e = m.elements, o12 = i * 12;
          for (var y = 0; y < 3; y++) {
            var a = e[y], b = e[4 + y], g = e[8 + y];
            rows[o12 + y * 4] = a; rows[o12 + y * 4 + 1] = b; rows[o12 + y * 4 + 2] = g; rows[o12 + y * 4 + 3] = e[12 + y] - a * R.x - b * R.y - g * R.z;
          }
        }
        for (var h = 0; h < held.length; h++) { held[h].holder.matrix.copy(M[held[h].bone]); held[h].holder.matrixWorldNeedsUpdate = true; }
        return c;
      },

      where: function (name, out) { chain(index[name]); return out.copy(M[index[name]]); },

      place: function (name, matrix) {
        var i = index[name];
        if (i === undefined) return false;
        fixed[i] = matrix ? (fixed[i] || new THREE.Matrix4()).copy(matrix) : null;
        return true;
      },

      /**
       * limb: armL, armR, legL, legR. point: where the hand (ankle) goes, in the figure's space.
       * pole: which way the elbow or knee points; turn: how the hand or foot is held (Quaternion, figure space; none: as at rest);
       * stretch: how much longer the limb may get to arrive (1: it stops short); shoulder: metres the shoulder goes along first. Answers how far it is still away.
       */
      reach: function (limb, point, opts) {
        var L = LIMB[limb];
        if (!L) return false;
        var arm = L.arm, k = L.k, a = L.a, b = L.b, h = L.h, p = parent[a], l1 = L.l1, l2 = L.l2, most = l1 + l2, way = opts && opts.pole;
        chain(p);
        inv.copy(M[p]).invert();
        to.copy(point).applyMatrix4(inv).sub(offset[a]);
        q2.copy(Q[p]).invert();
        if (way) pole.copy(way); else if (arm) pole.set(0.35 * k, -0.55, -0.75); else pole.set(0.16 * k, 0, 1);
        pole.applyQuaternion(q2);
        var far = to.length(), give = opts && opts.shoulder ? Math.min(opts.shoulder, Math.max(0, far - most * 0.97)) : 0;
        list[a].position.copy(offset[a]);
        if (give > 0) { list[a].position.addScaledVector(to, give / far); to.multiplyScalar(1 - give / far); far -= give; }          // the shoulder goes along first
        var grow = Math.max(1, Math.min(opts && opts.stretch || 1, far / (most * 0.999))), left = Math.max(0, far - most * grow);
        l1 *= grow; l2 *= grow;
        stretch[a] = stretch[b] = grow;
        list[b].position.copy(offset[b]).multiplyScalar(grow);
        list[h].position.copy(offset[h]).multiplyScalar(grow);
        far = Math.max(Math.abs(l1 - l2) + 0.001, Math.min(far, (l1 + l2) * 0.9995));
        to.normalize();
        side.copy(pole).addScaledVector(to, -pole.dot(to));
        if (side.lengthSq() < 1e-6) side.set(0, 0.01, 1).addScaledVector(to, -to.z);
        side.normalize();
        var cos = Math.max(-1, Math.min(1, (l1 * l1 + far * far - l2 * l2) / (2 * l1 * far))), sin = Math.sqrt(1 - cos * cos);
        u1.copy(to).multiplyScalar(cos).addScaledVector(side, sin);
        u2.copy(to).multiplyScalar(far).addScaledVector(u1, -l1).normalize();
        flat.set(0, 0, arm ? -1 : 1);
        // Worked out beside the bones: every write to a bone's quaternion makes three.js work out its angles again
        swing(q5, offset[b], flat, u1, pole);
        swing(q1, offset[h], flat, u2, pole);
        list[a].quaternion.copy(q5);
        list[b].quaternion.copy(q5.invert().multiply(q1));
        if (opts && opts.turn) list[h].quaternion.copy(q1.invert().multiply(q2).multiply(opts.turn));
        return left;
      },
      /**
       * Holds something: the middle of the fist at `point`, and what it holds along `turn` (its +y runs up through the
       * fist, as a racket's handle does). limb: armL, armR. The rest as reach; without stretch it goes as far as it must, up to 2.5 times,
       * for a racket must not hang in the air: the shoulder goes along up to 9 cm, then the arm grows.
       */
      hold: function (limb, point, turn, opts) {
        var g = head.grip, i = index[limb];
        if (!LIMB[limb] || !g) return false;
        var k = LIMB[limb].k;
        chain(parent[i]);
        hy.set(0, 1, 0).applyQuaternion(turn);
        hf.copy(offset[i]).applyMatrix4(M[parent[i]]).negate().add(point);             // from the shoulder: the fingers go on that way
        q3.setFromRotationMatrix(basis2(hold0, h1.set(g.thumb[0] * k, g.thumb[1], g.thumb[2]), h2.set(g.fingers[0] * k, g.fingers[1], g.fingers[2]))).invert();
        q4.setFromRotationMatrix(basis2(hold0, hy, hf)).multiply(q3);
        held1.pole = opts && opts.pole; held1.stretch = opts && opts.stretch || 2.5; held1.shoulder = opts && opts.shoulder !== undefined ? opts.shoulder : 0.09; held1.turn = q4;
        h1.set(g.at[0] * k, g.at[1], g.at[2]).applyQuaternion(q4);
        return c.reach(limb, hf.copy(point).sub(h1), held1);
      },
      /** Back to the limb's own length after a reach with stretch. */
      loosen: function (limb) {
        var L = LIMB[limb];
        if (!L) return;
        stretch[L.a] = stretch[L.b] = 1;
        list[L.a].position.copy(offset[L.a]); list[L.b].position.copy(offset[L.b]); list[L.h].position.copy(offset[L.h]);
      },

      attach: function (name, object) {
        var i = index[name], slot = null;
        if (i === undefined) return false;
        held.forEach(function (x) { if (x.bone === i) slot = x; });
        if (!slot) {
          held.push(slot = { bone: i, holder: new THREE.Group() });
          slot.holder.matrixAutoUpdate = false;
          group.add(slot.holder);
        }
        slot.holder.add(object);
        return true;
      },

      fist: function (hand, v) {
        var right = hand === 'R' || hand === 1, bone = right ? bones.fingersR : bones.fingersL;
        if (!bone || !grip) return false;
        bone.quaternion.setFromAxisAngle(right ? knuckle : knuckleL, (right ? -1 : 1) * v * 1.15);
        return true;
      },
      /** x, y: where the iris is, -0.36..0.36; cross: how far both eyes turn to the nose (0.10 usual, more for something near). */
      look: function (x, y, cross) { var l = U.uLook.value; l.x = x; l.y = y; if (cross !== undefined) l.w = cross; },
      lids: function (up, low, slant, slantLow) { U.uLid.value.set(up, low, slant || 0, slantLow || 0); },
      pupils: function (k) { U.uLook.value.z = k; },
      flash: function (v) { U.uFlash.value = v; },
      /** The game puts it somewhere else (a cut, a new point): that was not a step. */
      cut: function () { if (c.life) c.life.seen = false; },
      animate: function (pose) { if (SH.characterMoves) SH.characterMoves.animate(c, pose); return c.update(); },
      /** The mesh is shared by all figures of the kind and goes with the renderer. */
      dispose: function () { material.dispose(); if (group.parent) group.parent.remove(group); },
    };
    return c.update();
  }

  /** Today's figure in the clothes of the new one. */
  function createOld(THREE, who, o) {
    o = o || {};
    var rig = (SH.aiRobotRig && SH.aiRobotRig(THREE, who)) || SH.avatarRig(THREE, who, { smooth: !o.far });
    var b = SH.toon.bake(THREE, rig, { material: SH.toon.material(THREE, { rim: o.rim || (rig.meta && rig.meta.rim) }), joints: !!rig.joints });
    var bones = { hips: b.torso, spine: b.torso, chest: b.torso, neck: b.head, head: b.head, armL: b.armL, armR: b.armR, legL: b.legL, legR: b.legR };
    ['elbowL', 'elbowR', 'kneeL', 'kneeR', 'footL', 'footR', 'handR'].forEach(function (n) { if (b[n]) bones[n] = b[n]; });
    // toon.animate hops with the group itself: here the group belongs to the game
    var group = new THREE.Group();
    group.add(b.group);
    return {
      group: group, mesh: null, material: b.material, bones: bones, old: b, meta: rig.meta, moves: {}, id: rig.meta && rig.meta.id, fallback: true, size: { height: 1.75, wide: 0.9, deep: 0.8 }, rest: {}, length: {},
      update: function () { return this; }, where: function () { return null; }, place: function () { return false; }, reach: function () { return false; }, hold: function () { return false; }, loosen: function () {}, fist: function () { return false; },
      attach: function (name, object) { if (!bones[name]) return false; bones[name].add(object); return true; },
      look: function () {}, lids: function () {}, pupils: function () {}, cut: function () { if (this.life) this.life.seen = false; }, flash: function (v) { b.material.uniforms.uFlash.value = v; },
      animate: function (pose) { SH.toon.animate(b, pose); return this; },
      dispose: function () { group.traverse(function (x) { if (x.isMesh) x.geometry.dispose(); }); b.material.dispose(); if (group.parent) group.parent.remove(group); },
    };
  }

  /**
   * The figure for an avatar or a robot. Always answers; see fallback above. THREE null: only fetches the file, ahead of time.
   * A file that has not come after `wait` milliseconds counts as missing, for no game waits long; 0: whenever it comes.
   */
  function load(THREE, who, wait) {
    var id = idOf(who), meta = SH.avatarMeta ? SH.avatarMeta(who) : null;
    var file = fetchKind(id), timer;
    if (!THREE) SH.characterSkin.prepare();
    if (wait === undefined) wait = WAIT_MS;
    if (THREE && wait) file = Promise.race([file, new Promise(function (_, no) {
      // Counted in twelve steps: while the page is busy building a stage only one of them goes by, for the file may well have come
      var left = 12;
      (function tick() { timer = setTimeout(function () { if (--left > 0) tick(); else no(new Error('too slow')); }, wait / 12); })();
    })]).finally(function () { clearTimeout(timer); });
    return file.then(function (head) {
      return { id: id, fallback: false, name: head.name, create: function (o) { return create(THREE, head, Object.assign({ rim: meta && meta.rim, meta: meta }, o)); } };
    }, function () {
      return { id: id, fallback: true, name: id, create: function (o) { return createOld(THREE, who, o); } };
    });
  }

  if (typeof SH !== 'undefined') SH.character = { load: load, unpack: unpack, idOf: idOf };
})();
