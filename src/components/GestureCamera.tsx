import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Camera, CameraOff, Download, Loader2 } from 'lucide-react';
import { ARROWS, DIR_COLORS, DIR_NAMES, type Direction } from '../game/musicEngine.ts';
import { GestureController, type GestureEvent, type GestureFrameInfo } from '../input/gestureController.ts';
import { makeConfig, type Landmark, type Sensitivity } from '../input/gestureClassifier.ts';

const LS_KEY = 'maestro-gesture-settings';
function loadSettings(): { sensitivity: Sensitivity } {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    return {
      sensitivity: ['stable', 'normal', 'sensitive'].includes(v.sensitivity) ? v.sensitivity : 'normal',
    };
  } catch {
    return { sensitivity: 'normal' };
  }
}

interface GestureCameraProps {
  /** 判定到方向時呼叫（App 會轉給 handleInput） */
  onDirection: (dir: Direction, e: GestureEvent) => void;
  /** 'menu' 小預覽，'game' 大畫面 */
  variant?: 'menu' | 'game';
}

export interface GestureCameraHandle {
  /** 若攝影機尚未開啟則開啟 */
  ensureStarted: () => void;
  /** 開放作答時呼叫：手已經比著 expected 也會觸發 */
  rearm: (expected: Direction) => void;
}

type Status = 'off' | 'loading' | 'on' | 'error';

// MediaPipe 手部骨架連線
const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

function drawHand(canvas: HTMLCanvasElement, landmarks: Landmark[] | null, color: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  if (!landmarks) return;

  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  for (const [a, b] of HAND_CONNECTIONS) {
    ctx.beginPath();
    ctx.moveTo(landmarks[a].x * w, landmarks[a].y * h);
    ctx.lineTo(landmarks[b].x * w, landmarks[b].y * h);
    ctx.stroke();
  }
  landmarks.forEach((p, i) => {
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, i === 8 ? 6 : 3, 0, Math.PI * 2);
    ctx.fillStyle = i === 5 || i === 8 ? color : '#ffffff';
    ctx.fill();
  });
  // 食指指向向量
  ctx.lineWidth = 4;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(landmarks[5].x * w, landmarks[5].y * h);
  ctx.lineTo(landmarks[8].x * w, landmarks[8].y * h);
  ctx.stroke();
}

