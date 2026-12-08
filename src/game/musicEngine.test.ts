/**
 * 小小指揮家 Maestro Lite - Music Engine & Rules
 */

export interface SongPhrase {
  dir: 'up' | 'down' | 'left' | 'right';
  melody: string;
  bass?: string;
}

export interface Song {
  id: string;
  name: string;
  composer: string;
  stars: number;
  bpm: number;
  endChord: string[];
  phrases: SongPhrase[];
  description?: string;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface DifficultyConfig {
  id: 'easy' | 'hard';
  label: string;
  color: string;
  /** 沒有音樂在播時（第一個樂句、或沒接上之後）的作答時間（秒） */
  timeLimit: number | null; // seconds
  perfectWithin: number;    // seconds (legacy, 現在改用 calcHitScore 的比例)
  wrongPenalty: number;
  /** 沒接上（樂句結束前沒比對）扣分 */
  timeoutPenalty: number;
  changeDirOnTimeout: boolean;
  showNext: boolean;
  /** 每個樂句最後多少比例的時間可以比（例如 0.6 = 後 60%） */
  cueFraction: number;
  tempo: number;
}

export const DIRS: Direction[] = ['up', 'down', 'left', 'right'];

export const ARROWS: Record<Direction, string> = {
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
};

export const DIR_NAMES: Record<Direction, string> = {
  up: '上',
  down: '下',
  left: '左',
  right: '右',
};

export const DIR_COLORS: Record<Direction, string> = {
  up: '#38bdf8',    // sky blue
  down: '#34d399',  // emerald
  left: '#f472b6',  // pink
  right: '#fbbf24', // amber
};

export const KEYBOARD_MAP: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  W: 'up',
  s: 'down',
  S: 'down',
  a: 'left',
  A: 'left',
  d: 'right',
  D: 'right',
};

export const DIFFS: Record<'easy' | 'hard', DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: '簡單',
    color: '#10b981',
    timeLimit: 3.0,
    perfectWithin: 2.0,
    wrongPenalty: 10,
    timeoutPenalty: 30,
    changeDirOnTimeout: false,
    showNext: true,
    cueFraction: 0.6,
    tempo: 0.95,
  },
  hard: {
    id: 'hard',
    label: '困難',
    color: '#ef4444',
    timeLimit: 2.0,
    perfectWithin: 0.8,
    wrongPenalty: 30,
    timeoutPenalty: 50,
    changeDirOnTimeout: true,
    showNext: false,
    cueFraction: 0.45,
    tempo: 1.15,
  },
};

