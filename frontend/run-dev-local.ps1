# 컴퓨터 브라우저에서 개발 모드로 실행하는 스크립트
# DevTools로 오류 확인 가능

Write-Host "🚀 개발 서버 시작 중..." -ForegroundColor Green
Write-Host ""
Write-Host "📱 접속 주소:" -ForegroundColor Cyan
Write-Host "   http://localhost:5173" -ForegroundColor Yellow
Write-Host ""
Write-Host "💡 브라우저에서 위 주소로 접속하세요!" -ForegroundColor Green
Write-Host "   F12를 눌러 DevTools를 열면 콘솔 오류를 확인할 수 있습니다." -ForegroundColor Gray
Write-Host ""

# 개발 서버 실행
npm run dev

