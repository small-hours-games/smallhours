import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'fs';

const read = f => readFileSync(new URL(f, import.meta.url));
const FAR_AWAY = 1000;
let THREE, SH, cars, drivers, missing = false;

/** A car as 3-race.js has it, as far as the driver looks at it. */
const makeCar = (index, id, more) => ({ index, id, bot: /^cpu/.test(id), u: 30, r: 0, ax: 0, steer: 0, brake: 0, place: index + 1, finished: 0, ...more });
const ready = async () => { for (let i = 0; i < 200 && !drivers.all.every(d => d.c || d.old); i++) await new Promise(done => setTimeout(done, 10)); };
/** What turns up in the picture: the bones' numbers. */
const rows = d => Array.from(d.c.material.uniforms.uBones.value);

beforeAll(async () => {
  THREE = await import(new URL('../../public/vendor/three/three.module.min.js', import.meta.url));
  SH = { stage3d: { canvasTexture: T => new T.Texture() } };
  const window = { SH };
  vi.stubGlobal('window', window); vi.stubGlobal('SH', SH);
  vi.stubGlobal('state', { playerAvatars: { ada: '🦊', bo: '🦀', cleo: '🦁' } });
  vi.stubGlobal('fetch', async url => (missing ? { ok: false } : { ok: true, arrayBuffer: async () => new Uint8Array(read(`../../public${url}`)).buffer }));
  for (const f of ['avatars', 'avatar-3d', 'toon-3d', 'character-skin', 'character-moves', 'character-3d']) new Function(read(`../../public/js/${f}.js`).toString())();
  for (const f of ['lib/cars', 'tv-lib/drivers']) new Function('window', read(`./client/${f}.js`).toString())(window);
  cars = window.SH_RACE_CARS; drivers = window.SH_RACE_DRIVERS;
});
afterAll(() => vi.unstubAllGlobals());

describe('the drivers', () => {
  it('sit in every car: one mesh more, light close by and a few hundred triangles far away', async () => {
    for (const who of ['ada', 'bo', 'cleo', 'cpu0', 'cpu2']) {
      for (const { id, color } of cars.LIST) {
        const look = cars.build(THREE, id, color, makeCar(0, who));
        await ready();
        look.update(0.016, drivers.all.at(-1).car);
        const seen = [];
        look.body.traverseVisible(o => { if (o.isMesh && o !== look.body) seen.push(o); });
        expect(seen, `${who} ${id}`).toHaveLength(1);
        const g = seen[0].geometry, range = g.drawRange, tris = far => { cars.eachView({ camera: { position: new THREE.Vector3(far, 0, 0) } }, [{ x: 0, y: 0, z: 0, look }]); return range.count / 3; };
        expect(tris(6)).toBeLessThan(2500); expect(tris(6)).toBeGreaterThan(800);
        expect(tris(30)).toBeLessThan(320); expect(tris(30)).toBeGreaterThan(100);
        expect(g.attributes.position.array.every(Number.isFinite)).toBe(true);
        expect(Math.max(...g.index.array)).toBeLessThan(g.attributes.position.count);
        tris(FAR_AWAY);
        expect(seen[0].parent.visible).toBe(false); expect(look.open.value).toBe(0);
        drivers.close();
      }
    }
  });

  it('hold the wheel and turn it, and lean into the corner', async () => {
    const car = makeCar(0, 'ada'), look = cars.build(THREE, 'racer', 0xffffff, car);
    await ready();
    const [d] = drivers.all, head = new THREE.Matrix4(), hand = new THREE.Matrix4(), run = more => { Object.assign(car, more); for (let i = 0; i < 60; i++) look.update(0.016, car); d.c.where('head', head); d.c.where('handR', hand); return { head: head.elements[4], hand: hand.elements[13] }; };
    const left = run({ steer: -1, r: 0.8 }), right = run({ steer: 1, r: -0.8 });
    // Seen as a direction: the top of the head goes to the left (+x) in a left turn. The left hand is on the +x side.
    expect(left.head).toBeGreaterThan(0.15); expect(right.head).toBeLessThan(-0.15);
    expect(right.hand - left.hand).toBeGreaterThan(0.1);
    expect(rows(d).every(Number.isFinite)).toBe(true);
    drivers.close();
  });

  it('only look at the race: nothing in the car changes', async () => {
    const car = Object.freeze(makeCar(2, 'cpu1')), look = cars.build(THREE, 'van', 0xffffff, car);
    await ready();
    for (let i = 0; i < 90; i++) look.update(0.016, car);
    drivers.close();
  });

  it('move with the player to another car, and back', async () => {
    const car = makeCar(0, 'bo'), a = cars.build(THREE, 'comet', 1, car), b = cars.build(THREE, 'van', 2, car);
    await ready();
    const [d] = drivers.all;
    expect(drivers.all).toHaveLength(1);
    expect(d.c.group.parent).toBe(b.body);
    a.update(0.016, car);
    expect(d.c.group.parent).toBe(a.body); expect(d.model).toBe('comet');
    drivers.close();
  });

  it('climb on the car when they win: the first car, and the best of several people', async () => {
    const list = [makeCar(0, 'cpu0'), makeCar(1, 'ada'), makeCar(2, 'bo')], looks = list.map((c, i) => cars.build(THREE, cars.LIST[i].id, i, c));
    await ready();
    const go = () => { for (let i = 0; i < 60; i++) looks.forEach((l, k) => l.update(0.016, list[k])); return drivers.all.map(d => d.out > 0); };
    expect(go()).toEqual([false, false, false]);
    list[1].finished = 60; expect(go()).toEqual([false, true, false]);
    list[0].finished = 61; list[2].finished = 62; expect(go()).toEqual([true, true, false]);
    const g = drivers.all[1].c.group;
    g.position.toArray().forEach((v, k) => expect(v).toBeCloseTo(drivers.SEATS.pickup.stand[k], 5)); expect(g.rotation.y).toBeCloseTo(Math.PI, 5);
    expect(looks[1].view(6)).toBe(0);                         // nobody left behind the glass
    drivers.close();
  });

  it('are not needed: without the files the cars look as before, and the winner is the old figure', async () => {
    missing = true;
    vi.stubGlobal('state', { playerAvatars: { dan: '🐨' } });
    const car = makeCar(0, 'dan', { place: 1 }), look = cars.build(THREE, 'racer', 1, car);
    await ready();
    look.update(0.016, car);
    cars.eachView({ camera: { position: new THREE.Vector3(6, 0, 0) } }, [{ x: 0, y: 0, z: 0, look }]);
    expect(look.body.geometry.drawRange).toEqual({ start: 0, count: look.levels[0].size }); expect(look.open.value).toBe(0);
    expect(drivers.all[0].old.group.visible).toBe(false);
    car.finished = 50; look.update(0.016, car);
    expect(drivers.all[0].old.group.visible).toBe(true);
    drivers.close(); missing = false;
  });

  it('do not come back when the race was left while the file was on its way', async () => {
    vi.stubGlobal('state', { playerAvatars: { eve: '🐸' } });
    const look = cars.build(THREE, 'comet', 1, makeCar(0, 'eve'));
    drivers.close();
    await new Promise(done => setTimeout(done, 300));
    expect(look.body.children.filter(o => o.visible)).toHaveLength(0);
    expect(drivers.all).toHaveLength(0);
  });
});