export const SONGS: Song[] = [
  {
    id: 'elise',
    name: '給愛麗絲',
    composer: '貝多芬 Beethoven',
    stars: 2,
    bpm: 120, // 1 拍 = 八分音符；0.5 = 十六分音符
    endChord: ['A3', 'C4', 'E4', 'A4'],
    description: '浪漫深情的經典輪旋曲，耳熟能詳的鋼琴旋律。',
    phrases: [
      // A 段
      { dir: 'up',    melody: 'E5:0.5 D#5:0.5 E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5 A4:1 R:0.5 C4:0.5 E4:0.5 A4:0.5', bass: 'R:4 A2:0.5 E3:0.5 A3:0.5 R:1.5' },
      { dir: 'right', melody: 'B4:1 R:0.5 E4:0.5 G#4:0.5 B4:0.5 C5:1 R:0.5 E4:0.5 E5:0.5 D#5:0.5', bass: 'E2:0.5 E3:0.5 G#3:0.5 R:1.5 A2:0.5 E3:0.5 A3:0.5 R:1.5' },
      { dir: 'left',  melody: 'E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5 A4:1 R:0.5 C4:0.5 E4:0.5 A4:0.5', bass: 'R:3 A2:0.5 E3:0.5 A3:0.5 R:1.5' },
      { dir: 'down',  melody: 'B4:1 R:0.5 E4:0.5 C5:0.5 B4:0.5 A4:2 E5:0.5 D#5:0.5', bass: 'E2:0.5 E3:0.5 G#3:0.5 R:1.5 A2:0.5 E3:0.5 A3:2' },
      // A 段反覆
      { dir: 'right', melody: 'E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5 A4:1 R:0.5 C4:0.5 E4:0.5 A4:0.5', bass: 'R:3 A2:0.5 E3:0.5 A3:0.5 R:1.5' },
      { dir: 'up',    melody: 'B4:1 R:0.5 E4:0.5 G#4:0.5 B4:0.5 C5:1 R:0.5 E4:0.5 E5:0.5 D#5:0.5', bass: 'E2:0.5 E3:0.5 G#3:0.5 R:1.5 A2:0.5 E3:0.5 A3:0.5 R:1.5' },
      { dir: 'down',  melody: 'E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5 A4:1 R:0.5 C4:0.5 E4:0.5 A4:0.5', bass: 'R:3 A2:0.5 E3:0.5 A3:0.5 R:1.5' },
      { dir: 'left',  melody: 'B4:1 R:0.5 E4:0.5 C5:0.5 B4:0.5 A4:1 R:0.5 B4:0.5 C5:0.5 D5:0.5', bass: 'E2:0.5 E3:0.5 G#3:0.5 R:1.5 A2:0.5 E3:0.5 A3:0.5 R:1.5' },
      // B 段
      { dir: 'up',    melody: 'E5:1.5 G4:0.5 F5:0.5 E5:0.5 D5:1.5 F4:0.5 E5:0.5 D5:0.5', bass: 'C3:0.5 G3:0.5 C4:0.5 R:1.5 G2:0.5 G3:0.5 B3:0.5 R:1.5' },
      { dir: 'right', melody: 'C5:1.5 E4:0.5 D5:0.5 C5:0.5 B4:1 R:0.5 E4:0.5 E5:0.5 D#5:0.5', bass: 'A2:0.5 E3:0.5 A3:0.5 R:1.5 E2:0.5 E3:0.5 E4:0.5 R:1.5' },
      // 回到 A 段收尾
      { dir: 'down',  melody: 'E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5 A4:1 R:0.5 C4:0.5 E4:0.5 A4:0.5', bass: 'R:3 A2:0.5 E3:0.5 A3:0.5 R:1.5' },
      { dir: 'left',  melody: 'B4:1 R:0.5 E4:0.5 C5:0.5 B4:0.5 A4:3', bass: 'E2:0.5 E3:0.5 G#3:0.5 R:1.5 A2:3' },
    ],
  },
  {
    id: 'canon',
    name: 'D大調卡農',
    composer: '帕海貝爾 Pachelbel',
    stars: 3,
    bpm: 96,
    endChord: ['D4', 'F#4', 'A4', 'D5'],
    description: '層層遞進的優美復調卡農，婚禮與盛典常客。',
    phrases: [
      { dir: 'up',    melody: 'F#5 E5 D5 C#5 B4 A4 B4 C#5', bass: 'D3 A2 B2 F#2 G2 D2 G2 A2' },
      { dir: 'down',  melody: 'D5 C#5 B4 A4 G4 F#4 G4 E4',  bass: 'D3 A2 B2 F#2 G2 D2 G2 A2' },
      { dir: 'left',  melody: 'D4:0.5 F#4:0.5 A4:0.5 G4:0.5 F#4:0.5 D4:0.5 F#4:0.5 E4:0.5 D4:0.5 B3:0.5 D4:0.5 A4:0.5 G4:0.5 B4:0.5 A4:0.5 G4:0.5', bass: 'D3 A2 B2 F#2 G2 D2 G2 A2' },
      { dir: 'right', melody: 'F#4:0.5 D4:0.5 E4:0.5 C#5:0.5 D5:0.5 F#5:0.5 A5:0.5 A4:0.5 B4:0.5 G4:0.5 A4:0.5 F#4:0.5 D4:0.5 D5:0.5 D5:0.75 C#5:0.25', bass: 'D3 A2 B2 F#2 G2 D2 G2 A2' },
      { dir: 'up',    melody: 'D5:0.5 C#5:0.5 D5:0.5 D4:0.5 C#4:0.5 A4:0.5 E4:0.5 F#4:0.5 D4:0.5 D5:0.5 C#5:0.5 B4:0.5 C#5:0.5 F#5:0.5 A5:0.5 B5:0.5', bass: 'D3 A2 B2 F#2 G2 D2 G2 A2' },
      { dir: 'left',  melody: 'G5:0.5 F#5:0.5 E5:0.5 G5:0.5 F#5:0.5 E5:0.5 D5:0.5 C#5:0.5 B4:0.5 A4:0.5 G4:0.5 F#4:0.5 E4:0.5 G4:0.5 F#4:0.5 E4:0.5', bass: 'D3 A2 B2 F#2 G2 D2 G2 A2' },
      { dir: 'down',  melody: 'D4:0.5 E4:0.5 F#4:0.5 G4:0.5 A4:0.5 E4:0.5 A4:0.5 G4:0.5 F#4:0.5 B4:0.5 A4:0.5 G4:0.5 A4:0.5 G4:0.5 F#4:0.5 E4:0.5', bass: 'D3 A2 B2 F#2 G2 D2 G2 A2' },
      { dir: 'right', melody: 'D4:0.5 B3:0.5 B4:0.5 C#5:0.5 D5:0.5 C#5:0.5 B4:0.5 A4:0.5 G4:0.5 F#4:0.5 E4:0.5 B4:0.5 A4:0.5 B4:0.5 A4:0.5 G4:0.5', bass: 'D3 A2 B2 F#2 G2 D2 G2 A2' },
      { dir: 'up',    melody: 'F#5 E5 D5 C#5 B4 A4 B4 C#5', bass: 'D3 A2 B2 F#2 G2 D2 G2 A2' },
      { dir: 'down',  melody: 'D5 C#5 B4 A4 G4 F#4 G4 E4',  bass: 'D3 A2 B2 F#2 G2 D2 G2 A2' },
      { dir: 'left',  melody: 'D5:4',                        bass: 'D3:4' },
    ],
  },
];