export const GestureCamera = forwardRef<GestureCameraHandle, GestureCameraProps>(({ onDirection, variant = 'menu' }, ref) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<GestureController | null>(null);
  const onDirectionRef = useRef(onDirection);
  onDirectionRef.current = onDirection;

  const [settings, setSettings] = useState(loadSettings);
  const configRef = useRef(makeConfig('point', settings.sensitivity));
  useEffect(() => {
    const cfg = makeConfig('point', settings.sensitivity);
    configRef.current = cfg;
    controllerRef.current?.setConfig(cfg);
    try { localStorage.setItem(LS_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);

  const [status, setStatus] = useState<Status>('off');
  const [errorMsg, setErrorMsg] = useState('');
  const [info, setInfo] = useState<{ dir: Direction | null; conf: number; fps: number; inferMs: number; locked: boolean; hand: boolean }>({
    dir: null, conf: 0, fps: 0, inferMs: 0, locked: false, hand: false,
  });
  const [lastFired, setLastFired] = useState<Direction | null>(null);
  const logRef = useRef<GestureEvent[]>([]);
  const [logCount, setLogCount] = useState(0);
  const lastUiUpdate = useRef(0);

  const handleFrame = useCallback((f: GestureFrameInfo) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (canvas && video && video.videoWidth) {
      if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
      if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
      drawHand(canvas, f.landmarks, f.reading.dir ? DIR_COLORS[f.reading.dir] : '#94a3b8');
    }
    // UI 文字約 10 Hz 更新即可，避免 React 每幀重繪
    const now = performance.now();
    if (now - lastUiUpdate.current > 100) {
      lastUiUpdate.current = now;
      setInfo({
        dir: f.reading.dir,
        conf: f.reading.confidence,
        fps: f.fps,
        inferMs: f.inferMs,
        locked: f.locked,
        hand: !!f.landmarks,
      });
    }
  }, []);

  const handleDirection = useCallback((e: GestureEvent) => {
    logRef.current.push(e);
    setLogCount(logRef.current.length);
    setLastFired(e.dir);
    setTimeout(() => setLastFired(null), 250);
    onDirectionRef.current(e.dir, e);
  }, []);

  const start = useCallback(async () => {
    if (!videoRef.current) return;
    setStatus('loading');
    setErrorMsg('');
    try {
      if (!controllerRef.current) {
        controllerRef.current = new GestureController(
          { onDirection: handleDirection, onFrame: handleFrame },
          configRef.current,
        );
      }
      await controllerRef.current.start(videoRef.current);
      setStatus('on');
    } catch (err) {
      console.error(err);
      const name = (err as DOMException)?.name;
      setErrorMsg(
        name === 'NotAllowedError'
          ? '攝影機權限被拒絕，請在網址列旁允許攝影機'
          : name === 'NotFoundError'
            ? '找不到攝影機'
            : '手勢模型載入失敗，請檢查網路後重試',
      );
      controllerRef.current?.stop();
      setStatus('error');
    }
  }, [handleDirection, handleFrame]);

  const stop = useCallback(() => {
    controllerRef.current?.stop();
    canvasRef.current?.getContext('2d')?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    setStatus('off');
  }, []);

  useEffect(() => () => controllerRef.current?.dispose(), []);

  const statusRef = useRef<Status>(status);
  statusRef.current = status;
  useImperativeHandle(ref, () => ({
    ensureStarted: () => {
      if (statusRef.current === 'off' || statusRef.current === 'error') start();
    },
    rearm: (expected: Direction) => controllerRef.current?.rearm(expected),
  }), [start]);

  /** 匯出觸發紀錄 CSV（專題評估用：方向、信心值、防抖延遲） */
  const downloadLog = () => {
    const rows = [`# sensitivity=${settings.sensitivity}`, 'index,time_ms,direction,confidence,hold_ms'];
    logRef.current.forEach((e, i) =>
      rows.push(`${i + 1},${e.at.toFixed(1)},${e.dir},${e.confidence.toFixed(3)},${e.holdMs.toFixed(1)}`),
    );
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gesture-log-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isOn = status === 'on';

  return (
    <div className={`w-full rounded-2xl border border-amber-400/30 bg-slate-950/70 backdrop-blur-md shadow-xl overflow-hidden text-xs ${variant === 'game' ? 'max-w-xl' : ''}`}>
      <div
        className="relative bg-black mx-auto"
        style={{
          display: isOn || status === 'loading' ? 'block' : 'none',
          height: variant === 'game' ? 'min(34vh, 300px)' : '180px',
          aspectRatio: '4 / 3',
          maxWidth: '100%',
        }}
      >
        {/* 鏡像顯示，像照鏡子一樣 */}
        <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" style={{ transform: 'scaleX(-1)' }} />
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full object-cover" style={{ transform: 'scaleX(-1)' }} />
        {status === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-amber-300 bg-black/60">
            <Loader2 className="w-4 h-4 animate-spin" /> 載入手勢模型中…
          </div>
        )}
        {isOn && (
          <div
            className="absolute top-2 left-2 px-3 py-1 rounded-full font-black text-3xl leading-none transition-all"
            style={{
              color: info.dir ? DIR_COLORS[info.dir] : '#64748b',
              background: lastFired ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.55)',
            }}
          >
            {info.dir ? ARROWS[info.dir] : '・'}
          </div>
        )}
      </div>

      <div className="p-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-serif font-bold text-amber-300 text-sm">🖐 手勢指揮</span>
          {isOn || status === 'loading' ? (
            <button type="button" onClick={stop} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 cursor-pointer">
              <CameraOff className="w-3.5 h-3.5" /> 關閉
            </button>
          ) : (
            <button type="button" onClick={start} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer">
              <Camera className="w-3.5 h-3.5" /> 開啟攝影機
            </button>
          )}
        </div>

        {status === 'error' && <p className="text-rose-300">{errorMsg}</p>}
        {status === 'off' && (
          <p className="text-slate-300 text-left">
            本遊戲使用攝影機手勢操作，按「開啟攝影機」先試試看，或直接開始演奏會自動開啟。
          </p>
        )}
        {variant === 'menu' && (
          <p className="text-slate-400 text-left">
            伸出<b className="text-amber-300">食指</b>指向上下左右，可以直接換方向；
            同一個方向連續兩次時，中間先<b className="text-amber-300">握拳</b>一下。
            畫面中間出現箭頭、聽到「叮」才是要比的時候（手可以先比著等）。
          </p>
        )}

        {/* 靈敏度 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Segmented
            label="靈敏度"
            value={settings.sensitivity}
            options={[['stable', '穩定'], ['normal', '標準'], ['sensitive', '靈敏']]}
            onChange={(sensitivity) => setSettings((s) => ({ ...s, sensitivity: sensitivity as Sensitivity }))}
          />
        </div>

        {isOn && (
          <>
            <div className="grid grid-cols-2 gap-x-2 text-slate-300 font-mono">
              <span>FPS {info.fps}</span>
              <span>推論 {info.inferMs.toFixed(0)}ms</span>
              <span>{info.hand ? (info.dir ? `${DIR_NAMES[info.dir]} ${(info.conf * 100).toFixed(0)}%` : '中立') : '未偵測到手'}</span>
              <span className={info.locked ? 'text-amber-300' : 'text-emerald-300'}>{info.locked ? '已送出' : '就緒'}</span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span>已觸發 {logCount} 次</span>
              <button type="button" onClick={downloadLog} disabled={!logCount} className="flex items-center gap-1 hover:text-amber-300 disabled:opacity-40 cursor-pointer">
                <Download className="w-3 h-3" /> 匯出 CSV
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
});

GestureCamera.displayName = 'GestureCamera';

function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<[string, string]>;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <span className="text-slate-400">{label}</span>
      <div className="flex rounded-lg bg-slate-800/80 p-0.5">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
              value === v ? 'bg-amber-400 text-slate-900 font-bold' : 'text-slate-300 hover:text-white'
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}