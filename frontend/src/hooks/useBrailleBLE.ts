import { useState, useCallback, useEffect } from "react";

/**
 * 점자 BLE 디바이스 연결 및 제어 Hook
 * 
 * 지원하는 하드웨어:
 * - Orbit Reader 20
 * - Refreshable Braille Display (일반)
 * - 점글이 표준 하드웨어 (Jeomgeuli)
 * - 기타 표준 BLE 점자 디스플레이
 */

// 전역 BLE 상태 (페이지 간 공유)
let globalBLEDevice: BluetoothDevice | null = null;
let globalBLECharacteristic: BluetoothRemoteGATTCharacteristic | null = null;
let globalBLEIsConnected = false;
let globalBLEDeviceName: string | null = null;

// BLE 서비스 및 특성 UUID (하드웨어별로 수정 필요)
const BRAILLE_SERVICE_UUID = "0000180a-0000-1000-8000-00805f9b34fb"; // Device Information Service (예시)
const BRAILLE_CHAR_UUID = "00002a29-0000-1000-8000-00805f9b34fb"; // Manufacturer Name String (예시)

// BT05 (HM-10 계열) 블루투스 모듈 UUID
const BT05_SERVICE_UUID = "0000ffe0-0000-1000-8000-00805f9b34fb"; // BT05 Service UUID (0xFFE0)
const BT05_CHAR_UUID = "0000ffe1-0000-1000-8000-00805f9b34fb"; // BT05 Characteristic UUID (0xFFE1)

// 하드웨어별 설정 (실제 하드웨어에 맞게 수정)
const HARDWARE_CONFIGS = {
  // Orbit Reader 20
  orbit: {
    serviceUUID: "0000180f-0000-1000-8000-00805f9b34fb",
    charUUID: "00002a19-0000-1000-8000-00805f9b34fb",
    namePrefix: "Orbit"
  },
  // BT05 (HM-10 계열) 블루투스 모듈
  bt05: {
    serviceUUID: "0000ffe0-0000-1000-8000-00805f9b34fb", // 0xFFE0
    charUUID: "0000ffe1-0000-1000-8000-00805f9b34fb",     // 0xFFE1
    namePrefix: "BT05"
  },
  // 일반 점자 디스플레이
  generic: {
    serviceUUID: BRAILLE_SERVICE_UUID,
    charUUID: BRAILLE_CHAR_UUID,
    namePrefix: "Braille"
  },
  // 점글이 표준 하드웨어 (Raspberry Pi → Arduino → 점자 모듈)
  jeomgeuli: {
    serviceUUID: "12345678-1234-5678-1234-56789abcdef0",
    charUUID: "abcdabcd-1234-5678-1111-abcdefabcdef",
    namePrefix: "Jeomgeuli"
  }
};

export interface BrailleBLEConfig {
  hardwareType?: 'orbit' | 'generic' | 'jeomgeuli' | 'bt05' | 'auto';
  serviceUUID?: string;
  charUUID?: string;
  namePrefix?: string;
}

