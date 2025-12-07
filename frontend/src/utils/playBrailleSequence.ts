/**
 * "학교"라는 단어를 학습하는 기능
 * 
 * 사용자가 '학습 시작' 버튼을 누르면 아래 시나리오대로 동작합니다.
 * 
 * [동작 시나리오 (순서 중요)]
 * 1. 전체 단어 음성: TTS로 "학교"라고 말한다.
 * 2. 대기: 1.5초 동안 기다린다.
 * 3. 첫 번째 글자 ('학'):
 *    - TTS로 "학"이라고 말한다.
 *    - 동시에 블루투스로 문자열 "학"을 전송한다. (아두이노가 점자를 띄움)
 *    - 화면의 점자 셀 UI도 '학'에 맞는 모양으로 업데이트한다.
 * 4. 대기: 2초 동안 기다린다 (사용자가 점자를 만질 시간).
 * 5. 두 번째 글자 ('교'):
 *    - TTS로 "교"라고 말한다.
 *    - 동시에 블루투스로 문자열 "교"를 전송한다.
 *    - 화면의 점자 셀 UI를 '교' 모양으로 업데이트한다.
 * 6. 종료: 2초 후 블루투스로 "off"를 보내 점자를 끈다.
 */

/**
 * Promise로 감싼 setTimeout
 */
function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * TTS로 텍스트를 읽어주는 함수 (브라우저 내장 speechSynthesis 사용)
 */
function speakText(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) {
      console.warn('TTS를 지원하지 않는 브라우저입니다.');
      resolve();
      return;
    }

    // 이전 음성 중지
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ko-KR';
    utterance.rate = 0.9; // 속도 조절
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    utterance.onend = () => {
      resolve();
    };

    utterance.onerror = (error) => {
      console.error('TTS 오류:', error);
      resolve();
    };

    window.speechSynthesis.speak(utterance);
  });
}

/**
 * 아두이노로 텍스트를 전송하는 함수
 * 실제 구현에서는 useBraillePlayback의 writeText를 사용합니다.
 */
type SendToArduinoFn = (text: string) => Promise<void>;

/**
 * 점자 셀 UI를 업데이트하는 함수
 * 실제 구현에서는 상태 업데이트 함수를 전달합니다.
 */
type UpdateBrailleUI = (cells: number[][]) => void;

/**
 * "학교" 학습 시퀀스 실행 함수
 * 
 * @param sendToArduino 아두이노로 텍스트를 전송하는 함수
 * @param updateUI 점자 셀 UI를 업데이트하는 함수 (선택)
 */
export async function playBrailleSequence(
  sendToArduino: SendToArduinoFn,
  updateUI?: UpdateBrailleUI
): Promise<void> {
  try {
    // 1. 전체 단어 음성: "학교"
    console.log('[학습] 전체 단어 음성 시작: "학교"');
    await speakText('학교');

    // 2. 대기: 1.5초
    console.log('[학습] 1.5초 대기...');
    await delay(1500);

    // 3. 첫 번째 글자 ('학')
    console.log('[학습] 첫 번째 글자: "학"');
    
    // TTS와 점자 전송을 동시에 시작
    const ttsPromise = speakText('학');
    const braillePromise = sendToArduino('학');
    
    // UI 업데이트 (선택)
    if (updateUI) {
      // '학'의 점자 패턴: 셀1(초성 ㅎ): {0,1,0,1,1,0}, 셀2(모음 ㅏ): {1,1,0,0,0,1}, 셀3(받침 ㄱ): {1,0,0,0,0,0}
      updateUI([
        [0, 1, 0, 1, 1, 0], // 셀1: ㅎ
        [1, 1, 0, 0, 0, 1], // 셀2: ㅏ
        [1, 0, 0, 0, 0, 0], // 셀3: ㄱ
      ]);
    }
    
    // TTS와 점자 전송이 모두 완료될 때까지 대기
    await Promise.all([ttsPromise, braillePromise]);

    // 4. 대기: 2초 (사용자가 점자를 만질 시간)
    console.log('[학습] 2초 대기 (점자 만지기 시간)...');
    await delay(2000);

    // 5. 두 번째 글자 ('교')
    console.log('[학습] 두 번째 글자: "교"');
    
    // TTS와 점자 전송을 동시에 시작
    const ttsPromise2 = speakText('교');
    const braillePromise2 = sendToArduino('교');
    
    // UI 업데이트 (선택)
    if (updateUI) {
      // '교'의 점자 패턴: 셀1(초성 ㄱ): {0,0,0,1,0,0}, 셀2(모음 ㅛ): {0,0,1,1,0,1}, 셀3: {0,0,0,0,0,0}
      updateUI([
        [0, 0, 0, 1, 0, 0], // 셀1: ㄱ
        [0, 0, 1, 1, 0, 1], // 셀2: ㅛ
        [0, 0, 0, 0, 0, 0], // 셀3: 꺼짐
      ]);
    }
    
    // TTS와 점자 전송이 모두 완료될 때까지 대기
    await Promise.all([ttsPromise2, braillePromise2]);

    // 6. 종료: 2초 후 "off" 전송
    console.log('[학습] 2초 대기 후 점자 끄기...');
    await delay(2000);
    await sendToArduino('off');
    
    console.log('[학습] 시퀀스 완료');
  } catch (error) {
    console.error('[학습] 시퀀스 실행 중 오류:', error);
    throw error;
  }
}

/**
 * 사용 예시 (React 컴포넌트에서):
 * 
 * ```tsx
 * import { playBrailleSequence } from '@/utils/playBrailleSequence';
 * import { useBraillePlayback } from '@/hooks/useBraillePlayback';
 * 
 * function LearnComponent() {
 *   const braille = useBraillePlayback({
 *     serial: { baudRate: 9600 },
 *   });
 *   
 *   const [brailleCells, setBrailleCells] = useState<number[][]>([
 *     [0, 0, 0, 0, 0, 0],
 *     [0, 0, 0, 0, 0, 0],
 *     [0, 0, 0, 0, 0, 0],
 *   ]);
 * 
 *   const handleStart = async () => {
 *     try {
 *       await playBrailleSequence(
 *         braille.writeText, // 아두이노로 텍스트 전송
 *         setBrailleCells     // UI 업데이트
 *       );
 *     } catch (error) {
 *       console.error('학습 시퀀스 실행 실패:', error);
 *     }
 *   };
 * 
 *   return (
 *     <button onClick={handleStart}>학습 시작</button>
 *   );
 * }
 * ```
 */

