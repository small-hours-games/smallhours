// Small Hours Tennis — the player on court.
// The body is the avatar the player picked in the lobby (SH.avatarRig, public/js/avatar-3d.js):
// a penguin plays as a penguin, baked into a few moving parts by SH.toon. This file adds what
// tennis needs: the racket arm and the streak of a fast swing. Shadow and side ring are part of
// the court (lib/arena.js).
(function () {
  'use strict';

  const SCALE = 1.13;
  const SIZE = 1.75; // larger than life: true to scale, a player is a few pixels of animal

  function createTennisCharacter(THREE, { avatar, isNear, persona }) {
    const root = new THREE.Group();
    root.scale.setScalar(SIZE);
    const side = isNear ? '#38bdf8' : '#fb7185';

    // AI opponents play as their own show robot when it is available on this page.
    const rig = (persona && SH.aiRobotRig && SH.aiRobotRig(THREE, persona)) || SH.avatarRig(THREE, avatar, { smooth: true });
    // The racket arm replaces the avatar's own right arm.
    if (rig.armR) rig.armR.visible = false;
    const body = SH.toon.bake(THREE, rig, { material: SH.toon.material(THREE, { rim: side }) });
    body.group.scale.setScalar(SCALE);
    root.add(body.group);

    // Racket arm pivot, at the avatar's shoulder and moving with the upper body
    const armPivot = new THREE.Group();
    armPivot.position.set(0.34, rig.shoulderY + 0.06, 0);
    const lam = color => new THREE.MeshLambertMaterial({ color });
    const arm = new THREE.Group();
    const armMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.34, 6, 14), lam(rig.meta.rim));
    armMesh.position.set(0, -0.18, 0.14);
    armMesh.rotation.x = Math.PI / 3;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), lam(rig.meta.accent || rig.meta.rim));
    hand.position.set(0, -0.31, 0.32);
    arm.add(armMesh, hand);
    armPivot.add(SH.toon.merge(THREE, arm, body.material));

    // Tennis racket, its frame in the side colour
    const racketGroup = new THREE.Group();
    racketGroup.position.set(0, -0.32, 0.34);
    const racket = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.36, 12), lam('#1e293b'));
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.14;
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.032, 10, 32), lam(side));
    frame.scale.set(0.86, 1.18, 1);
    frame.rotation.x = Math.PI / 2;
    frame.position.z = 0.64;
    const strings = new THREE.Mesh(
      new THREE.CircleGeometry(0.25, 28),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })
    );
    strings.scale.set(0.84, 1.15, 1);
    strings.rotation.x = Math.PI / 2;
    strings.position.z = 0.64;
    racket.add(handle, frame, strings);
    racketGroup.add(SH.toon.merge(THREE, racket, body.material));
    armPivot.add(racketGroup);
    body.torso.add(armPivot);

    // The streak a fast swing leaves in the air
    const streakMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(side) }, uAt: { value: 0 }, uAlpha: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uColor; uniform float uAt, uAlpha; varying vec3 vP;
        void main(){ float a = atan(vP.x, vP.z) / 2.2; float behind = uAt - a; float r = length(vP.xz);
        float k = smoothstep(0.0, 0.05, behind) * smoothstep(0.75, 0.05, behind) * smoothstep(0.72, 1.12, r) * smoothstep(1.26, 1.16, r);
        gl_FragColor = vec4(uColor * 1.3, k * uAlpha);
        #include <colorspace_fragment>
        }`,
    });
    const streak = new THREE.Mesh(new THREE.RingGeometry(0.72, 1.26, 40, 1, -Math.PI * 0.95, Math.PI * 1.9).rotateX(-Math.PI / 2), streakMat);
    streak.position.set(0.2, rig.shoulderY - 0.08, 0);
    streak.visible = false;
    body.torso.add(streak);

    return {
      root,
      body,
      headGroup: body.head,
      armPivot,
      racketGroup,
      meta: rig.meta,
      swingTimer: 0,
      swingDuration: 0.34,
      swingSide: 'forehand',
      /** Swing streak: progress 0..1 through the swing, dir +1 forehand / -1 backhand, power 0..1. */
      setStreak(progress, dir, power) {
        streak.visible = power > 0.01;
        if (!streak.visible) return;
        streak.scale.x = dir;
        streakMat.uniforms.uAt.value = -0.7 + progress * 2.0;
        streakMat.uniforms.uAlpha.value = power * Math.sin(Math.min(1, progress) * Math.PI);
      },
    };
  }

  window.SH_TENNIS_CHAR = { createTennisCharacter };
})();
