export type STTAlt = { transcript: string; confidence?: number };

export default class GoogleStreamingProvider {
  private ws: WebSocket | null = null;
  private listening = false;
  private onResultCb?: (final: boolean, alts: STTAlt[]) => void;
  private onErrorCb?: (err: { code: string; message?: string }) => void;
  private media: MediaStream | null = null;
  private processor?: ScriptProcessorNode;
  private audioCtx?: AudioContext;

  onResult(cb: (final: boolean, alts: STTAlt[]) => void) { this.onResultCb = cb; }
  onError(cb: (err: { code: string; message?: string }) => void) { this.onErrorCb = cb; }
  isListening() { return this.listening; }

  async start() {
    if (this.listening) {
      console.log('[GoogleSTT] 이미 리스닝 중입니다.');
      return;
    }
    this.listening = true;
    try {
      const url = import.meta.env.VITE_STT_WS_URL as string;
      if (!url) {
        throw new Error('VITE_STT_WS_URL is not set');
      }
      
      const timestamp = new Date().toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '.' + Date.now().toString().slice(-3);
      console.log(`%c[${timestamp}] 🔵 WebSocket 연결 시도:`, 'color: #2196F3; font-weight: bold;', url);
      this.ws = new WebSocket(url);
      this.ws.binaryType = 'arraybuffer';
      
      // WebSocket 연결 대기 (최대 5초) - Promise 먼저 설정
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('WebSocket 연결 타임아웃'));
        }, 5000);
        
        // 연결 성공 핸들러
        this.ws!.onopen = () => {
          clearTimeout(timeout);
          const timestamp = new Date().toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '.' + Date.now().toString().slice(-3);
          console.log(`%c[${timestamp}] 🟢 WebSocket 연결 성공`, 'color: #4CAF50; font-weight: bold;', url);
          resolve();
        };
        
        // 연결 오류 핸들러
        this.ws!.onerror = (error) => {
          clearTimeout(timeout);
          console.error('[GoogleSTT] WebSocket 연결 오류:', error);
          reject(new Error('WebSocket 연결 실패'));
        };
      });
      
      // 연결 성공 후 이벤트 핸들러 등록
      // WebSocket 메시지 수신
      this.ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(String(e.data));
          const timestamp = new Date().toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '.' + Date.now().toString().slice(-3);
          
          if (msg.type === 'result' && this.onResultCb) {
            const alts: STTAlt[] = Array.isArray(msg.alternatives) ? msg.alternatives : [];
            const isFinal = !!msg.final;
            
            if (alts.length > 0) {
              const best = alts[0];
              const confidence = (best.confidence || 0) * 100;
              const status = isFinal ? '✅ 최종' : '🔄 중간';
              
              console.log(
                `%c[${timestamp}] ${status} 인식 결과`,
                `color: ${isFinal ? '#4CAF50' : '#FF9800'}; font-weight: bold;`,
                `"${best.transcript}"`,
                `(${confidence.toFixed(1)}%)`
              );
              
              // 대안 결과도 표시
              if (alts.length > 1) {
                console.log(
                  `%c  └─ 대안:`,
                  'color: #9E9E9E; font-size: 0.9em;',
                  alts.slice(1, 3).map(a => `"${a.transcript}" (${((a.confidence || 0) * 100).toFixed(1)}%)`).join(', ')
                );
              }
            } else {
              console.log(`%c[${timestamp}] ⚠️ 빈 결과`, 'color: #FF9800;');
            }
            
            this.onResultCb(isFinal, alts);
          } else if (msg.type === 'error' && this.onErrorCb) {
            console.error(`%c[${timestamp}] ❌ 서버 오류:`, 'color: #F44336; font-weight: bold;', msg.error);
            this.onErrorCb({ code: 'remote', message: msg.error });
          } else {
            console.log(`%c[${timestamp}] 📨 메시지:`, 'color: #2196F3;', msg.type, msg);
          }
        } catch (err) {
          console.error(`%c[GoogleSTT] 메시지 파싱 오류:`, 'color: #F44336; font-weight: bold;', err);
        }
      };
      
      // WebSocket 오류
      this.ws.onerror = (error) => {
        console.error('[GoogleSTT] WebSocket 오류:', error);
        this.onErrorCb?.({ code: 'ws_error', message: 'WebSocket 연결 오류' });
        this.listening = false;
      };
      
      // WebSocket 연결 종료
      this.ws.onclose = (event) => {
        console.log('[GoogleSTT] WebSocket 연결 종료:', event.code, event.reason || '이유 없음');
        this.listening = false;
        
        // 리소스 정리
        try {
          if (this.processor) {
            this.processor.disconnect();
            this.processor = undefined;
          }
          if (this.audioCtx) {
            this.audioCtx.close();
            this.audioCtx = undefined;
          }
          if (this.media) {
            this.media.getTracks().forEach(t => {
              t.stop();
              this.media?.removeTrack(t);
            });
            this.media = null;
          }
        } catch (e) {
          console.warn('[GoogleSTT] onclose 정리 오류:', e);
        }
        
        if (event.code !== 1000) { // 정상 종료가 아닌 경우
          console.error('[GoogleSTT] 비정상 종료:', event.code, event.reason);
          this.onErrorCb?.({ code: 'ws_closed', message: `연결 종료: ${event.code}` });
        }
      };
      
      await this.initMic();
      const micTimestamp = new Date().toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '.' + Date.now().toString().slice(-3);
      console.log(`%c[${micTimestamp}] 🎤 마이크 초기화 완료`, 'color: #9C27B0; font-weight: bold;');
    } catch (e: any) {
      console.error('[GoogleSTT] 시작 실패:', e);
      this.onErrorCb?.({ code: 'start_failed', message: e?.message || '알 수 없는 오류' });
      this.listening = false;
      if (this.ws) {
        try {
          this.ws.close();
        } catch {}
        this.ws = null;
      }
    }
  }

  stop() {
    console.log('[GoogleSTT] 중지 요청');
    this.listening = false;
    
    // 오디오 처리 정리
    try { 
      if (this.processor) {
        this.processor.disconnect();
        this.processor = undefined;
      }
    } catch (e) {
      console.warn('[GoogleSTT] processor 정리 오류:', e);
    }
    
    try { 
      if (this.audioCtx) {
        this.audioCtx.close();
        this.audioCtx = undefined;
      }
    } catch (e) {
      console.warn('[GoogleSTT] audioCtx 정리 오류:', e);
    }
    
    // 미디어 스트림 정리
    try { 
      if (this.media) {
        this.media.getTracks().forEach(t => {
          t.stop();
          this.media?.removeTrack(t);
        });
        this.media = null;
      }
    } catch (e) {
      console.warn('[GoogleSTT] media 정리 오류:', e);
    }
    
    // WebSocket 정리
    try { 
      if (this.ws) {
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.close(1000, '정상 종료');
        }
        this.ws = null;
      }
    } catch (e) {
      console.warn('[GoogleSTT] WebSocket 정리 오류:', e);
    }
    
    console.log('[GoogleSTT] 중지 완료');
  }

  private async initMic() {
    this.audioCtx = new AudioContext({ sampleRate: 16000 });
    this.media = await navigator.mediaDevices.getUserMedia({ audio: true });
    const src = this.audioCtx.createMediaStreamSource(this.media);
    this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);
    src.connect(this.processor);
    this.processor.connect(this.audioCtx.destination);
    this.processor.onaudioprocess = (e) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const input = e.inputBuffer.getChannelData(0);
      const buf = new ArrayBuffer(input.length * 2);
      const view = new DataView(buf);
      for (let i = 0; i < input.length; i++) {
        let s = Math.max(-1, Math.min(1, input[i]));
        view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      }
      try { this.ws.send(buf); } catch { /* no-op */ }
    };
  }
}