export interface ParsedNote {
  name: string;
  dur: number; // in beats
}

export function noteToMidi(name: string): number {
  const m = name.match(/^([A-G])(#|b)?(\d)$/);
  if (!m) throw new Error('音符格式錯誤：' + name);
  const baseMap: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const base = baseMap[m[1]];
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  const octave = parseInt(m[3], 10);
  return (octave + 1) * 12 + base + acc;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function parseNotes(str: string): ParsedNote[] {
  return str.trim().split(/\s+/).map(tok => {
    const [name, d] = tok.split(':');
    return { name, dur: d ? parseFloat(d) : 1 };
  });
}

export function randomOtherDir(current: Direction | 'none'): Direction {
  const opts = DIRS.filter(x => x !== current);
  return opts[Math.floor(Math.random() * opts.length)];
}

/**
 * 單次命中得分：從「可以比」開始計時，越晚比分數越少
 * @param reactionSec 從箭頭出現到比對的秒數
 * @param windowSec   這次可作答的總時間（通常 = 目前樂句剩餘長度）
 * @param combo       包含這一次的連擊數
 * @param clean       這一題是否沒比錯、沒超時過
 */
export function calcHitScore(
  reactionSec: number,
  windowSec: number,
  combo: number,
  clean: boolean,
): { points: number; base: number; perfect: boolean; ratio: number } {
  const ratio = windowSec > 0 ? Math.min(1, Math.max(0, reactionSec / windowSec)) : 1;
  const base = Math.round(100 - 70 * ratio); // 100（立刻）→ 30（最後一刻）
  const perfect = clean && ratio <= 0.3;
  const points = base + Math.max(0, combo - 1) * 10;
  return { points, base, perfect, ratio };
}

export function calculateMaxScore(phraseCount: number): number {
  let total = 0;
  for (let i = 0; i < phraseCount; i++) {
    total += 100 + i * 10;
  }
  return total;
}

export function calculateRank(score: number, maxScore: number): 'S' | 'A' | 'B' | 'C' {
  if (maxScore <= 0) return 'C';
  const ratio = score / maxScore;
  if (ratio >= 0.92) return 'S';
  if (ratio >= 0.78) return 'A';
  if (ratio >= 0.58) return 'B';
  return 'C';
}

export function getRankBadgeColor(rank: 'S' | 'A' | 'B' | 'C'): { text: string; bg: string; border: string } {
  switch (rank) {
    case 'S':
      return { text: '#fbbf24', bg: 'rgba(251, 191, 36, 0.15)', border: '#fbbf24' };
    case 'A':
      return { text: '#34d399', bg: 'rgba(52, 211, 153, 0.15)', border: '#34d399' };
    case 'B':
      return { text: '#38bdf8', bg: 'rgba(56, 189, 248, 0.15)', border: '#38bdf8' };
    case 'C':
    default:
      return { text: '#9ca3af', bg: 'rgba(156, 163, 175, 0.15)', border: '#9ca3af' };
  }
}

// In-memory fallback if localStorage is unavailable
const memoryStorage: Record<string, string> = {};

export function getBestScore(songId: string, diff: string): number {
  const key = `maestro_${songId}_${diff}`;
  try {
    if (typeof window !== 'undefined' && 'localStorage' in window) {
      const val = window.localStorage.getItem(key);
      if (val !== null) return parseInt(val, 10) || 0;
    }
  } catch {
    // fallback to memory
  }
  return parseInt(memoryStorage[key] || '0', 10) || 0;
}

export function setBestScore(songId: string, diff: string, score: number): boolean {
  const key = `maestro_${songId}_${diff}`;
  const current = getBestScore(songId, diff);
  if (score > current) {
    memoryStorage[key] = score.toString();
    try {
      if (typeof window !== 'undefined' && 'localStorage' in window) {
        window.localStorage.setItem(key, score.toString());
        return true;
      }
    } catch {
      // localStorage failed, memoryStorage is updated
    }
    return true;
  }
  return false;
}