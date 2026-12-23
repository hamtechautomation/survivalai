# windows-setup.ps1 - one command: install Ollama, pick a model sized to THIS
# PC's real RAM/GPU, pull it, prove it actually answers a prompt, then download
# the offline library (the Standard package) and open it.
#
#   irm https://raw.githubusercontent.com/hamtechautomation/survivalai/main/windows-setup.ps1 | iex
#
# Or from a clone of this repo:
#   powershell -ExecutionPolicy Bypass -File windows-setup.ps1
#   powershell -ExecutionPolicy Bypass -File windows-setup.ps1 -Model gemma4:12b
#
# Safe to re-run: skips the install/pull/download if already done. The library
# goes to $HOME\last-light (~600 MB).
#
# This script does Ollama + the model (Bunker Bot) and the Standard library.
# For the big Expansion Library downloads (Wikipedia/Gutenberg), use Git Bash
# or WSL and run get-knowledge.sh / get-library.sh from the library folder -
# they're POSIX shell scripts with checkpointing/resume logic that doesn't
# need reimplementing in PowerShell to work fine under Git Bash/WSL.

param(
  [string]$Model = ""
)

# Everything runs inside "& { ... }" so that under "irm | iex" the settings below
# ($ErrorActionPreference) stay inside this script and don't leak into your
# PowerShell window, and a problem ends the script with "Stop-Setup; return",
# which leaves the window open so you can read the message.
& {
  $ErrorActionPreference = "Stop"

  # Run as a file (-File, or .\windows-setup.ps1), $PSCommandPath is the script's
  # path and a failure exits with code 1 so whatever ran it can tell. Under
  # "irm | iex" it is empty: exit would close your window, so this does nothing
  # and the "return" after it ends the script instead.
  function Stop-Setup { if ($PSCommandPath) { exit 1 } }

  Write-Host "==============================================================="
  Write-Host "  Step 0 - What are we working with?"
  Write-Host "==============================================================="
  $ramGB = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
  $hasNvidia = $false
  try {
    Get-CimInstance Win32_VideoController -ErrorAction Stop | ForEach-Object {
      if ($_.Name -match "NVIDIA|GeForce|RTX|Quadro") { $hasNvidia = $true }
    }
  } catch {}

  $osVer = [System.Environment]::OSVersion.Version
  $is64 = [System.Environment]::Is64BitOperatingSystem

  Write-Host "  RAM:  $ramGB GB"
  Write-Host "  GPU:  $(if ($hasNvidia) { 'NVIDIA detected - Ollama will use it automatically' } else { 'no NVIDIA GPU detected - CPU inference (still works, just slower)' })"
  Write-Host "  OS:   Windows, version $osVer, $(if ($is64) { '64-bit' } else { '32-bit' })"
  Write-Host ""

  if (-not $is64) {
    Write-Host "X This is a 32-bit Windows install - Ollama only ships 64-bit builds,"
    Write-Host "  so it can't run here. The guide itself still works fine in any"
    Write-Host "  browser; for cited answers with no AI, see bunkerbot.py's"
    Write-Host "  search-only mode (needs Python, run via Git Bash/WSL or python.org)."
    Stop-Setup; return
  }
  if ($osVer.Major -lt 10) {
    Write-Host "X This looks like Windows $($osVer.Major) - Ollama's installer targets"
    Write-Host "  Windows 10/11 and likely won't run here. The guide itself still works"
    Write-Host "  fine in any browser; for cited answers with no AI, see bunkerbot.py's"
    Write-Host "  search-only mode (needs Python)."
    Stop-Setup; return
  }

  Write-Host "==============================================================="
  Write-Host "  Step 1 - Ollama"
  Write-Host "==============================================================="

  if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
    if (Get-Command winget -ErrorAction SilentlyContinue) {
      Write-Host "Installing Ollama via winget..."
      winget install --id Ollama.Ollama -e --silent --accept-package-agreements --accept-source-agreements
      # winget installs land in the current user's PATH after a new shell; refresh it for this session.
      $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
    } else {
      Write-Host "winget not found. Download and run the installer manually:"
      Write-Host "  https://ollama.com/download/OllamaSetup.exe"
      Write-Host "Then re-run this script."
      Stop-Setup; return
    }
  } else {
    Write-Host "Ollama already installed ($(ollama --version))."
  }

  if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
    Write-Host "X Ollama installed but not yet on PATH in this session - open a new PowerShell window and re-run this script."
    Stop-Setup; return
  }

  # The Windows installer registers Ollama to start automatically (system tray),
  # so unlike macOS/Linux we don't need to hand-roll a service. Just make sure
  # it's actually up before we try to talk to it.
  $env:OLLAMA_ORIGINS = "*"
  [Environment]::SetEnvironmentVariable("OLLAMA_ORIGINS", "*", "User")

  # Without Python the library opens as a file, and the browser then sends "Origin: null".
  # Ollama only accepts that if it was started with OLLAMA_ORIGINS set, which a
  # copy started before this script (often by the installer a moment ago) was not.
  function Test-OllamaFromFile {
    try {
      $r = Invoke-WebRequest -Uri "http://localhost:11434/api/tags" -Headers @{ Origin = "null" } -UseBasicParsing -TimeoutSec 2
      return ($r.StatusCode -eq 200)
    } catch { return $false }
  }

  $running = $false
  try { Invoke-RestMethod -Uri "http://localhost:11434/api/tags" -TimeoutSec 2 | Out-Null; $running = $true } catch {}
  if ($running -and -not (Test-OllamaFromFile)) {
    Write-Host "Restarting Ollama so the guide can reach it from your browser..."
    Get-Process -Name "ollama app", "ollama" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    $running = $false
  }
  if (-not $running) {
    Write-Host "Starting Ollama..."
    Start-Process -WindowStyle Hidden ollama -ArgumentList "serve"
    $tries = 0
    while ($tries -lt 30) {
      Start-Sleep -Seconds 1
      try { Invoke-RestMethod -Uri "http://localhost:11434/api/tags" -TimeoutSec 2 | Out-Null; $running = $true; break } catch {}
      $tries++
    }
  }
  if (-not $running) {
    Write-Host "X Ollama didn't come up after 30s."
    Stop-Setup; return
  }
  Write-Host "OK - Ollama is running."
  if (-not (Test-OllamaFromFile)) {
    Write-Host "! Ollama is refusing pages opened as files, so Bunker Bot may not connect."
    Write-Host "  Quit Ollama from the system tray and open it again from the Start menu."
  }

  if ([string]::IsNullOrEmpty($Model)) {
    if ($hasNvidia -and $ramGB -ge 16) { $Model = "gemma4:12b" }   # 8 GB; 0/33 unsafe in the Bunker Bot eval, llama3 4/33
    elseif ($ramGB -ge 8) { $Model = "llama3.1:8b" }   # 4.9 GB; phi3:mini ran on or looped in the Dec 2026 chat tests
    elseif ($ramGB -ge 4) { $Model = "llama3.2:1b" }
    elseif ($ramGB -ge 2) { $Model = "qwen2.5:0.5b" }
    else { $Model = "smollm2:135m" }
  }
  if ($ramGB -le 2) {
    Write-Host "Note: ${ramGB}GB RAM is tight for any local model alongside Windows -"
    Write-Host "picking the smallest option ($Model). If it feels too slow, Bunker Bot"
    Write-Host "still works with no model running (search-only mode, still cites the"
    Write-Host "books) via bunkerbot.py or the browser panel showing 'Offline'."
  }

  $already = ollama list | Select-String -SimpleMatch $Model
  if ($already) {
    Write-Host "Model $Model already pulled - skipping."
  } else {
    Write-Host "Pulling $Model (sized to ${ramGB}GB RAM$(if ($hasNvidia) { ', NVIDIA GPU' }))..."
    ollama pull $Model
    if ($LASTEXITCODE -ne 0) { Write-Host "X ollama pull $Model failed."; Stop-Setup; return }
  }

  Write-Host "Testing that $Model actually answers..."
  $body = @{ model = $Model; prompt = "Reply with exactly one word: OK"; stream = $false } | ConvertTo-Json
  try {
    $resp = Invoke-RestMethod -Uri "http://localhost:11434/api/generate" -Method Post -Body $body -ContentType "application/json" -TimeoutSec 120
  } catch {
    Write-Host "X Request to Ollama failed: $($_.Exception.Message)"
    Stop-Setup; return
  }
  if ($resp.response -and $resp.response.Trim().Length -gt 0) {
    Write-Host "OK - $Model is working. Sample reply: $($resp.response.Trim())"
  } else {
    Write-Host "X $Model didn't return a usable reply. Try 'ollama run $Model' directly to see the error."
    Stop-Setup; return
  }

  Write-Host ""
  Write-Host "==============================================================="
  Write-Host "  Step 2 - The library"
  Write-Host "==============================================================="
  $zipUrl = "https://bunkerbot.co.uk/downloads/last-light-survival-guide-standard.zip"
  $guideDir = Join-Path $HOME "last-light"
  if (Test-Path (Join-Path $guideDir "index.html")) {
    Write-Host "Library already at $guideDir - skipping download."
  } elseif (Test-Path $guideDir) {
    Write-Host "X $guideDir exists but has no index.html (an earlier install was interrupted?)."
    Write-Host "  Remove it (Remove-Item -Recurse -Force '$guideDir') and re-run this script."
    Stop-Setup; return
  } else {
    $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("bunkerbot-" + [guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $tmp | Out-Null
    $oldProgress = $ProgressPreference
    $ProgressPreference = "SilentlyContinue"   # the progress bar makes Invoke-WebRequest / Expand-Archive very slow
    try {
      Write-Host "Downloading the library (~600 MB - go make a brew)..."
      Invoke-WebRequest -Uri $zipUrl -OutFile (Join-Path $tmp "library.zip") -UseBasicParsing
      Write-Host "Unpacking..."
      Expand-Archive -Path (Join-Path $tmp "library.zip") -DestinationPath (Join-Path $tmp "unpack") -Force
      # One rename, so a failure never leaves a half-moved library behind.
      Move-Item -Path (Join-Path $tmp "unpack\last-light-survival-guide") -Destination $guideDir
    } catch {
      Write-Host "X Could not download or install the library: $($_.Exception.Message)"
      Write-Host "  Check your connection and re-run this script."
      Stop-Setup; return
    } finally {
      $ProgressPreference = $oldProgress
      Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
    }
    Write-Host "OK - library installed at $guideDir."
  }

  Write-Host ""
  Write-Host "==============================================================="
  Write-Host "  Done"
  Write-Host "==============================================================="
  Write-Host "AI: $Model, running on http://localhost:11434"
  Write-Host "Library: $guideDir"
  Write-Host "For Wikipedia/Gutenberg (Expansion Library), use Git Bash or WSL, cd into the library folder and run:"
  Write-Host "  sh get-library.sh core"

  # Bunker Bot reads the book index (search\pdf-chunks.json) with fetch(), which browsers block on a page
  # opened as a file. start.bat serves the library on http://localhost:8080 instead, and it needs Python.
  # The "python" and "python3" that most PCs have are Microsoft Store stubs that fail when run, so try each.
  function Test-Python {
    $ErrorActionPreference = "Continue"
    foreach ($c in @("python3", "python", "py")) {
      if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { continue }
      try {
        if ($c -eq "py") { & $c -3 -c "import sys" *> $null } else { & $c -c "import sys" *> $null }
        if ($LASTEXITCODE -eq 0) { return $true }
      } catch {}
    }
    return $false
  }

  if (Test-Python) {
    Write-Host "Starting the library with start.bat (a small local server, so Bunker Bot can use the books)."
    Write-Host "Keep its window open while you use the library. Next time, double-click start.bat in $guideDir."
    Start-Process -FilePath (Join-Path $guideDir "start.bat") -WorkingDirectory $guideDir
  } else {
    Write-Host "Python isn't installed, so the library opens as a plain file. Bunker Bot then answers"
    Write-Host "from the guides only: the browser won't let a file read the book index."
    Write-Host "For answers from the books too, install Python from https://www.python.org/downloads/"
    Write-Host "(or run: winget install -e --id Python.Python.3.12), then double-click start.bat in $guideDir."
    Write-Host "Opening the library - try Bunker Bot there."
    Start-Process (Join-Path $guideDir "index.html")
  }
}
