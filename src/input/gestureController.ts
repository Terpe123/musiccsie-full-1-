/**
 * 攝影機 + MediaPipe HandLandmarker 控制器
 *
 * 職責：影像 → 21 個手部關鍵點 → (gestureClassifier) → Direction
 * 對外只輸出方向事件與除錯資訊，不知道遊戲邏輯。
 */

import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { Direction } from '../game/musicEngine.ts';
import {
  classifyFrame,
  GestureDebouncer,
  DEFAULT_GESTURE_CONFIG,
  type GestureConfig,
  type Landmark,
  type RawReading,
} from './gestureClassifier.ts';

// wasm 與模型從 CDN 載入（版本需與 package.json 的 @mediapipe/tasks-vision 一致）
const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export interface GestureFrameInfo {
  landmarks: Landmark[] | null;
  reading: RawReading;
  locked: boolean;
  fps: number;
  /** 單幀推論耗時 (ms) */
  inferMs: number;
}

export interface GestureEvent {
  dir: Direction;
  confidence: number;
  /** 防抖等待時間 (ms) */
  holdMs: number;
  /** 觸發時間 performance.now() */
  at: number;
}

export interface GestureControllerCallbacks {
  onDirection: (e: GestureEvent) => void;
  onFrame?: (info: GestureFrameInfo) => void;
}

export class GestureController {
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private rafId: number | null = null;
  private lastVideoTime = -1;
  private debouncer: GestureDebouncer;
  private config: GestureConfig;
  private callbacks: GestureControllerCallbacks;
  private frameTimes: number[] = [];
  private running = false;

  constructor(callbacks: GestureControllerCallbacks, config: GestureConfig = DEFAULT_GESTURE_CONFIG) {
    this.callbacks = callbacks;
    this.config = config;
    this.debouncer = new GestureDebouncer(config);
  }

  setCallbacks(callbacks: GestureControllerCallbacks) {
    this.callbacks = callbacks;
  }

  setConfig(config: GestureConfig) {
    this.config = config;
    this.debouncer.setConfig(config);
  }

  /** 遊戲開放作答時呼叫：手已經比著正確方向也能觸發 */
  rearm(expected: Direction) {
    this.debouncer.rearm(expected);
  }

  /** 載入模型（第一次約 1~3 秒） */
  private async loadModel(): Promise<HandLandmarker> {
    if (this.landmarker) return this.landmarker;
    const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
    const make = (delegate: 'GPU' | 'CPU') =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    try {
      this.landmarker = await make('GPU');
    } catch (e) {
      console.warn('GPU delegate 失敗，改用 CPU：', e);
      this.landmarker = await make('CPU');
    }
    return this.landmarker;
  }

  /** 開啟攝影機並開始辨識 */
  async start(video: HTMLVideoElement): Promise<void> {
    if (this.running) return;
    this.video = video;

    const [landmarker, stream] = await Promise.all([
      this.loadModel(),
      navigator.mediaDevices.getUserMedia({
        // 解析度不必高（推論較快），幀率盡量高（降低延遲），攝影機不支援 60 會自動退回 30
        video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 }, facingMode: 'user' },
        audio: false,
      }),
    ]);
    this.landmarker = landmarker;
    this.stream = stream;
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();

    this.running = true;
    this.debouncer.reset();
    this.loop();
  }

  stop() {
    this.running = false;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    this.lastVideoTime = -1;
    this.frameTimes = [];
  }

  /** 完全釋放（含模型） */
  dispose() {
    this.stop();
    this.landmarker?.close();
    this.landmarker = null;
  }

  private loop = () => {
    if (!this.running || !this.video || !this.landmarker) return;
    const video = this.video;

    if (video.readyState >= 2 && video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = video.currentTime;
      const now = performance.now();

      const t0 = performance.now();
      const result = this.landmarker.detectForVideo(video, now);
      const inferMs = performance.now() - t0;

      const landmarks = (result.landmarks?.[0] as Landmark[] | undefined) ?? null;
      const reading = classifyFrame(landmarks, this.config);
      const fired = this.debouncer.push(reading, now);

      this.frameTimes.push(now);
      while (this.frameTimes.length && now - this.frameTimes[0] > 1000) this.frameTimes.shift();

      this.callbacks.onFrame?.({
        landmarks,
        reading,
        locked: this.debouncer.isLocked,
        fps: this.frameTimes.length,
        inferMs,
      });

      if (fired) {
        this.callbacks.onDirection({
          dir: fired.dir,
          confidence: reading.confidence,
          holdMs: fired.holdMs,
          at: now,
        });
      }
    }

    this.rafId = requestAnimationFrame(this.loop);
  };
}