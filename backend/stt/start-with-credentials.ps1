# Google Cloud Speech-to-Text 서버 시작 스크립트 (자동 인증 파일 탐지)

Write-Host "🚀 Google Cloud Speech-to-Text 서버 시작 중..." -ForegroundColor Green

# backend 폴더에서 JSON 파일 자동 탐지
$backendDir = Split-Path -Parent $PSScriptRoot
$jsonFiles = Get-ChildItem -Path $backendDir -Filter "*.json" -File | Where-Object { 
    $_.Name -like "*spatial-logic*" -or 
    $_.Name -like "*service-account*" -or 
    $_.Name -like "*credentials*" -or
    $_.Name -eq "secrets.json"
}

if ($jsonFiles.Count -eq 0) {
    Write-Host "❌ Google Cloud 인증 JSON 파일을 찾을 수 없습니다." -ForegroundColor Red
    Write-Host "💡 backend 폴더에 서비스 계정 키 JSON 파일을 넣어주세요." -ForegroundColor Yellow
    exit 1
}

# 첫 번째 JSON 파일 사용
$credFile = $jsonFiles[0].FullName
$env:GOOGLE_APPLICATION_CREDENTIALS = $credFile

Write-Host "✅ 인증 파일 자동 탐지: $credFile" -ForegroundColor Green

# 파일 존재 확인
if (-not (Test-Path $credFile)) {
    Write-Host "❌ 인증 파일을 찾을 수 없습니다: $credFile" -ForegroundColor Red
    exit 1
}

# 필요한 패키지 설치 확인
if (-not (Test-Path "node_modules")) {
    Write-Host "📦 필요한 패키지 설치 중..." -ForegroundColor Yellow
    npm install
}

# 서버 시작
Write-Host "🎤 STT 서버 시작 중 (포트: 8787)..." -ForegroundColor Green
Write-Host "💡 서버를 중지하려면 Ctrl+C를 누르세요." -ForegroundColor Cyan
npm start

