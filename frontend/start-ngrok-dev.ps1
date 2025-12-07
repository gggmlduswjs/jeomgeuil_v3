# ngrok으로 개발 모드 앱 실행 스크립트
# - 프론트엔드 개발 서버 (포트 5173)
# - 백엔드 서버 (포트 8000)
# - ngrok으로 두 서버 모두 노출

Write-Host "🚀 ngrok으로 개발 모드 앱 실행 중..." -ForegroundColor Green
Write-Host ""

$frontendPort = 5173
$backendPort = 8000

# 1. 기존 프로세스 종료
Write-Host "🧹 기존 프로세스 정리 중..." -ForegroundColor Yellow
Get-Process -Name "ngrok" -ErrorAction SilentlyContinue | Stop-Process -Force
Get-Process -Name "node" -ErrorAction SilentlyContinue | Where-Object { 
    $_.Path -like "*$PWD*" -or $_.CommandLine -like "*vite*"
} | Stop-Process -Force -ErrorAction SilentlyContinue

# 포트 5173, 8000 사용 중인 프로세스 종료
$ports = @($frontendPort, $backendPort)
foreach ($port in $ports) {
    $processes = netstat -ano | findstr ":$port" | findstr "LISTENING"
    if ($processes) {
        $processes | ForEach-Object {
            $processId = ($_ -split '\s+')[-1]
            if ($processId -and $processId -ne "0" -and $processId -match '^\d+$') {
                Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
            }
        }
    }
}
Start-Sleep -Seconds 2

# 2. 백엔드 서버 시작
Write-Host "🔧 백엔드 서버 시작 중 (포트 $backendPort)..." -ForegroundColor Yellow
$backendDir = Split-Path -Parent $PSScriptRoot
$backendPath = Join-Path $backendDir "backend"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$backendPath'; python manage.py runserver $backendPort" -WindowStyle Minimized
Start-Sleep -Seconds 3

# 3. 프론트엔드 개발 서버 시작
Write-Host "⚛️  프론트엔드 개발 서버 시작 중 (포트 $frontendPort)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PWD'; npm run dev" -WindowStyle Minimized
Start-Sleep -Seconds 5

# 4. 백엔드 ngrok 터널 생성
Write-Host "📡 백엔드 ngrok 터널 생성 중..." -ForegroundColor Yellow
Start-Process -FilePath "ngrok" -ArgumentList "http", $backendPort -WindowStyle Minimized
Start-Sleep -Seconds 4

# 5. 프론트엔드 ngrok 터널 생성 (다른 포트 사용)
Write-Host "📡 프론트엔드 ngrok 터널 생성 중..." -ForegroundColor Yellow
# ngrok은 하나의 프로세스로 여러 터널을 만들 수 없으므로, config 파일 사용 또는 별도 포트 사용
# 대신 프론트엔드만 ngrok으로 노출하고, 프론트엔드에서 백엔드로 프록시 사용
Start-Process -FilePath "ngrok" -ArgumentList "http", $frontendPort -WindowStyle Minimized
Start-Sleep -Seconds 4

# 6. ngrok URL 감지
Write-Host "🔍 ngrok URL 감지 중..." -ForegroundColor Yellow
$frontendUrl = $null
$backendUrl = $null
$maxRetries = 40
for ($i = 0; $i -lt $maxRetries; $i++) {
    Start-Sleep -Milliseconds 500
    try {
        $response = Invoke-RestMethod -Uri "http://127.0.0.1:4040/api/tunnels" -TimeoutSec 2 -ErrorAction Stop
        if ($response -and $response.tunnels) {
            foreach ($tunnel in $response.tunnels) {
                if ($tunnel.config.addr -eq "http://localhost:$frontendPort" -or $tunnel.config.addr -eq "http://127.0.0.1:$frontendPort") {
                    $frontendUrl = $tunnel.public_url
                }
                if ($tunnel.config.addr -eq "http://localhost:$backendPort" -or $tunnel.config.addr -eq "http://127.0.0.1:$backendPort") {
                    $backendUrl = $tunnel.public_url
                }
            }
            if ($frontendUrl -and $backendUrl) {
                break
            }
        }
    } catch {
        # Ignore errors
    }
    if ($i % 4 -eq 0 -and $i -gt 0) { 
        Write-Host "." -NoNewline -ForegroundColor Gray 
    }
}
Write-Host ""

# 7. 결과 표시
$separator = -join (1..60 | ForEach-Object { "=" })
Write-Host "`n$separator" -ForegroundColor Cyan
Write-Host "✅ ngrok 터널 생성 완료!" -ForegroundColor Green
Write-Host "$separator" -ForegroundColor Cyan

if ($frontendUrl) {
    Write-Host "`n📱 프론트엔드 URL: $frontendUrl" -ForegroundColor Yellow
    Write-Host "   (모바일에서 이 URL로 접속하세요!)" -ForegroundColor White
}

if ($backendUrl) {
    Write-Host "`n🔧 백엔드 URL: $backendUrl" -ForegroundColor Yellow
    Write-Host "   (API 엔드포인트: $backendUrl/api)" -ForegroundColor White
}

if ($frontendUrl) {
    # 환경변수 파일 업데이트
    Write-Host "`n📝 프론트엔드 환경변수 업데이트 중..." -ForegroundColor Yellow
    $envFile = Join-Path $PWD ".env.local"
    if ($backendUrl) {
        $apiUrl = "$backendUrl/api"
    } else {
        $apiUrl = "http://127.0.0.1:8000/api"
    }
    "VITE_API_BASE_URL=$apiUrl" | Out-File -FilePath $envFile -Encoding UTF8 -Force
    Write-Host "✅ .env.local 업데이트 완료: VITE_API_BASE_URL=$apiUrl" -ForegroundColor Green
    Write-Host "   (프론트엔드 개발 서버를 재시작해야 환경변수가 적용됩니다)" -ForegroundColor Yellow
}

Write-Host "`n$separator" -ForegroundColor Cyan
Write-Host "📋 사용 방법:" -ForegroundColor Cyan
Write-Host "  1. 모바일 브라우저에서 프론트엔드 URL 접속" -ForegroundColor White
Write-Host "  2. PWA 설치: 브라우저 메뉴 -> '홈 화면에 추가'" -ForegroundColor White
Write-Host "  3. ngrok 웹 인터페이스: http://127.0.0.1:4040" -ForegroundColor White
Write-Host "$separator" -ForegroundColor Cyan

Write-Host "`n⏹️  종료하려면 각 창을 닫거나 Ctrl+C를 누르세요." -ForegroundColor Yellow
Write-Host ""

