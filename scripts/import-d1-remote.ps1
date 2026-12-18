$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$backupDir = Join-Path $repoRoot 'backups'
$importDir = Join-Path $backupDir 'd1-import'
$manifestPath = Join-Path $importDir 'manifest.json'
$combinedSqlPath = Join-Path $importDir 'all.sql'
$workerDir = Join-Path $repoRoot 'cloudflare/d1-worker'
$wrangler = Join-Path $workerDir 'node_modules/.bin/wrangler.cmd'
$databaseName = 'cyberreserve_l3ib'

if (-not (Test-Path -LiteralPath $manifestPath) -or -not (Test-Path -LiteralPath $wrangler)) {
  throw 'Prepare the local backup export first; expected backups/d1-import/manifest.json and the installed Wrangler CLI.'
}
& git -C $repoRoot check-ignore --quiet -- $combinedSqlPath
if ($LASTEXITCODE -ne 0) { throw 'Refusing to write import SQL outside the gitignored backups folder.' }

$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$chunks = @(Get-ChildItem -LiteralPath $importDir -File -Filter '*.sql' | Where-Object Name -Match '^\d{4}\.sql$' | Sort-Object Name)
$expectedTables = @([regex]::Matches([System.IO.File]::ReadAllText((Join-Path $repoRoot 'prisma/d1/schema.prisma')), '(?m)^model\s+([A-Za-z0-9_]+)') | ForEach-Object { $_.Groups[1].Value })
$manifestTables = @($manifest.tables | ForEach-Object { [string]$_.name })
if ($expectedTables.Count -ne 29 -or $manifestTables.Count -ne 29 -or $chunks.Count -eq 0) { throw 'The D1 import manifest is incomplete.' }
if (@($manifestTables | Where-Object { $_ -notin $expectedTables }).Count -gt 0 -or @($expectedTables | Where-Object { $_ -notin $manifestTables }).Count -gt 0) { throw 'The import manifest does not match the D1 model allowlist.' }

function Get-SqlStatements([string]$Sql) {
  $statements = [System.Collections.Generic.List[string]]::new()
  $start = 0; $single = $false; $double = $false
  for ($i = 0; $i -lt $Sql.Length; $i++) {
    $character = $Sql[$i]
    if ($single) {
      if ($character -eq "'") {
        if ($i + 1 -lt $Sql.Length -and $Sql[$i + 1] -eq "'") { $i++ } else { $single = $false }
      }
    } elseif ($double) {
      if ($character -eq '"') {
        if ($i + 1 -lt $Sql.Length -and $Sql[$i + 1] -eq '"') { $i++ } else { $double = $false }
      }
    } elseif ($character -eq "'") { $single = $true }
    elseif ($character -eq '"') { $double = $true }
    elseif ($character -eq ';') {
      $statement = $Sql.Substring($start, $i - $start + 1).Trim()
      if ($statement) { $statements.Add($statement) }
      $start = $i + 1
    }
  }
  if ($single -or $double) { throw 'An import SQL chunk has an unterminated quoted value.' }
  if ($Sql.Substring($start).Trim()) { throw 'An import SQL chunk contains an unterminated statement.' }
  return $statements
}

$tablePattern = ($expectedTables | ForEach-Object { [regex]::Escape($_) }) -join '|'
$insertPattern = '^INSERT OR IGNORE INTO "(?:' + $tablePattern + ')" \('
$blobUpdatePattern = @'
^UPDATE "ArenaImage" SET "data" = CAST\(COALESCE\(substr\("data", 1, \d+\), X''\) \|\| X'[0-9A-Fa-f]*' \|\| COALESCE\(substr\("data", \d+\), X''\) AS BLOB\) WHERE "id" = '(?:[^']|'')*';$
'@
$statementCount = 0
foreach ($chunk in $chunks) {
  $sqlText = [System.IO.File]::ReadAllText($chunk.FullName)
  foreach ($statement in (Get-SqlStatements $sqlText)) {
    if ([System.Text.Encoding]::UTF8.GetByteCount($statement) -gt 95000) { throw 'An import statement exceeds D1 safe SQL size.' }
    if ($statement -cnotmatch $insertPattern -and $statement -cnotmatch $blobUpdatePattern.Trim()) { throw 'Unexpected SQL found in the generated D1 import.' }
    $statementCount++
  }
}
if ($statementCount -ne [int]$manifest.statements) { throw 'The SQL chunks do not match the generated manifest.' }

# Combine the ordered, bounded statements into one local-only import file so
# Wrangler can use D1's bulk SQL import endpoint instead of many small requests.
$writer = [System.IO.StreamWriter]::new($combinedSqlPath, $false, [System.Text.UTF8Encoding]::new($false))
try {
  foreach ($chunk in $chunks) {
    $writer.WriteLine([System.IO.File]::ReadAllText($chunk.FullName))
  }
} finally {
  $writer.Dispose()
}

$env:XDG_CONFIG_HOME = Join-Path $backupDir '.wrangler-config'
$env:WRANGLER_HIDE_BANNER = 'true'
$secret = $null
$secretPointer = [IntPtr]::Zero
try {
  $env:CLOUDFLARE_ACCOUNT_ID = Read-Host 'Cloudflare Account ID (visible on the account overview page)'
  if ($env:CLOUDFLARE_ACCOUNT_ID -notmatch '^[a-f0-9]{32}$') { throw 'The Cloudflare Account ID format is invalid.' }
  $secret = Read-Host 'Paste the scoped Cloudflare API token (input hidden)' -AsSecureString
  if ($secret.Length -lt 20) { throw 'The API token looks too short.' }
  $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  $env:CLOUDFLARE_API_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)

  Push-Location $workerDir
  try {
    & $wrangler d1 migrations apply $databaseName --remote --force
    if ($LASTEXITCODE -ne 0) { throw 'Applying the D1 schema failed; data import was not started.' }

    & $wrangler d1 execute $databaseName --remote --yes --file $combinedSqlPath
    if ($LASTEXITCODE -ne 0) { throw 'D1 data import failed. The import statements are safe to retry.' }

    $checks = foreach ($table in $manifest.tables) {
      $name = $table.name
      $count = [int]$table.rows
      "(SELECT count(*) FROM `"$name`") = $count"
    }
    $verifySql = 'SELECT CASE WHEN ' + ($checks -join ' AND ') + ' THEN 1 ELSE 0 END AS imported_ok'
    $verification = & $wrangler d1 execute $databaseName --remote --command $verifySql --json
    if ($LASTEXITCODE -ne 0) { throw 'D1 imported, but the remote row-count verification failed to run.' }
    if (($verification -join "`n") -notmatch '"imported_ok"\s*:\s*1') { throw 'D1 schema/data counts do not match the backup.' }
  } finally {
    Pop-Location
  }

  $expectedRows = ($manifest.tables | Measure-Object -Property rows -Sum).Sum
  Write-Output "D1 import verified: $expectedRows rows across 29 tables."
} finally {
  Remove-Item Env:\CLOUDFLARE_API_TOKEN -ErrorAction SilentlyContinue
  Remove-Item Env:\CLOUDFLARE_ACCOUNT_ID -ErrorAction SilentlyContinue
  if ($secretPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer) }
  if ($secret) { $secret.Dispose() }
}
