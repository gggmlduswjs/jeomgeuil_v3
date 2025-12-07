// src/pages/LearnStep.tsx
import { useEffect, useMemo, useState, useRef } from "react";
import { ArrowLeft, SkipForward, RotateCcw } from "lucide-react";
import { convertBraille, fetchLearn } from '@/lib/api';
// import { api } from '@/api';
// import { asStr, asStrArr } from '@/lib/safe';
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import type { Cell as CellTuple } from "@/lib/brailleSafe";
import { normalizeCells } from "@/lib/brailleSafe";
import { localToBrailleCells } from "@/lib/braille";
import type { LessonItem } from "@/lib/normalize";
import type { LessonMode } from "@/store/lessonSession";
import { saveLessonSession } from "@/store/lessonSession";
import useTTS from '../hooks/useTTS';
import useSTT from '../hooks/useSTT';
import useVoiceCommands from '../hooks/useVoiceCommands';
import { useVoiceStore } from '../store/voice';
import SpeechBar from '../components/input/SpeechBar';
import AppShellMobile from '../components/ui/AppShellMobile';
import { useBraillePlayback } from '../hooks/useBraillePlayback';

function Dot({ on }: { on: boolean }) {
  return (
    <span
      className={`inline-block w-4 h-4 rounded-full mx-0.5 my-0.5 border-2 transition-all duration-200 ${
        on ? "bg-primary border-primary shadow-sm" : "bg-card border-border"
      }`}
    />
  );
}

function CellView({ c }: { c: CellTuple }) {
  const [a, b, c2, d, e, f] = c || [0, 0, 0, 0, 0, 0];
  return (
    <div className="inline-flex flex-col px-3 py-2 rounded-xl border border-border bg-white shadow-toss hover:shadow-toss-lg transition-shadow">
      <div className="flex">
        <Dot on={!!a} />
        <Dot on={!!d} />
      </div>
      <div className="flex">
        <Dot on={!!b} />
        <Dot on={!!e} />
      </div>
      <div className="flex">
        <Dot on={!!c2} />
        <Dot on={!!f} />
      </div>
    </div>
  );
}

type Item = LessonItem & {
  name?: string;
  tts?: string | string[];
  decomposeTTS?: string[];
  ttsIntro?: string;

  // 점자 데이터(서버가 주는 경우, 튜플 6개 기준)
  cell?: CellTuple;
  cells?: CellTuple[];
  braille?: CellTuple | string | string[]; // 유연성 유지
  brailles?: CellTuple[];

  examples?: string[];
};

