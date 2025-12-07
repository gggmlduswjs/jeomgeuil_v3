/**
 * WhisperProvider - OpenAI Whisper API를 사용한 STT Provider
 * MediaRecorder를 사용하여 오디오를 녹음하고 백엔드 API로 전송
 */

import { STTProvider } from '../services/VoiceService';
import { apiBase } from '../lib/http';

export default class WhisperProvider implements STTProvider {
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private isRecording: boolean = false;
  private resultCallback: ((final: boolean, alternatives: Array<{ transcript: string; confidence?: number }>) => void) | null = null;
  private errorCallback: ((error: { code: string; message?: string }) => void) | null = null;
  private stream: MediaStream | null = null;
  private language: string = 'ko'; // 기본값: 한국어

  /**
   * STT 시작 (녹음 시작)
   */
  async start(): Promise<void> {
    if (this.isRecording) {
      console.warn('[WhisperProvider] 이미 녹음 중입니다.');
      return;
    }

    try {
      // 마이크 권한 요청 및 스트림 가져오기
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      // MediaRecorder 초기화 (webm 형식 사용 - 브라우저 호환성 좋음)
      const mimeType = this.getSupportedMimeType();
      const options: MediaRecorderOptions = {};
      
      if (mimeType) {
        options.mimeType = mimeType;
      }

      this.mediaRecorder = new MediaRecorder(this.stream, options);
      this.audioChunks = [];

      // 녹음 데이터 수집
      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          this.audioChunks.push(event.data);
        }
      };

      // 녹음 중지 시 처리
      this.mediaRecorder.onstop = async () => {
        await this.processRecording();
        this.cleanup();
      };

      // 녹음 시작
      this.mediaRecorder.start(1000); // 1초마다 데이터 수집
      this.isRecording = true;

      console.log('[WhisperProvider] 녹음 시작');
    } catch (error: any) {
      const errorMsg = error.message || '마이크 접근 권한이 필요합니다.';
      console.error('[WhisperProvider] 녹음 시작 실패:', errorMsg);
      
      if (this.errorCallback) {
        this.errorCallback({
          code: 'permission_denied',
          message: errorMsg,
        });
      }
      
      this.cleanup();
      throw error;
    }
  }

  /**
   * STT 중지 (녹음 중지 및 전송)
   */
  stop(): void {
    if (!this.isRecording || !this.mediaRecorder) {
      return;
    }

    // 녹음 중지 (onstop 이벤트가 자동으로 발생하여 처리됨)
    if (this.mediaRecorder.state === 'recording') {
      this.mediaRecorder.stop();
    }
    
    this.isRecording = false;
    console.log('[WhisperProvider] 녹음 중지 요청');
  }

  /**
   * 리스닝 상태 확인
   */
  isListening(): boolean {
    return this.isRecording;
  }

  /**
   * 결과 콜백 등록
   */
  onResult(callback: (final: boolean, alternatives: Array<{ transcript: string; confidence?: number }>) => void): void {
    this.resultCallback = callback;
  }

  /**
   * 에러 콜백 등록
   */
  onError(callback: (error: { code: string; message?: string }) => void): void {
    this.errorCallback = callback;
  }

  /**
   * 언어 설정
   */
  setLanguage(language: string): void {
    this.language = language;
  }

  /**
   * 녹음 완료 후 처리 (백엔드로 전송)
   */
  private async processRecording(): Promise<void> {
    if (this.audioChunks.length === 0) {
      console.warn('[WhisperProvider] 녹음 데이터가 없습니다.');
      if (this.errorCallback) {
        this.errorCallback({
          code: 'no_audio_data',
          message: '녹음된 오디오 데이터가 없습니다.',
        });
      }
      return;
    }

    try {
      // 오디오 블롭 생성
      const audioBlob = new Blob(this.audioChunks, { type: 'audio/webm' });
      
      console.log('[WhisperProvider] 오디오 전송 시작:', {
        size: audioBlob.size,
        type: audioBlob.type,
      });

      // FormData 생성
      const formData = new FormData();
      formData.append('audio', audioBlob, 'recording.webm');
      formData.append('language', this.language);

      // 백엔드 API로 전송
      const response = await fetch(`${apiBase}/chat/whisper/transcribe/`, {
        method: 'POST',
        body: formData,
        headers: {
          'ngrok-skip-browser-warning': '69420', // ngrok 경고 페이지 스킵
        },
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errorMessage = errorData.detail || errorData.message || `HTTP ${response.status}`;
        
        console.error('[WhisperProvider] API 오류:', errorMessage);
        
        if (this.errorCallback) {
          this.errorCallback({
            code: errorData.error || 'api_error',
            message: errorMessage,
          });
        }
        return;
      }

      // 결과 파싱
      const result = await response.json();
      
      if (result.ok && result.text) {
        console.log('[WhisperProvider] 변환 성공:', result.text);
        
        // 결과 콜백 호출
        if (this.resultCallback) {
          this.resultCallback(true, [
            {
              transcript: result.text,
              confidence: 1.0, // Whisper는 confidence를 제공하지 않으므로 1.0으로 설정
            },
          ]);
        }
      } else {
        console.warn('[WhisperProvider] 결과가 비어있습니다.');
        if (this.errorCallback) {
          this.errorCallback({
            code: 'empty_result',
            message: '변환된 텍스트가 없습니다.',
          });
        }
      }
    } catch (error: any) {
      console.error('[WhisperProvider] 처리 중 오류:', error);
      
      if (this.errorCallback) {
        this.errorCallback({
          code: 'processing_error',
          message: error.message || '오디오 처리 중 오류가 발생했습니다.',
        });
      }
    }
  }

  /**
   * 리소스 정리
   */
  private cleanup(): void {
    // 스트림 정리
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }

    // MediaRecorder 정리
    this.mediaRecorder = null;
    this.audioChunks = [];
  }

  /**
   * 지원되는 MIME 타입 찾기
   */
  private getSupportedMimeType(): string | null {
    const types = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
      'audio/wav',
    ];

    for (const type of types) {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    }

    // 기본값 반환 (브라우저가 자동으로 선택)
    return null;
  }
}

