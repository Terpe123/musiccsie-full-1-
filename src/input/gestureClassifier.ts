/**
 * 手勢方向判斷（純邏輯，不依賴攝影機，可單獨測試）
 *
 * 做法：用「食指指向」判斷上下左右
 *   - 向量：食指根部 (landmark 5, INDEX_MCP) → 食指指尖 (landmark 8, INDEX_TIP)
 *   - 用手掌大小 (手腕 0 → 中指根部 9) 做正規化，距離鏡頭遠近都能用
 *   - 角度落在某方向 ±deadZoneDeg 以內才判定，斜角視為「中立」
 *   - 連續 stableFrames 幀都是同一方向才觸發（防抖）
 *   - 觸發後必須回到「中立」（握拳 / 手離開 / 斜角）才能再觸發下一次
 *
 * MediaPipe 座標：x 往右 0→1、y 往下 0→1（原始影像，未鏡像）
 */

import type { Direction } from '../game/musicEngine.ts';

export interface Landmark {
  x: number;
  y: number;
  z?: number;
}

export type GestureMode = 'point' | 'zone';
export type Sensitivity = 'stable' | 'normal' | 'sensitive';

export interface GestureConfig {
  /**
   * point = 食指指向（看手指方向）
   * zone  = 揮動 / 位置（看整隻手在畫面的位置，可拿筆或指揮棒）
   */
  mode: GestureMode;
  /** zone 模式：手掌中心離畫面中央多遠（0~1 畫面比例）才算移到某方向 */
  zoneRadius: number;
  /** 畫面是否鏡像顯示（自拍視角）。true 時左右對調，讓使用者「往自己的右邊指」= right */
  mirrored: boolean;
  /** 食指伸直程度門檻：|MCP→TIP| / |手腕→中指根| 要大於此值才算「有在指」 */
  minExtension: number;
  /** 角度死區：離正上下左右超過此角度（度）視為中立，避免斜角誤判 */
  deadZoneDeg: number;
  /** 連續幾幀同方向才觸發 */
  stableFrames: number;
  /** 連續幾幀中立才解鎖下一次觸發 */
  neutralFrames: number;
}

export const DEFAULT_GESTURE_CONFIG: GestureConfig = {
  mode: 'point',
  zoneRadius: 0.14,
  mirrored: true,
  minExtension: 0.5,
  deadZoneDeg: 35,
  stableFrames: 2,
  neutralFrames: 2,
};

/** 三段靈敏度預設值（專題報告可比較不同設定的準確率 / 延遲） */
export const SENSITIVITY_PRESETS: Record<Sensitivity, Omit<GestureConfig, 'mode' | 'mirrored'>> = {
  stable:    { minExtension: 0.6, deadZoneDeg: 28, stableFrames: 4, neutralFrames: 3, zoneRadius: 0.18 },
  normal:    { minExtension: 0.5, deadZoneDeg: 35, stableFrames: 2, neutralFrames: 2, zoneRadius: 0.14 },
  sensitive: { minExtension: 0.4, deadZoneDeg: 40, stableFrames: 1, neutralFrames: 1, zoneRadius: 0.10 },
};

export function makeConfig(mode: GestureMode, sensitivity: Sensitivity, mirrored = true): GestureConfig {
  return { mode, mirrored, ...SENSITIVITY_PRESETS[sensitivity] };
}

const WRIST = 0;
const INDEX_MCP = 5;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;

export interface RawReading {
  /** 這一幀判斷到的方向，null = 中立 */
  dir: Direction | null;
  /** 0~1，越大代表越確定（角度越接近正方向且手指越伸直） */
  confidence: number;
  /** 螢幕座標下的指向角度（度），0=右、90=上，僅供除錯顯示 */
  angleDeg: number | null;
}

const TARGETS: Array<[Direction, number]> = [
  ['right', 0],
  ['up', 90],
  ['left', 180],
  ['down', -90],
];

/** 角度 → 最接近的方向與角度差 */
function nearestDir(angleDeg: number): { dir: Direction; diff: number } {
  let best: Direction = 'right';
  let bestDiff = Infinity;
  for (const [dir, target] of TARGETS) {
    let diff = Math.abs(angleDeg - target);
    if (diff > 180) diff = 360 - diff;
    if (diff < bestDiff) {
      bestDiff = diff;
      best = dir;
    }
  }
  return { dir: best, diff: bestDiff };
}

/** 單一幀：由 21 個關鍵點判斷方向（不含防抖） */
export function classifyFrame(
  landmarks: Landmark[] | null | undefined,
  config: GestureConfig = DEFAULT_GESTURE_CONFIG,
): RawReading {
  if (!landmarks || landmarks.length < 21) {
    return { dir: null, confidence: 0, angleDeg: null };
  }
  return config.mode === 'zone' ? classifyZone(landmarks, config) : classifyPoint(landmarks, config);
}

/** 手掌中心：手腕 + 四指根部平均（握筆時也穩定） */
export function palmCenter(landmarks: Landmark[]): Landmark {
  const ids = [0, 5, 9, 13, 17];
  let x = 0;
  let y = 0;
  for (const i of ids) {
    x += landmarks[i].x;
    y += landmarks[i].y;
  }
  return { x: x / ids.length, y: y / ids.length };
}

