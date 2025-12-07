import { useVoiceStore } from '../store/voice';
import VoiceEventBus, { VoiceEventType, emitTranscript } from '../lib/voice/VoiceEventBus';
import micMode from '../lib/voice/MicMode';
import GoogleStreamingProvider from '../stt/GoogleStreamingProvider';
import WhisperProvider from '../stt/WhisperProvider';
import { TranscriptProcessor } from '../lib/voice/TranscriptProcessor';
import { CircuitBreaker } from '../lib/voice/CircuitBreaker';

/**
 * STT Provider 인터페이스
 */
export interface STTProvider {
  start(): Promise<void>;
  stop(): void;
  isListening(): boolean;
  onResult(callback: (final: boolean, alternatives: Array<{ transcript: string; confidence?: number }>) => void): void;
  onError(callback: (error: { code: string; message?: string }) => void): void;
}

/**
 * STT 시작 옵션
 */
export interface StartSTTOptions {
  onResult?: (text: string, alternatives?: Array<{ transcript: string; confidence: number }>) => void;
  onError?: (error: string) => void;
  autoStop?: boolean; // 결과 수신 후 자동 중지 여부
}

/**
 * TTS Provider 인터페이스
 */
export interface TTSProvider {
  speak(text: string | string[], options?: { rate?: number; pitch?: number; volume?: number; lang?: string; voiceName?: string; allowDuringMic?: boolean }): Promise<void>;
  stop(): void;
  pause(): void;
  resume(): void;
  isSpeaking(): boolean;
}

/**
 * VoiceService - 음성 관련 비즈니스 로직 통합 서비스
 * STT/TTS 프로바이더를 관리하고 명령 처리를 오케스트레이션합니다.
 */
class VoiceServiceClass {
  private sttProvider: STTProvider | null = null;
  private ttsProvider: TTSProvider | null = null;
  private isInitialized = false;
  private transcriptProcessor!: TranscriptProcessor;
  private circuitBreaker!: CircuitBreaker;
  private currentAnswerList: string[] = [];
  private currentSessionId: string = ''; // 현재 STT 세션 ID (이전 결과 무시용)
  private isStopping: boolean = false; // 중지 중 플래그

  /**
   * 서비스 초기화
   */
  init(sttProvider?: STTProvider, ttsProvider?: TTSProvider): void {
    if (this.isInitialized) {
      return;
    }

    // 초기화 로그 (개발 모드에서만)
    if (import.meta.env.DEV) {
      console.log('[VoiceService] 초기화 시작...', {
        protocol: typeof window !== 'undefined' ? window.location.protocol : 'N/A',
        hasSpeechRecognition: typeof window !== 'undefined' ? !!(window as any).SpeechRecognition : false,
        hasWebkitSpeechRecognition: typeof window !== 'undefined' ? !!(window as any).webkitSpeechRecognition : false,
      });
    }

    // TranscriptProcessor 및 CircuitBreaker 초기화
    this.transcriptProcessor = new TranscriptProcessor();
    this.circuitBreaker = new CircuitBreaker(3, 5000); // 최대 3회 실패, 5초 후 재시도

    try {
      this.sttProvider = sttProvider || this.createDefaultSTTProvider();
    } catch (error) {
      console.error('[VoiceService] STT Provider 생성 실패:', error);
      this.sttProvider = null;
    }

    try {
      this.ttsProvider = ttsProvider || this.createDefaultTTSProvider();
    } catch (error) {
      console.error('[VoiceService] TTS Provider 생성 실패:', error);
      this.ttsProvider = null;
    }
    
    this.setupEventListeners();
    this.isInitialized = true;
    
    if (import.meta.env.DEV) {
      console.log('[VoiceService] 초기화 완료', {
        hasSTTProvider: !!this.sttProvider,
        hasTTSProvider: !!this.ttsProvider
      });
    }
  }

