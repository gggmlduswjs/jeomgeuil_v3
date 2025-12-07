# Mobile access fix script

Write-Host "🔧 Mobile access fix..." -ForegroundColor Green

# 1. Check Preview server
Write-Host "`n1. Checking Preview server..." -ForegroundColor Yellow
$preview = netstat -ano | findstr ":4173" | findstr "LISTENING"
if (-not $preview) {
    Write-Host "   Starting Preview server..." -ForegroundColor Yellow
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PWD'; npm run preview -- --host" -WindowStyle Normal
    Start-Sleep -Seconds 3
}

# 2. Get IP address
Write-Host "`n2. Getting IP address..." -ForegroundColor Yellow
$ips = Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
    $_.IPAddress -notlike "127.*" -and 
    $_.IPAddress -notlike "169.254.*"
} | Select-Object -ExpandProperty IPAddress

if ($ips) {
    $mainIP = $ips[0]
    $url = "http://$mainIP:4173"
    
    Write-Host ""
    Write-Host ("="*60) -ForegroundColor Cyan
    Write-Host "📱 Mobile Access URL" -ForegroundColor Green
    Write-Host ("="*60) -ForegroundColor Cyan
    Write-Host "`nURL: $url" -ForegroundColor Yellow
    Write-Host ""
    
    # QR code
    try {
        python -c "import qrcode; qr = qrcode.QRCode(border=1, box_size=1); qr.add_data('$url'); qr.make(fit=True); qr.print_ascii(invert=True)"
        Write-Host ""
    } catch {
        Write-Host "QR code generation failed" -ForegroundColor Yellow
    }
    
    Write-Host ("="*60) -ForegroundColor Cyan
    Write-Host ""
    Write-Host "📋 Instructions:" -ForegroundColor Cyan
    Write-Host "  1. Make sure mobile and PC are on same WiFi" -ForegroundColor White
    Write-Host "  2. Open URL on mobile browser: $url" -ForegroundColor White
    Write-Host "  3. If not working, try firewall fix below" -ForegroundColor Yellow
    Write-Host ""
    
    # 3. Firewall fix
    Write-Host "3. Firewall check..." -ForegroundColor Yellow
    Write-Host "   Adding firewall rule for port 4173..." -ForegroundColor Gray
    try {
        netsh advfirewall firewall add rule name="Vite Preview" dir=in action=allow protocol=TCP localport=4173 2>$null
        Write-Host "   ✅ Firewall rule added" -ForegroundColor Green
    } catch {
        Write-Host "   ⚠️  Firewall rule may already exist" -ForegroundColor Yellow
    }
    
    Write-Host ""
    Write-Host "✅ Setup complete!" -ForegroundColor Green
    Write-Host "Try accessing: $url on your mobile" -ForegroundColor Cyan
    
} else {
    Write-Host "❌ Could not find IP address" -ForegroundColor Red
    Write-Host "Make sure you're connected to WiFi" -ForegroundColor Yellow
}

