import { useCallback, useEffect } from "react";
import type { TTSOptions, TTSHookReturn } from "@/types";
import VoiceService from "../services/VoiceService";
import { useVoiceStore } from "../store/voice";

/**
 * useTTS - VoiceService의 TTS Provider를 사용하는 React 훅
 * 기존 API를 유지하면서 VoiceService를 단일 소스로 사용합니다.
 */
function useTTS(): TTSHookReturn {
  const isSupported = typeof window !== "undefined" && "speechSynthesis" in window;
  
  // Zustand store에서 상태 가져오기
  const isSpeaking = useVoiceStore(state => state.isSpeaking);
  const isPaused = useVoiceStore(state => state.isPaused);
  const error = useVoiceStore(state => state.ttsError);

  const speak = useCallback(async (text: string | string[], options: TTSOptions = {}) => {
    if (!isSupported) {
      console.warn("Speech synthesis is not supported in this browser");
      return;
    }
    
    try {
      await VoiceService.speak(text, options);
    } catch (err) {
      console.error("TTS Error:", err);
    }
  }, [isSupported]);

  const stop = useCallback(() => {
    if (!isSupported) return;
    VoiceService.stopTTS();
  }, [isSupported]);

  const pause = useCallback(() => {
    if (!isSupported) return;
    VoiceService.pauseTTS();
  }, [isSupported]);

  const resume = useCallback(() => {
    if (!isSupported) return;
    VoiceService.resumeTTS();
  }, [isSupported]);

  // 언마운트 시 정리 (VoiceService가 전역이므로 여기서는 상태만 확인)
  useEffect(() => {
    // VoiceService는 전역 싱글톤이므로 언마운트 시 정리 불필요
    // 필요시 VoiceService에서 처리
  }, []);

  return {
    speak,
    stop,
    pause,
    resume,
    isSpeaking,
    isPaused,
    isSupported,
    isLoading: false, // VoiceService에서 로딩 상태 관리 안 함 (필요시 추가 가능)
    error,
  };
}

// named export와 default export 모두 제공
export { useTTS };
export default useTTS;