/** zone 模式：手移到畫面上 / 下 / 左 / 右區域；回到中央 = 中立 */
function classifyZone(landmarks: Landmark[], config: GestureConfig): RawReading {
  const c = palmCenter(landmarks);
  let dx = c.x - 0.5;
  const dy = c.y - 0.5;
  if (config.mirrored) dx = -dx;
  const dist = Math.hypot(dx, dy);
  const angleDeg = (Math.atan2(-dy, dx) * 180) / Math.PI;
  if (dist < config.zoneRadius) return { dir: null, confidence: 0, angleDeg };

  const { dir, diff } = nearestDir(angleDeg);
  // 位置模式的斜角容忍度放寬一點（手臂移動不像手指那麼精準）
  const dead = Math.min(44, config.deadZoneDeg + 5);
  if (diff > dead) return { dir: null, confidence: 0, angleDeg };
  const conf = (1 - diff / dead) * Math.min(1, dist / (config.zoneRadius * 2));
  return { dir, confidence: Math.max(0, Math.min(1, conf)), angleDeg };
}

/** point 模式：食指指向 */
function classifyPoint(landmarks: Landmark[], config: GestureConfig): RawReading {
  const wrist = landmarks[WRIST];
  const mcp = landmarks[INDEX_MCP];
  const tip = landmarks[INDEX_TIP];
  const midMcp = landmarks[MIDDLE_MCP];

  const palm = Math.hypot(midMcp.x - wrist.x, midMcp.y - wrist.y);
  if (palm < 1e-4) return { dir: null, confidence: 0, angleDeg: null };

  let dx = tip.x - mcp.x;
  const dy = tip.y - mcp.y;
  if (config.mirrored) dx = -dx;

  const extension = Math.hypot(dx, dy) / palm;
  // 螢幕角度：0° = 右，90° = 上（把 y 反過來）
  const angleDeg = (Math.atan2(-dy, dx) * 180) / Math.PI;

  if (extension < config.minExtension) {
    return { dir: null, confidence: 0, angleDeg };
  }

  const { dir: best, diff: bestDiff } = nearestDir(angleDeg);
  if (bestDiff > config.deadZoneDeg) {
    return { dir: null, confidence: 0, angleDeg };
  }

  const angleScore = 1 - bestDiff / config.deadZoneDeg;
  const extScore = Math.min(1, (extension - config.minExtension) / config.minExtension + 0.5);
  return { dir: best, confidence: Math.max(0, Math.min(1, angleScore * extScore)), angleDeg };
}

/**
 * 有狀態的防抖器：餵每一幀的 RawReading，穩定時回傳一次 Direction
 *
 * 規則：
 *  1. 連續 stableFrames 幀同方向 → 觸發
 *  2. 觸發後「同一個方向」不會重複觸發，要先回中立（握拳 / 手離開）
 *  3. 直接換到「另一個方向」可以馬上觸發，不用先握拳
 *  4. 偵測短暫閃斷（少於 neutralFrames 幀）不會打斷計數
 *  5. rearm(expected)：遊戲開放作答時呼叫；若手已經比著 expected，會再觸發一次
 *     （提早比好、或一直維持同方向的情況），但不會讓「舊的錯誤方向」被重送
 */
export class GestureDebouncer {
  private candidate: Direction | null = null;
  private candidateCount = 0;
  private candidateSince = 0;
  private neutralCount = 0;
  private lockedDir: Direction | null = null;
  private rearmExpected: Direction | null = null;
  private config: GestureConfig;

  constructor(config: GestureConfig = DEFAULT_GESTURE_CONFIG) {
    this.config = config;
  }

  setConfig(config: GestureConfig) {
    this.config = config;
  }

  reset() {
    this.candidate = null;
    this.candidateCount = 0;
    this.neutralCount = 0;
    this.lockedDir = null;
    this.rearmExpected = null;
  }

  /** 開放作答時呼叫：若手已經比著 expected，允許它再觸發一次 */
  rearm(expected: Direction) {
    this.rearmExpected = expected;
    this.candidate = null;
    this.candidateCount = 0;
  }

  get isLocked() {
    return this.lockedDir !== null;
  }

  /**
   * @returns 觸發時回傳 { dir, holdMs }，holdMs = 從第一次看到此方向到觸發的時間（防抖造成的延遲）
   */
  push(reading: RawReading, now: number): { dir: Direction; holdMs: number } | null {
    if (reading.dir === null) {
      this.neutralCount += 1;
      if (this.neutralCount >= this.config.neutralFrames) {
        // 真的回到中立：解鎖
        this.lockedDir = null;
        this.rearmExpected = null;
        this.candidate = null;
        this.candidateCount = 0;
      }
      return null; // 短暫閃斷：保留 candidate 計數
    }

    this.neutralCount = 0;
    const dir = reading.dir;

    // 同一個方向剛觸發過：除非 rearm 指定要這個方向，否則忽略
    if (dir === this.lockedDir && dir !== this.rearmExpected) {
      this.candidate = null;
      this.candidateCount = 0;
      return null;
    }

    if (dir === this.candidate) {
      this.candidateCount += 1;
    } else {
      this.candidate = dir;
      this.candidateCount = 1;
      this.candidateSince = now;
    }

    if (this.candidateCount >= this.config.stableFrames) {
      this.lockedDir = dir;
      this.rearmExpected = null;
      this.candidate = null;
      this.candidateCount = 0;
      return { dir, holdMs: now - this.candidateSince };
    }
    return null;
  }
}