export default function LearnStep() {
  const [sp] = useSearchParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { speak, stop } = useTTS();
  const { start: startSTT, stop: stopSTT, isListening, transcript } = useSTT();
  
  // BLE 사용 (BT05 블루투스 모듈 연결)
  const braille = useBraillePlayback({
    serial: null,  // Serial 사용 안 함을 명시
    ble: {
      serviceUUID: "0000ffe0-0000-1000-8000-00805f9b34fb",  // BT05 Service UUID (0xFFE0)
      characteristicUUID: "0000ffe1-0000-1000-8000-00805f9b34fb"  // BT05 Characteristic UUID (0xFFE1)
    }
  });
  
  const { isConnected, connect, disconnect, deviceName, error: brailleError } = braille;

  // 경로(/learn/char|word|sentence) 우선, 없으면 ?mode=, 그래도 없으면 'char'
  const pathTail = pathname.split('/').pop() || '';
  const fromPath = (['char','word','sentence'] as LessonMode[]).includes(pathTail as any)
    ? (pathTail as LessonMode)
    : undefined;

  const mode = (fromPath || (sp.get('mode') as LessonMode) || 'char');

  const [title, setTitle] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [idx, setIdx] = useState<number>(-1); // -1이면 아직 시작 전
  const [loading, setLoading] = useState(true);
  const current = useMemo(() => (idx >= 0 && idx < items.length ? items[idx] : null), [idx, items]);

  // 문항별 캐시 (Map)
  const cacheRef = useRef<Record<string, CellTuple[]>>({});
  
  // 점자 출력 중복 방지용 ref
  const brailleOutputRef = useRef<{ 
    text: string; 
    timeoutId: number | null;
    isOutputting: boolean;
  }>({ text: '', timeoutId: null, isOutputting: false });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setIdx(-1);
    (async () => {
      try {
        console.log("[LearnStep] Starting to fetch learn data for mode:", mode);
        const { title, items } = await fetchLearn(mode);
        if (!alive) return;
        
        console.log("[LearnStep] fetched", { title, items });
        if (title) setTitle(title);
        setItems(Array.isArray(items) ? items : []);
        // ✅ 로드되면 바로 0번 아이템부터 시작
        setIdx(items.length ? 0 : -1);
        saveLessonSession({ mode, items, createdAt: Date.now() });
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [mode]);

  // 문제가 변경될 때마다 음성 재생 (점자 출력 타이밍과 동기화)
  useEffect(() => {
    if (current && idx >= 0) {
      // 이전 음성 중지
      stop();
      
      // 이전 점자 출력 타이머 취소
      if (brailleOutputRef.current.timeoutId !== null) {
        clearTimeout(brailleOutputRef.current.timeoutId);
        brailleOutputRef.current.timeoutId = null;
      }
      
      // heading 계산 (useEffect 내부에서)
      const heading = current?.word || current?.sentence || current?.char || current?.name || '';
      
      // 단어/문장/자모 모드는 안내 멘트 없이 순수하게 내용만 음성으로 출력
      let ttsText = '';
      if (mode === 'word' || mode === 'sentence') {
        // 안내 멘트(decomposeTTS, tts, ttsIntro) 무시하고 단어/문장만 사용
        ttsText = current.word || current.sentence || '';
      } else if (mode === 'char') {
        // 자모 모드: 안내 멘트 무시하고 순수하게 자모 문자만 사용
        const charText = current.char || current.name || '';
        ttsText = Array.isArray(charText) ? charText.join(' ') : charText;
      } else {
        // 기타 모드
        const otherText = current.tts || current.name || current.char || '';
        ttsText = Array.isArray(otherText) ? otherText.join(' ') : otherText;
      }
      
      if (!ttsText) return;
      
      // 단어/문장 모드는 먼저 전체 텍스트를 음성으로 말하고, 충분한 간격 후 한 글자씩 음성과 점자 동시 출력
      if ((mode === 'word' || mode === 'sentence') && ttsText.length > 1) {
        const chars = Array.from(ttsText); // 한글 한 글자씩 분리
        console.log(`[LearnStep] 단어/문장 모드: "${ttsText}" → 먼저 전체 음성, 충분한 간격 후 ${chars.length}글자 순차 출력`);
        
        // 1. 먼저 전체 텍스트를 음성으로 말하기 (한 번만)
        speak(ttsText);
        
        // 2. 전체 텍스트 음성이 끝난 후 1초 대기
        const fullTextDuration = 1000;
        
        // 이전 점자 출력 타이머 취소
        if (brailleOutputRef.current.timeoutId !== null) {
          clearTimeout(brailleOutputRef.current.timeoutId);
          brailleOutputRef.current.timeoutId = null;
        }
        
        const timeoutId = window.setTimeout(async () => {
          // 중복 호출 방지
          if (brailleOutputRef.current.isOutputting && 
              brailleOutputRef.current.text === heading) {
            brailleOutputRef.current.timeoutId = null;
            return;
          }
          
          if (isConnected && heading && heading === ttsText) {
            try {
              console.log(`[LearnStep] 점자 출력 시작: "${heading}"`);
              brailleOutputRef.current.isOutputting = true;
              brailleOutputRef.current.text = heading;
              
              // 아두이노에 텍스트 전송
              await braille.writeText(heading);
              
              // 음성과 점자 완전 동기화: 각 글자마다 정확히 2초 간격
              chars.forEach((char, index) => {
                // 점자 출력과 정확히 동시에 음성 출력
                setTimeout(() => {
                  speak(char, { rate: 0.5 });
                  console.log(`[LearnStep] ${index + 1}/${chars.length}: "${char}" (점자+음성 동시)`);
                }, index * 2000); // 정확히 2초 간격
              });
              
              // 모든 글자 출력 완료 후 플래그 해제
              setTimeout(() => {
                brailleOutputRef.current.isOutputting = false;
                console.log(`[LearnStep] 점자 출력 완료: "${heading}"`);
              }, chars.length * 2000);
            } catch (error) {
              console.error('[LearnStep] 점자 출력 실패:', error);
              brailleOutputRef.current.isOutputting = false;
            }
          } else {
            // 연결되지 않았으면 음성만 출력
            chars.forEach((char, index) => {
              setTimeout(() => {
                speak(char, { rate: 0.5 });
              }, index * 2000);
            });
          }
          
          brailleOutputRef.current.timeoutId = null;
        }, fullTextDuration);
        
        brailleOutputRef.current.timeoutId = timeoutId;
        
        // cleanup: 컴포넌트 언마운트 또는 의존성 변경 시 타이머 취소
        return () => {
          if (brailleOutputRef.current.timeoutId !== null) {
            clearTimeout(brailleOutputRef.current.timeoutId);
            brailleOutputRef.current.timeoutId = null;
          }
          // 출력 상태도 초기화
          brailleOutputRef.current.isOutputting = false;
        };
      } else {
        // 자모 모드 또는 단일 글자는 기존대로 전체 출력
        const timer = setTimeout(() => {
          speak(ttsText);
        }, 300); // 0.3초 후 재생 (음성 중지 후)
        
        return () => clearTimeout(timer);
      }
    }
  }, [current, idx, mode, speak, stop, isConnected]);

  const heading = current?.word || current?.sentence || current?.char || current?.name || '';
  const key = `${mode}:${heading}`;

  // 학습 항목이 변경될 때 점자 출력
  // 단어/문장 모드에서는 전체 음성이 나올 때는 점자 출력 안 함 (123-165줄에서 처리)
  useEffect(() => {
    // 단어/문장 모드는 123-165줄의 useEffect에서 점자 출력을 처리하므로 여기서는 제외
    if (mode === 'word' || mode === 'sentence') {
      return;
    }
    
    if (current && idx >= 0 && heading) {
      // 중복 호출 방지: 이미 출력 중이거나 같은 텍스트면 스킵
      if (brailleOutputRef.current.isOutputting || 
          brailleOutputRef.current.text === heading) {
        return;
      }
      
      // 디바이스가 연결되어 있으면 자동으로 점자 출력
      if (isConnected) {
        brailleOutputRef.current.isOutputting = true;
        brailleOutputRef.current.text = heading;
        braille.writeText(heading).then(() => {
          const chars = Array.from(heading);
          setTimeout(() => {
            brailleOutputRef.current.isOutputting = false;
          }, chars.length > 1 ? chars.length * 2000 : 500);
        }).catch(() => {
          brailleOutputRef.current.isOutputting = false;
        });
      } else if (braille.enabled) {
        // 디바이스가 연결되지 않았을 때만 체크박스 상태 확인
        braille.enqueueKeywords([heading]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, idx, heading, isConnected, braille.enabled, mode]);

  // 첫 항목 로드 시 점자 출력 보장 (idx가 0으로 설정될 때)
  // 단어/문장 모드에서는 전체 음성이 나올 때는 점자 출력 안 함 (123-165줄에서 처리)
  useEffect(() => {
    // 단어/문장 모드는 123-165줄의 useEffect에서 점자 출력을 처리하므로 여기서는 제외
    if (mode === 'word' || mode === 'sentence') {
      return;
    }
    
    if (idx === 0 && current && heading && isConnected) {
      // 중복 호출 방지
      if (brailleOutputRef.current.isOutputting || 
          brailleOutputRef.current.text === heading) {
        return;
      }
      
      // 첫 항목이 로드되고 연결되어 있으면 점자 출력
      brailleOutputRef.current.isOutputting = true;
      brailleOutputRef.current.text = heading;
      braille.writeText(heading).then(() => {
        const chars = Array.from(heading);
        setTimeout(() => {
          brailleOutputRef.current.isOutputting = false;
        }, chars.length > 1 ? chars.length * 2000 : 500);
      }).catch(() => {
        brailleOutputRef.current.isOutputting = false;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, current, heading, isConnected, mode]);

  // 디바이스 연결 시 자동으로 현재 항목 점자 출력
  // 단어/문장 모드에서는 전체 음성이 나올 때는 점자 출력 안 함 (123-165줄에서 처리)
  useEffect(() => {
    // 단어/문장 모드는 123-165줄의 useEffect에서 점자 출력을 처리하므로 여기서는 제외
    if (mode === 'word' || mode === 'sentence') {
      return;
    }
    
    if (isConnected && current && idx >= 0 && heading) {
      // 중복 호출 방지
      if (brailleOutputRef.current.isOutputting || 
          brailleOutputRef.current.text === heading) {
        return;
      }
      
      // 연결되면 즉시 현재 항목 출력
      brailleOutputRef.current.isOutputting = true;
      brailleOutputRef.current.text = heading;
      braille.writeText(heading).then(() => {
        const chars = Array.from(heading);
        setTimeout(() => {
          brailleOutputRef.current.isOutputting = false;
        }, chars.length > 1 ? chars.length * 2000 : 500);
      }).catch(() => {
        brailleOutputRef.current.isOutputting = false;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected, mode]);

  // 비동기 셀 계산 (항목별 캐싱 + 취소)
  // 단어/문장 모드는 약자 규칙 적용을 위해 항상 API 호출
  // 자모 모드는 JSON 데이터 우선 사용
  const [computed, setComputed] = useState<CellTuple[]>([]);
  useEffect(() => {
    if (!heading || !current) { setComputed([]); return; }

    // 단어/문장 모드는 약자 규칙 적용을 위해 항상 API 호출 (JSON 데이터 무시)
    if (mode === 'word' || mode === 'sentence') {
      const cached = cacheRef.current[key];
      if (cached) { setComputed(cached); return; }
      
      // API 호출로 진행
    } else {
      // 자모 모드는 JSON 데이터가 있으면 API 호출 불필요
      if (Array.isArray(current.cells) && current.cells.length) {
        setComputed([]);
        return;
      }
      if (Array.isArray(current.brailles) && current.brailles.length) {
        setComputed([]);
        return;
      }
      if (current.cell) {
        setComputed([]);
        return;
      }

      const cached = cacheRef.current[key];
      if (cached) { setComputed(cached); return; }
    }

    let cancelled = false;
    (async () => {
      try {
        console.log(`[LearnStep] API 호출 시작: "${heading}" (mode: ${mode})`);
        const res = await convertBraille(heading, mode);
        console.log(`[LearnStep] API 응답:`, res);
        
        // cells 배열이 없거나 비어있으면 에러
        if (!res.cells || !Array.isArray(res.cells) || res.cells.length === 0) {
          console.warn(`[LearnStep] API 응답에 cells가 없습니다:`, res);
          throw new Error("점자 변환 결과가 없습니다.");
        }
        
        // normalizeCells로 정규화 (일관된 형식 보장)
        const norm = normalizeCells(res.cells);
        if (!cancelled && norm.length) {
          console.log(`[LearnStep] API 결과 정규화 완료: ${norm.length}개 셀`);
          cacheRef.current[key] = norm;
          setComputed(norm);
          return;
        } else if (!cancelled) {
          console.warn(`[LearnStep] 정규화 후 cells가 비어있습니다:`, norm);
        }
      } catch (error) {
        console.error(`[LearnStep] API 호출 실패:`, error);
        // API 호출 실패는 UI 표시에만 영향 (점자 출력은 아두이노가 직접 처리)
      }

      try {
        const boolCells = await localToBrailleCells(heading);
        const toTuple = (b:boolean[]): CellTuple => [b[0]?1:0,b[1]?1:0,b[2]?1:0,b[3]?1:0,b[4]?1:0,b[5]?1:0];
        const norm = boolCells.map((b: any) => toTuple(b));
        if (!cancelled) {
          cacheRef.current[key] = norm;
          setComputed(norm);
        }
      } catch { if (!cancelled) setComputed([]); }
    })();

    return () => { cancelled = true; };
  }, [key, current, heading, mode]);

  // 최종 cells 선택 (단어/문장 모드는 API 결과 우선, 자모 모드는 JSON 데이터 우선)
  const cells: CellTuple[] = useMemo(() => {
    if (!current) return [];
    
    // 단어/문장 모드는 약자 규칙 적용을 위해 API 결과 우선 사용
    if (mode === 'word' || mode === 'sentence') {
      // API로 계산된 결과가 있으면 우선 사용
      if (computed.length > 0) {
        return computed;
      }
      if (cacheRef.current[key] && cacheRef.current[key].length > 0) {
        return cacheRef.current[key];
      }
      // API 결과가 없으면 JSON 데이터를 폴백으로 사용 (하지만 경고)
      console.warn(`[LearnStep] ${mode} 모드: API 결과가 없어 JSON 데이터를 사용합니다. 약자 규칙이 적용되지 않을 수 있습니다.`);
    }
    
    // 자모 모드는 JSON 데이터 우선 사용
    // cells 배열이 있으면 정규화하여 반환
    if (Array.isArray(current.cells) && current.cells.length) {
      return normalizeCells(current.cells);
    }
    
    // brailles 배열이 있으면 정규화하여 반환
    if (Array.isArray(current.brailles) && current.brailles.length) {
      return normalizeCells(current.brailles);
    }
    
    // cell이 있으면 정규화하여 배열로 반환
    if (current.cell) {
      const normalized = normalizeCells([current.cell]);
      return normalized.length > 0 ? normalized : [];
    }
    
    return cacheRef.current[key] || computed || [];
  }, [current, computed, key, mode]);

  // 간단 TTS
  const say = (t: string) => {
    try {
      const u = new SpeechSynthesisUtterance(t);
      u.lang = "ko-KR";
      window.speechSynthesis.speak(u);
    } catch {}
  };

  // 안내 멘트 음성 출력 (단어/문장 모드에서는 제외)
  useEffect(() => {
    // 단어/문장 모드에서는 안내 멘트 음성 출력 안 함 (이미 123-167줄에서 처리됨)
    if (mode === 'word' || mode === 'sentence') {
      return;
    }
    
    let t = "";
    if (current?.decomposeTTS && Array.isArray(current.decomposeTTS)) {
      t = current.decomposeTTS.join(" ");
    } else if (current?.ttsIntro) {
      t = current.ttsIntro;
    } else if (Array.isArray(current?.tts)) {
      t = current.tts.join(" ");
    } else if (current?.tts) {
      t = current.tts;
    } else {
      t = heading;
    }
    if (t) say(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, heading, current, mode]);

  const onNext = () => {
    // 이전 TTS 중단 (다음으로 넘어갈 때 이전 음성이 겹치지 않도록)
    stop();
    
    if (idx < items.length - 1) {
      // ✅ 함수형 업데이트로 오프바이원 방지
      setIdx((i) => i + 1);
    } else {
      // 마지막 → 퀴즈 자동 이동
      navigate(`/quiz?mode=${mode}`, { replace: true });
    }
  };
  
  const prev = () => {
    // 이전 TTS 중단
    stop();
    setIdx(Math.max(0, idx - 1));
  };
  const repeat = () => {
    // 단어/문장 모드에서는 안내 멘트 음성 출력 안 함
    if (mode === 'word' || mode === 'sentence') {
      // 단어/문장만 반복
      const ttsText = current?.word || current?.sentence || '';
      if (ttsText) {
        speak(ttsText);
      }
      return;
    }
    
    // 자모 모드에서는 기존대로 안내 멘트 출력
    let t = "";
    if (current?.decomposeTTS && Array.isArray(current.decomposeTTS)) {
      t = current.decomposeTTS.join(" ");
    } else if (current?.ttsIntro) {
      t = current.ttsIntro;
    } else if (Array.isArray(current?.tts)) {
      t = current.tts.join(" ");
    } else if (current?.tts) {
      t = current.tts;
    } else {
      t = heading;
    }
    if (t) say(t);
  };

  // 뒤로가기 버튼 클릭 시 학습 인덱스로 이동
  const handleBack = () => {
    navigate('/learn');
  };

  // 음성 명령 처리
  // Note: 쿨다운은 CommandRouter에서 처리하므로 여기서는 제거
  const { onSpeech } = useVoiceCommands({
    home: () => {
      stop();
      navigate('/');
      stopSTT();
    },
    back: () => {
      stopSTT();
      handleBack();
    },
    next: () => {
      onNext();
    },
    prev: () => {
      prev();
    },
    repeat: () => {
      repeat();
    },
    start: () => {
      if (idx < 0 && items.length > 0) {
        setIdx(0);
      } else {
        repeat();
      }
    },
    stop: () => {
      stop();
      if (isListening) stopSTT();
    },
    pause: () => {
      stop();
    },
  });

  // Note: 음성 명령 처리는 GlobalVoiceRecognition이 voice:command 이벤트를 통해 처리합니다.
  // transcript 직접 감지 로직은 제거했습니다.

  // 전역 음성 이벤트 수신 (next/prev/repeat)
  // ref를 사용하여 최신 함수를 참조하도록 보장
  const onNextRef = useRef(onNext);
  const prevRef = useRef(prev);
  const repeatRef = useRef(repeat);
  
  useEffect(() => {
    onNextRef.current = onNext;
    prevRef.current = prev;
    repeatRef.current = repeat;
  }, [onNext, prev, repeat]);

  useEffect(() => {
    const onVoice = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.type) return;
      console.log('[LearnStep] 음성 명령 이벤트 수신:', detail.type);
      
      // Note: 쿨다운은 CommandRouter에서 처리되므로 여기서는 제거
      if (detail.type === 'next') {
        onNextRef.current();
      } else if (detail.type === 'prev') {
        prevRef.current();
      } else if (detail.type === 'repeat') {
        repeatRef.current();
      }
    };
    window.addEventListener('voice:command', onVoice as EventListener);
    return () => window.removeEventListener('voice:command', onVoice as EventListener);
  }, []);

  // 제목과 진행률 표시
  const headerTitle = `${title} (${idx + 1}/${items.length})`;

  if (loading)
    return (
      <AppShellMobile title="로딩 중..." showBackButton onBack={handleBack}>
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
            <div className="text-muted">불러오는 중…</div>
          </div>
        </div>
      </AppShellMobile>
    );

  if (!current)
    return (
      <AppShellMobile title={title || "학습"} showBackButton onBack={handleBack}>
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <div className="text-muted">학습 항목이 없습니다.</div>
          </div>
        </div>
      </AppShellMobile>
    );

  return (
    <AppShellMobile title={headerTitle} showBackButton onBack={handleBack}>
      <div className="space-y-4 pb-20">
        {/* 음성 명령 표시줄 */}
        <div className="mb-3">
          <SpeechBar isListening={isListening} transcript={transcript} />
        </div>

        {/* 진척도 바 */}
        <div className="bg-white rounded-2xl p-3 shadow-toss">
          <div className="flex justify-between text-sm text-muted mb-1.5">
            <span>진척도</span>
            <span>{Math.round(((idx + 1) / items.length) * 100)}%</span>
          </div>
          <div className="w-full bg-border rounded-full h-2">
            <div
              className="bg-primary h-2 rounded-full transition-all duration-300"
              style={{ width: `${((idx + 1) / items.length) * 100}%` }}
            />
          </div>
        </div>

        {/* 안내 카드 */}
        <div className="bg-white rounded-2xl p-3 shadow-toss">
          <div className="text-sm text-primary font-medium mb-1.5">💡 학습 안내</div>
          <div className="text-base leading-relaxed">
            {current?.decomposeTTS && Array.isArray(current.decomposeTTS)
              ? current.decomposeTTS.join(" ")
              : current?.ttsIntro
              ? current.ttsIntro
              : Array.isArray(current?.tts)
              ? current.tts.join(" ")
              : current?.tts || heading}
          </div>
          {!!current?.examples?.length && (
            <div className="text-sm text-muted mt-2 p-2.5 bg-card rounded-xl">
              <strong>예시:</strong> {current.examples.join(", ")}
            </div>
          )}
        </div>

        {/* Bluetooth 연결 및 점자 출력 제어 */}
        <div className="bg-white rounded-2xl p-3 shadow-toss space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={async () => {
                try {
                  if (isConnected) {
                    await disconnect();
                  } else {
                    await connect();
                  }
                } catch (error: any) {
                  console.error("Bluetooth 연결 처리:", error);
                  alert(`연결 실패: ${error?.message || '알 수 없는 오류'}\n\n해결 방법:\n1. BT05 블루투스 모듈이 페어링 모드인지 확인하세요\n2. Chrome 또는 Edge 브라우저를 사용해주세요\n3. 블루투스 권한을 허용해주세요`);
                }
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                isConnected
                  ? 'bg-success text-white hover:bg-success/90'
                  : 'bg-card text-fg hover:bg-border border border-border'
              }`}
              title={deviceName || (isConnected ? "BT05 연결됨" : "BT05 Bluetooth 연결")}
            >
              {isConnected ? `🔗 ${deviceName || '연결됨'}` : '🔌 Bluetooth 연결'}
            </button>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={braille.enabled}
                onChange={(e) => braille.setEnabled(e.target.checked)}
                className="w-4 h-4 text-primary rounded focus:ring-primary"
              />
              점자 출력
            </label>
          </div>
          {brailleError && (
            <div className="text-xs text-red-600 bg-red-50 p-2 rounded border border-red-200">
              ⚠️ {brailleError}
            </div>
          )}
        </div>

        {/* 점자 표시 카드 */}
        <div className="bg-white rounded-2xl p-5 text-center shadow-toss">
          <div className="text-3xl font-bold text-fg mb-3">{heading}</div>
          <div className="inline-flex flex-wrap justify-center gap-3">
            {cells.length ? (
              cells.map((c, idx) => <CellView key={idx} c={c} />)
            ) : (
              <div className="text-muted text-sm py-6">
                점자 데이터를 불러오는 중...
              </div>
            )}
          </div>
          {cells.length > 0 && (
            <div className="text-xs text-muted mt-3">{cells.length}개 점자 셀로 구성</div>
          )}
        </div>

        {/* 하단 액션 바 (고정 위치, 네비게이션 바 위) */}
        <div className="fixed bottom-24 left-0 right-0 z-40 bg-white/98 backdrop-blur-xl border-t border-border/60 shadow-lg">
          <div className="w-full md:max-w-md md:mx-auto px-4 py-2">
            <div className="flex items-center justify-between gap-2">
              <button
                onClick={prev}
                disabled={idx === 0}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-card text-fg hover:bg-border disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-primary transition-all duration-200 active:scale-95 flex-1"
                aria-label="이전 항목"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>이전</span>
              </button>

              <button
                onClick={repeat}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-accent text-white hover:bg-accent/90 focus:outline-none focus:ring-2 focus:ring-accent transition-all duration-200 active:scale-95 flex-1"
                aria-label="다시 듣기"
              >
                <RotateCcw className="w-4 h-4" />
                <span>반복</span>
              </button>

              <button
                onClick={onNext}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary transition-all duration-200 active:scale-95 flex-1"
                aria-label={idx === items.length - 1 ? "테스트 시작" : "다음 항목"}
              >
                <span>{idx === items.length - 1 ? "테스트" : "다음"}</span>
                <SkipForward className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </AppShellMobile>
  );
}
