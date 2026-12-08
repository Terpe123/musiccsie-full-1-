import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyFrame, GestureDebouncer, DEFAULT_GESTURE_CONFIG, type Landmark } from './gestureClassifier.ts';

/** 造一隻手：手腕在 (0.5,0.7)，中指根在 (0.5,0.55)，食指根在 (0.45,0.55)，指尖往 (dx,dy) 方向（原始影像座標） */
function hand(dx: number, dy: number): Landmark[] {
  const pts: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.6 }));
  pts[0] = { x: 0.5, y: 0.7 };
  pts[9] = { x: 0.5, y: 0.55 };
  pts[5] = { x: 0.45, y: 0.55 };
  pts[8] = { x: 0.45 + dx, y: 0.55 + dy };
  return pts;
}
const noMirror = { ...DEFAULT_GESTURE_CONFIG, mirrored: false };

test('pointing up/down/left/right (no mirror)', () => {
  assert.equal(classifyFrame(hand(0, -0.12), noMirror).dir, 'up');
  assert.equal(classifyFrame(hand(0, 0.12), noMirror).dir, 'down');
  assert.equal(classifyFrame(hand(-0.12, 0), noMirror).dir, 'left');
  assert.equal(classifyFrame(hand(0.12, 0), noMirror).dir, 'right');
});

test('mirrored flips left/right only', () => {
  assert.equal(classifyFrame(hand(-0.12, 0)).dir, 'right');
  assert.equal(classifyFrame(hand(0.12, 0)).dir, 'left');
  assert.equal(classifyFrame(hand(0, -0.12)).dir, 'up');
});

test('diagonal, curled finger, or no hand = neutral', () => {
  assert.equal(classifyFrame(hand(0.1, -0.1), noMirror).dir, null);
  assert.equal(classifyFrame(hand(0, -0.03), noMirror).dir, null);
  assert.equal(classifyFrame(null).dir, null);
});

test('debouncer fires once after stable frames, then needs neutral', () => {
  const d = new GestureDebouncer({ ...DEFAULT_GESTURE_CONFIG, stableFrames: 3 });
  const up = classifyFrame(hand(0, -0.12));
  const none = classifyFrame(null);
  assert.equal(d.push(up, 0), null);
  assert.equal(d.push(up, 33), null);
  assert.deepEqual(d.push(up, 66), { dir: 'up', holdMs: 66 });
  for (let i = 0; i < 5; i++) assert.equal(d.push(up, 100 + i * 33), null); // locked
  d.push(none, 300); d.push(none, 333);
  d.push(up, 366); d.push(up, 400);
  assert.equal(d.push(up, 433)?.dir, 'up');
});

import { makeConfig } from './gestureClassifier.ts';

/** 整隻手平移到 (cx, cy)（原始影像座標），手指彎曲（模擬握筆） */
function fistAt(cx: number, cy: number): Landmark[] {
  // 以 hand() 為基礎、食指收起，再把手掌中心平移到 (cx, cy)
  const pts = hand(0, -0.02);
  const ids = [0, 5, 9, 13, 17];
  const mx = ids.reduce((a, i) => a + pts[i].x, 0) / ids.length;
  const my = ids.reduce((a, i) => a + pts[i].y, 0) / ids.length;
  return pts.map((p) => ({ x: p.x - mx + cx, y: p.y - my + cy }));
}

test('zone mode: hand position decides direction (mirrored), center = neutral', () => {
  const cfg = makeConfig('zone', 'normal');
  assert.equal(classifyFrame(fistAt(0.5, 0.5), cfg).dir, null);
  assert.equal(classifyFrame(fistAt(0.5, 0.2), cfg).dir, 'up');
  assert.equal(classifyFrame(fistAt(0.5, 0.8), cfg).dir, 'down');
  // 鏡像：原始影像左邊 = 使用者的右邊
  assert.equal(classifyFrame(fistAt(0.2, 0.5), cfg).dir, 'right');
  assert.equal(classifyFrame(fistAt(0.8, 0.5), cfg).dir, 'left');
});

test('point mode ignores a curled finger even at the edge', () => {
  assert.equal(classifyFrame(fistAt(0.5, 0.1), makeConfig('point', 'normal')).dir, null);
});
