# ngrok execution + auto URL detection + QR code display

Write-Host "🚀 Starting ngrok..." -ForegroundColor Green

# 1. Terminate existing processes
Write-Host "🧹 Stopping existing ngrok processes..." -ForegroundColor Yellow
Get-Process -Name "ngrok" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 1

# 2. Force stop all node processes and restart Preview server
$port = 4173
Write-Host "🔄 Force restarting Preview server (port $port)..." -ForegroundColor Yellow

# Kill all node processes (more aggressive)
Get-Process -Name "node" -ErrorAction SilentlyContinue | Where-Object { 
    $_.Path -like "*$PWD*" -or $_.CommandLine -like "*preview*"
} | Stop-Process -Force -ErrorAction SilentlyContinue

# Also kill processes on port 4173
$processes = netstat -ano | findstr ":$port" | findstr "LISTENING"
if ($processes) {
    $processes | ForEach-Object {
        $processId = ($_ -split '\s+')[-1]
        if ($processId -and $processId -ne "0" -and $processId -match '^\d+$') {
            Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
        }
    }
}
Start-Sleep -Seconds 3

# Start Preview server (config already has host: '0.0.0.0', so no need for --host flag)
Write-Host "📦 Starting Preview server with new config..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PWD'; npm run preview" -WindowStyle Minimized
Start-Sleep -Seconds 4

# 3. Start ngrok (auto random domain)
Write-Host "📡 Creating ngrok tunnel..." -ForegroundColor Yellow
Start-Process -FilePath "ngrok" -ArgumentList "http", $port -WindowStyle Minimized
Start-Sleep -Seconds 4

# 4. Auto detect URL (enhanced retry logic)
Write-Host "🔍 Detecting ngrok URL..." -ForegroundColor Yellow
$url = $null
$maxRetries = 40  # Max 20 seconds wait
for ($i = 0; $i -lt $maxRetries; $i++) {
    Start-Sleep -Milliseconds 500
    try {
        $response = Invoke-RestMethod -Uri "http://127.0.0.1:4040/api/tunnels" -TimeoutSec 2 -ErrorAction Stop
        if ($response -and $response.tunnels -and $response.tunnels.Count -gt 0) {
            # Prefer HTTPS URL
            $httpsTunnel = $response.tunnels | Where-Object { $_.public_url -like "https://*" } | Select-Object -First 1
            if ($httpsTunnel) {
                $url = $httpsTunnel.public_url
            } else {
                $url = $response.tunnels[0].public_url
            }
            break
        }
    } catch {
        # Ignore errors and continue
    }
    if ($i % 4 -eq 0 -and $i -gt 0) { 
        Write-Host "." -NoNewline -ForegroundColor Gray 
    }
}
Write-Host ""

