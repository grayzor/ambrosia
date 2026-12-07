// The « Yeux » skin: two white eyes on a black sphere (src/renderer/gany-eyes.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const E = require('../src/renderer/gany-eyes.js');
const W = require('../src/renderer/wardrobe.js');

const R = 100;
const Rs = R * E.SPHERE;

// Projected width and height of an eye of half-size w × h placed flat at (fx, fy).
function span(fx, fy, w, h, yaw, pitch) {
  const [l] = E.project(fx - w, fy, Rs, yaw, pitch);
  const [r] = E.project(fx + w, fy, Rs, yaw, pitch);
  const [, top] = E.project(fx, fy - h, Rs, yaw, pitch);
  const [, mid] = E.project(fx, fy, Rs, yaw, pitch);
  const [, bottom] = E.project(fx, fy + h, Rs, yaw, pitch);
  return { width: r - l, up: mid - top, down: bottom - mid, x: E.project(fx, fy, Rs, yaw, pitch)[0] };
}

test('the skin « Yeux » is in the wardrobe, its body slots greyed out', () => {
  const skin = W.skinById('eyes');
  assert.equal(skin.slots.shape, 'eyes');
  assert.equal(W.resolve({ skin: 'eyes' }).slots.shape, 'eyes');
  assert.deepEqual(W.unusedSlots(skin.slots), ['head', 'glasses', 'wings', 'palette', 'face', 'extra']);
  assert.deepEqual(W.unusedSlots(W.CLASSIC), []);
});

test('looking right turns the sphere: the right eye thins at the edge, the left one comes face-on', () => {
  const w = R * 0.37;
  const h = R * 0.53;
  const rest = { left: span(-R * 0.62, 0, w, h, 0, 0), right: span(R * 0.62, 0, w, h, 0, 0) };
  const right = { left: span(-R * 0.62, 0, w, h, E.YAW, 0), right: span(R * 0.62, 0, w, h, E.YAW, 0) };
  assert.ok(right.right.width < right.left.width, 'the right eye is the narrower one');
  assert.ok(right.right.width < rest.right.width);
  assert.ok(right.left.width > rest.left.width);
  assert.ok(right.left.x > rest.left.x && right.right.x > rest.right.x, 'both eyes move right');
  // and the mirror image
  const left = { left: span(-R * 0.62, 0, w, h, -E.YAW, 0), right: span(R * 0.62, 0, w, h, -E.YAW, 0) };
  assert.ok(left.left.width < left.right.width);
});

test('looking up squeezes the top of the eyes, looking down the bottom', () => {
  const w = R * 0.37;
  const h = R * 0.53;
  const up = span(R * 0.62, 0, w, h, 0, -E.PITCH);
  assert.ok(up.up < up.down, 'the bottom looks bigger than the top');
  const down = span(R * 0.62, 0, w, h, 0, E.PITCH);
  assert.ok(down.down < down.up);
  const rest = span(R * 0.62, 0, w, h, 0, 0);
  assert.ok(Math.abs(rest.up - rest.down) < 1e-9, 'face-on, the eye is symmetric');
});

test('every mood and every eye kind gives a finite eye', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/renderer/gany.js'), 'utf8');
  const moods = src.slice(src.indexOf('const MOODS = {'), src.indexOf('\n};', src.indexOf('const MOODS = {')));
  const rows = [...moods.matchAll(/^ {2}'?([\w-]+)'?: \{([^\n]*)\},?$/gm)];
  assert.ok(rows.length > 30);
  for (const [, mood, body] of rows) {
    const p = { eye: body.match(/eye: '(\w+)'/)?.[1], mouth: body.match(/mouth: '(\w+)'/)?.[1] };
    for (const side of [-1, 1]) {
      for (const imp of [0, 3]) {
        const t = E.target(mood, p, side, 1.5, { imp, energy: 'tired' });
        for (const [k, v] of Object.entries(t)) assert.ok(Number.isFinite(v), `${mood}.${k}`);
        assert.ok(t.w > 0 && t.h > 0, mood);
      }
    }
  }
  assert.equal(E.glyphOf('dizzy', { eye: 'spiral' }), 'spiral');
  assert.equal(E.glyphOf('love', { eye: 'heart' }), 'heart');
  assert.equal(E.glyphOf('idle', { eye: 'closed', mouth: 'yawn' }), 'squeeze');
  assert.equal(E.glyphOf('idle', { eye: 'open', mouth: 'smile' }), null);
});

test('the eye outline is an oval, closed and finite', () => {
  const pts = E.ovalPoints(30, 40, 2);
  assert.equal(pts.length, 64);
  for (const [x, y] of pts) assert.ok(Math.abs((x / 30) ** 2 + (y / 40) ** 2 - 1) < 1e-9);
});

test('gany.js loads the eyes, and not the other way round', () => {
  const gany = fs.readFileSync(path.join(__dirname, '../src/renderer/gany.js'), 'utf8');
  const eyes = fs.readFileSync(path.join(__dirname, '../src/renderer/gany-eyes.js'), 'utf8');
  assert.match(gany, /import '\.\/gany-eyes\.js'/);
  assert.doesNotMatch(eyes, /gany\.js'/);
  for (const kind of ['envelope', 'hourglass', 'cup', 'bowl', 'lens']) assert.ok(E.HELD[kind], kind);
});
