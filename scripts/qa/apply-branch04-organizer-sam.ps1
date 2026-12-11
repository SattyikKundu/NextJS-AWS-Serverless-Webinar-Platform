# Apply the Branch 04 protected organizer endpoint to the existing SAM template.
# This script validates all expected anchors before writing and is safe to rerun.
$ErrorActionPreference = 'Stop'
$Path = (Resolve-Path 'aws/template.yaml').Path
$Original = [System.IO.File]::ReadAllText($Path)
$Newline = if ($Original.Contains("`r`n")) { "`r`n" } else { "`n" }

# Preserve the existing newline style and text encoding.
function Normalize-Newlines([string] $Text) {
    return (($Text -replace "`r`n", "`n") -replace "`n", $Newline)
}
function Insert-BeforeOnce([string] $Text, [string] $Marker, [string] $Addition) {
    $Count = [regex]::Matches($Text, [regex]::Escape($Marker)).Count
    if ($Count -ne 1) { throw "Expected one SAM anchor, got $Count : $Marker" }
    return $Text.Replace($Marker, (Normalize-Newlines $Addition) + $Marker)
}

# Prevent duplicate insertion during repeated use.
if ($Original.Contains('OrganizerIdentityFunction:') -and
    $Original.Contains('OrganizerCognitoAuthorizer:') -and
    $Original.Contains('OrganizerUserPoolId:')) {
    Write-Host 'Organizer SAM infrastructure already present; no changes made.' -ForegroundColor Green
    return
}
if ($Original.Contains('OrganizerIdentityFunction:') -or
    $Original.Contains('OrganizerCognitoAuthorizer:') -or
    $Original.Contains('OrganizerUserPoolId:')) {
    throw 'Partially applied organizer SAM configuration detected; no changes made.'
}

$Parameters = @'
  # Existing development defaults; override BOTH identifiers in other AWS accounts.
  OrganizerUserPoolId:
    Type: String
    Default: us-east-1_CICBlgTYu
    Description: Existing Cognito organizer user pool ID for this environment.
  OrganizerAppClientId:
    Type: String
    Default: 5c59c64pfcinr3vmltmntje8i2
    Description: Public OAuth client expected in organizer access tokens.

'@
$Authorizer = @'
      # Cognito verifies access tokens at API Gateway, before invoking Lambda.
      # No default authorizer: /health remains explicitly public.
      Auth:
        Authorizers:
          OrganizerCognitoAuthorizer:
            UserPoolArn: !Sub "arn:${AWS::Partition}:cognito-idp:${AWS::Region}:${AWS::AccountId}:userpool/${OrganizerUserPoolId}"

'@
$Function = @'
  # Protect the organizer identity endpoint with both OAuth scope and group checks.
  OrganizerIdentityLogGroup:
    Type: AWS::Logs::LogGroup
    Properties:
      LogGroupName: !Sub "/aws/lambda/webinar-platform-${EnvironmentName}-organizer-identity"
      RetentionInDays: 7
      Tags:
        - Key: Project
          Value: WebinarPlatform
        - Key: Environment
          Value: !Ref EnvironmentName
        - Key: ManagedBy
          Value: AWS-SAM
        - Key: Component
          Value: OrganizerIdentity

  OrganizerIdentityFunction:
    Type: AWS::Serverless::Function
    DependsOn: OrganizerIdentityLogGroup
    Properties:
      FunctionName: !Sub "webinar-platform-${EnvironmentName}-organizer-identity"
      Description: Returns verified organizer identity without exposing tokens.
      CodeUri: functions/organizer-identity/
      Handler: index.handler
      Runtime: nodejs24.x
      Architectures: [x86_64]
      MemorySize: 128
      Timeout: 3
      Role: !Sub "arn:${AWS::Partition}:iam::${AWS::AccountId}:role/webinar-platform-${EnvironmentName}-organizer-identity-role"
      Environment:
        Variables:
          ENVIRONMENT_NAME: !Ref EnvironmentName
          COGNITO_CLIENT_ID: !Ref OrganizerAppClientId
      Events:
        OrganizerIdentityEndpoint:
          Type: Api
          Properties:
            RestApiId: !Ref WebinarApi
            Path: /organizer/me
            Method: GET
            Auth:
              Authorizer: OrganizerCognitoAuthorizer
              AuthorizationScopes:
                - webinar-platform-api/organizer
      Tags:
        Project: WebinarPlatform
        Environment: !Ref EnvironmentName
        ManagedBy: AWS-SAM
        Component: OrganizerIdentity

'@
$Outputs = @'
  OrganizerIdentityFunctionName:
    Description: Cognito-protected organizer identity function name.
    Value: !Ref OrganizerIdentityFunction
  OrganizerIdentityEndpointUrl:
    Description: Cognito-protected organizer identity endpoint URL.
    Value: !Sub "https://${WebinarApi}.execute-api.${AWS::Region}.${AWS::URLSuffix}/${EnvironmentName}/organizer/me"

'@

$Updated = $Original
$Updated = Insert-BeforeOnce $Updated (Normalize-Newlines '# Define AWS infrastructure resources.') $Parameters
$Updated = Insert-BeforeOnce $Updated (Normalize-Newlines '      # Apply baseline operating settings to all API methods.') $Authorizer
$Updated = Insert-BeforeOnce $Updated (Normalize-Newlines ('  # ==========================================================' + "`n" + '  # WEBINARS TABLE')) $Function
$Updated = Insert-BeforeOnce $Updated (Normalize-Newlines '  # Expose selected deployment environment.') $Outputs

# Write once after every anchor has been validated.
[System.IO.File]::WriteAllText($Path, $Updated, (New-Object System.Text.UTF8Encoding($false)))
Write-Host 'PASS: AWS SAM organizer authentication added without changing existing resources.' -ForegroundColor Green
