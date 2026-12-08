/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  SONGS,
  DIFFS,
  ARROWS,
  DIR_NAMES,
  DIR_COLORS,
  Song,
  SongPhrase,
  Direction,
  DifficultyConfig,
  randomOtherDir,
  calcHitScore,
  buildPhrases,
  PHRASE_LENGTHS,
  PhraseLength,
  getBestScore,
  setBestScore,
} from './game/musicEngine.ts';
import { soundService } from './game/soundService.ts';
import { HeaderNav } from './components/HeaderNav.tsx';
import { SongSelection } from './components/SongSelection.tsx';
import { DifficultySelector } from './components/DifficultySelector.tsx';
import { OrchestraStage } from './components/OrchestraStage.tsx';
import { HUD } from './components/HUD.tsx';
import { ResultModal } from './components/ResultModal.tsx';
import { GestureCamera, type GestureCameraHandle } from './components/GestureCamera.tsx';
import { Play, Sparkles } from 'lucide-react';

type Screen = 'menu' | 'game' | 'result';
/**
 * countdown：倒數
 * preview  ：樂句演奏中，還不能比（左上角預告下一個方向）
 * waiting  ：🎯 現在比！箭頭出現在中間，開始計時
 * queued   ：已經比對了，等目前樂句結束後無縫接上
 * playing  ：最後一個樂句演奏中，不再接受輸入
 * done     ：結束
 */
type GameState = 'countdown' | 'preview' | 'waiting' | 'queued' | 'playing' | 'done';

