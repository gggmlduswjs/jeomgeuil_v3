# Google Cloud Speech-to-Text 서버 시작 스크립트 (Windows PowerShell)

Write-Host "🚀 Google Cloud Speech-to-Text 서버 시작 중..." -ForegroundColor Green

# 환경 변수 확인
if (-not $env:GOOGLE_APPLICATION_CREDENTIALS) {
    Write-Host "⚠️  GOOGLE_APPLICATION_CREDENTIALS 환경 변수가 설정되지 않았습니다." -ForegroundColor Yellow
    Write-Host "💡 다음 명령어로 설정하세요:" -ForegroundColor Yellow
    Write-Host '   $env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\your\service-account-key.json"' -ForegroundColor Cyan
    exit 1
}

# JSON 파일 존재 확인
$credPath = $env:GOOGLE_APPLICATION_CREDENTIALS
if (-not (Test-Path $credPath)) {
    Write-Host "❌ 인증 파일을 찾을 수 없습니다: $credPath" -ForegroundColor Red
    exit 1
}

Write-Host "✅ 인증 파일 확인됨: $credPath" -ForegroundColor Green

# 필요한 패키지 설치 확인
if (-not (Test-Path "node_modules")) {
    Write-Host "📦 필요한 패키지 설치 중..." -ForegroundColor Yellow
    npm install
}

# 서버 시작
Write-Host "🎤 STT 서버 시작 중 (포트: 8787)..." -ForegroundColor Green
npm start