  /**
   * 기본 STT Provider 생성
   */
  private createDefaultSTTProvider(): STTProvider {
    // 환경변수에서 STT Provider 선택
    try {
      const mode = String((import.meta as any).env?.VITE_STT_PROVIDER || 'whisper').toLowerCase();
      
      if (mode === 'whisper') {
        console.log('[VoiceService] Whisper Provider 사용');
        return new WhisperProvider() as unknown as STTProvider;
      }
      
      if (mode === 'google') {
        console.log('[VoiceService] Google Streaming Provider 사용');
        return new GoogleStreamingProvider() as unknown as STTProvider;
      }
    } catch (error) {
      console.warn('[VoiceService] Provider 생성 실패, Web Speech 사용:', error);
    }

    // 기본값: Web Speech API
    console.log('[VoiceService] Web Speech API 사용');
    return this.createWebSpeechSTTProvider();
  }

  /**
   * Web Speech API 기반 STT Provider 생성
   */
  private createWebSpeechSTTProvider(): STTProvider {
    const Recognition = this.getRecognitionCtor();
    if (!Recognition) {
      const errorMsg = '브라우저가 음성 인식을 지원하지 않습니다. Chrome 또는 Edge 브라우저를 사용해주세요.';
      console.error('[VoiceService] Web Speech API 미지원:', {
        SpeechRecognition: !!(window as any).SpeechRecognition,
        webkitSpeechRecognition: !!(window as any).webkitSpeechRecognition,
        userAgent: navigator.userAgent,
        protocol: window.location.protocol,
        host: window.location.host
      });
      throw new Error(errorMsg);
    }
    
    console.log('[VoiceService] Web Speech API 지원 확인됨:', {
      Recognition: Recognition.name || 'Unknown',
      protocol: window.location.protocol,
      host: window.location.host
    });

    let recognitionInstance: any = null;
    let isListening = false;
    let isIntentionallyStopped = false; // 의도적인 중단 추적
    let hasEnded = false; // onend가 호출되었는지 추적
    let recognitionStartTime: number = 0; // recognition 시작 시간 추적
    let resultCallback: ((final: boolean, alternatives: Array<{ transcript: string; confidence?: number }>) => void) | null = null;
    let errorCallback: ((error: { code: string; message?: string }) => void) | null = null;
    let lastAlternatives: Array<{ transcript: string; confidence?: number }> = []; // 마지막 alternatives 저장
    
    // TranscriptProcessor는 VoiceService에서 관리하므로 여기서는 사용하지 않음
    // 결과는 resultCallback을 통해 VoiceService로 전달됨

    return {
      start: async () => {
        // Store의 상태도 확인하여 동기화
        const storeListening = useVoiceStore.getState().isListening;
        
        // 기존 recognition 인스턴스가 있으면 완전히 정리
        if (recognitionInstance) {
          try {
            // Web Speech API의 recognition 상태 확인
            const recognitionState = recognitionInstance.state || 
              (recognitionInstance.readyState === 2 ? 'listening' : 'idle');
            
            if (recognitionState === 'listening') {
              console.log('[VoiceService] 기존 recognition 인스턴스 정리 중...');
              try {
                recognitionInstance.stop();
              } catch (e) {
                console.warn('[VoiceService] stop() 실패:', e);
              }
              try {
                if (typeof recognitionInstance.abort === 'function') {
                  recognitionInstance.abort();
                }
              } catch (e) {
                console.warn('[VoiceService] abort() 실패 (무시):', e);
              }
            }
          } catch (error) {
            console.warn('[VoiceService] 기존 recognition 정리 중 오류 (무시):', error);
          }
          // 인스턴스를 null로 설정하여 완전히 정리
          recognitionInstance = null;
        }
        
        // 상태 불일치 감지 시 리셋 (페이지 이동 후 상태가 꼬인 경우 대비)
        if (isListening || storeListening) {
          console.log('[VoiceService] 상태 불일치 감지 - 리셋 후 재시작');
          isListening = false;
          useVoiceStore.getState().setListening(false);
          recognitionInstance = null;
        }

        try {
          const recognition = new Recognition();
          recognition.lang = 'ko-KR';
          recognition.continuous = true; // 계속 듣도록 설정
          recognition.interimResults = true; // 중간 결과도 받기
          recognition.maxAlternatives = 3;

          // 정답 목록을 제어어로 등록 (인식률 향상)
          const answerList = this.currentAnswerList;
          if (answerList.length > 0 && ('webkitSpeechGrammarList' in recognition || 'SpeechGrammarList' in window)) {
            try {
              const SpeechGrammarList = (window as any).SpeechGrammarList || (window as any).webkitSpeechGrammarList;
              const grammarList = new SpeechGrammarList();
              
              // JSGF 형식으로 문법 생성 (최대 100개까지, 브라우저 호환성 고려)
              const limitedAnswers = answerList.slice(0, 100);
              const grammar = `#JSGF V1.0; grammar answers; public <answer> = ${limitedAnswers.join(' | ')};`;
              grammarList.addFromString(grammar, 1.0);
              recognition.grammars = grammarList;
              console.log('[VoiceService] 정답 목록을 제어어로 등록:', limitedAnswers.length, '개');
            } catch (error) {
              console.warn('[VoiceService] SpeechGrammarList 설정 실패:', error);
            }
          }

          recognition.onstart = () => {
            recognitionStartTime = Date.now();
            isListening = true;
            isIntentionallyStopped = false;
            hasEnded = false;
            lastAlternatives = [];
            useVoiceStore.getState().setListening(true);
            useVoiceStore.getState().setSTTError(null);
            console.log('[VoiceService] 음성 인식 시작됨');
          };

          recognition.onresult = (event: any) => {
            const alternatives: Array<{ transcript: string; confidence?: number }> = [];
            let finalTranscript = '';

            // 결과 파싱
            for (let i = event.resultIndex; i < event.results.length; i++) {
              const result = event.results[i];
              for (let j = 0; j < result.length; j++) {
                const alt = result[j];
                const t = alt?.transcript ?? '';
                const conf = alt?.confidence ?? 0;
                if (t.trim()) {
                  alternatives.push({ transcript: t.trim(), confidence: conf });
                  if (result.isFinal && j === 0) {
                    finalTranscript = t.trim();
                  }
                }
              }
            }

            lastAlternatives = alternatives;
            
            // 중간 결과 찾기 (가장 최신 중간 결과)
            let interimTranscript = '';
            for (let i = event.results.length - 1; i >= 0; i--) {
              const result = event.results[i];
              if (!result.isFinal && result.length > 0) {
                const t = result[0]?.transcript?.trim() ?? '';
                if (t) {
                  interimTranscript = t;
                  break;
                }
              }
            }
            
            // 중간 결과는 Store에만 업데이트 (이벤트 발생 안 함)
            if (interimTranscript && resultCallback) {
              // 중간 결과도 콜백으로 전달 (final=false)
              resultCallback(false, alternatives);
            }
            
            // 최종 결과 처리 - resultCallback을 통해 VoiceService로 전달
            if (finalTranscript && resultCallback) {
              const sortedAlts = alternatives
                .map(a => ({ transcript: a.transcript, confidence: a.confidence ?? 0 }))
                .sort((a, b) => b.confidence - a.confidence);
              
              // VoiceService의 onResult 콜백으로 전달 (VoiceService에서 TranscriptProcessor 처리)
              resultCallback(true, sortedAlts);
            }
          };

          recognition.onerror = (event: any) => {
            const code = event?.error ?? 'unknown';
            
            // 'aborted'는 정상 종료로 처리
            if (code === 'aborted') {
              if (hasEnded || isIntentionallyStopped) {
                // 정상 종료
                isListening = false;
                useVoiceStore.getState().setListening(false);
                recognitionInstance = null;
                return;
              }
              // 자동 중단 (음성 미감지 등) - 에러 아님
              isListening = false;
              useVoiceStore.getState().setListening(false);
              recognitionInstance = null;
              return;
            }
            
            // 중요 에러만 CircuitBreaker에 기록
            const criticalErrors = ['not-allowed', 'audio-capture', 'network'];
            if (criticalErrors.includes(code)) {
              try {
                this.circuitBreaker.executeSync(() => {
                  throw new Error(`STT error: ${code}`);
                });
              } catch {
                // CircuitBreaker가 실패를 기록함
              }
            }
            
            // 에러 처리
            const msg = this.getErrorMessage(code);
            isListening = false;
            useVoiceStore.getState().setSTTError(msg);
            useVoiceStore.getState().setListening(false);
            recognitionInstance = null;
            if (errorCallback) {
              errorCallback({ code, message: msg });
            }
          };

          recognition.onend = () => {
            hasEnded = true;
            const listeningDuration = recognitionStartTime > 0 
              ? Date.now() - recognitionStartTime 
              : 0;
            
            isListening = false;
            const wasIntentionallyStopped = isIntentionallyStopped;
            isIntentionallyStopped = false;
            useVoiceStore.getState().setListening(false);
            
            // onend에서 최종 결과 처리 - 중간 결과를 최종 결과로 승격
            const currentTranscript = useVoiceStore.getState().transcript;
            if (currentTranscript && currentTranscript.trim() && !wasIntentionallyStopped && resultCallback) {
              const finalAlts = lastAlternatives.length > 0 
                ? lastAlternatives.map(a => ({ transcript: a.transcript, confidence: a.confidence ?? 0.8 }))
                : [{ transcript: currentTranscript, confidence: 0.8 }];
              
              // VoiceService의 onResult 콜백으로 전달 (VoiceService에서 TranscriptProcessor 처리)
              resultCallback(true, finalAlts);
            }
            
            recognitionStartTime = 0;
            recognitionInstance = null;
          };

          recognitionInstance = recognition;
          
          // CircuitBreaker를 사용하여 안전하게 시작
          try {
            this.circuitBreaker.executeSync(() => {
              recognition.start();
            });
          } catch (circuitError: any) {
            isListening = false;
            const msg = '음성 인식 서비스가 일시적으로 사용할 수 없습니다. 잠시 후 다시 시도해주세요.';
            useVoiceStore.getState().setSTTError(msg);
            if (errorCallback) {
              errorCallback({ code: 'circuit_open', message: msg });
            }
            return;
          }
        } catch (error: any) {
          isListening = false;
          const msg = error?.message || '음성 인식을 시작할 수 없습니다.';
          useVoiceStore.getState().setSTTError(msg);
          if (errorCallback) {
            errorCallback({ code: 'start_failed', message: msg });
          }
        }
      },

      stop: () => {
        // 의도적인 중단 플래그 설정
        isIntentionallyStopped = true;
        
        if (recognitionInstance) {
          try {
            if (typeof recognitionInstance.abort === 'function') {
              recognitionInstance.abort();
            } else {
              recognitionInstance.stop();
            }
          } catch (error) {
            console.warn('[VoiceService] STT 중지 중 오류:', error);
          }
          recognitionInstance = null;
        }
        isListening = false;
        useVoiceStore.getState().setListening(false);
      },

      isListening: () => isListening,

      onResult: (callback) => {
        resultCallback = callback;
      },

      onError: (callback) => {
        errorCallback = callback;
      },
    };
  }

