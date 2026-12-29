Set-Location -LiteralPath $PSScriptRoot
$env:CARGO_HOME="$PSScriptRoot\.tools\cargo"
$env:RUSTUP_HOME="$PSScriptRoot\.tools\rustup"
$env:Path="$env:CARGO_HOME\bin;$env:Path"
$env:npm_config_cache="$PSScriptRoot\.tools\npm"
$env:TEMP="$PSScriptRoot\.tools"
$env:TMP=$env:TEMP
$env:OSU_ANALYZER_PYTHON=(Get-Command python.exe).Source
