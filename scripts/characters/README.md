# Sculpting a character

One file per species: `scripts/characters/<id>.mjs` (id = `SH.avatarMeta(avatar).id`: frog, panda, lion, ...). Read `fox.mjs` (fur, muzzle, ears, tail, scarf), `penguin.mjs` (no neck, wings, beak, a hat that follows the head) and `octopus.mjs` (own bones, wet skin) first, and copy the nearest one.

`SH.character` (`public/js/character-3d.js`) loads `public/characters/<id>.bin`, which these files are built into. A file must be built again when its species file, `lib.mjs` or `mesh.mjs` changes.

    node scripts/characters/look.mjs frog /tmp/frog1.jpg          front, sides, back, shadows, moves, far mesh   (about 12 s)
    node scripts/characters/look.mjs frog /tmp/frog1f.jpg face    the face close up, glad, sad, eyes shut
    node scripts/characters/look.mjs frog /tmp/frog1p.jpg pose    poses large
    node scripts/characters/build.mjs frog                         writes public/characters/frog.bin (without a name: all, some minutes)
    node scripts/characters/look.mjs fox,frog /tmp/r.jpg row saved   beside others, from the built files (1 s)

look writes nothing to public/. Build when you are happy, then `npx vitest run tests/frontend/characters.test.js --testTimeout=60000`.

Short of memory: `export NODE_OPTIONS="--max-old-space-size=150 --max-semi-space-size=4"` (220 MB instead of 370, same speed), and one look at a time.

## Space
Metres. Stands on y = 0 (everything below is cut flat), looks along **+z**, x to the side, **R is +x, L is -x**. About 1.75 high; ears, horns and hats may go to 1.9. Big head: about a third of the height without ears, and wider than the shoulders. Arms a little out (hand at x 0.4 to 0.5), nearly straight, legs nearly straight with the knee a touch forward. Keep arms at least 4 cm away from the body and the legs apart, or they grow together.