# 5. Display URL and generate QR code
if ($url) {
    $separator = -join (1..60 | ForEach-Object { "=" })
    Write-Host "`n$separator" -ForegroundColor Cyan
    Write-Host "✅ ngrok tunnel created!" -ForegroundColor Green
    Write-Host "$separator" -ForegroundColor Cyan
    Write-Host "`n📱 Public URL: $url`n" -ForegroundColor Yellow
    
    # Generate QR code
    $qrGenerated = $false
    try {
        # Find Python command
        $pythonCmd = $null
        if (Get-Command python3 -ErrorAction SilentlyContinue) {
            $pythonCmd = "python3"
        } elseif (Get-Command python -ErrorAction SilentlyContinue) {
            $pythonCmd = "python"
        }
        
        if ($pythonCmd) {
            # Check if qrcode module is installed
            $checkScript = "$env:TEMP\check_qrcode.py"
            @('import qrcode', 'print("OK")') | Out-File -FilePath $checkScript -Encoding UTF8 -Force
            $checkQrcode = & $pythonCmd $checkScript 2>&1
            Remove-Item $checkScript -ErrorAction SilentlyContinue
            if ($LASTEXITCODE -eq 0 -and $checkQrcode -match "OK") {
                # qrcode is installed, generate QR code
                $qrScriptPath = "$env:TEMP\qr_gen.py"
                $pythonLines = @(
                    'import qrcode',
                    'import sys',
                    'url = sys.argv[1]',
                    'qr = qrcode.QRCode(border=1, box_size=1, error_correction=qrcode.constants.ERROR_CORRECT_L)',
                    'qr.add_data(url)',
                    'qr.make(fit=True)',
                    'qr.print_ascii(invert=True)'
                )
                $pythonLines | Out-File -FilePath $qrScriptPath -Encoding UTF8 -Force
                
                $qrOutput = & $pythonCmd $qrScriptPath $url 2>&1
                if ($LASTEXITCODE -eq 0) {
                    Write-Host $qrOutput
                    Write-Host "`n✅ QR code generated!" -ForegroundColor Green
                    $qrGenerated = $true
                } else {
                    throw "QR code generation failed"
                }
            } else {
                # qrcode not installed, try to install
                Write-Host "📦 qrcode module not found. Installing..." -ForegroundColor Yellow
                $installOutput = & $pythonCmd -m pip install qrcode[pil] 2>&1
                if ($LASTEXITCODE -eq 0) {
                    Write-Host "✅ qrcode installed successfully!" -ForegroundColor Green
                    # Retry QR code generation
                    $qrScriptPath = "$env:TEMP\qr_gen.py"
                    $pythonLines = @(
                        'import qrcode',
                        'import sys',
                        'url = sys.argv[1]',
                        'qr = qrcode.QRCode(border=1, box_size=1, error_correction=qrcode.constants.ERROR_CORRECT_L)',
                        'qr.add_data(url)',
                        'qr.make(fit=True)',
                        'qr.print_ascii(invert=True)'
                    )
                    $pythonLines | Out-File -FilePath $qrScriptPath -Encoding UTF8 -Force
                    
                    $qrOutput = & $pythonCmd $qrScriptPath $url 2>&1
                    if ($LASTEXITCODE -eq 0) {
                        Write-Host $qrOutput
                        Write-Host "`n✅ QR code generated!" -ForegroundColor Green
                        $qrGenerated = $true
                    } else {
                        throw "QR code generation failed after installation"
                    }
                } else {
                    throw "Failed to install qrcode"
                }
            }
        } else {
            throw "Python not found"
        }
    } catch {
        if (-not $qrGenerated) {
            Write-Host "⚠️  QR code generation failed" -ForegroundColor Yellow
            if ($pythonCmd) {
                # Try to check what went wrong
                $testScript = "$env:TEMP\test_qrcode.py"
                @('try:', '    import qrcode', '    print("OK")', 'except Exception as e:', '    print(f"ERROR: {e}")') | Out-File -FilePath $testScript -Encoding UTF8 -Force
                $testResult = & $pythonCmd $testScript 2>&1
                Remove-Item $testScript -ErrorAction SilentlyContinue
                
                if ($testResult -match "ERROR") {
                    Write-Host "💡 qrcode module is not installed. Installing..." -ForegroundColor Cyan
                    $installResult = & $pythonCmd -m pip install qrcode[pil] 2>&1
                    if ($LASTEXITCODE -eq 0) {
                        Write-Host "✅ qrcode installed! Retrying QR code generation..." -ForegroundColor Green
                        # Retry generation
                        $qrScriptPath = "$env:TEMP\qr_gen.py"
                        $pythonLines = @(
                            'import qrcode',
                            'import sys',
                            'url = sys.argv[1]',
                            'qr = qrcode.QRCode(border=1, box_size=1, error_correction=qrcode.constants.ERROR_CORRECT_L)',
                            'qr.add_data(url)',
                            'qr.make(fit=True)',
                            'qr.print_ascii(invert=True)'
                        )
                        $pythonLines | Out-File -FilePath $qrScriptPath -Encoding UTF8 -Force
                        $qrOutput = & $pythonCmd $qrScriptPath $url 2>&1
                        if ($LASTEXITCODE -eq 0) {
                            Write-Host $qrOutput
                            Write-Host "`n✅ QR code generated!" -ForegroundColor Green
                            $qrGenerated = $true
                        }
                    } else {
                        Write-Host "💡 Failed to auto-install. Please run manually:" -ForegroundColor Cyan
                        Write-Host "   $pythonCmd -m pip install qrcode[pil]" -ForegroundColor White
                    }
                } else {
                    Write-Host "💡 Unknown error occurred. Please check Python installation." -ForegroundColor Cyan
                }
            } else {
                Write-Host "💡 Python is not installed or not in PATH" -ForegroundColor Cyan
                Write-Host "   Install Python from: https://www.python.org/downloads/" -ForegroundColor White
            }
            
            if (-not $qrGenerated) {
                $encodedUrl = [System.Uri]::EscapeDataString($url)
                $qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=' + $encodedUrl
                Write-Host "   Or use online generator: $qrUrl" -ForegroundColor Gray
            }
        }
    }
    
    Write-Host "`n$separator" -ForegroundColor Cyan
    Write-Host "📋 Instructions:" -ForegroundColor Cyan
    Write-Host "  1. Open the URL above in mobile browser" -ForegroundColor White
    Write-Host "  2. Or scan QR code to access" -ForegroundColor White
    Write-Host "  3. Install PWA: Browser menu -> 'Add to Home Screen'" -ForegroundColor White
    Write-Host "`n🔗 ngrok web interface: http://127.0.0.1:4040" -ForegroundColor Gray
    Write-Host "$separator" -ForegroundColor Cyan
} else {
    Write-Host "`n⚠️  Could not auto-detect ngrok URL." -ForegroundColor Yellow
    Write-Host "`n💡 Manual check:" -ForegroundColor Cyan
    Write-Host "  1. Open http://127.0.0.1:4040 in browser" -ForegroundColor White
    Write-Host "  2. Check HTTPS URL in 'Forwarding' section" -ForegroundColor White
    Write-Host "  3. Check if ngrok is running properly" -ForegroundColor White
}

Write-Host ""
Write-Host 'To stop: Close Preview Server window and this window.' -ForegroundColor Gray
Write-Host '   (ngrok is running in background)' -ForegroundColor Gray
# Keep script running (monitor background processes)
while ($true) { Start-Sleep -Seconds 10 }

