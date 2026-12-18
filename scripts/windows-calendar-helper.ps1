$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

$horizonMinutes = 1440
for ($index = 0; $index -lt $args.Count; $index += 1) {
    switch ($args[$index]) {
        '--status' { continue }
        '--request-access' { continue }
        '--minutes' {
            if ($index + 1 -ge $args.Count) { throw 'Missing calendar horizon' }
            $index += 1
            $parsedMinutes = 0
            if (-not [int]::TryParse($args[$index], [ref]$parsedMinutes)) {
                throw 'Invalid calendar horizon'
            }
            $horizonMinutes = [Math]::Min(10080, [Math]::Max(1, $parsedMinutes))
        }
        default { throw 'Unsupported calendar helper argument' }
    }
}

$outlook = $null
$namespace = $null
$calendar = $null
$items = $null
$events = @()

try {
    # Classic Outlook exposes the user's default calendar through a local COM
    # API.  No cloud token or calendar content leaves this computer.
    $outlook = New-Object -ComObject Outlook.Application
    $namespace = $outlook.GetNamespace('MAPI')
    $calendar = $namespace.GetDefaultFolder(9)
    $items = $calendar.Items
    $items.IncludeRecurrences = $true
    $items.Sort('[Start]')

    $rangeStart = Get-Date
    $rangeEnd = $rangeStart.AddMinutes($horizonMinutes)
    $seen = 0
    foreach ($item in $items) {
        try {
            if ($seen -ge 5000) { break }
            $seen += 1

            $start = [DateTime]$item.Start
            $end = [DateTime]$item.End
            if ($start -gt $rangeEnd) { break }
            if ($end -lt $rangeStart.AddMinutes(-5)) { continue }

            $entryId = [string]$item.EntryID
            if ([string]::IsNullOrWhiteSpace($entryId)) { continue }
            $subject = [string]$item.Subject
            if ($subject.Length -gt 240) { $subject = $subject.Substring(0, 240) }
            $events += [ordered]@{
                id = "$entryId`:$($start.ToUniversalTime().Ticks)"
                title = $subject
                start = $start.ToUniversalTime().ToString('o')
                end = $end.ToUniversalTime().ToString('o')
                allDay = [bool]$item.AllDayEvent
            }
        } catch {
            # A malformed Outlook item must not hide every other appointment.
            continue
        } finally {
            if ($null -ne $item -and [Runtime.InteropServices.Marshal]::IsComObject($item)) {
                [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($item)
            }
        }
    }

    [ordered]@{
        status = 'authorized'
        events = @($events)
        provider = 'outlook'
    } | ConvertTo-Json -Depth 5 -Compress
} catch {
    [ordered]@{
        status = 'unavailable'
        events = @()
        error = 'Classic Outlook calendar is not available.'
        provider = 'outlook'
    } | ConvertTo-Json -Depth 3 -Compress
} finally {
    foreach ($object in @($items, $calendar, $namespace, $outlook)) {
        if ($null -ne $object -and [Runtime.InteropServices.Marshal]::IsComObject($object)) {
            [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($object)
        }
    }
}