## The words
    export default c => {
      const fur = c.paint('#f26a1b', 'fur', { fade: { to: '#d9480f', from: [x,y,z], until: [x,y,z] } })   // fade is optional
      c.about({ name, iris: '#c8741a', lid: '#e2600f', pupil: 0.31, irisSize: 0.6, slit: 1, moves: {...} })
      c.skeleton({ hips, spine, chest, neck, head, jaw, arm: [shoulder, elbow, hand], leg: [hip, knee, ankle], ear, tail: [a, b, c] })

Kinds of skin: plain, fur, wet, feather, shell, cloth, knit, paint, metal, glass, glow, horn, mouth, rubber. `lid` should be the colour round the eye. slit below 1 makes a wide pupil, above 1 a tall one.

Volumes, each melts into what was there before (`melt`: how far, metres):
- `c.blob({ at, size: [rx,ry,rz] or r, rot: [x,y,z] degrees, egg, bone, paint, melt })` egg > 0: wider below
- `c.limb({ points: [[x,y,z,r], ...], bones: [name or null per point], paint, melt, meltEnd, flat: [direction, 0..1], straight })` a soft curve through the points: torso, arms, tails, ears, horns, brows, spikes. A bone named at a point begins to rule there; null goes on with the last.
- `c.limb({ of: 'arm*' | 'leg*' | 'tail', r: [r, r, r], end: [x,y,z,r], paint })` along the skeleton
- `c.box({ at, size: half sizes, round, rot })`, `c.ring({ at, R, r, rot })` (lies flat; R [x,z], r [out, up]), `c.can({ at, r, r2, h, rot })`
- `c.hand({ paint, size, fingers, long, spread, claw: paint, thumb })`, `c.foot({ paint, size: [half width, height, length], toes, turn, claw })`, `c.tufts({ at: [...], dir, r, long, paint, bone, tag })`
- `c.carve('blob' or any shape, { ...shape, paint, melt })` cuts out (mouth, inside of an ear). What must be in the hole (tongue) comes after it in the file.
- `c.both(() => { ... })` once for each side: x counts outwards, `*` in a bone or tag is R or L.
- `c.eye({ at, size: [rx,ry,rz], look: [degrees outwards, up], roll })` iris, lids, lashes and glints are drawn by the shader. Sink it so that about a third of its depth shows.
- `c.layer(name, () => { ... })` things that do not melt with the body: scarf, glasses, shell. Hidden parts are removed.
- `c.wear(name, { paint, thick: 0.02, inside: [shape, {...}] or a list, only: ['torso'] })` clothes that follow the body and its bones, cut to a shape. `only` counts tags of body parts.
- `c.bone('wing*', 'chest', [x,y,z])` own bones, after skeleton(), parents first, at most 32 in all (the usual body with tail, ears and jaw is 23).
- `c.grip({ at, thumb, fingers })` where the hand holds a racket, if you do not use c.hand().

Colour with a sharp border, no texture: `c.mark(paint, shape, { ...shape, on: paint or [paints], tag: 'arm*' })`; also `c.mark(paint, (x,y,z) => number, {...})`: the paint goes where the number is below 0 (a stripe: `Math.abs(y - 0.7) - 0.02`). `'half', { at, out }` is everything on the side away from `out`. Later marks lie over earlier ones.

Useful on every volume: `tag` (for marks and clothes), `detail` (1 usual, 1.3 head, 2 mouth and beak: more triangles there), `rigid: true` (does not bend).

## Movement
`moves` in about(), all optional (USUAL in public/js/character-moves.js): stride, lift, tempo, bounce, sway (waddle 0.24), lean, yaw, arms, elbow, hang (how far the arms come in at rest), hop (1: both feet), flap (wings), crouch, soft (how much ears and tail go on), wag, jump, idle, toe, cheer (how high the arms go for joy). Own bones with other names than the ones below do not move by themselves: that needs a function in OWN there.

## Budget
Reached by itself: 6,900 triangles near, 2,400 far, about 65 kB. Every small thing takes triangles from the face, so leave out what nobody sees at 5 metres. Details under 1 cm vanish.

## Mistakes already made
- A mark without `tag` or `on` colours everything in its half of the world: a mask reached the belly, a tail tip the ears. Always limit marks.
- The same paint on neighbours with different tags gives a step where the tags meet: use `on` for something that crosses parts (the penguin's white front).
- Cheek tufts at the same height as the chin look like a skirt. Let the chin be lowest.
- A lower jaw as a thin tube looks like a tongue: make it a wide flat blob.
- Mouth corners: end the smile in thin points a little higher; keep the cut narrower than the beak or it shows beside it.
- Thick dark brows look angry. Thin, high, with a gap to the eye.
- Dark iris and dark pupil make a black hole at a distance: choose an iris much lighter than you think.
- A hat's edge: put a ring over it and give the ring the same tilt as the cut.
- Two volumes that melt over a long, nearly parallel seam (an egg inside a torso) make lumps: one limb through more points is smooth.
- A light spot on each side of a tail fluke is a face from behind, and so are two of anything pale on a dark back.
- A band, a strap or a rim is a `c.ring` with the tilt of the head, not a slice of `c.wear`: a slice ends in corners. Knots sink into it.
- From the front only what is broad in x and y counts: turn flippers and feathers (`flat`) towards z.
- Look at the shadow first. If it does not say the animal, no colour will help.
- Look from behind: in Tennis and Runner people see their own back most of the time.

## More words
- `c.hand()` gives the hand a bone `fingers*`: the fist closes round a racket and opens for joy. A wing can have its own: `c.bone('fingers*', 'hand*', at)`.
- Bones that move by themselves when you give them these names (chains with 1, 2, 3 at the end): tail, ear, fin, antenna, feeler, stalk, crest, plume, tuft, mane, hair, hat, cape, trunk, beard, belly, cheek; `wing*` opens and shuts (`wing: 'y'` like a butterfly, `'z'` like a bird, `wings`: how far).
- More numbers in `moves`: sleepy (how far the lids hang), turn (how far the hips turn into a run to the side, 0: side steps only), ball (metres from the ankle to where the foot rolls), glad and sad (which joy or sorrow comes first: [0, 1, 2]: jumps, fists, dances; hangs its head, hides its face, kicks the ground), hop as a share (0.35: one foot a little after the other), hide (metres the hands go higher when it hides its face), squat (how far down it ducks, share of the leg: 0.52; less for short legs. No game ducks yet).
- Skin: cloth is woven now, shell, horn and metal have rings and scratches, knit is relief.
- `node scripts/characters/strip.mjs fox,frog run,jump,win0,lose1 out.jpg` draws eight moments of a move from the built files.
- `c.mouth({ skin, paint, tonguePaint, chin, line, tongue })`: a muzzle's open smile with a chin that belongs to the cheeks. Use it instead of carving one: a hand-made one soon gasps.
- `c.sew({ paint, thick, clips, on, round, melt, detail })`: a garment with an open front or edge (the bear's vest).
- `c.part` and `c.carve` also take a function `(x, y, z) => distance`.
- `c.eye()` needs the whole bone name (no `*`). Start a leg at the hips, not at the hip joint, or the body gets a dent there.

## The robots
`nova-7`, `glitch`, `prof-byte`, `turbo` and `echo` share the parts in `robots/`. `nova-7-knit` (the hall sweater) and `turbo-blue` are the Ping Pong outfits of the first two names: build twins together (`build.mjs nova-7 nova-7-knit`). The lobby's robot avatars (`bot-nova` ...) use the same files; only their portraits have names of their own.

## The file and the shader
A .bin begins with SHC2 and a checksum: a damaged file is refused, and the figure of before takes its place. On a TV (`SH.stage3d.lowPower`) the shader is built with `LITE`: only skin that shines pays for the shine, and no lamps in the mirrored sky.

## A new avatar
1. Its line in `AVATAR_SPECS` (`public/js/avatars.js`, with a `disc` colour) and `AVATAR_POOL`, and a build in `avatar-3d.js` for when the file does not come.
2. `scripts/characters/<id>.mjs`, then `node scripts/characters/build.mjs <id>`.
3. `node scripts/characters/portraits.mjs <id>` for the round picture (needs Playwright's headless browser, as do look and strip).
4. `npx vitest run tests/frontend/character* tests/frontend/avatar* games/arcade-ping-pong games/arcade-tennis --testTimeout=60000`; look at it in Tennis: a body far from the usual proportions needs a line in STANDS (`player-figure.js`).
