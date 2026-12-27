// Midnight Runner: the sky over the race, from midnight to sunrise.
(function () {
  'use strict';
  function create(THREE, kit) {
    const { scene } = kit;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(200, 24, 32, 0, Math.PI * 2, 0, Math.PI * 0.56), new THREE.ShaderMaterial({
      uniforms: kit.U, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'uniform vec3 uFog, uMid, uHigh; varying mediump vec3 vC; void main(){ float e = position.y / 200.0; vC = mix(mix(uFog, uMid, smoothstep(0.0, 0.16, e)), uHigh, smoothstep(0.12, 0.6, e)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying mediump vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }',
    }));
    dome.frustumCulled = false;
    dome.renderOrder = 4.5;                 // after the solid things: only what is left of the picture is painted
    scene.add(dome);
    return { update(dt, sim) {}, warm(on) {} };
  }
  window.SH_RUNNER_SKY = { create };
})();
