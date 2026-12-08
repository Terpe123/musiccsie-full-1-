/**
 * 小小指揮家 Maestro Lite - Music Engine & Rules
 */

export interface SongPhrase {
  dir: 'up' | 'down' | 'left' | 'right';
  melody: string;
  bass?: string;
}

/** 一個小節：[主旋律, 低音]，音符格式同 parseNotes（例：'E5:0.5 D#5:0.5'） */
export type Measure = [melody: string, bass: string];

export interface Song {
  id: string;
  name: string;
  composer: string;
  stars: number;
  bpm: number;
  /** 每小節幾拍（給愛麗絲 3 拍 = 3/8 拍的三個八分音符；卡農 4 拍） */
  beatsPerMeasure: number;
  endChord: string[];
  /** 完整樂曲，一個小節一筆 */
  measures: Measure[];
  /** 依「標準」長度切好的樂句（相容用；遊戲中改用 buildPhrases） */
  phrases: SongPhrase[];
  description?: string;
}

/** 每次比完後播放的長度 */
export type PhraseLength = 'short' | 'normal' | 'long';
export const PHRASE_LENGTHS: Record<PhraseLength, { label: string; seconds: number }> = {
  short:  { label: '短', seconds: 3 },
  normal: { label: '標準', seconds: 5 },
  long:   { label: '長', seconds: 8 },
};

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

/* ------------------------------------------------------------------ *
 * 完整樂曲（一個小節一筆）
 * 給愛麗絲：3/8 拍，1 拍 = 八分音符，0.5 = 十六分音符
 *   結構：A A B A C A（C 段為簡化改編）
 * D 大調卡農：4/4 拍，1 拍 = 四分音符，低音固定 8 音循環
 * ------------------------------------------------------------------ */

// ---- 給愛麗絲 ----
const E_A: Measure = ['A4:1 R:0.5 C4:0.5 E4:0.5 A4:0.5', 'A2:0.5 E3:0.5 A3:0.5 R:1.5'];
const ELISE_A_BODY: Measure[] = [
  ['E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5', 'R:3'],
  E_A,
  ['B4:1 R:0.5 E4:0.5 G#4:0.5 B4:0.5', 'E2:0.5 E3:0.5 G#3:0.5 R:1.5'],
  ['C5:1 R:0.5 E4:0.5 E5:0.5 D#5:0.5', 'A2:0.5 E3:0.5 A3:0.5 R:1.5'],
  ['E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5', 'R:3'],
  E_A,
  ['B4:1 R:0.5 E4:0.5 C5:0.5 B4:0.5', 'E2:0.5 E3:0.5 G#3:0.5 R:1.5'],
];
const ELISE_END_REPEAT: Measure = ['A4:1 R:1 E5:0.5 D#5:0.5', 'A2:0.5 E3:0.5 A3:0.5 R:1.5'];
const ELISE_END_TO_B: Measure = ['A4:1 R:0.5 B4:0.5 C5:0.5 D5:0.5', 'A2:0.5 E3:0.5 A3:0.5 R:1.5'];
const ELISE_END_TO_C: Measure = ['A4:1 R:2', 'A2:0.5 E3:0.5 A3:0.5 R:1.5'];
const ELISE_END_FINAL: Measure = ['A4:3', 'A2:0.5 E3:0.5 A3:2'];

const ELISE_B: Measure[] = [
  ['E5:1.5 G4:0.5 F5:0.5 E5:0.5', 'C3:0.5 G3:0.5 C4:0.5 R:1.5'],
  ['D5:1.5 F4:0.5 E5:0.5 D5:0.5', 'G2:0.5 G3:0.5 B3:0.5 R:1.5'],
  ['C5:1.5 E4:0.5 D5:0.5 C5:0.5', 'A2:0.5 E3:0.5 A3:0.5 R:1.5'],
  ['B4:1 R:0.5 E4:0.5 E5:0.5 E4:0.5', 'E2:0.5 E3:0.5 R:2'],
  ['R:0.5 E5:0.5 E6:0.5 R:0.5 R:0.5 D#5:0.5', 'R:3'],
  ['E5:0.5 R:0.5 R:0.5 D#5:0.5 E5:0.5 D#5:0.5', 'R:3'],
];

