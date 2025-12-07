# QR 코드 생성 유틸리티 (독립 실행 가능)

param(
    [Parameter(Mandatory=$true)]
    [string]$Url
)

Write-Host "📱 QR 코드 생성 중..." -ForegroundColor Yellow

try {
    # Python 확인
    $pythonCmd = $null
    if (Get-Command python -ErrorAction SilentlyContinue) {
        $pythonCmd = "python"
    } elseif (Get-Command python3 -ErrorAction SilentlyContinue) {
        $pythonCmd = "python3"
    }
    
    if (-not $pythonCmd) {
        Write-Host "❌ Python이 설치되어 있지 않습니다." -ForegroundColor Red
        Write-Host ""
        Write-Host "💡 설치 방법:" -ForegroundColor Yellow
        Write-Host "   1. https://www.python.org/downloads/ 에서 Python 설치" -ForegroundColor White
        Write-Host "   2. pip install qrcode[pil] 실행" -ForegroundColor White
        exit 1
    }
    
    # qrcode 모듈 확인
    $checkModule = & $pythonCmd -c "import qrcode" 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ qrcode 모듈이 설치되어 있지 않습니다." -ForegroundColor Red
        Write-Host ""
        Write-Host "💡 설치 방법:" -ForegroundColor Yellow
        Write-Host "   pip install qrcode[pil]" -ForegroundColor White
        exit 1
    }
    
    # QR 코드 생성
    $qrScript = @"
import qrcode
import sys
url = sys.argv[1]
qr = qrcode.QRCode(border=1)
qr.add_data(url)
qr.make()
qr.print_ascii(invert=True)
print(f"\nURL: {url}")
"@
    
    $qrScript | Out-File -FilePath "$env:TEMP\qr_gen_temp.py" -Encoding UTF8 -Force
    & $pythonCmd "$env:TEMP\qr_gen_temp.py" $Url
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host ""
        Write-Host "✅ QR 코드 생성 완료!" -ForegroundColor Green
    } else {
        Write-Host "❌ QR 코드 생성 실패" -ForegroundColor Red
        exit 1
    }
    
} catch {
    Write-Host "❌ 오류: $_" -ForegroundColor Red
    Write-Host ""
    Write-Host "💡 대체 방법: 온라인 QR 코드 생성기 사용" -ForegroundColor Yellow
    Write-Host "   https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=$Url" -ForegroundColor Gray
    exit 1
}

