# ngrok으로 프론트엔드 서버 노출 스크립트

Write-Host "🚀 ngrok으로 프론트엔드 서버 노출 중..." -ForegroundColor Green
Write-Host ""

# 포트 확인 (Vite preview 기본 포트: 4173)
$port = 4173

# ngrok 실행
Write-Host "📡 ngrok 터널 생성 중 (포트: $port)..." -ForegroundColor Yellow
Write-Host ""

# ngrok 실행
Start-Process -FilePath "ngrok" -ArgumentList "http", $port -NoNewWindow

Write-Host "✅ ngrok이 실행되었습니다!" -ForegroundColor Green
Write-Host ""
Write-Host "📱 다음 단계:" -ForegroundColor Cyan
Write-Host "1. 브라우저에서 http://localhost:4040 접속" -ForegroundColor White
Write-Host "2. 'Forwarding' 섹션에서 HTTPS URL 확인" -ForegroundColor White
Write-Host "3. 모바일에서 해당 URL로 접속하여 PWA 설치" -ForegroundColor White
Write-Host ""
Write-Host "💡 또는 다음 명령어로 URL 확인:" -ForegroundColor Yellow
Write-Host "   curl http://localhost:4040/api/tunnels" -ForegroundColor Gray
Write-Host ""
Write-Host "⏹️  종료하려면 Ctrl+C를 누르거나 ngrok 프로세스를 종료하세요." -ForegroundColor Yellow

