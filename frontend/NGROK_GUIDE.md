# ngrok 사용 가이드

## 🚀 빠른 시작

### 1단계: 프론트엔드 빌드 및 실행
```powershell
# 빌드
npm run build

# Preview 서버 실행 (포트 4173)
npm run preview -- --host
```

### 2단계: 새 터미널에서 ngrok 실행
```powershell
ngrok http 4173
```

### 3단계: ngrok URL 확인
1. **웹 인터페이스**: 브라우저에서 `http://localhost:4040` 접속
2. **터미널 출력**: ngrok 실행 화면에서 `Forwarding` 섹션 확인
3. **API로 확인**:
   ```powershell
   curl http://localhost:4040/api/tunnels | ConvertFrom-Json | Select-Object -ExpandProperty tunnels | Select-Object -First 1 -ExpandProperty public_url
   ```

### 4단계: 모바일에서 접속
- ngrok에서 제공된 HTTPS URL을 모바일 브라우저에서 열기
- PWA 설치 프롬프트가 나타나면 "홈 화면에 추가" 선택

## 📱 예시 URL 형식
```
https://xxxx-xx-xx-xx-xx.ngrok-free.app
```

## ⚠️ 주의사항
- 무료 ngrok은 URL이 매번 변경됩니다
- ngrok 세션이 종료되면 URL도 사라집니다
- HTTPS가 자동으로 제공되어 PWA 테스트에 적합합니다

## 🔧 문제 해결

### ngrok이 실행되지 않을 때
```powershell
# ngrok 설치 확인
ngrok version

# ngrok 인증 토큰 설정 (처음 한 번만)
ngrok config add-authtoken YOUR_TOKEN
```

### 포트가 이미 사용 중일 때
```powershell
# 다른 포트 사용
npm run preview -- --host --port 4174
ngrok http 4174
```

### Preview 서버가 실행되지 않을 때
```powershell
# 포트 확인
netstat -ano | findstr :4173

# 프로세스 종료 후 재시작
npm run preview -- --host
```

