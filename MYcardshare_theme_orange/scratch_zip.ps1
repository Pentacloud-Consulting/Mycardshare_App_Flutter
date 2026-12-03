$target = Join-Path $env:TEMP 'app_deploy.zip'
if (Test-Path $target) { Remove-Item $target -Force }

$exclude = @('node_modules', '.next', '.git', 'deploy.zip', 'app_deploy.zip', '.cursor', 'deploy_test', 'scratch', '.env')

$items = Get-ChildItem -Path $PSScriptRoot | Where-Object {
  $exclude -notcontains $_.Name -and $_.Extension -ne '.zip'
} | Select-Object -ExpandProperty FullName

Compress-Archive -Path $items -DestinationPath $target -CompressionLevel Fastest
Write-Host "Created zip at $target, size: $((Get-Item $target).Length) bytes"