  /**
   * ko-KR 보이스를 우선 선택하는 헬퍼
   */
  private pickVoice(voices: SpeechSynthesisVoice[], opts: { lang?: string; voiceName?: string }): SpeechSynthesisVoice | null {
    const { lang = 'ko-KR', voiceName } = opts;
    if (!voices?.length) return null;

    // voiceName이 명시되면 우선
    if (voiceName) {
      const named = voices.find(v => v.name === voiceName);
      if (named) return named;
    }
    // lang 우선(정확히 일치)
    const byLangExact = voices.find(v => v.lang === lang);
    if (byLangExact) return byLangExact;

    // lang prefix(ko-로 시작)
    const byLangPrefix = voices.find(v => v.lang?.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
    if (byLangPrefix) return byLangPrefix;

    // 기본값: 첫 번째
    return voices[0] ?? null;
  }

  /**
   * 기본 TTS Provider 생성
   */
  private createDefaultTTSProvider(): TTSProvider {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      throw new Error('브라우저가 음성 합성을 지원하지 않습니다.');
    }

    let currentUtterance: SpeechSynthesisUtterance | null = null;
    let utteranceQueue: string[] = [];
    let isProcessing = false;
    let isSpeaking = false;
    let isPaused = false;
    let voicesRef: SpeechSynthesisVoice[] | null = null;
    let unmountedRef = false;

    // 보이스 로드
    const refreshVoices = (): void => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (list && list.length) {
          voicesRef = list;
        }
      } catch {}
    };

    // 초기 보이스 로드
    refreshVoices();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
      // iOS/Safari 대응 - 타입 가드 사용
      const checkVoices = (): boolean => {
        const v = voicesRef;
        return v !== null && v.length > 0;
      };
      if (!checkVoices()) {
        setTimeout(refreshVoices, 150);
        setTimeout(refreshVoices, 500);
      }
    }

    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

    const processQueue = async (options: { rate?: number; pitch?: number; volume?: number; lang?: string; voiceName?: string } = {}) => {
      if (isProcessing || !utteranceQueue.length || unmountedRef) return;

      isProcessing = true;
      const text = utteranceQueue.shift()!;
      const utt = new SpeechSynthesisUtterance(text);
      
      // 옵션 적용(클램프)
      utt.rate = clamp(options.rate ?? 0.9, 0.1, 10);
      utt.pitch = clamp(options.pitch ?? 1.0, 0, 2);
      utt.volume = clamp(options.volume ?? 1.0, 0, 1);
      utt.lang = options.lang || 'ko-KR';

      // 보이스 선택
      const voices = voicesRef || window.speechSynthesis.getVoices();
      const voice = this.pickVoice(voices, options);
      if (voice) utt.voice = voice;

      utt.onstart = () => {
        if (unmountedRef) return;
        currentUtterance = utt;
        isSpeaking = true;
        isPaused = false;
        useVoiceStore.getState().setSpeaking(true);
      };

      utt.onend = () => {
        if (unmountedRef) return;
        currentUtterance = null;
        isSpeaking = false;
        isPaused = false;
        isProcessing = false;
        useVoiceStore.getState().setSpeaking(false);
        
        if (utteranceQueue.length) {
          setTimeout(() => processQueue(options), 60);
        }
      };

      utt.onerror = () => {
        if (unmountedRef) return;
        currentUtterance = null;
        isSpeaking = false;
        isPaused = false;
        isProcessing = false;
        useVoiceStore.getState().setSpeaking(false);
        
        if (utteranceQueue.length) {
          setTimeout(() => processQueue(options), 60);
        }
      };

      utt.onpause = () => {
        if (unmountedRef) return;
        isPaused = true;
        useVoiceStore.getState().setPaused(true);
      };

      utt.onresume = () => {
        if (unmountedRef) return;
        isPaused = false;
        useVoiceStore.getState().setPaused(false);
      };

      try {
        window.speechSynthesis.speak(utt);
      } catch (error) {
        isProcessing = false;
        currentUtterance = null;
        if (utteranceQueue.length) {
          setTimeout(() => processQueue(options), 60);
        }
      }
    };

    // 페이지 전환 감지
    if (typeof window !== 'undefined') {
      const handleBeforeUnload = () => {
        try { window.speechSynthesis.cancel(); } catch {}
        utteranceQueue = [];
        currentUtterance = null;
        isProcessing = false;
        isSpeaking = false;
        isPaused = false;
      };

      const handleVisibilityChange = () => {
        if (document.hidden) {
          handleBeforeUnload();
        }
      };

      window.addEventListener('beforeunload', handleBeforeUnload);
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return {
      speak: async (text: string | string[], options = {}) => {
        // Mic Mode 체크
        if (micMode.isActive() && !(options as any)?.allowDuringMic) {
          return;
        }

        const texts = (Array.isArray(text) ? text : [text])
          .map(t => String(t ?? '').trim())
          .filter(Boolean);

        if (!texts.length) return;

        // 기존 재생 정리
        try {
          window.speechSynthesis.cancel();
        } catch {}
        
        utteranceQueue = texts;
        useVoiceStore.getState().setTTSError(null);
        processQueue(options);
      },

      stop: () => {
        try {
          window.speechSynthesis.cancel();
        } catch {}
        utteranceQueue = [];
        currentUtterance = null;
        isProcessing = false;
        isSpeaking = false;
        isPaused = false;
        useVoiceStore.getState().setSpeaking(false);
      },

      pause: () => {
        if (!isSpeaking || isPaused) return;
        try {
          window.speechSynthesis.pause();
          isPaused = true;
          useVoiceStore.getState().setPaused(true);
        } catch {}
      },

      resume: () => {
        if (!isSpeaking || !isPaused) return;
        try {
          window.speechSynthesis.resume();
          isPaused = false;
          useVoiceStore.getState().setPaused(false);
        } catch {}
      },

      isSpeaking: () => isSpeaking,
    };
  }

  /**
   * Speech Recognition 생성자 가져오기
   */
  private getRecognitionCtor(): (new () => any) | null {
    if (typeof window === 'undefined') return null;
    const w = window as any;
    return w.SpeechRecognition || w.webkitSpeechRecognition || null;
  }

  /**
   * 에러 메시지 변환
   */
  private getErrorMessage(code: string): string {
    switch (code) {
      case 'not-allowed':
        return '마이크 권한이 거부되었습니다.';
      case 'no-speech':
        return '음성이 감지되지 않았습니다.';
      case 'audio-capture':
        return '마이크가 감지되지 않았습니다.';
      case 'network':
        return '네트워크 오류가 발생했습니다.';
      case 'aborted':
        return '음성 인식이 중단되었습니다.';
      default:
        return '음성 인식 오류가 발생했습니다.';
    }
  }

  /**
   * 이벤트 리스너 설정
   */
  private setupEventListeners(): void {
    // Mic Mode 변경 시 TTS 자동 중지
    VoiceEventBus.on(VoiceEventType.MIC_MODE, (event) => {
      const detail = event.detail as { active?: boolean };
      if (detail?.active && this.ttsProvider) {
        this.ttsProvider.stop();
      }
    });
  }

  /**
   * STT 시작
   */
  async startSTT(options?: StartSTTOptions): Promise<void> {
    // 이미 리스닝 중이면 무시
    if (this.sttProvider?.isListening()) {
      console.log('[VoiceService] 이미 리스닝 중 - 무시');
      return;
    }
    
    // 기존 인스턴스 완전히 정리 (속도 개선)
    if (this.sttProvider) {
      try {
        const wasListening = this.sttProvider.isListening();
        console.log('[VoiceService] 기존 STT Provider 정리 중...', { wasListening });
        
        if (wasListening) {
          this.sttProvider.stop();
          // Store 상태도 즉시 동기화
          useVoiceStore.getState().setListening(false);
        }
        
        // 콜백 초기화를 위해 최소 대기 (150ms -> 50ms로 단축)
        await Promise.race([
          new Promise(resolve => setTimeout(resolve, 50)),
          new Promise(resolve => {
            // Store 상태가 false가 되면 즉시 진행
            const checkInterval = setInterval(() => {
              if (!useVoiceStore.getState().isListening) {
                clearInterval(checkInterval);
                resolve(undefined);
              }
            }, 10);
            setTimeout(() => {
              clearInterval(checkInterval);
              resolve(undefined);
            }, 100);
          })
        ]);
        
        // 상태 재확인 (빠른 체크)
        const stillListening = this.sttProvider.isListening();
        if (stillListening) {
          console.warn('[VoiceService] Provider가 여전히 리스닝 중 - 강제 정리');
          try {
            this.sttProvider.stop();
          } catch (e) {
            console.warn('[VoiceService] 강제 정리 실패:', e);
          }
          useVoiceStore.getState().setListening(false);
          // 추가 대기 시간 단축 (100ms -> 30ms)
          await new Promise(resolve => setTimeout(resolve, 30));
        }
      } catch (error) {
        console.warn('[VoiceService] 기존 Provider 정리 중 오류:', error);
        // 오류 발생 시에도 상태는 리셋
        useVoiceStore.getState().setListening(false);
      }
    }
    
    // 초기화 확인
    if (!this.isInitialized) {
      try {
        this.init();
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : '초기화 중 오류가 발생했습니다.';
        useVoiceStore.getState().setSTTError(errorMsg);
        if (options?.onError) {
          options.onError(errorMsg);
        }
        throw error;
      }
    }

    if (!this.sttProvider) {
      const errorMsg = 'STT Provider가 초기화되지 않았습니다. 브라우저가 음성 인식을 지원하지 않을 수 있습니다.';
      useVoiceStore.getState().setSTTError(errorMsg);
      if (options?.onError) {
        options.onError(errorMsg);
      }
      throw new Error(errorMsg);
    }

    // TTS 중지
    if (this.ttsProvider) {
      this.ttsProvider.stop();
    }

    // 새로운 세션 ID 생성 (이전 결과 무시용)
    const sessionId = `stt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    this.currentSessionId = sessionId;
    this.isStopping = false; // 중지 플래그 해제
    
    const timestamp = new Date().toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '.' + Date.now().toString().slice(-3);
    console.log(
      `%c[${timestamp}] 🎤 새로운 STT 세션 시작:`,
      'color: #9C27B0; font-weight: bold;',
      sessionId
    );

    // Mic Mode 활성화 (Store 업데이트)
    useVoiceStore.getState().setMicMode(true);
    micMode.requestStart(); // 하위 호환성을 위해 유지 (내부적으로는 Store 사용)

    // 콜백 등록 (항상 설정 - TranscriptProcessor로 결과 전달)
    this.sttProvider.onResult((final, alternatives) => {
      // 중지 중이거나 세션이 변경되었으면 이전 결과 무시
      if (this.isStopping || !this.currentSessionId || this.currentSessionId !== sessionId) {
        return; // 조용히 무시
      }
      
      if (alternatives.length === 0) {
        return; // 빈 결과 무시
      }
      
      const sortedAlts = alternatives
        .map(a => ({ transcript: a.transcript, confidence: a.confidence ?? 0 }))
        .sort((a, b) => b.confidence - a.confidence);
      
      const bestTranscript = sortedAlts[0].transcript?.trim();
      
      if (!bestTranscript) {
        return; // 빈 transcript 무시
      }
      
      if (final) {
        // 최종 결과만 처리 (중간 결과는 무시)
        this.transcriptProcessor.processFinal(bestTranscript, sortedAlts, options?.onResult ? (text, alts) => {
          options.onResult!(text, alts);
          if (options.autoStop) {
            this.stopSTT();
          }
        } : undefined);
      }
      // 중간 결과는 TranscriptProcessor에서 처리하지 않음 (최종 결과만 처리)
    });

    if (options?.onError) {
      this.sttProvider.onError((error) => {
        console.error('[VoiceService] STT 오류:', error);
        options.onError!(error.message || '음성 인식 오류가 발생했습니다.');
      });
    } else {
      // 기본 에러 처리
      this.sttProvider.onError((error) => {
        console.error('[VoiceService] STT 오류:', error);
        useVoiceStore.getState().setSTTError(error.message || '음성 인식 오류가 발생했습니다.');
      });
    }

    await this.sttProvider.start();
  }

  /**
   * STT 중지
   */
  stopSTT(): void {
    const timestamp = new Date().toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '.' + Date.now().toString().slice(-3);
    
    // 중지 중 플래그 설정 (진행 중인 결과 처리 중단)
    this.isStopping = true;
    
    // 세션 ID 무효화 (이전 결과 무시)
    const oldSessionId = this.currentSessionId;
    this.currentSessionId = '';
    
    console.log(
      `%c[${timestamp}] 🛑 STT 중지 시작:`,
      'color: #F44336; font-weight: bold;',
      { oldSessionId, isListening: this.sttProvider?.isListening() }
    );
    
    // 이미 중지되었으면 무시 (중복 중지 방지)
    if (!this.sttProvider?.isListening()) {
      console.log('[VoiceService] 이미 중지됨 - 무시');
      this.isStopping = false;
      return;
    }
    
    if (this.sttProvider) {
      this.sttProvider.stop();
    }
    
    // Store 업데이트
    useVoiceStore.getState().setMicMode(false);
    useVoiceStore.getState().setListening(false);
    
    // transcript 완전 초기화 - 이전 결과가 남지 않도록
    useVoiceStore.getState().resetTranscript();
    
    // TranscriptProcessor 리셋
    if (this.transcriptProcessor) {
      this.transcriptProcessor.reset();
    }
    
    micMode.requestStop(); // 하위 호환성을 위해 유지
    
    // 중지 완료 후 플래그 해제 (짧은 딜레이로 진행 중인 콜백 완료 대기)
    setTimeout(() => {
      this.isStopping = false;
      console.log(`%c[${timestamp}] 🛑 STT 중지 완료`, 'color: #F44336;');
    }, 100);
  }

  /**
   * TTS 재생
   */
  async speak(text: string | string[], options?: { rate?: number; pitch?: number; volume?: number; lang?: string; allowDuringMic?: boolean }): Promise<void> {
    if (!this.isInitialized) {
      this.init();
    }

    if (!this.ttsProvider) {
      throw new Error('TTS Provider가 초기화되지 않았습니다.');
    }

    await this.ttsProvider.speak(text, options);
  }

  /**
   * TTS 중지
   */
  stopTTS(): void {
    if (this.ttsProvider) {
      this.ttsProvider.stop();
    }
  }

  /**
   * TTS 일시정지
   */
  pauseTTS(): void {
    if (this.ttsProvider) {
      this.ttsProvider.pause();
    }
  }

  /**
   * TTS 재개
   */
  resumeTTS(): void {
    if (this.ttsProvider) {
      this.ttsProvider.resume();
    }
  }

  /**
   * 현재 STT 상태
   */
  isSTTListening(): boolean {
    return this.sttProvider?.isListening() ?? false;
  }

  /**
   * 현재 STT 상태 전체 조회
   */
  getSTTState(): {
    isListening: boolean;
    transcript: string;
    alternatives: Array<{ transcript: string; confidence: number }>;
    error: string | null;
  } {
    const store = useVoiceStore.getState();
    return {
      isListening: this.sttProvider?.isListening() ?? false,
      transcript: store.transcript,
      alternatives: store.alternatives,
      error: store.sttError,
    };
  }

  /**
   * 현재 TTS 상태
   */
  isTTSSpeaking(): boolean {
    return this.ttsProvider?.isSpeaking() ?? false;
  }

  /**
   * 정답 목록 설정 (제어어로 등록하여 인식률 향상)
   */
  setAnswerList(answers: string[]): void {
    this.currentAnswerList = answers;
    console.log('[VoiceService] 정답 목록 설정:', answers.length, '개');
  }

  /**
   * TranscriptProcessor 인스턴스 접근 (명령어 실행 시간 기록용)
   */
  getTranscriptProcessor(): TranscriptProcessor {
    if (!this.transcriptProcessor) {
      this.transcriptProcessor = new TranscriptProcessor();
    }
    return this.transcriptProcessor;
  }
}

// Singleton 인스턴스
const VoiceService = new VoiceServiceClass();

// 자동 초기화
VoiceService.init();

export default VoiceService;

