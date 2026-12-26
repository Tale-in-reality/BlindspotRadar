# Generate a separate, paginated copy; never overwrite or resave the source.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Source, [Parameter(Mandatory)][string]$OutputDirectory)
$ErrorActionPreference = "Stop"
$inputFile = Get-Item -LiteralPath $Source
if ($inputFile.PSIsContainer -or $inputFile.Extension -notin '.doc','.docx' -or $inputFile.Length -gt 50000000) {
    throw "Expected a .doc or .docx file up to 50 MB."
}
if (Get-Process WINWORD -ErrorAction SilentlyContinue) {
    throw "Close Microsoft Word first. Existing sessions will not be modified."
}
$folder = Get-Item -LiteralPath $OutputDirectory
if (!$folder.PSIsContainer) { throw "OutputDirectory must be an existing directory." }
$target = Join-Path $folder.FullName ($inputFile.Name + '.pdf')
if (Test-Path -LiteralPath $target) { throw "Output already exists." }
$word = $null
$doc = $null
$temp = Join-Path $folder.FullName ([guid]::NewGuid().ToString('N') + '.pdf')
try {
    $word = New-Object -ComObject Word.Application
    $word.Visible = $false
    $word.AutomationSecurity = 3
    $word.DisplayAlerts = 0
    $docs = $word.Documents
    $doc = $docs.Open($inputFile.FullName, $false, $true, $false)
    $doc.Repaginate()
    $pages = $doc.ComputeStatistics(2)
    $doc.ExportAsFixedFormat($temp, 17, $false)
    [IO.File]::Move($temp, $target)
    [pscustomobject]@{ Pages=$pages; Output=$target }
} finally {
    try {
        if ($doc) { $doc.Close(0); [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($doc) }
    } finally {
        if ($word) {
            $word.Quit(0)
            if ($docs) { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($docs) }
            [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($word)
            for ($i=0; $i -lt 25 -and (Get-Process WINWORD -ErrorAction SilentlyContinue); $i++) {
                Start-Sleep -Milliseconds 200
            }
        }
    }
}