export default function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [selectedSongId, setSelectedSongId] = useState<string>(SONGS[0].id);
  const [selectedDiffKey, setSelectedDiffKey] = useState<'easy' | 'hard'>('easy');
  const [randomDirections, setRandomDirections] = useState<boolean>(false);
  /** 每次比完後播放的長度（短 / 標準 / 長） */
  const [phraseLength, setPhraseLength] = useState<PhraseLength>(() => {
    try {
      const v = localStorage.getItem('maestro-phrase-length');
      return v === 'short' || v === 'long' ? v : 'normal';
    } catch {
      return 'normal';
    }
  });
  useEffect(() => {
    try { localStorage.setItem('maestro-phrase-length', phraseLength); } catch { /* ignore */ }
  }, [phraseLength]);
  const phraseLengthRef = useRef<PhraseLength>(phraseLength);
  phraseLengthRef.current = phraseLength;

  // Active game display state
  const [gameState, setGameState] = useState<GameState>('countdown');
  const [score, setScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [maxCombo, setMaxCombo] = useState<number>(0);
  const [perfectCount, setPerfectCount] = useState<number>(0);
  const [goodCount, setGoodCount] = useState<number>(0);
  const [wrongCount, setWrongCount] = useState<number>(0);
  const [timeoutCount, setTimeoutCount] = useState<number>(0);

  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [phrases, setPhrases] = useState<SongPhrase[]>([]);
  const [phraseResults, setPhraseResults] = useState<Array<'done' | 'flawed' | null>>([]);

  // Arrow & feedback state
  const [displayArrow, setDisplayArrow] = useState<string>('3');
  const [arrowColor, setArrowColor] = useState<string>('#ffffff');
  const [animClass, setAnimClass] = useState<string>('');
  const [feedback, setFeedback] = useState<{ text: string; color: string } | null>(null);
  const [activeInputPad, setActiveInputPad] = useState<Direction | null>(null);
  const cameraRef = useRef<GestureCameraHandle>(null);
  const [statusMessage, setStatusMessage] = useState<string>('樂團就位，準備開始…');
  const [timeRatio, setTimeRatio] = useState<number>(1);

  // Result state
  const [isNewBest, setIsNewBest] = useState<boolean>(false);
  const [bestRecord, setBestRecord] = useState<number>(0);

  // Persistent refs to avoid closure stalls & endless re-render cascades
  const gameStateRef = useRef<GameState>('countdown');
  const currentIdxRef = useRef<number>(0);
  const phrasesRef = useRef<SongPhrase[]>([]);
  const phraseCleanRef = useRef<boolean>(true);
  const scoreRef = useRef<number>(0);
  const comboRef = useRef<number>(0);
  const maxComboRef = useRef<number>(0);
  const perfectRef = useRef<number>(0);
  const goodRef = useRef<number>(0);
  const wrongRef = useRef<number>(0);
  const timeoutRef = useRef<number>(0);

  const promptTimeRef = useRef<number>(0);
  /** 這一題的作答截止時間（performance.now 毫秒） */
  const deadlineRef = useRef<number>(0);
  /** 目前演奏中的樂句結束時間（performance.now 毫秒），0 = 沒有音樂在播 */
  const phraseEndAtRef = useRef<number>(0);
  const musicEndIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const missRef = useRef<() => void>(() => {});
  const [musicPlaying, setMusicPlaying] = useState<boolean>(false);
  /** 左上角預告的下一個方向（只在 preview 時顯示） */
  const [previewDir, setPreviewDir] = useState<Direction | null>(null);
  /** 「現在比！」提示閃光 */
  const [cueFlash, setCueFlash] = useState<boolean>(false);
  const cueIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timeoutIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextPhraseIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autostartedRef = useRef<boolean>(false);

  // Keep refs in sync with selected song and diff
  const currentSongRef = useRef<Song>(SONGS[0]);
  const currentDiffRef = useRef<DifficultyConfig>(DIFFS.easy);

  const currentSong = SONGS.find(s => s.id === selectedSongId) || SONGS[0];
  const currentDiff = DIFFS[selectedDiffKey];

  useEffect(() => {
    currentSongRef.current = currentSong;
  }, [currentSong]);

  useEffect(() => {
    currentDiffRef.current = currentDiff;
  }, [currentDiff]);

  // Animation trigger helper
  const triggerAnim = (type: 'animate-pop' | 'animate-shake') => {
    setAnimClass('');
    requestAnimationFrame(() => {
      setAnimClass(type);
    });
  };

  const showFeedbackMsg = (text: string, color: string) => {
    setFeedback({ text, color });
    triggerAnim('animate-pop');
  };

  // Cleanup helper
  const cleanupGame = useCallback(() => {
    if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);
    if (nextPhraseIdRef.current) clearTimeout(nextPhraseIdRef.current);
    if (musicEndIdRef.current) clearTimeout(musicEndIdRef.current);
    if (cueIdRef.current) clearTimeout(cueIdRef.current);
    phraseEndAtRef.current = 0;
    setPreviewDir(null);
    setCueFlash(false);
    setMusicPlaying(false);
    soundService.stopAll();
  }, []);

  // Finalize game when all phrases finish
  const finalizeGame = useCallback(() => {
    gameStateRef.current = 'done';
    setGameState('done');
    cleanupGame();

    const activeSong = currentSongRef.current;
    const activeDiff = currentDiffRef.current;
    soundService.playEndChord(activeSong.endChord);

    const finalScore = scoreRef.current;
    const recordId = `${activeSong.id}-${phraseLengthRef.current}`; // 不同長度分開記錄
    const prevBest = getBestScore(recordId, activeDiff.id);
    // 負分 = 演奏失敗，不列入最佳紀錄
    const newRecord = finalScore >= 0 && finalScore > prevBest;

    if (newRecord) {
      setBestScore(recordId, activeDiff.id, finalScore);
      setIsNewBest(true);
      setBestRecord(finalScore);
    } else {
      setIsNewBest(false);
      setBestRecord(prevBest);
    }

    setScreen('result');
  }, [cleanupGame]);

  /** 設定這一題的截止時間，到了沒比對就算「沒接上」 */
  const armDeadline = (deadlineAt: number) => {
    deadlineRef.current = deadlineAt;
    if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);
    timeoutIdRef.current = setTimeout(() => missRef.current(), Math.max(0, deadlineAt - performance.now()));
  };

  /** 沒接上：樂句結束了還沒比對（或沒音樂時超過作答時間） */
  const handleMiss = useCallback(() => {
    if (gameStateRef.current !== 'waiting') return;

    soundService.playBuzzer();
    timeoutRef.current += 1;
    setTimeoutCount(timeoutRef.current);

    comboRef.current = 0;
    setCombo(0);
    phraseCleanRef.current = false;

    const activeDiff = currentDiffRef.current;
    // 允許變成負分，最後低於 0 = 演奏失敗
    scoreRef.current -= activeDiff.timeoutPenalty;
    setScore(scoreRef.current);

    let msg = `沒接上！ -${activeDiff.timeoutPenalty}`;
    const p = phrasesRef.current[currentIdxRef.current];

    if (activeDiff.changeDirOnTimeout && p) {
      const newDir = randomOtherDir(p.dir);
      p.dir = newDir;
      setDisplayArrow(ARROWS[newDir]);
      setArrowColor(DIR_COLORS[newDir]);
      cameraRef.current?.rearm(newDir);
      msg += ' 方向換了！';
    }

    setStatusMessage(`音樂停了！快比「${DIR_NAMES[p.dir]}」`);
    showFeedbackMsg(msg, '#ef4444');
    triggerAnim('animate-shake');

    // 音樂已停，重新給一段作答時間；再沒接上會繼續扣分
    promptTimeRef.current = performance.now();
    armDeadline(promptTimeRef.current + (activeDiff.timeLimit ?? 3) * 1000);
  }, []);
  missRef.current = handleMiss;

  // Display next prompt（從這一刻開始計時）
  const nextPrompt = useCallback((idx: number) => {
    const phraseList = phrasesRef.current;
    if (idx >= phraseList.length) return;

    currentIdxRef.current = idx;
    setCurrentIdx(idx);
    phraseCleanRef.current = true;

    const p = phraseList[idx];
    setPreviewDir(null);
    setDisplayArrow(ARROWS[p.dir]);
    setArrowColor(DIR_COLORS[p.dir]);
    triggerAnim('animate-pop');

    // 🎯 明確提示：叮一聲 + 外框閃光 + 中間出現箭頭
    soundService.playCountdownBeep(1);
    setCueFlash(true);
    setTimeout(() => setCueFlash(false), 450);

    const now = performance.now();
    const musicOn = phraseEndAtRef.current > now + 50;
    setStatusMessage(`🎯 現在比！「${DIR_NAMES[p.dir]}」${musicOn ? '・樂句結束前接上' : ''}`);
    gameStateRef.current = 'waiting';
    setGameState('waiting');
    promptTimeRef.current = now;
    // 手已經比著正確方向（提早比好）也算數
    cameraRef.current?.rearm(p.dir);

    // 有音樂在播：截止 = 目前樂句結束；沒有音樂（第一題）：用難度的作答時間
    const activeDiff = currentDiffRef.current;
    armDeadline(musicOn ? phraseEndAtRef.current : now + (activeDiff.timeLimit ?? 3) * 1000);
  }, []);

  /** 開始演奏第 idx 個樂句，並立刻開放下一題 */
  const startPhrase = useCallback((idx: number) => {
    const phraseList = phrasesRef.current;
    const p = phraseList[idx];
    if (!p) return;

    const activeDiff = currentDiffRef.current;
    const activeSong = currentSongRef.current;
    const duration = soundService.playPhrase(p, activeSong.bpm * activeDiff.tempo, DIR_COLORS[p.dir]);
    const endAt = performance.now() + duration * 1000;
    phraseEndAtRef.current = endAt;
    setMusicPlaying(true);

    if (musicEndIdRef.current) clearTimeout(musicEndIdRef.current);
    musicEndIdRef.current = setTimeout(() => {
      // 若下一個樂句已經接上，phraseEndAtRef 會被更新成更晚的時間
      if (performance.now() >= phraseEndAtRef.current - 5) setMusicPlaying(false);
    }, duration * 1000);

    if (idx + 1 < phraseList.length) {
      // 先「預告」：中間不顯示方向，左上角顯示下一個；樂句後段才開放比
      const nextP = phraseList[idx + 1];
      gameStateRef.current = 'preview';
      setGameState('preview');
      setDisplayArrow('♪');
      setArrowColor('#64748b');
      setPreviewDir(activeDiff.showNext ? nextP.dir : null);
      setStatusMessage('♪ 演奏中・看到中間出現箭頭再比');

      const openAfterMs = duration * 1000 * (1 - activeDiff.cueFraction);
      if (cueIdRef.current) clearTimeout(cueIdRef.current);
      cueIdRef.current = setTimeout(() => nextPrompt(idx + 1), openAfterMs);
    } else {
      // 最後一個樂句：播完就結算
      gameStateRef.current = 'playing';
      setGameState('playing');
      setDisplayArrow('♪');
      setArrowColor('#fbbf24');
      setPreviewDir(null);
      setStatusMessage('♪ 最後樂章，完美收尾…');
      if (nextPhraseIdRef.current) clearTimeout(nextPhraseIdRef.current);
      nextPhraseIdRef.current = setTimeout(finalizeGame, duration * 1000);
    }
  }, [finalizeGame, nextPrompt]);

  // Countdown routine (3 -> 2 -> 1 -> Go)
  const runCountdown = useCallback((count: number) => {
    if (count <= 0) {
      nextPrompt(0);
      return;
    }

    setDisplayArrow(count.toString());
    setArrowColor('#fbbf24');
    triggerAnim('animate-pop');
    soundService.playCountdownBeep(count);

    nextPhraseIdRef.current = setTimeout(() => {
      runCountdown(count - 1);
    }, 700);
  }, [nextPrompt]);

  // Start / Restart game
  const handleStartGame = useCallback(() => {
    cleanupGame();
    cameraRef.current?.ensureStarted(); // 開始演奏時自動開啟攝影機

    const activeSong = currentSongRef.current;
    soundService.setSong(activeSong.id);
    let prevDir: Direction | 'none' = 'none';
    const preparedPhrases: SongPhrase[] = buildPhrases(activeSong, phraseLengthRef.current).map(p => {
      const dir = randomDirections ? randomOtherDir(prevDir) : p.dir;
      prevDir = dir;
      return { ...p, dir };
    });

    phrasesRef.current = preparedPhrases;
    currentIdxRef.current = 0;
    phraseCleanRef.current = true;
    scoreRef.current = 0;
    comboRef.current = 0;
    maxComboRef.current = 0;
    perfectRef.current = 0;
    goodRef.current = 0;
    wrongRef.current = 0;
    timeoutRef.current = 0;
    gameStateRef.current = 'countdown';

    setPhrases(preparedPhrases);
    setPhraseResults(new Array(preparedPhrases.length).fill(null));
    setCurrentIdx(0);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setPerfectCount(0);
    setGoodCount(0);
    setWrongCount(0);
    setTimeoutCount(0);
    setFeedback(null);
    setStatusMessage('樂團就位，倒數開始…');
    setGameState('countdown');
    setScreen('game');

    runCountdown(3);
  }, [cleanupGame, randomDirections, runCountdown]);

  // Input processing（手勢 → 這裡）
  const handleInput = useCallback((dir: Direction) => {
    setActiveInputPad(dir);
    setTimeout(() => setActiveInputPad(null), 140);

    if (gameStateRef.current === 'preview') {
      // 還沒開放：不扣分，只提醒
      showFeedbackMsg('還沒到喔，等中間出現箭頭！（手可以先比著）', '#94a3b8');
      return;
    }
    if (gameStateRef.current !== 'waiting') return;

    const thisIdx = currentIdxRef.current;
    const currentPhrase = phrasesRef.current[thisIdx];
    if (!currentPhrase) return;

    const activeDiff = currentDiffRef.current;

    if (dir === currentPhrase.dir) {
      if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);

      const now = performance.now();
      const reactionSec = (now - promptTimeRef.current) / 1000;
      const windowSec = (deadlineRef.current - promptTimeRef.current) / 1000;

      comboRef.current += 1;
      const currentCombo = comboRef.current;
      maxComboRef.current = Math.max(maxComboRef.current, currentCombo);

      const wasClean = phraseCleanRef.current;
      const { points, perfect } = calcHitScore(reactionSec, windowSec, currentCombo, wasClean);
      scoreRef.current += points;

      setScore(scoreRef.current);
      setCombo(currentCombo);
      setMaxCombo(maxComboRef.current);

      if (perfect) {
        perfectRef.current += 1;
        setPerfectCount(perfectRef.current);
        showFeedbackMsg(`PERFECT! +${points}`, '#fbbf24');
      } else {
        goodRef.current += 1;
        setGoodCount(goodRef.current);
        showFeedbackMsg(`GOOD +${points}`, '#34d399');
      }

      setPhraseResults(prev => {
        const next = [...prev];
        next[thisIdx] = wasClean ? 'done' : 'flawed';
        return next;
      });

      const msLeft = phraseEndAtRef.current - now;
      if (msLeft > 20) {
        // 上一個樂句還在播：排隊，在樂句結束的瞬間無縫接上
        gameStateRef.current = 'queued';
        setGameState('queued');
        setStatusMessage('✓ 接上了！樂句銜接中…');
        setDisplayArrow('✓');
        setArrowColor('#34d399');
        if (nextPhraseIdRef.current) clearTimeout(nextPhraseIdRef.current);
        nextPhraseIdRef.current = setTimeout(() => startPhrase(thisIdx), msLeft);
      } else {
        // 沒有音樂在播（第一題、或沒接上之後）：立刻演奏
        startPhrase(thisIdx);
      }
    } else {
      // Wrong direction（允許負分）
      soundService.playBuzzer();
      wrongRef.current += 1;
      setWrongCount(wrongRef.current);

      comboRef.current = 0;
      setCombo(0);
      phraseCleanRef.current = false;
      triggerAnim('animate-shake');

      if (activeDiff.wrongPenalty > 0) {
        scoreRef.current -= activeDiff.wrongPenalty;
        setScore(scoreRef.current);
        showFeedbackMsg(`方向錯了！ -${activeDiff.wrongPenalty}`, '#ef4444');
      } else {
        showFeedbackMsg('方向錯了，再試一次！', '#f87171');
      }
    }
  }, [startPhrase]);

  // 開發模式測試用：在 console 輸入 __maestroInput('up') 模擬手勢（正式版不會有）
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __maestroInput?: (d: Direction) => void }).__maestroInput = handleInput;
  }, [handleInput]);

  // Return to menu
  const handleBackToMenu = useCallback(() => {
    cleanupGame();
    gameStateRef.current = 'done';
    setGameState('done');
    setScreen('menu');
  }, [cleanupGame]);

  // Handle URL ?autostart=1 on initial mount
  useEffect(() => {
    if (autostartedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      autostartedRef.current = true;
      handleStartGame();
    }
  }, [handleStartGame]);

  // Keyboard navigation & controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }

      if (e.key === 'Escape') {
        handleBackToMenu();
        return;
      }

      if (e.key === 'Enter') {
        if (screen === 'menu' || screen === 'result') {
          handleStartGame();
          return;
        }
      }

      if ((e.key === 'r' || e.key === 'R') && screen !== 'menu') {
        handleStartGame();
        return;
      }

    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleBackToMenu, handleStartGame, screen]);

  // Gesture (camera) input -> the only way to play
  const screenRef = useRef<Screen>(screen);
  screenRef.current = screen;
  const handleInputRef = useRef(handleInput);
  handleInputRef.current = handleInput;
  const handleGestureDirection = useCallback((dir: Direction) => {
    if (screenRef.current === 'game') handleInputRef.current(dir);
  }, []);

  // 作答時間條：從箭頭出現到截止（通常 = 目前樂句結束）
  useEffect(() => {
    if (screen !== 'game' || gameState !== 'waiting') {
      setTimeRatio(1);
      return;
    }

    const interval = setInterval(() => {
      const total = deadlineRef.current - promptTimeRef.current;
      const left = deadlineRef.current - performance.now();
      setTimeRatio(total > 0 ? Math.max(0, left / total) : 0);
    }, 40);

    return () => clearInterval(interval);
  }, [gameState, screen]);

  return (
    <div className="min-h-screen flex flex-col justify-between text-slate-100 font-sans">
      <HeaderNav onBackToMenu={handleBackToMenu} isInGame={screen === 'game'} />

      <main className="flex-1 flex flex-col items-center justify-center p-3 sm:p-4 max-w-2xl mx-auto w-full">
        {/* ================= SCREEN 1: MENU ================= */}
        {screen === 'menu' && (
          <div className="w-full space-y-4 animate-fade-in text-center" data-testid="menu-screen">
            {/* Title & Introduction */}
            <div className="space-y-0.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-300 text-xs font-serif mb-0.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>經典古典樂掌上音樂廳</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-serif font-black text-amber-200 tracking-wide drop-shadow-[0_2px_15px_rgba(251,191,36,0.3)]">
                小小指揮家
              </h1>
              <p className="text-xs text-slate-300 max-w-md mx-auto">
                看箭頭用手指揮，掌握節奏契機，帶領交響樂團演奏世界名曲！
              </p>
            </div>

            {/* Song Selection */}
            <div className="text-left space-y-1.5">
              <h2 className="text-xs font-serif font-bold text-amber-300 tracking-wider flex items-center gap-1.5">
                <span className="w-4 h-4 rounded-full bg-amber-400 text-slate-900 text-[10px] flex items-center justify-center font-bold">1</span>
                <span>選擇演奏名曲</span>
              </h2>
              <SongSelection
                songs={SONGS}
                selectedSongId={selectedSongId}
                onSelectSong={setSelectedSongId}
              />
            </div>

            {/* Difficulty Selection */}
            <div className="text-left space-y-1.5">
              <h2 className="text-xs font-serif font-bold text-amber-300 tracking-wider flex items-center gap-1.5">
                <span className="w-4 h-4 rounded-full bg-amber-400 text-slate-900 text-[10px] flex items-center justify-center font-bold">2</span>
                <span>選擇挑戰難度</span>
              </h2>
              <DifficultySelector
                selectedDiff={selectedDiffKey}
                onSelectDiff={setSelectedDiffKey}
                randomDirections={randomDirections}
                onToggleRandom={setRandomDirections}
              />
            </div>

            {/* Phrase length */}
            <div className="text-left space-y-1.5">
              <h2 className="text-xs font-serif font-bold text-amber-300 tracking-wider flex items-center gap-1.5">
                <span className="w-4 h-4 rounded-full bg-amber-400 text-slate-900 text-[10px] flex items-center justify-center font-bold">3</span>
                <span>每次比完後播放的長度</span>
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(PHRASE_LENGTHS) as PhraseLength[]).map((len) => {
                  const count = buildPhrases(currentSong, len).length;
                  const active = phraseLength === len;
                  return (
                    <button
                      key={len}
                      type="button"
                      onClick={() => setPhraseLength(len)}
                      data-testid={`len-${len}`}
                      className={`rounded-xl border-2 px-3 py-2 text-left transition-all cursor-pointer ${
                        active ? 'border-amber-400 bg-amber-400/10' : 'border-white/10 bg-slate-900/50 hover:border-white/30'
                      }`}
                    >
                      <div className={`font-serif font-bold ${active ? 'text-amber-300' : 'text-slate-200'}`}>
                        {PHRASE_LENGTHS[len].label}・約 {PHRASE_LENGTHS[len].seconds} 秒
                      </div>
                      <div className="text-[11px] text-slate-400">整首要比 {count} 次</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Start Game Action */}
            <button
              type="button"
              onClick={handleStartGame}
              data-testid="btn-start-game"
              className="w-full py-3.5 px-6 rounded-2xl font-serif font-black text-lg text-slate-950 bg-gradient-to-r from-amber-400 via-amber-300 to-amber-400 hover:brightness-110 active:scale-[0.99] transition-all shadow-[0_0_25px_rgba(251,191,36,0.35)] cursor-pointer flex items-center justify-center gap-2"
            >
              <Play className="w-5 h-5 fill-slate-950" />
              <span>登上指揮台 開始演奏 (Enter)</span>
            </button>

            <div className="text-[11px] text-slate-400 flex items-center justify-center gap-2 font-mono">
              <span>伸出食指指向上下左右，聽到「叮」再比</span>
              <span>・</span>
              <span>Enter 直接開始</span>
            </div>
          </div>
        )}

        {/* ================= SCREEN 2: GAMEPLAY ================= */}
        {screen === 'game' && (
          <div className="w-full flex flex-col items-center gap-2 max-w-xl animate-fade-in" data-testid="game-screen">
            {/* HUD Status Bar */}
            <HUD
              song={currentSong}
              diff={currentDiff}
              score={score}
              combo={combo}
              phrases={phrases}
              phraseResults={phraseResults}
              currentIdx={currentIdx}
              state={gameState === 'preview' ? 'queued' : gameState}
              timeRatio={timeRatio}
              nextDir={null}
            />

            {/* Orchestra Stage Visualizer */}
            <OrchestraStage
              activeDir={gameState === 'waiting' && phrases[currentIdx] ? phrases[currentIdx].dir : activeInputPad}
              isPlaying={musicPlaying}
              statusText={statusMessage}
            />

            {/* Central Rhythm Prompt Box */}
            <div
              className="relative w-full py-2 flex flex-col items-center justify-center min-h-[140px] bg-slate-950/40 rounded-2xl border-2 backdrop-blur-sm overflow-hidden transition-all duration-200"
              style={{
                borderColor: gameState === 'waiting' ? arrowColor : 'rgba(255,255,255,0.05)',
                boxShadow: cueFlash
                  ? `0 0 40px ${arrowColor}, inset 0 0 40px ${arrowColor}66`
                  : gameState === 'waiting'
                    ? `0 0 18px ${arrowColor}55`
                    : 'none',
              }}
            >
              {/* 左上角：預告下一個方向（不需要比的時候） */}
              {gameState === 'preview' && previewDir && (
                <div
                  className="absolute top-2 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-white/10 text-xs"
                  data-testid="preview-next"
                >
                  <span className="text-slate-400">下一個</span>
                  <span className="text-2xl font-black leading-none" style={{ color: DIR_COLORS[previewDir] }}>
                    {ARROWS[previewDir]}
                  </span>
                </div>
              )}

              {/* 右上角：現在比！ */}
              {gameState === 'waiting' && (
                <div
                  className="absolute top-2 right-3 px-2.5 py-1 rounded-lg font-black text-sm animate-pulse"
                  style={{ color: '#0f172a', backgroundColor: arrowColor }}
                  data-testid="cue-now"
                >
                  🎯 現在比！
                </div>
              )}

              {/* Central Glowing Arrow / Countdown */}
              <div
                className={`font-black select-none leading-none flex items-center justify-center transition-all ${animClass}`}
                style={{
                  fontSize: gameState === 'countdown' ? '90px' : '120px',
                  color: arrowColor,
                  textShadow: `0 0 30px ${arrowColor}88, 0 0 60px ${arrowColor}44`,
                }}
                data-testid="arrow-indicator"
              >
                {displayArrow}
              </div>

              {/* Real-time Feedback Toast */}
              <div className="min-h-6 flex items-center justify-center">
                {feedback && (
                  <span
                    className="font-serif font-black text-lg px-3 py-0.5 rounded-full bg-black/60 shadow-lg border border-white/10"
                    style={{ color: feedback.color }}
                    data-testid="feedback-display"
                  >
                    {feedback.text}
                  </span>
                )}
              </div>
            </div>

            {/* Quick Keyboard Reference */}
            <div className="flex items-center justify-between w-full text-[11px] text-slate-400 font-mono px-2">
              <span>手勢指揮中</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleStartGame}
                  className="hover:text-amber-300 underline cursor-pointer"
                >
                  R 重新開始
                </button>
                <button
                  type="button"
                  onClick={handleBackToMenu}
                  className="hover:text-amber-300 underline cursor-pointer"
                >
                  Esc 回選單
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Camera gesture control (MediaPipe Hands) — 一直掛載，切換畫面時攝影機不中斷 */}
        <div
          className={`w-full flex justify-center ${screen === 'menu' ? 'order-first mb-4' : ''} ${screen === 'result' ? 'hidden' : ''}`}
        >
          <GestureCamera ref={cameraRef} onDirection={handleGestureDirection} variant={screen === 'game' ? 'game' : 'menu'} />
        </div>

        {/* ================= SCREEN 3: RESULTS ================= */}
        {screen === 'result' && (
          <ResultModal
            song={{ ...currentSong, phrases }}
            diff={currentDiff}
            score={score}
            perfect={perfectCount}
            good={goodCount}
            wrong={wrongCount}
            timeouts={timeoutCount}
            maxCombo={maxCombo}
            isNewBest={isNewBest}
            failed={score < 0}
            bestScore={bestRecord}
            onRestart={handleStartGame}
            onBackToMenu={handleBackToMenu}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="w-full text-center py-1.5 text-[11px] text-slate-500 font-mono border-t border-white/5 select-none">
        小小指揮家 Maestro Lite・古典音樂節奏遊戲・貝多芬 / 帕海貝爾
      </footer>
    </div>
  );
}