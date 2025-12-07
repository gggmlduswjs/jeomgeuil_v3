# Django 서버 재시작 스크립트

Write-Host "🔄 Django 서버 재시작 중..." -ForegroundColor Green

# 기존 Django 프로세스 종료
$djangoProcesses = Get-Process -Name "python" -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -like "*manage.py*runserver*" -or $_.Path -like "*python*"
}
if ($djangoProcesses) {
    Write-Host "기존 Django 서버 종료 중..." -ForegroundColor Yellow
    $djangoProcesses | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
}

# Django 서버 시작
Write-Host "Django 서버 시작 중..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PWD'; python manage.py runserver" -WindowStyle Normal

Write-Host "✅ Django 서버 재시작 완료!" -ForegroundColor Green
Write-Host "이제 ngrok 주소가 바뀌어도 자동으로 허용됩니다." -ForegroundColor Cyan

