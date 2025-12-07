# Local network access (no ngrok needed)

Write-Host "🚀 Local network setup..." -ForegroundColor Green

# 1. Start Preview server
Write-Host "📦 Starting Preview server..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PWD'; npm run preview -- --host" -WindowStyle Normal

Start-Sleep -Seconds 3

# 2. Get IP address
Write-Host "🔍 Finding IP address..." -ForegroundColor Yellow
$ipAddresses = Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
    $_.IPAddress -notlike "127.*" -and 
    $_.IPAddress -notlike "169.254.*"
} | Select-Object -ExpandProperty IPAddress

if ($ipAddresses) {
    $localIP = $ipAddresses[0]
    $url = "http://$localIP:4173"
    
    Write-Host ""
    Write-Host ("="*60) -ForegroundColor Cyan
    Write-Host "📱 Mobile Access Info" -ForegroundColor Green
    Write-Host ("="*60) -ForegroundColor Cyan
    Write-Host "`nURL: $url" -ForegroundColor Yellow
    Write-Host ""
    
    # Generate QR code
    try {
        python -c "import qrcode; qr = qrcode.QRCode(border=1, box_size=1); qr.add_data('$url'); qr.make(fit=True); qr.print_ascii(invert=True)"
        Write-Host ""
    } catch {
        Write-Host "QR code generation failed (Python/qrcode needed)" -ForegroundColor Yellow
    }
    
    Write-Host ("="*60) -ForegroundColor Cyan
    Write-Host "✅ Done!" -ForegroundColor Green
    Write-Host ""
    Write-Host "📋 Instructions:" -ForegroundColor Cyan
    Write-Host "  1. Connect mobile and PC to same WiFi" -ForegroundColor White
    Write-Host "  2. Open URL on mobile browser" -ForegroundColor White
    Write-Host "  3. Install PWA: Menu → Add to Home Screen" -ForegroundColor White
    Write-Host ""
    Write-Host "⚠️  Note: HTTP only (some features may be limited)" -ForegroundColor Yellow
    Write-Host ""
} else {
    Write-Host "❌ Could not find IP address" -ForegroundColor Red
}

Write-Host "Close Preview server window to stop" -ForegroundColor Gray