export function useBrailleBLE(config: BrailleBLEConfig = {}) {
  // 전역 상태와 동기화
  const [isConnected, setIsConnected] = useState(globalBLEIsConnected);
  const [device, setDevice] = useState<BluetoothDevice | null>(globalBLEDevice);
  const [characteristic, setCharacteristic] = useState<BluetoothRemoteGATTCharacteristic | null>(globalBLECharacteristic);
  const [error, setError] = useState<string | null>(null);
  const [deviceName, setDeviceName] = useState<string | null>(globalBLEDeviceName);
  
  // 전역 상태 변경 감지 (다른 페이지에서 연결/해제 시)
  useEffect(() => {
    const checkGlobalState = () => {
      if (globalBLEIsConnected !== isConnected) {
        setIsConnected(globalBLEIsConnected);
      }
      if (globalBLEDevice !== device) {
        setDevice(globalBLEDevice);
      }
      if (globalBLECharacteristic !== characteristic) {
        setCharacteristic(globalBLECharacteristic);
      }
      if (globalBLEDeviceName !== deviceName) {
        setDeviceName(globalBLEDeviceName);
      }
    };
    
    // 주기적으로 전역 상태 확인 (간단한 동기화)
    const interval = setInterval(checkGlobalState, 500);
    return () => clearInterval(interval);
  }, [isConnected, device, characteristic, deviceName]);

  // 하드웨어 설정 결정
  const hardwareConfig = config.hardwareType && config.hardwareType !== 'auto'
    ? HARDWARE_CONFIGS[config.hardwareType]
    : HARDWARE_CONFIGS.generic;

  const serviceUUID = config.serviceUUID || hardwareConfig.serviceUUID;
  const charUUID = config.charUUID || hardwareConfig.charUUID;
  const namePrefix = config.namePrefix || hardwareConfig.namePrefix;

  // BLE 지원 확인
  const isBluetoothSupported = typeof navigator !== 'undefined' && 'bluetooth' in navigator;

  // 연결 상태 모니터링 (전역 상태도 업데이트)
  useEffect(() => {
    if (!device) return;

    const handleDisconnect = () => {
      console.log("[BLE] GATT 서버 연결 해제 감지");
      setIsConnected(false);
      setCharacteristic(null);
      setError("디바이스 연결이 끊어졌습니다.");
      // 전역 상태도 업데이트
      globalBLEIsConnected = false;
      globalBLECharacteristic = null;
      globalBLEDevice = null;
      globalBLEDeviceName = null;
    };

    device.addEventListener("gattserverdisconnected", handleDisconnect);
    return () => {
      device.removeEventListener("gattserverdisconnected", handleDisconnect);
    };
  }, [device]);

  const connect = useCallback(async () => {
    try {
      setError(null);

      if (!isBluetoothSupported) {
        throw new Error("Bluetooth API를 지원하지 않는 브라우저입니다. Chrome 또는 Edge를 사용해주세요.");
      }

      // 전역 상태가 이미 연결되어 있으면 재사용
      if (globalBLEDevice && globalBLECharacteristic && globalBLEIsConnected) {
        console.log("[BLE] 전역 BLE 디바이스 재사용");
        setDevice(globalBLEDevice);
        setCharacteristic(globalBLECharacteristic);
        setIsConnected(true);
        setDeviceName(globalBLEDeviceName);
        return;
      }

      // 로컬 디바이스가 이미 연결되어 있으면 전역 상태로 설정
      if (device && device.gatt?.connected) {
        console.log("[BLE] 로컬 디바이스를 전역 상태로 설정");
        globalBLEDevice = device;
        globalBLECharacteristic = characteristic;
        globalBLEIsConnected = true;
        globalBLEDeviceName = device.name || "점자 디스플레이";
        return;
      }

      // 이전에 연결된 디바이스가 있으면 재연결 시도
      const deviceToReconnect = device || globalBLEDevice;
      if (deviceToReconnect) {
        try {
          console.log("[BLE] 기존 디바이스 재연결 시도...");
          const server = await deviceToReconnect.gatt?.connect();
          if (server) {
            // BT05 Service UUID로 먼저 시도
            let service, char;
            try {
              service = await server.getPrimaryService(BT05_SERVICE_UUID);
              char = await service.getCharacteristic(BT05_CHAR_UUID);
              console.log("[BLE] BT05 Service로 재연결 성공");
            } catch (bt05Error) {
              service = await server.getPrimaryService(serviceUUID);
              char = await service.getCharacteristic(charUUID);
              console.log("[BLE] 기본 Service로 재연결 성공");
            }
            
            // 전역 상태 업데이트
            globalBLEDevice = deviceToReconnect;
            globalBLECharacteristic = char;
            globalBLEIsConnected = true;
            globalBLEDeviceName = deviceToReconnect.name || "점자 디스플레이";
            
            // 로컬 상태 업데이트
            setDevice(deviceToReconnect);
            setCharacteristic(char);
            setIsConnected(true);
            setDeviceName(globalBLEDeviceName);
            console.log("[BLE] 기존 디바이스로 재연결 성공:", deviceToReconnect.name);
            return;
          }
        } catch (reconnectError) {
          console.log("[BLE] 기존 디바이스 재연결 실패, 새로 연결 시도:", reconnectError);
          // 재연결 실패 시 전역 상태 초기화
          globalBLEDevice = null;
          globalBLECharacteristic = null;
          globalBLEIsConnected = false;
          globalBLEDeviceName = null;
        }
      }

      // 새 디바이스 연결
      console.log("[BLE] 새 디바이스 연결 시도...");
      // BT05 Service UUID (0xFFE0) - 숫자와 문자열 형식 모두 지원
      const newDevice = await (navigator as any).bluetooth.requestDevice({
        filters: [
          { namePrefix: "BT05" },  // BT05 이름 필터 (우선)
          { namePrefix: namePrefix },
          { namePrefix: "점자" },
          { services: [0xFFE0] },  // BT05 Service UUID (숫자 형식)
          { services: [BT05_SERVICE_UUID] }, // BT05 Service UUID (문자열 형식)
          { services: [serviceUUID] }
        ],
        optionalServices: [0xFFE0, BT05_SERVICE_UUID, serviceUUID] // BT05 Service UUID 추가 (숫자와 문자열 모두)
      });

      const server = await newDevice.gatt?.connect();
      if (!server) {
        throw new Error("GATT 서버 연결에 실패했습니다.");
      }

      // 점자 디스플레이 서비스 및 특성 가져오기
      // BT05인 경우 BT05 Service UUID를 우선 시도
      let service, char;
      try {
        // BT05 Service UUID로 먼저 시도
        service = await server.getPrimaryService(BT05_SERVICE_UUID);
        char = await service.getCharacteristic(BT05_CHAR_UUID);
        console.log("[BLE] BT05 Service로 연결 성공");
      } catch (bt05Error) {
        // BT05 Service가 없으면 기본 serviceUUID 사용
        console.log("[BLE] BT05 Service 실패, 기본 Service 시도:", bt05Error);
        service = await server.getPrimaryService(serviceUUID);
        char = await service.getCharacteristic(charUUID);
      }

      // 전역 상태 업데이트
      globalBLEDevice = newDevice;
      globalBLECharacteristic = char;
      globalBLEIsConnected = true;
      globalBLEDeviceName = newDevice.name || "점자 디스플레이";
      
      // 로컬 상태 업데이트
      setDevice(newDevice);
      setCharacteristic(char);
      setIsConnected(true);
      setDeviceName(globalBLEDeviceName);

      console.log("[BLE] 연결 성공:", newDevice.name);

    } catch (error: any) {
      console.error("[BLE] 연결 실패:", error);
      
      // 사용자가 취소한 경우는 오류로 처리하지 않음
      if (error?.name === 'NotFoundError' || error?.name === 'SecurityError') {
        const message = error.name === 'SecurityError' 
          ? "Bluetooth 권한이 필요합니다. 브라우저 설정에서 권한을 허용해주세요."
          : "디바이스를 찾을 수 없거나 사용자가 취소했습니다.";
        setError(message);
        console.log("[BLE]", message);
        return;
      }
      
      // 다른 오류는 설정
      setError(error?.message || "BLE 연결에 실패했습니다.");
      throw error;
    }
  }, [device, isBluetoothSupported, serviceUUID, charUUID, namePrefix]);

  const disconnect = useCallback(async () => {
    const deviceToDisconnect = device || globalBLEDevice;
    if (deviceToDisconnect?.gatt?.connected) {
      try {
        deviceToDisconnect.gatt.disconnect();
        console.log("[BLE] GATT 서버 연결 해제");
      } catch (error) {
        console.error("[BLE] 연결 해제 중 오류:", error);
      }
    }
    
    // 전역 상태 초기화
    globalBLEDevice = null;
    globalBLECharacteristic = null;
    globalBLEIsConnected = false;
    globalBLEDeviceName = null;
    
    // 로컬 상태 초기화
    setIsConnected(false);
    setDevice(null);
    setCharacteristic(null);
    setDeviceName(null);
    setError(null);
    console.log("[BLE] 연결 해제됨");
  }, [device]);

  /**
   * 점자 패턴 배열을 BLE로 전송 (리팩토링: CMD 제거)
   * @param patterns 패턴 배열 (0x00~0x3F)
   */
  const writePatterns = useCallback(async (patterns: number[]) => {
    // 전역 characteristic 우선 사용
    const activeCharacteristic = characteristic || globalBLECharacteristic;
    const activeConnected = isConnected || globalBLEIsConnected;
    
    if (!activeCharacteristic || !activeConnected) {
      throw new Error("BLE 디바이스가 연결되지 않았습니다.");
    }

    try {
      // 패턴 배열을 Uint8Array로 변환 (6-bit 마스킹)
      const buffer = new Uint8Array(patterns.map(p => p & 0x3F));
      
      // 디버그 로그
      console.log(`[BLE] 📦 전송할 패턴 (${patterns.length}개):`);
      patterns.forEach((pattern, idx) => {
        const masked = pattern & 0x3F;
        console.log(`[BLE]   패턴 ${idx + 1}: 0x${masked.toString(16).toUpperCase().padStart(2, '0')}`);
      });

      // 한 번에 전송 (전역 characteristic 사용)
      await activeCharacteristic.writeValue(buffer);
      
      // 패턴 간 delay (필요시)
      if (patterns.length > 1) {
        await new Promise(resolve => setTimeout(resolve, 50 * patterns.length));
      }
      
      console.log(`[BLE] ✅ ${patterns.length}개 패턴 전송 완료`);
    } catch (error: any) {
      console.error("[BLE] 패턴 전송 실패:", error);
      setError(`전송 실패: ${error?.message || '알 수 없는 오류'}`);
      throw error;
    }
  }, [characteristic, isConnected]);

  /**
   * 점자 셀 배열을 BLE로 전송 (레거시 호환)
   * @deprecated writePatterns 사용 권장
   * @param cells 점자 셀 배열 (각 셀은 6개 점을 나타내는 숫자 배열)
   */
  const writeCells = useCallback(async (cells: number[][]) => {
    // 전역 characteristic 우선 사용
    const activeCharacteristic = characteristic || globalBLECharacteristic;
    const activeConnected = isConnected || globalBLEIsConnected;
    
    if (!activeCharacteristic || !activeConnected) {
      throw new Error("BLE 디바이스가 연결되지 않았습니다.");
    }

    try {
      // 점자 셀을 바이트 배열로 변환
      // 각 셀의 6개 점을 하나의 바이트로 변환 (비트 마스킹)
      const buffer = new Uint8Array(cells.length);
      cells.forEach((cell, idx) => {
        // 6개 점을 바이트로 변환 (점이 있으면 1, 없으면 0)
        // 점자 표준: [1,2,3,4,5,6] 순서
        buffer[idx] = cell.reduce((acc, dot, i) => {
          return acc | ((dot ? 1 : 0) << i);
        }, 0);
      });

      await activeCharacteristic.writeValue(buffer);
      console.log(`[BLE] ${cells.length}개 셀 전송 완료`);
    } catch (error: any) {
      console.error("[BLE] 점자 패턴 전송 실패:", error);
      setError(`전송 실패: ${error?.message || '알 수 없는 오류'}`);
      throw error;
    }
  }, [characteristic, isConnected]);

  /**
   * 텍스트를 BLE로 전송 (아두이노가 자체적으로 점자 변환)
   * 아두이노는 BTSerial.readStringUntil('\n')으로 텍스트를 받아서 자체 변환합니다.
   * @param text 전송할 텍스트
   */
  const writeText = useCallback(async (text: string) => {
    if (!text.trim()) {
      console.warn("[BLE] 빈 텍스트");
      return;
    }

    // 전역 characteristic 우선 사용
    let activeCharacteristic = characteristic || globalBLECharacteristic;
    let activeConnected = isConnected || globalBLEIsConnected;
    
    // 연결이 끊어졌으면 재연결 시도
    if (!activeCharacteristic || !activeConnected) {
      const deviceToReconnect = device || globalBLEDevice;
      if (deviceToReconnect) {
        try {
          console.log("[BLE] 연결 끊김 감지, 재연결 시도...");
          const server = await deviceToReconnect.gatt?.connect();
          if (server) {
            let service, char;
            try {
              service = await server.getPrimaryService(BT05_SERVICE_UUID);
              char = await service.getCharacteristic(BT05_CHAR_UUID);
            } catch {
              service = await server.getPrimaryService(serviceUUID);
              char = await service.getCharacteristic(charUUID);
            }
            
            // 전역 상태 업데이트
            globalBLECharacteristic = char;
            globalBLEIsConnected = true;
            activeCharacteristic = char;
            activeConnected = true;
            
            // 로컬 상태도 업데이트
            setCharacteristic(char);
            setIsConnected(true);
            console.log("[BLE] 재연결 성공");
          }
        } catch (reconnectError) {
          console.error("[BLE] 재연결 실패:", reconnectError);
          throw new Error("BLE 디바이스가 연결되지 않았습니다. 다시 연결해주세요.");
        }
      } else {
        throw new Error("BLE 디바이스가 연결되지 않았습니다.");
      }
    }

    try {
      // 텍스트를 UTF-8 바이트 배열로 변환하고 개행 문자 추가
      // 아두이노는 BTSerial.readStringUntil('\n')으로 읽습니다
      const encoder = new TextEncoder();
      const textWithNewline = text + '\n';
      const buffer = encoder.encode(textWithNewline);
      
      // 디버깅: 전송할 데이터 상세 로그
      console.log(`[BLE] 📤 텍스트 전송 시작: "${text}"`);
      console.log(`[BLE] 📦 버퍼 크기: ${buffer.length} bytes`);
      console.log(`[BLE] 📦 버퍼 내용 (hex):`, Array.from(buffer).map(b => '0x' + b.toString(16).padStart(2, '0')).join(' '));
      console.log(`[BLE] 📦 버퍼 내용 (text):`, textWithNewline);
      if (activeCharacteristic) {
        console.log(`[BLE] 🔌 Characteristic 상태:`, {
          uuid: activeCharacteristic.uuid,
          properties: activeCharacteristic.properties,
          service: activeCharacteristic.service?.uuid
        });
      }

      // 텍스트 전송 (전역 characteristic 사용)
      if (!activeCharacteristic) {
        throw new Error("Characteristic이 설정되지 않았습니다.");
      }
      await activeCharacteristic.writeValue(buffer);
      
      console.log(`[BLE] ✅ 텍스트 전송 완료: "${text}"`);
      console.log(`[BLE] 💡 아두이노가 데이터를 받아서 점자로 출력해야 합니다.`);
    } catch (error: any) {
      console.error("[BLE] ❌ 텍스트 전송 실패:", error);
      setError(`텍스트 전송 실패: ${error?.message || '알 수 없는 오류'}`);
      throw error;
    }
  }, [characteristic, isConnected]);

  /**
   * 레거시 호환: 패턴 배열 직접 전송
   * @deprecated writePatterns 사용 권장
   */
  const writePattern = useCallback(async (pattern: number[]) => {
    await writePatterns(pattern);
  }, [writePatterns]);

  /**
   * 단일 패턴 전송
   */
  const sendSingle = useCallback(async (pattern: number) => {
    await writePatterns([pattern & 0x3F]);
  }, [writePatterns]);

  /**
   * 다중 패턴 전송
   */
  const sendMulti = useCallback(async (patterns: number[]) => {
    await writePatterns(patterns.map(p => p & 0x3F));
  }, [writePatterns]);

  /**
   * 모든 셀 클리어 (3개 셀 모두 0x00)
   */
  const sendClear = useCallback(async () => {
    await writePatterns([0x00, 0x00, 0x00]);
  }, [writePatterns]);

  /**
   * 테스트 모드 (dot1~dot6 순차 출력)
   */
  const sendTest = useCallback(async () => {
    const testPatterns = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20]; // dot1~dot6
    for (const pattern of testPatterns) {
      await writePatterns([pattern]);
      await new Promise(resolve => setTimeout(resolve, 1000)); // 1초 대기
    }
    await writePatterns([0x00]); // 마지막에 클리어
  }, [writePatterns]);

  return {
    isConnected,
    isBluetoothSupported,
    deviceName,
    error,
    connect,
    disconnect,
    writePatterns,
    writeCells, // 레거시 호환
    writeText,
    writePattern, // 레거시 호환
    sendSingle,
    sendMulti,
    sendClear,
    sendTest
  };
}

export default useBrailleBLE;
