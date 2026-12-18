$ErrorActionPreference = 'Stop'

$MaximumInputBytes = 2 * 1024 * 1024
$MaximumLeaseBytes = 16 * 1024
$AllowedProviders = @('codex', 'claude-code')
$ActiveEvents = @('started', 'running', 'needs_input')
$TerminalEvents = @('ended', 'completed', 'failed')
$ScriptArguments = @($args)

function Get-ArgumentValue([string]$Name) {
  $index = [Array]::IndexOf($ScriptArguments, $Name)
  if ($index -lt 0 -or $index + 1 -ge $ScriptArguments.Count) { return $null }
  return [string]$ScriptArguments[$index + 1]
}

function Test-Argument([string]$Name) {
  return [Array]::IndexOf($ScriptArguments, $Name) -ge 0
}

function Get-Sha256Hex([string]$Value) {
  $algorithm = [Security.Cryptography.SHA256]::Create()
  try {
    $bytes = [Text.Encoding]::UTF8.GetBytes($Value)
    return -join ($algorithm.ComputeHash($bytes) | ForEach-Object { $_.ToString('x2') })
  } finally {
    $algorithm.Dispose()
  }
}

function Get-DefaultSocketPath {
  $root = [Environment]::GetFolderPath([Environment+SpecialFolder]::ApplicationData)
  return [IO.Path]::Combine($root, 'BlobfishDesktopPet', 'agent-events.sock')
}

