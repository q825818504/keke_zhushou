$ErrorActionPreference = "Stop"
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..")).TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
$origin = "https://wiki.mysqil.com"
$userAgent = "Mozilla/5.0 (compatible; KekeZhushouLocalImporter/1.0)"
$timestamp = [DateTime]::UtcNow.ToString("o")

function Get-MysqilPage([string]$Url) {
    Invoke-WebRequest -Uri $Url -TimeoutSec 45 -UseBasicParsing -UserAgent $userAgent
}

function Save-MysqilText([string]$Path, [string]$Text) {
    $parent = Split-Path -Parent $Path
    New-Item -ItemType Directory -Force -Path $parent | Out-Null
    [IO.File]::WriteAllText($Path, $Text, [Text.UTF8Encoding]::new($false))
}

function Read-MysqilDetail([string]$pagePath, [string]$sourceUrl) {
    if ((Test-Path -LiteralPath $pagePath) -and -not $Refresh) {
        $html = [IO.File]::ReadAllText($pagePath, [Text.Encoding]::UTF8)
        $downloaded = $false
    } else {
        $page = Get-MysqilPage $sourceUrl
        if ($page.StatusCode -ne 200) { throw "HTTP $($page.StatusCode): $sourceUrl" }
        $html = $page.Content
        Save-MysqilText $pagePath $html
        $downloaded = $true
    }
    return $html, $downloaded
}
