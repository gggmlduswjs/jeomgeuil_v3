# Google Cloud Speech-to-Text 서버

이 서버는 Google Cloud Speech-to-Text API를 사용하여 실시간 음성 인식을 제공합니다.

## 설정 방법

### 1. Google Cloud 인증 정보 설정

Google Cloud 프로젝트에서 서비스 계정 키를 생성하고 환경 변수로 설정:

```bash
# Windows PowerShell
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\your\service-account-key.json"

# Linux/Mac
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/your/service-account-key.json"
```

또는 `.env` 파일에 추가:
```
GOOGLE_APPLICATION_CREDENTIALS=C:\path\to\your\service-account-key.json
```

### 2. 필요한 패키지 설치

```bash
cd backend/stt
npm install
```

또는 프로젝트 루트에서:
```bash
npm install --prefix backend/stt
```

### 3. 환경 변수 설정

`.env` 파일 생성 (또는 기존 파일에 추가):
```
STT_STREAM_PORT=8787
STT_LANGUAGE=ko-KR
STT_MAX_ALTS=5
GOOGLE_APPLICATION_CREDENTIALS=C:\path\to\your\service-account-key.json
```

### 4. 서버 실행

```bash
# TypeScript 직접 실행 (ts-node 필요)
npx ts-node backend/stt/server.ts

# 또는 빌드 후 실행
npm run build --prefix backend/stt
node backend/stt/dist/server.js
```

### 5. 프론트엔드 설정

`frontend/.env` 파일 생성:
```
VITE_STT_PROVIDER=google
VITE_STT_WS_URL=ws://localhost:8787/stt
```

## 특징

- **실시간 스트리밍**: WebSocket을 통한 실시간 음성 인식
- **한국어 최적화**: `ko-KR` 언어 코드 사용
- **도메인 특화**: 점자 학습 관련 명령어 인식률 향상 (phrase hints)
- **중간 결과**: `interimResults: true`로 실시간 텍스트 표시
- **다중 대안**: 최대 5개의 인식 결과 제공

## 포트 변경

기본 포트는 `8787`입니다. `STT_STREAM_PORT` 환경 변수로 변경 가능합니다.

## ngrok을 통한 외부 접근

ngrok을 사용하여 외부에서 접근 가능하도록 설정:

```bash
ngrok http 8787
```

그 후 프론트엔드 `.env`에서:
```
VITE_STT_WS_URL=wss://your-ngrok-url.ngrok-free.app/stt
```

**주의**: WebSocket은 `ws://` 또는 `wss://` 프로토콜을 사용합니다.