const ELISE_C: Measure[] = [
  ['C5:2 F5:0.5 E5:0.5', 'F2:1 F3:1 A3:1'],
  ['E5:2 D5:1', 'F2:1 F3:1 Bb3:1'],
  ['Bb5:0.5 A5:0.5 A5:0.5 G5:0.5 F5:0.5 E5:0.5', 'F2:1 F3:1 A3:1'],
  ['D5:0.5 C5:0.5 Bb4:1 A4:1', 'F2:1 F3:1 Bb3:1'],
  ['A4:0.5 G4:0.5 A4:0.5 B4:0.5 C5:1', 'C3:1 E3:1 G3:1'],
  ['C5:2 D5:0.5 D#5:0.5', 'C3:1 E3:1 G3:1'],
  ['E5:2 E5:0.5 F5:0.5', 'C3:1 G3:1 C4:1'],
  ['A4:1 C5:2', 'F2:1 A2:1 C3:1'],
  ['D5:1.5 B4:0.5 C5:1', 'G2:1 B2:1 D3:1'],
  ['G5:0.5 G4:0.5 G5:0.5 A4:0.5 G5:0.5 B4:0.5', 'C3:3'],
  ['G5:0.5 C5:0.5 G5:0.5 D5:0.5 G5:0.5 E5:0.5', 'C3:3'],
  ['G5:0.5 C6:0.5 B5:0.5 A5:0.5 G5:0.5 F5:0.5', 'C3:3'],
  ['E5:0.5 D5:0.5 G5:0.5 F5:0.5 D5:0.5 C5:0.5', 'G2:3'],
  ['G5:0.5 G4:0.5 G5:0.5 A4:0.5 G5:0.5 B4:0.5', 'C3:3'],
  ['G5:0.5 C5:0.5 G5:0.5 D5:0.5 G5:0.5 E5:0.5', 'C3:3'],
  ['G5:0.5 C6:0.5 B5:0.5 A5:0.5 G5:0.5 F5:0.5', 'C3:3'],
  ['E5:0.5 D5:0.5 G5:0.5 F5:0.5 D5:0.5 C5:0.5', 'G2:3'],
  ['E5:0.5 F5:0.5 E5:0.5 D#5:0.5 E5:0.5 B4:0.5', 'E2:3'],
  ['E5:0.5 D#5:0.5 E5:0.5 B4:0.5 E5:0.5 D#5:0.5', 'E2:3'],
  ['E5:1.5 B4:0.5 E5:0.5 D#5:0.5', 'E2:3'],
  ['E5:1 R:1 E5:0.5 D#5:0.5', 'E2:1 R:2'],
];

const ELISE_MEASURES: Measure[] = [
  ['R:2 E5:0.5 D#5:0.5', 'R:3'], // 弱起拍
  ...ELISE_A_BODY, ELISE_END_REPEAT,   // A
  ...ELISE_A_BODY, ELISE_END_TO_B,     // A（反覆）→ B
  ...ELISE_B,                          // B
  ...ELISE_A_BODY, ELISE_END_TO_C,     // A → C
  ...ELISE_C,                          // C
  ...ELISE_A_BODY, ELISE_END_FINAL,    // A 收尾
];

// ---- D 大調卡農（每段變奏 2 小節，低音固定）----
const CANON_BASS_1 = 'D3 A2 B2 F#2';
const CANON_BASS_2 = 'G2 D2 G2 A2';
/** 一段 8 拍變奏 → 兩個 4 拍小節 */
function canonVar(bar1: string, bar2: string): Measure[] {
  return [[bar1, CANON_BASS_1], [bar2, CANON_BASS_2]];
}
const CANON_MEASURES: Measure[] = [
  ...canonVar('R:4', 'R:4'), // 大提琴前奏（只有低音）
  ...canonVar('F#5 E5 D5 C#5', 'B4 A4 B4 C#5'),
  ...canonVar('D5 C#5 B4 A4', 'G4 F#4 G4 E4'),
  ...canonVar('D4:0.5 F#4:0.5 A4:0.5 G4:0.5 F#4:0.5 D4:0.5 F#4:0.5 E4:0.5', 'D4:0.5 B3:0.5 D4:0.5 A4:0.5 G4:0.5 B4:0.5 A4:0.5 G4:0.5'),
  ...canonVar('F#4:0.5 D4:0.5 E4:0.5 C#5:0.5 D5:0.5 F#5:0.5 A5:0.5 A4:0.5', 'B4:0.5 G4:0.5 A4:0.5 F#4:0.5 D4:0.5 D5:0.5 D5:0.75 C#5:0.25'),
  ...canonVar('D5:0.5 C#5:0.5 D5:0.5 D4:0.5 C#4:0.5 A4:0.5 E4:0.5 F#4:0.5', 'D4:0.5 D5:0.5 C#5:0.5 B4:0.5 C#5:0.5 F#5:0.5 A5:0.5 B5:0.5'),
  ...canonVar('G5:0.5 F#5:0.5 E5:0.5 G5:0.5 F#5:0.5 E5:0.5 D5:0.5 C#5:0.5', 'B4:0.5 A4:0.5 G4:0.5 F#4:0.5 E4:0.5 G4:0.5 F#4:0.5 E4:0.5'),
  ...canonVar('D4:0.5 E4:0.5 F#4:0.5 G4:0.5 A4:0.5 E4:0.5 A4:0.5 G4:0.5', 'F#4:0.5 B4:0.5 A4:0.5 G4:0.5 A4:0.5 G4:0.5 F#4:0.5 E4:0.5'),
  ...canonVar('D4:0.5 B3:0.5 B4:0.5 C#5:0.5 D5:0.5 C#5:0.5 B4:0.5 A4:0.5', 'G4:0.5 F#4:0.5 E4:0.5 B4:0.5 A4:0.5 B4:0.5 A4:0.5 G4:0.5'),
  // 十六分音符段落
  ...canonVar(
    'F#5:0.5 D5:0.25 E5:0.25 F#5:0.5 D5:0.25 E5:0.25 F#5:0.25 A4:0.25 B4:0.25 C#5:0.25 D5:0.25 E5:0.25 F#5:0.25 G5:0.25',
    'F#5:0.5 D5:0.25 E5:0.25 F#5:0.5 F#4:0.25 G4:0.25 A4:0.25 B4:0.25 A4:0.25 G4:0.25 A4:0.25 F#4:0.25 G4:0.25 A4:0.25',
  ),
  ...canonVar(
    'G4:0.5 B4:0.25 A4:0.25 G4:0.5 F#4:0.25 E4:0.25 F#4:0.25 E4:0.25 D4:0.25 E4:0.25 F#4:0.25 G4:0.25 A4:0.25 B4:0.25',
    'G4:0.5 B4:0.25 A4:0.25 B4:0.5 C#5:0.25 D5:0.25 A4:0.25 B4:0.25 C#5:0.25 D5:0.25 E5:0.25 F#5:0.25 G5:0.25 A5:0.25',
  ),
  ...canonVar('F#5:1 D5:0.5 E5:0.5 F#5:1 E5:0.5 D5:0.5', 'E5:0.5 C#5:0.5 D5:0.5 E5:0.5 F#5:0.5 E5:0.5 D5:0.5 C#5:0.5'),
  ...canonVar('D5:1 B4:0.5 C#5:0.5 D5:1 D4:0.5 E4:0.5', 'F#4:0.5 G4:0.5 F#4:0.5 E4:0.5 F#4:0.5 D5:0.5 C#5:0.5 D5:0.5'),
  ...canonVar('B4:1 D5:0.5 C#5:0.5 B4:1 A4:0.5 G4:0.5', 'A4:0.5 G4:0.5 F#4:0.5 G4:0.5 A4:0.5 B4:0.5 C#5:0.5 D5:0.5'),
  ...canonVar('B4:1 D5:0.5 C#5:0.5 D5:1 C#5:0.5 B4:0.5', 'C#5:0.5 D5:0.5 E5:0.5 D5:0.5 C#5:0.5 D5:0.5 B4:0.5 C#5:0.5'),
  // 主題再現
  ...canonVar('F#5 E5 D5 C#5', 'B4 A4 B4 C#5'),
  ...canonVar('D5 C#5 B4 A4', 'G4 F#4 G4 E4'),
  ['D5:4', 'D3:4'],
];

