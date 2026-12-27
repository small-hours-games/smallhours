// Midnight Runner: what the runners stand on at the end, and where a knocked-down runner comes back.
//   const p = SH_RUNNER_PODIUM.create(THREE, kit)      three steps, out of sight until the end
//   p.SPOTS[slot]                                       x, height and z of the first, second, third and fourth place
//   p.show(n), p.update(t)                              n who stand there; t: seconds since the race was put away
//   const c = SH_RUNNER_PODIUM.comeback(THREE, face, color)   a round sign: the runner's face, and 3, 2, 1 at its corner
//   c.set(x, y, z, left, age), c.hide()                 left: seconds until it is back
(function () {
  'use strict';
  // The fourth has no step of its own, stands beside the third, a little nearer the camera, and claps.
  const SPOTS = [[0, 1.45, 0], [-2.06, 0.95, 0], [2.06, 0.6, 0], [3.95, 0, 0.35]];
  const WIDE = 2.02, DEEP = 1.9, DOWN = 1.9;
  const LOOK = [
    { face: '#facc15', edge: '#fff0a0', side: '#c98a10' },
    { face: '#38bdf8', edge: '#b9ecff', side: '#1a78b4' },
    { face: '#fb7185', edge: '#ffc9d0', side: '#b8405a' },
  ];

  function create(THREE, kit) {
    // One picture with the fronts of all three. Bright spots shine by themselves (kit.thing), so they look the same in any light.
    const map = kit.paint(768, 256, ctx => {
      LOOK.forEach((c, i) => {
        const x = i * 256;
        ctx.fillStyle = c.face;
        ctx.fillRect(x, 0, 256, 256);
        ctx.fillStyle = '#0b1530';
        ctx.font = '700 218px Fredoka, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), x + 128, 140);
      });
    });
    const body = kit.thingMat(), front = kit.thingMat({ map }), steps = [];
    LOOK.forEach((c, i) => {
      const [x, h] = SPOTS[i], group = new THREE.Group(), s = kit.shape(), f = kit.shape(), w = WIDE / 2, z = DEEP / 2;
      s.box(WIDE, h + 0.1, DEEP, 0, -0.2, 0, c.side, { top: c.side, shade: 0.25 });
      s.box(WIDE + 0.1, 0.13, DEEP + 0.1, 0, h - 0.13, 0, c.edge, { top: '#fff7e8', shade: 0 });
      // The number is as wide as it is high, in the middle of the front, whatever the step's height
      const tall = h - 0.17, half = tall / 2, u = i / 3, m = (i + 0.5) / 3, r = 1 / 6 - 0.002;
      f.quad([[-w, 0, z + 0.01], [w, 0, z + 0.01], [-w, h - 0.13, z + 0.01], [w, h - 0.13, z + 0.01]], '#ffffff', { glow: 0.55, uv: [u + 0.004, 0.02, u + 0.012, 0.04] });
      f.quad([[-half, 0.02, z + 0.02], [half, 0.02, z + 0.02], [-half, 0.02 + tall, z + 0.02], [half, 0.02 + tall, z + 0.02]], '#ffffff', { glow: 0.55, uv: [m - r, 0.02, m + r, 0.98] });
      const a = kit.thing(s.geometry(), { material: body }), b = kit.thing(f.geometry(), { material: front });
      group.add(a, b);
      group.position.set(x, -DOWN, 0);
      group.visible = false;
      kit.scene.add(group);
      steps.push(group);
    });
    return {
      SPOTS,
      show(n) { for (let i = 0; i < steps.length; i++) steps[i].visible = i < n; },
      /** They come up out of the ground, the highest last. */
      update(t) {
        for (let i = 0; i < steps.length; i++) {
          const k = Math.max(0, Math.min(1, (t - 0.05 * (2 - i)) / 0.34));
          steps[i].position.y = -DOWN * (1 - k) * (1 - k);
        }
      },
      warm(on) { for (const s of steps) s.visible = on; },
    };
  }

  function comeback(THREE, face, color) {
    const S = SH.stage3d;
    let img = null;
    const draw = ctx => {
      for (let i = 0; i < 3; i++) {
        const x = i * 256 + 128;
        ctx.fillStyle = '#1c2c72';
        ctx.beginPath(); ctx.arc(x, 128, 122, 0, Math.PI * 2); ctx.fill();
        if (img) { ctx.save(); ctx.beginPath(); ctx.arc(x, 128, 108, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(img, x - 108, 20, 216, 216); ctx.restore(); }
        ctx.lineWidth = 15; ctx.strokeStyle = color;
        ctx.beginPath(); ctx.arc(x, 128, 112, 0, Math.PI * 2); ctx.stroke();
        ctx.font = '700 150px Fredoka, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
        ctx.lineWidth = 30; ctx.strokeStyle = '#0b1530'; ctx.strokeText(String(3 - i), x + 62, 178);
        ctx.fillStyle = '#facc15'; ctx.fillText(String(3 - i), x + 62, 178);
      }
    };
    const map = S.canvasTexture(THREE, 768, 256, draw);
    map.repeat.set(1 / 3, 1);
    // The face comes a moment later; the texture is painted again then, long before anybody is knocked down.
    if (face) S.image(face).then(i => { if (i) { img = i; const c = map.image; const ctx = c.getContext('2d'); ctx.clearRect(0, 0, c.width, c.height); draw(ctx); map.needsUpdate = true; } });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    mesh.rotation.x = -0.3;                // the camera looks down on it
    mesh.renderOrder = 7;
    mesh.visible = false;
    return {
      mesh,
      set(x, y, z, left, age) {
        const n = Math.max(1, Math.min(3, Math.ceil(left))), beat = Math.max(0, left - Math.floor(left) - 0.75), come = Math.min(1, age * 5);
        mesh.visible = true;
        map.offset.x = (3 - n) / 3;
        mesh.scale.setScalar(come * (1 + beat));
        mesh.position.set(x, y + 1.45 + Math.sin(age * 4) * 0.08, z);
      },
      hide() { mesh.visible = false; },
    };
  }

  window.SH_RUNNER_PODIUM = { create, comeback, SPOTS };
})();