function Get-PipeName([string]$SocketPath) {
  if ($SocketPath.StartsWith('\\.\pipe\', [StringComparison]::OrdinalIgnoreCase)) {
    $name = $SocketPath.Substring(9)
    if ($name -notmatch '^[A-Za-z0-9._-]{1,160}$') { return $null }
    return $name
  }
  $normalized = [IO.Path]::GetFullPath($SocketPath).ToLowerInvariant()
  return 'blobfish-agent-events-' + (Get-Sha256Hex $normalized).Substring(0, 24)
}

function Read-BoundedStandardInput {
  $inputStream = [Console]::OpenStandardInput()
  $outputStream = [IO.MemoryStream]::new()
  $buffer = [byte[]]::new(8192)
  try {
    while (($count = $inputStream.Read($buffer, 0, $buffer.Length)) -gt 0) {
      if ($outputStream.Length + $count -gt $MaximumInputBytes) { return $null }
      $outputStream.Write($buffer, 0, $count)
    }
    return [Text.Encoding]::UTF8.GetString($outputStream.ToArray())
  } finally {
    $outputStream.Dispose()
  }
}

function Get-MappedEvent([string]$HookName, $InputObject, [string]$Provider) {
  switch ($HookName) {
    'UserPromptSubmit' { return 'started' }
    'PermissionRequest' { return 'needs_input' }
    'PostToolUse' { return 'running' }
    'PostToolUseFailure' { return 'running' }
    'StopFailure' { return 'failed' }
    'SessionEnd' { return 'ended' }
    'Stop' {
      if ($Provider -eq 'claude-code') {
        $backgroundCount = @($InputObject.background_tasks).Count
        $cronCount = @($InputObject.session_crons).Count
        if ($backgroundCount -gt 0 -or $cronCount -gt 0) { return 'running' }
      }
      return 'ended'
    }
    'Notification' {
      if ($Provider -eq 'claude-code' -and @(
        'agent_needs_input',
        'permission_prompt',
        'elicitation_dialog'
      ) -contains [string]$InputObject.notification_type) {
        return 'needs_input'
      }
      return $null
    }
    default { return $null }
  }
}

function Test-TaskTitlesEnabled([string]$SettingsPath) {
  try {
    if (-not (Test-Path -LiteralPath $SettingsPath -PathType Leaf)) { return $false }
    $settingsFile = Get-Item -LiteralPath $SettingsPath
    if ($settingsFile.Length -gt 256 * 1024 -or ($settingsFile.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      return $false
    }
    $settings = Get-Content -LiteralPath $SettingsPath -Raw -Encoding UTF8 | ConvertFrom-Json
    return $settings.privacy.includeTaskTitles -eq $true
  } catch {
    return $false
  }
}

function Get-TaskTitle($InputObject) {
  $source = @($InputObject.title, $InputObject.task_title, $InputObject.prompt) |
    Where-Object { $_ -is [string] -and -not [string]::IsNullOrWhiteSpace($_) } |
    Select-Object -First 1
  if ($null -eq $source) { return $null }
  $source = [regex]::Replace([string]$source, '<image\b[^>]*>[\s\S]*?</image>', ' ', 'IgnoreCase')
  $source = [regex]::Replace($source, '<image\b[^>]*/?>', ' ', 'IgnoreCase')
  $lines = @($source -split "`r?`n" | Where-Object {
    $line = $_.Trim()
    $lower = $line.ToLowerInvariant()
    $line.Length -gt 0 -and
      -not $lower.StartsWith('# files mentioned by the user') -and
      -not $lower.Contains('codex-clipboard-') -and
      -not $lower.Contains('remote-attachments/') -and
      -not $lower.StartsWith('file://') -and
      $line -notmatch '^[A-Za-z]:\\'
  })
  $title = ([string]::Join(' ', $lines) -replace '\s+', ' ').Trim()
  if ([string]::IsNullOrWhiteSpace($title)) { return $null }
  if ($title.Length -gt 72) { return $title.Substring(0, 69) + '...' }
  return $title
}

function Test-ValidIdentifier([string]$Value) {
  return -not [string]::IsNullOrWhiteSpace($Value) -and
    $Value -match '^[A-Za-z0-9._:@+\-]{1,256}$'
}

function Copy-Payload($Payload) {
  $copy = [ordered]@{}
  foreach ($property in $Payload.PSObject.Properties) {
    $copy[$property.Name] = $property.Value
  }
  return [PSCustomObject]$copy
}

function New-EventDecision([bool]$Deliver, $Payload) {
  return [PSCustomObject]@{
    deliver = $Deliver
    payload = $Payload
  }
}

function Test-CanDeliverWithoutLease(
  [string]$Provider,
  [string]$HookName,
  [string]$EventName,
  [string]$InputTurnId
) {
  return $EventName -eq 'started' -or
    (Test-ValidIdentifier $InputTurnId) -or
    $HookName -eq 'SessionEnd' -or
    ($Provider -eq 'claude-code' -and $EventName -eq 'needs_input')
}

function Test-ValidExistingLease($Existing, [string]$Provider, [string]$SessionId) {
  if ($null -eq $Existing -or
    [int]$Existing.version -ne 1 -or
    [string]$Existing.provider -ne $Provider -or
    [string]$Existing.sessionId -ne $SessionId -or
    -not ($ActiveEvents -contains [string]$Existing.event -or $TerminalEvents -contains [string]$Existing.event)) {
    return $false
  }
  if (-not (Test-ValidIdentifier ([string]$Existing.sessionId))) { return $false }
  if ($null -ne $Existing.turnId -and -not (Test-ValidIdentifier ([string]$Existing.turnId))) { return $false }
  try {
    $existingTimestamp = [double]$Existing.timestamp
    if ([double]::IsNaN($existingTimestamp) -or [double]::IsInfinity($existingTimestamp) -or $existingTimestamp -lt 0) {
      return $false
    }
  } catch {
    return $false
  }
  if ($ActiveEvents -contains [string]$Existing.event) {
    if (-not (Test-ValidIdentifier ([string]$Existing.turnId)) -or
      $null -eq $Existing.startedAt -or
      $null -eq $Existing._generationStartedAtTicks) {
      return $false
    }
    try {
      $existingStartedAt = [double]$Existing.startedAt
      $existingGenerationTicks = [long]$Existing._generationStartedAtTicks
      if ([double]::IsNaN($existingStartedAt) -or
        [double]::IsInfinity($existingStartedAt) -or
        $existingStartedAt -lt 0 -or
        $existingStartedAt -gt $existingTimestamp -or
        $existingGenerationTicks -le 0) {
        return $false
      }
    } catch {
      return $false
    }
  }
  if ($null -ne $Existing.title) {
    $existingTitle = [string]$Existing.title
    if ($Existing.title -isnot [string] -or
      [string]::IsNullOrEmpty($existingTitle) -or
      $existingTitle.Length -gt 120 -or
      $existingTitle -match '[\x00-\x1f\x7f]') {
      return $false
    }
  }
  return $true
}

function Test-SafeLeaseTarget([string]$LeasePath) {
  try {
    if (-not (Test-Path -LiteralPath $LeasePath)) { return $true }
    $target = Get-Item -LiteralPath $LeasePath -Force
    return -not $target.PSIsContainer -and
      -not ($target.Attributes -band [IO.FileAttributes]::ReparsePoint)
  } catch {
    return $false
  }
}

function Open-SessionLock([string]$LockPath) {
  try {
    if (Test-Path -LiteralPath $LockPath) {
      $lockFile = Get-Item -LiteralPath $LockPath -Force
      if ($lockFile.PSIsContainer -or ($lockFile.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        return $null
      }
    }
    for ($attempt = 0; $attempt -lt 10; $attempt += 1) {
      try {
        return [IO.File]::Open($LockPath, 'OpenOrCreate', 'ReadWrite', 'None')
      } catch [IO.IOException] {
        if ($attempt + 1 -lt 10) { Start-Sleep -Milliseconds 5 }
      }
    }
  } catch {}
  return $null
}

function Get-BootTimeSeconds([long]$Timestamp, [long]$InvocationTicks) {
  try {
    $frequency = [double][Diagnostics.Stopwatch]::Frequency
    if ($frequency -le 0 -or $InvocationTicks -le 0) { return $null }
    $wallClockSeconds = $Timestamp / 1000.0
    $monotonicSeconds = $InvocationTicks / $frequency
    return [long][Math]::Floor($wallClockSeconds - $monotonicSeconds)
  } catch {
    return $null
  }
}

function Test-PredatesCurrentGeneration(
  $Existing,
  [long]$Timestamp,
  [long]$InvocationTicks,
  $CurrentBootTimeSeconds
) {
  try {
    if ($null -ne $Existing._generationStartedAtTicks -and
      $null -ne $Existing._generationBootTimeSeconds -and
      $null -ne $CurrentBootTimeSeconds -and
      [Math]::Abs([double]$Existing._generationBootTimeSeconds - [double]$CurrentBootTimeSeconds) -le 1 -and
      $InvocationTicks -gt 0) {
      return $InvocationTicks -le [long]$Existing._generationStartedAtTicks
    }
  } catch {}
  $generationTimestamp = if ($null -ne $Existing.startedAt) {
    [long]$Existing.startedAt
  } else {
    [long]$Existing.timestamp
  }
  return $Timestamp -lt $generationTimestamp
}

function Test-StartedSupersedesExisting(
  $Existing,
  [long]$Timestamp,
  [long]$InvocationTicks,
  $CurrentBootTimeSeconds
) {
  try {
    if ($null -ne $Existing._generationStartedAtTicks -and
      $null -ne $Existing._generationBootTimeSeconds -and
      $null -ne $CurrentBootTimeSeconds -and
      [Math]::Abs([double]$Existing._generationBootTimeSeconds - [double]$CurrentBootTimeSeconds) -le 1 -and
      $InvocationTicks -gt 0) {
      return $InvocationTicks -gt [long]$Existing._generationStartedAtTicks
    }
  } catch {}
  $generationTimestamp = if ($null -ne $Existing.startedAt) {
    [long]$Existing.startedAt
  } else {
    [long]$Existing.timestamp
  }
  return $Timestamp -gt $generationTimestamp
}

function Resolve-AgentEvent(
  [string]$DirectoryPath,
  $Payload,
  [string]$HookName,
  [string]$InputTurnId,
  [bool]$IncludeTaskTitles,
  [long]$InvocationTicks,
  $CurrentBootTimeSeconds
) {
  $outbound = Copy-Payload $Payload
  $eventName = [string]$outbound.event
  $provider = [string]$outbound.provider
  $sessionId = [string]$outbound.sessionId
  $timestamp = [long]$outbound.timestamp
  $hasInputTurn = Test-ValidIdentifier $InputTurnId
  if ($eventName -eq 'started') {
    $resolvedTurnId = if ($hasInputTurn) { $InputTurnId } else { 'blobfish-' + [Guid]::NewGuid().ToString('N') }
    $outbound | Add-Member -NotePropertyName turnId -NotePropertyValue $resolvedTurnId -Force
  } elseif ($hasInputTurn) {
    $outbound | Add-Member -NotePropertyName turnId -NotePropertyValue $InputTurnId -Force
  }

  # Older Claude Code hooks without prompt_id cannot identify which turn a
  # later running or turn-level terminal event belongs to. A standalone
  # approval notice may reach the live pet without mutating a lease; the
  # session-wide SessionEnd hook may close the current active generation.
  if ($provider -eq 'claude-code' -and
    -not $hasInputTurn -and
    $eventName -ne 'started' -and
    $HookName -ne 'SessionEnd') {
    if ($eventName -eq 'needs_input') { return (New-EventDecision $true $outbound) }
    return (New-EventDecision $false $null)
  }

  $canFallbackToSocket = Test-CanDeliverWithoutLease $provider $HookName $eventName $InputTurnId
  try {
    [IO.Directory]::CreateDirectory($DirectoryPath) | Out-Null
    $directory = Get-Item -LiteralPath $DirectoryPath
    if ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint) {
      return (New-EventDecision $canFallbackToSocket $outbound)
    }
    $digest = Get-Sha256Hex ($Payload.provider + [char]0 + $Payload.sessionId)
    $leasePath = [IO.Path]::Combine($DirectoryPath, $digest + '.json')
    $lockPath = [IO.Path]::Combine($DirectoryPath, $digest + '.lock')
    if (-not (Test-SafeLeaseTarget $leasePath)) {
      return (New-EventDecision $canFallbackToSocket $outbound)
    }
    $lock = Open-SessionLock $lockPath
    if ($null -eq $lock) { return (New-EventDecision $canFallbackToSocket $outbound) }
    try {
      $existing = $null
      $existingWasInvalid = $false
      if (Test-Path -LiteralPath $leasePath -PathType Leaf) {
        $file = Get-Item -LiteralPath $leasePath
        if ($file.Length -le $MaximumLeaseBytes -and -not ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
          try {
            $candidate = Get-Content -LiteralPath $leasePath -Raw -Encoding UTF8 | ConvertFrom-Json
            if (Test-ValidExistingLease $candidate $provider $sessionId) {
              $existing = $candidate
            } else {
              $existingWasInvalid = $true
            }
          } catch {
            $existingWasInvalid = $true
          }
        } else {
          $existingWasInvalid = $true
        }
      }

      if ($existingWasInvalid -and $eventName -ne 'started') {
        return (New-EventDecision $canFallbackToSocket $outbound)
      }

      $existingTurn = if ($null -ne $existing) { [string]$existing.turnId } else { '' }
      if ($eventName -eq 'started') {
        if ($null -ne $existing) {
          if ($hasInputTurn -and $existingTurn -eq $InputTurnId) {
            return (New-EventDecision $false $null)
          }
          if (-not (Test-StartedSupersedesExisting $existing $timestamp $InvocationTicks $CurrentBootTimeSeconds)) {
            return (New-EventDecision $false $null)
          }
        }
      } elseif ($null -ne $existing) {
        if ($hasInputTurn) {
          if ($existingTurn -ne $InputTurnId) { return (New-EventDecision $false $null) }
        } else {
          if (Test-PredatesCurrentGeneration $existing $timestamp $InvocationTicks $CurrentBootTimeSeconds) {
            return (New-EventDecision $false $null)
          }
          if (Test-ValidIdentifier $existingTurn) {
            $outbound | Add-Member -NotePropertyName turnId -NotePropertyValue $existingTurn -Force
          }
        }

        # A terminal generation is immutable. Only a later started event may
        # replace it; duplicate finishes and late active events are ignored.
        if ($TerminalEvents -contains [string]$existing.event) {
          return (New-EventDecision $false $null)
        }
      }

      if ($eventName -ne 'started' -and $ActiveEvents -contains $eventName) {
        if ($null -eq $existing -or
          -not ($ActiveEvents -contains [string]$existing.event) -or
          [string]$outbound.turnId -ne $existingTurn) {
          # Keep explicitly identified live notifications useful without
          # inventing a task that can be recovered on the next launch.
          if ($null -eq $existing -and $canFallbackToSocket) {
            return (New-EventDecision $true $outbound)
          }
          return (New-EventDecision $false $null)
        }
      }

      $lease = Copy-Payload $outbound
      if ($eventName -eq 'started') {
        $lease | Add-Member -NotePropertyName startedAt -NotePropertyValue $timestamp -Force
        $lease | Add-Member -NotePropertyName _generationStartedAtTicks -NotePropertyValue $InvocationTicks -Force
        if ($null -ne $CurrentBootTimeSeconds) {
          $lease | Add-Member -NotePropertyName _generationBootTimeSeconds -NotePropertyValue ([long]$CurrentBootTimeSeconds) -Force
        }
      } elseif ($null -ne $existing) {
        $startedAt = if ($null -ne $existing.startedAt) { [long]$existing.startedAt } else { [long]$existing.timestamp }
        $lease | Add-Member -NotePropertyName startedAt -NotePropertyValue $startedAt -Force
        if ($null -ne $existing._generationStartedAtTicks) {
          $lease | Add-Member -NotePropertyName _generationStartedAtTicks -NotePropertyValue $existing._generationStartedAtTicks -Force
        }
        if ($null -ne $existing._generationBootTimeSeconds) {
          $lease | Add-Member -NotePropertyName _generationBootTimeSeconds -NotePropertyValue $existing._generationBootTimeSeconds -Force
        }
        if ($null -eq $lease.turnId -and (Test-ValidIdentifier $existingTurn)) {
          $lease | Add-Member -NotePropertyName turnId -NotePropertyValue $existingTurn -Force
        }
        if ($IncludeTaskTitles -and $null -eq $lease.title -and $existing.title -is [string]) {
          $lease | Add-Member -NotePropertyName title -NotePropertyValue ([string]$existing.title) -Force
          $outbound | Add-Member -NotePropertyName title -NotePropertyValue ([string]$existing.title) -Force
        }
      }
      if ($TerminalEvents -contains $eventName -or -not $IncludeTaskTitles) {
        $lease.PSObject.Properties.Remove('title')
        $outbound.PSObject.Properties.Remove('title')
      }

      $temporaryPath = $leasePath + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
      try {
        $json = ConvertTo-Json -InputObject $lease -Compress -Depth 4
        if ([Text.Encoding]::UTF8.GetByteCount($json) -gt $MaximumLeaseBytes) {
          return (New-EventDecision $canFallbackToSocket $outbound)
        }
        [IO.File]::WriteAllText($temporaryPath, $json, [Text.UTF8Encoding]::new($false))
        if (-not (Test-SafeLeaseTarget $leasePath)) {
          return (New-EventDecision $canFallbackToSocket $outbound)
        }
        Move-Item -LiteralPath $temporaryPath -Destination $leasePath -Force
      } finally {
        if (Test-Path -LiteralPath $temporaryPath) { Remove-Item -LiteralPath $temporaryPath -Force }
      }
      return (New-EventDecision $true $outbound)
    } finally {
      $lock.Dispose()
    }
  } catch {
    # Hook delivery must remain best-effort and must never block the agent.
    return (New-EventDecision $canFallbackToSocket $outbound)
  }
}

function Test-ShouldPruneLease($Lease, [string]$Digest, [long]$Now) {
  try {
    if ($null -eq $Lease -or
      [int]$Lease.version -ne 1 -or
      $AllowedProviders -notcontains [string]$Lease.provider -or
      -not (Test-ValidIdentifier ([string]$Lease.sessionId)) -or
      (Get-Sha256Hex ([string]$Lease.provider + [char]0 + [string]$Lease.sessionId)) -ne $Digest -or
      -not ($ActiveEvents -contains [string]$Lease.event -or $TerminalEvents -contains [string]$Lease.event) -or
      ($null -ne $Lease.turnId -and -not (Test-ValidIdentifier ([string]$Lease.turnId)))) {
      return $true
    }
    $leaseTimestamp = [double]$Lease.timestamp
    if ([double]::IsNaN($leaseTimestamp) -or
      [double]::IsInfinity($leaseTimestamp) -or
      $leaseTimestamp -lt 0 -or
      $leaseTimestamp -gt $Now + 60 * 1000) {
      return $true
    }
    if ($leaseTimestamp -gt $Now) { return $false }
    $maximumAge = if ($TerminalEvents -contains [string]$Lease.event) {
      5 * 60 * 1000
    } elseif ([string]$Lease.event -eq 'needs_input') {
      8 * 60 * 60 * 1000
    } else {
      2 * 60 * 60 * 1000
    }
    return $Now - $leaseTimestamp -gt $maximumAge
  } catch {
    return $true
  }
}

function Remove-ExpiredLeases([string]$DirectoryPath) {
  try {
    if (-not (Test-Path -LiteralPath $DirectoryPath -PathType Container)) { return }
    $directory = Get-Item -LiteralPath $DirectoryPath -Force
    if ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint) { return }
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $leaseNames = @(Get-ChildItem -LiteralPath $DirectoryPath -File | Where-Object {
      $_.Name -match '^[a-f0-9]{64}\.json$'
    } | Select-Object -ExpandProperty Name)
    foreach ($leaseName in $leaseNames) {
      $digest = $leaseName.Substring(0, 64)
      $leasePath = [IO.Path]::Combine($DirectoryPath, $leaseName)
      $lockPath = [IO.Path]::Combine($DirectoryPath, $digest + '.lock')
      $lock = Open-SessionLock $lockPath
      if ($null -eq $lock) { continue }
      try {
        # The sender uses this same session lock. Re-read only after acquiring
        # it so a stale snapshot can never delete a lease just refreshed by a
        # concurrent hook process.
        if (-not (Test-SafeLeaseTarget $leasePath) -or
          -not (Test-Path -LiteralPath $leasePath -PathType Leaf)) {
          continue
        }
        $file = Get-Item -LiteralPath $leasePath -Force
        $lease = $null
        if ($file.Length -le $MaximumLeaseBytes) {
          try { $lease = Get-Content -LiteralPath $leasePath -Raw -Encoding UTF8 | ConvertFrom-Json } catch {}
        }
        if (Test-ShouldPruneLease $lease $digest $now) {
          Remove-Item -LiteralPath $leasePath -Force
        }
      } finally {
        $lock.Dispose()
      }
    }
  } catch {}
}

$leaseDirectoryArgument = Get-ArgumentValue '--lease-directory'
if (Test-Argument '--prune') {
  if (-not [string]::IsNullOrWhiteSpace($leaseDirectoryArgument)) {
    Remove-ExpiredLeases ([IO.Path]::GetFullPath($leaseDirectoryArgument))
  }
  exit 0
}

$provider = Get-ArgumentValue '--provider'
if ($AllowedProviders -notcontains $provider) { exit 0 }
$timestamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$invocationTicks = [Diagnostics.Stopwatch]::GetTimestamp()
$currentBootTimeSeconds = Get-BootTimeSeconds $timestamp $invocationTicks
$inputText = Read-BoundedStandardInput
if ([string]::IsNullOrWhiteSpace($inputText)) { exit 0 }
try { $inputObject = ConvertFrom-Json -InputObject $inputText } catch { exit 0 }
$hookName = [string]$inputObject.hook_event_name
$eventName = Get-MappedEvent $hookName $inputObject $provider
$sessionId = [string]$inputObject.session_id
if ([string]::IsNullOrWhiteSpace($eventName) -or $sessionId -notmatch '^[A-Za-z0-9._:@+\-]{1,256}$') { exit 0 }
$turnValue = if ($provider -eq 'claude-code') { $inputObject.prompt_id } else { $inputObject.turn_id }
if ($null -ne $turnValue -and $turnValue -isnot [string]) { exit 0 }
$turnId = if ($null -ne $turnValue) { [string]$turnValue } else { $null }
if ($null -ne $turnId -and -not (Test-ValidIdentifier $turnId)) { exit 0 }

$socketPath = Get-ArgumentValue '--socket-path'
if ([string]::IsNullOrWhiteSpace($socketPath)) { $socketPath = $env:BLOBFISH_SOCKET }
if ([string]::IsNullOrWhiteSpace($socketPath)) { $socketPath = Get-DefaultSocketPath }
$settingsPath = $env:BLOBFISH_SETTINGS
if ([string]::IsNullOrWhiteSpace($settingsPath)) {
  $settingsPath = [IO.Path]::Combine([IO.Path]::GetDirectoryName($socketPath), 'settings.json')
}
$leaseDirectory = $env:BLOBFISH_TASK_LEASES
if ([string]::IsNullOrWhiteSpace($leaseDirectory)) {
  $leaseDirectory = [IO.Path]::Combine([IO.Path]::GetDirectoryName($socketPath), 'agent-task-leases')
}
$payload = [ordered]@{
  version = 1
  provider = $provider
  event = $eventName
  sessionId = $sessionId
  timestamp = $timestamp
}
$includeTaskTitles = Test-TaskTitlesEnabled $settingsPath
$title = if ($includeTaskTitles) { Get-TaskTitle $inputObject } else { $null }
if ($title) { $payload.title = $title }
$payloadObject = [PSCustomObject]$payload
$decision = Resolve-AgentEvent `
  ([IO.Path]::GetFullPath($leaseDirectory)) `
  $payloadObject `
  $hookName `
  $turnId `
  $includeTaskTitles `
  $invocationTicks `
  $currentBootTimeSeconds
if ($null -eq $decision -or $decision.deliver -ne $true -or $null -eq $decision.payload) { exit 0 }
$payloadObject = $decision.payload

try {
  $pipeName = Get-PipeName $socketPath
  if ($pipeName) {
    $client = [IO.Pipes.NamedPipeClientStream]::new('.', $pipeName, [IO.Pipes.PipeDirection]::Out)
    try {
      $client.Connect(250)
      $writer = [IO.StreamWriter]::new($client, [Text.UTF8Encoding]::new($false), 1024, $true)
      try {
        $writer.WriteLine((ConvertTo-Json -InputObject $payloadObject -Compress -Depth 4))
        $writer.Flush()
      } finally {
        $writer.Dispose()
      }
    } finally {
      $client.Dispose()
    }
  }
} catch {
  # The pet may not be running; the lease above is enough for later recovery.
}

if ($provider -eq 'codex' -and $hookName -eq 'Stop') { Write-Output '{}' }
exit 0
