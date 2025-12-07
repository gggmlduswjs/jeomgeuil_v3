# ngrok 고정 도메인 설정 가이드

## 📌 중요 사항

**ngrok 고정 도메인은 유료 플랜에서만 제공됩니다.**
- 무료 플랜: 매번 랜덤 도메인 생성
- 유료 플랜: 고정 도메인 사용 가능

## 🔧 설정 방법

### 방법 1: 환경 변수 사용 (추천)

PowerShell에서:
```powershell
$env:NGROK_DOMAIN = "your-domain.ngrok-free.app"
```

또는 영구적으로 설정:
```powershell
[System.Environment]::SetEnvironmentVariable("NGROK_DOMAIN", "your-domain.ngrok-free.app", "User")
```

### 방법 2: ngrok.yml 설정 파일 사용

`C:\Users\user\.ngrok2\ngrok.yml` 파일에 추가:

```yaml
authtoken: YOUR_AUTH_TOKEN
tunnels:
  frontend:
    proto: http
    addr: 4173
    domain: your-domain.ngrok-free.app
```

그리고 스크립트 실행 시:
```powershell
ngrok start frontend
```

### 방법 3: 명령줄에서 직접 지정

`ngrok.ps1` 스크립트를 수정하여 직접 도메인 입력:

```powershell
# ngrok.ps1 파일에서
$fixedDomain = "your-domain.ngrok-free.app"
```

## 🚀 사용 방법

1. **고정 도메인 설정 후:**
   ```powershell
   npm run ngrok
   ```

2. **고정 도메인이 설정되어 있으면 자동으로 사용됩니다.**

3. **고정 도메인이 없으면 랜덤 도메인을 사용합니다.**

## 📝 ngrok 계정에서 고정 도메인 생성

1. https://dashboard.ngrok.com 접속
2. 로그인
3. "Domains" 메뉴에서 고정 도메인 생성
4. 생성된 도메인을 위 방법 중 하나로 설정

## ⚠️ 주의사항

- 고정 도메인은 유료 플랜에서만 제공됩니다
- Django `ALLOWED_HOSTS`에 고정 도메인을 추가해야 합니다
- 고정 도메인을 사용하면 매번 같은 URL이 생성되어 편리합니다

