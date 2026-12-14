# Capture IAM state for the webinar management API without changing AWS resources.
# Run from any directory; snapshots are written under the repository's existing IAM folder.
$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$OutDir = Join-Path $RepoRoot 'aws/infrastructure/iam/deployed-snapshots'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$Profile = 'webinar-dev'
$Region = 'us-east-1'
$Roles = @(
  'webinar-platform-dev-cloudformation-role',
  'webinar-platform-dev-github-deployment-role',
  'webinar-platform-dev-health-role',
  'webinar-platform-dev-organizer-identity-role',
  'webinar-platform-dev-organizer-webinars-role'
)
$Rows = @()
function AwsJson([string[]]$Arguments) {
  $result = & aws @Arguments --region $Region --profile $Profile --output json
  if ($LASTEXITCODE -ne 0) { throw "AWS CLI command failed: aws $($Arguments -join ' ')" }
  return ($result | ConvertFrom-Json)
}
foreach ($Role in $Roles) {
  Write-Host "Capturing $Role..."
  $Info = AwsJson @('iam','get-role','--role-name',$Role)
  $Info.Role.AssumeRolePolicyDocument | ConvertTo-Json -Depth 40 |
    Set-Content -Encoding utf8 (Join-Path $OutDir "$Role.trust.json")
  $Inline = AwsJson @('iam','list-role-policies','--role-name',$Role)
  foreach ($Name in $Inline.PolicyNames) {
    $Policy = AwsJson @('iam','get-role-policy','--role-name',$Role,'--policy-name',$Name)
    $Policy.PolicyDocument | ConvertTo-Json -Depth 40 |
      Set-Content -Encoding utf8 (Join-Path $OutDir "$Role.inline.$Name.json")
    $Rows += [pscustomobject]@{Role=$Role;Type='Inline';Policy=$Name;ARN=''}
  }
  $Managed = AwsJson @('iam','list-attached-role-policies','--role-name',$Role)
  foreach ($Policy in $Managed.AttachedPolicies) {
    $Rows += [pscustomobject]@{Role=$Role;Type='Managed';Policy=$Policy.PolicyName;ARN=$Policy.PolicyArn}
    if ($Policy.PolicyArn -like 'arn:aws:iam::*:policy/*') {
      $Meta = AwsJson @('iam','get-policy','--policy-arn',$Policy.PolicyArn)
      $Version = AwsJson @('iam','get-policy-version','--policy-arn',$Policy.PolicyArn,'--version-id',$Meta.Policy.DefaultVersionId)
      $Version.PolicyVersion.Document | ConvertTo-Json -Depth 40 |
        Set-Content -Encoding utf8 (Join-Path $OutDir "$Role.managed.$($Policy.PolicyName).json")
    }
  }
}
$Rows | Sort-Object Role,Type,Policy | ConvertTo-Json -Depth 10 |
  Set-Content -Encoding utf8 (Join-Path $OutDir 'role-policy-inventory.json')
Write-Host "IAM snapshots refreshed in $OutDir"
Write-Host 'This script never modifies IAM roles or project documentation.'
Write-Host 'Review account-specific ARNs and trust conditions before committing snapshots.'