/** 固定的方向序列（每次都一樣，最佳分數才有比較意義）；相鄰不重複 */
function directionSequence(seed: string, count: number): Direction[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const out: Direction[] = [];
  for (let i = 0; i < count; i++) {
    const opts = DIRS.filter(d => d !== out[i - 1]);
    out.push(opts[Math.floor(rand() * opts.length)]);
  }
  return out;
}

/** 一個小節幾秒（以簡單模式速度估算） */
export function measureSeconds(song: Pick<Song, 'bpm' | 'beatsPerMeasure'>, tempo = 0.95): number {
  return (song.beatsPerMeasure * 60) / (song.bpm * tempo);
}

/** 依「每次比後播放長度」把完整樂曲切成樂句，每個樂句 = 比一次 */
export function buildPhrases(
  song: Pick<Song, 'id' | 'bpm' | 'beatsPerMeasure' | 'measures'>,
  length: PhraseLength,
): SongPhrase[] {
  const per = Math.max(1, Math.round(PHRASE_LENGTHS[length].seconds / measureSeconds(song)));
  const groups: Measure[][] = [];
  for (let i = 0; i < song.measures.length; i += per) groups.push(song.measures.slice(i, i + per));
  // 最後一組太短（少於一半）就併入前一組，避免結尾只播一下下
  if (groups.length > 1 && groups[groups.length - 1].length < per / 2) {
    const last = groups.pop()!;
    groups[groups.length - 1].push(...last);
  }
  const dirs = directionSequence(`${song.id}-${length}`, groups.length);
  return groups.map((g, i) => ({
    dir: dirs[i],
    melody: g.map(m => m[0]).join(' '),
    bass: g.map(m => m[1]).join(' '),
  }));
}

function makeSong(s: Omit<Song, 'phrases'>): Song {
  return { ...s, phrases: buildPhrases(s, 'normal') };
}

export const SONGS: Song[] = [
  makeSong({
    id: 'elise',
    name: '給愛麗絲',
    composer: '貝多芬 Beethoven',
    stars: 2,
    bpm: 120,
    beatsPerMeasure: 3,
    endChord: ['A3', 'C4', 'E4', 'A4'],
    description: '浪漫深情的經典輪旋曲，耳熟能詳的鋼琴旋律。',
    measures: ELISE_MEASURES,
  }),
  makeSong({
    id: 'canon',
    name: 'D大調卡農',
    composer: '帕海貝爾 Pachelbel',
    stars: 3,
    bpm: 96,
    beatsPerMeasure: 4,
    endChord: ['D4', 'F#4', 'A4', 'D5'],
    description: '層層遞進的優美復調卡農，婚禮與盛典常客。',
    measures: CANON_MEASURES,
  }),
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