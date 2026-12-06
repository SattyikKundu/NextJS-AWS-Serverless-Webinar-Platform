# AWS Development Deployment Guide

## 1. Purpose

This guide describes the prerequisites, bootstrap configuration,
deployment commands, verification procedures, and troubleshooting
considerations for the Webinar Platform development environment.

The current procedure uses AWS SAM and CloudFormation for application
infrastructure deployment, with manually provisioned bootstrap resources.

## 2. Prerequisites

The development workstation requires:

- Git.
- Node.js 24.x.
- npm.
- AWS CLI v2.
- AWS SAM CLI.
- Access to an authorized AWS account.
- An appropriately configured non-root development identity.

The commands in this guide use PowerShell and are intended to be
executed from the repository root.

Docker is not required for the current native SAM build and deployment
workflow.

Docker-dependent SAM local invocation and container-based builds
are not covered by the current development configuration.

## 3. AWS CLI Configuration

Configure the named development profile:

```powershell
aws configure --profile webinar-dev
```

Supply the authorized developer credentials when prompted.

Use the following default region:

`us-east-1`

Use the following default output format:

`json`

Never use root access keys for routine application deployment.

Never store AWS access keys or secret access keys in repository files.

Verify the active identity:

```powershell
aws sts get-caller-identity `
    --profile webinar-dev `
    --no-cli-pager
```

Confirm that the returned identity belongs to the intended AWS account
and authorized non-root developer.

## 4. Bootstrap Infrastructure

The following bootstrap resources must be established before deploying
the application stack.

Bootstrap IAM operations require an appropriately authorized
administrative identity.

### 4.1 IAM Policy Templates

The repository contains five reusable IAM templates.

| Template | AWS resource |
|---|---|
| health-execution-policy.json | WebinarPlatformDevHealthExecutionPolicy |
| health-role-trust-policy.json | Health Lambda role trust relationship |
| cloudformation-execution-policy.json | WebinarPlatformDevCloudFormationExecutionPolicy |
| cloudformation-role-trust-policy.json | CloudFormation role trust relationship |
| developer-iam-policy.json | WebinarPlatformDevDeveloperIAMPolicy |

Template directory:

`aws/infrastructure/iam/`

Replace every occurrence of `<AWS_ACCOUNT_ID>` with the target
AWS account ID before submitting the relevant policy document.

Do not replace the literal `aws` account segment in AWS-managed
service resource ARNs.

Do not commit account-specific generated policy copies.

### 4.2 Developer Authorization

The current development identity is named:

`portfolio-developer`

The implemented development configuration uses:

| AWS managed policy | ARN |
|---|---|
| PowerUserAccess | arn:aws:iam::aws:policy/PowerUserAccess |
| IAMReadOnlyAccess | arn:aws:iam::aws:policy/IAMReadOnlyAccess |
| IAMUserChangePassword | arn:aws:iam::aws:policy/IAMUserChangePassword |

The developer also requires the customer-managed policy:

`WebinarPlatformDevDeveloperIAMPolicy`

This configuration provides broad development permissions and
restricted role-passing authorization.

It is not a project-isolated production deployment identity.

### 4.3 Health Lambda Execution Role

Create a customer-managed IAM permission policy named:

`WebinarPlatformDevHealthExecutionPolicy`

Use the sanitized health execution policy template after substituting
the target account ID.

Create an IAM role named:

`webinar-platform-dev-health-role`

Use the supplied Lambda trust policy template.

Attach the customer-managed health execution policy to the role.

The trust relationship must authorize:

`lambda.amazonaws.com`

The role does not require the general AWSLambdaBasicExecutionRole
policy because its custom policy provides the required logging
permissions for the designated log group.

### 4.4 CloudFormation Execution Role

Create a customer-managed IAM permission policy named:

`WebinarPlatformDevCloudFormationExecutionPolicy`

Use the supplied CloudFormation execution policy template after
substituting the target account ID.

Create an IAM role named:

`webinar-platform-dev-cloudformation-role`

Use the supplied CloudFormation trust policy template.

Attach the customer-managed CloudFormation execution policy.

The trust relationship must authorize:

`cloudformation.amazonaws.com`

The developer IAM policy must permit passing this specific role
to the CloudFormation service.

### 4.5 Deployment Artifact Bucket

Create a general-purpose S3 bucket in us-east-1.

Use the following naming convention:

`webinar-platform-dev-artifacts-<AWS_ACCOUNT_ID>`

Configure:

| Setting | Required configuration |
|---|---|
| Object ownership | Bucket owner enforced |
| ACLs | Disabled |
| Block Public Access | All settings enabled |
| Versioning | Enabled |
| Default encryption | SSE-S3 |
| Object Lock | Disabled |
| Static website hosting | Disabled |
| Transfer acceleration | Disabled |

Create an enabled lifecycle rule named:

`deployment-artifact-maintenance`

Apply the rule to all bucket objects.

Configure:

- Expiration of noncurrent object versions after 30 days.
- Abortion of incomplete multipart uploads after seven days.
- No automatic expiration of current object versions.
- No storage class transitions.

The deployment bucket is managed independently of the application
CloudFormation stack.

### 4.6 Budget Monitoring

Configure an account-level monthly cost budget named:

`webinar-platform-monthly-budget`

The initial development budget target is USD 15 per month.

The intended notification thresholds are:

- Actual cost at 20 percent.
- Actual cost at 50 percent.
- Actual cost at 80 percent.
- Actual cost at 100 percent.
- Forecast cost at 100 percent.

Use an appropriate notification email address.

Budget notifications may be delayed and do not automatically
prevent additional AWS usage or charges.

## 5. Local Deployment Variables

Run the following commands from the repository root.

```powershell
# Define the development AWS CLI profile.
$AwsProfile = "webinar-dev"

# Define the development AWS region.
$AwsRegion = "us-east-1"

# Define the application environment.
$EnvironmentName = "dev"

# Retrieve the target AWS account identifier.
$AccountId = aws sts get-caller-identity `
    --profile $AwsProfile `
    --query "Account" `
    --output text `
    --no-cli-pager

# Stop if the account identifier could not be retrieved.
if ($LASTEXITCODE -ne 0 -or $AccountId -notmatch '^\d{12}$') {
    throw "Unable to determine the target AWS account."
}

# Construct the environment-specific stack name.
$StackName = "webinar-platform-$EnvironmentName"

# Construct the deployment artifact bucket name.
$ArtifactBucket = "$StackName-artifacts-$AccountId"

# Construct the deployment artifact prefix.
$ArtifactPrefix = "webinar-platform/$EnvironmentName"

# Construct the CloudFormation execution role ARN.
$ExecutionRoleArn = "arn:aws:iam::${AccountId}:role/$StackName-cloudformation-role"
```

Confirm the account and environment before proceeding.

## 6. Install Backend Dependencies

From the repository root:

```powershell
npm --prefix aws ci
```

The committed package lock file provides reproducible dependency
installation for the AWS backend workspace.

## 7. Run Backend Unit Tests

```powershell
npm --prefix aws test
```

The current foundation includes automated health function and
webinar repository tests.

Resolve test failures before deploying application changes.

## 8. Validate the SAM Template

```powershell
sam validate `
    --lint `
    --template-file aws/template.yaml `
    --region $AwsRegion `
    --profile $AwsProfile
```

The template must pass validation before the build proceeds.

## 9. Build the Application

```powershell
sam build `
    --template-file aws/template.yaml `
    --build-dir .aws-sam/build `
    --region $AwsRegion `
    --profile $AwsProfile
```

The build output is generated under:

`.aws-sam/build/`

Generated SAM artifacts must not be committed to Git.

The initial health function has no external package dependencies.

A build message indicating that no function-local package.json
was found is expected for this specific function.

Future Lambda functions may require additional packaging and
dependency configuration.

## 10. Deploy the Development Stack

```powershell
sam deploy `
    --template-file .aws-sam/build/template.yaml `
    --stack-name $StackName `
    --s3-bucket $ArtifactBucket `
    --s3-prefix $ArtifactPrefix `
    --role-arn $ExecutionRoleArn `
    --parameter-overrides EnvironmentName=$EnvironmentName `
    --region $AwsRegion `
    --profile $AwsProfile `
    --confirm-changeset `
    --no-fail-on-empty-changeset
```

Review the generated CloudFormation change set before approving it.

Confirm that additions, modifications, deletions, and replacements
are consistent with the intended infrastructure changes.

Do not approve unexpected destructive changes.

Automatic rollback remains enabled.

A successful initial deployment reports CREATE_COMPLETE.

A successful subsequent infrastructure update normally reports
UPDATE_COMPLETE.

An empty change set may indicate that the deployed infrastructure
already matches the submitted template.

## 11. Retrieve Deployment Outputs

```powershell
aws cloudformation describe-stacks `
    --stack-name $StackName `
    --region $AwsRegion `
    --profile $AwsProfile `
    --query "Stacks[0].Outputs" `
    --output table `
    --no-cli-pager
```

The stack exposes the API identifier, API base URL, health endpoint,
Lambda function name, log group name, environment name, and
application table names.

Retrieve the health endpoint dynamically:

```powershell
# Read the deployed health endpoint from CloudFormation.
$HealthUrl = aws cloudformation describe-stacks `
    --stack-name $StackName `
    --region $AwsRegion `
    --profile $AwsProfile `
    --query "Stacks[0].Outputs[?OutputKey=='HealthEndpointUrl'].OutputValue | [0]" `
    --output text `
    --no-cli-pager

# Stop if the health endpoint could not be retrieved.
if ($LASTEXITCODE -ne 0 -or $HealthUrl -notmatch '^https://') {
    throw "Unable to retrieve the deployed health endpoint."
}
```

## 12. Smoke Test the Public API

Use Node.js to invoke the deployed endpoint.

```powershell
node -e "fetch(process.argv[1]).then(async r => { console.log(JSON.stringify({ statusCode: r.status, contentType: r.headers.get('content-type'), cacheControl: r.headers.get('cache-control'), body: await r.json() }, null, 2)); if (!r.ok) process.exitCode = 1; }).catch(e => { console.error(e); process.exitCode = 1; })" $HealthUrl
```

Confirm:

- HTTP status is 200.
- Content-Type is application/json.
- Cache-Control is no-store.
- Service identifier is webinar-platform-api.
- Health status is healthy.
- Environment is dev.
- Timestamp is a valid UTC ISO 8601 timestamp.

Check the process exit code:

```powershell
$LASTEXITCODE
```

The expected exit code is zero.

The command checks HTTP success automatically. The response fields
must also be reviewed against the acceptance criteria above.

## 13. Verify Infrastructure Configuration

### 13.1 CloudFormation Stack

```powershell
aws cloudformation describe-stacks `
    --stack-name $StackName `
    --region $AwsRegion `
    --profile $AwsProfile `
    --query "Stacks[0].{Name:StackName,Status:StackStatus,ExecutionRole:RoleARN}" `
    --output json `
    --no-cli-pager
```

### 13.2 Lambda Function

```powershell
aws lambda get-function-configuration `
    --function-name "$StackName-health" `
    --region $AwsRegion `
    --profile $AwsProfile `
    --query "{Name:FunctionName,Runtime:Runtime,Handler:Handler,Architecture:Architectures,Memory:MemorySize,Timeout:Timeout,State:State,Role:Role,Environment:Environment.Variables}" `
    --output json `
    --no-cli-pager
```

### 13.3 CloudWatch Logs

```powershell
aws logs describe-log-groups `
    --log-group-name-prefix "/aws/lambda/$StackName-health" `
    --region $AwsRegion `
    --profile $AwsProfile `
    --query "logGroups[].{Name:logGroupName,RetentionDays:retentionInDays}" `
    --output json `
    --no-cli-pager
```

Retrieve recent execution logs:

```powershell
aws logs tail "/aws/lambda/$StackName-health" `
    --since 15m `
    --region $AwsRegion `
    --profile $AwsProfile `
    --format short `
    --no-cli-pager
```

### 13.4 DynamoDB Tables

```powershell
# Define the application table suffixes.
$TableSuffixes = @(
    "webinars",
    "registrations",
    "notification-jobs",
    "audit-events"
)

# Verify each application table.
foreach ($Suffix in $TableSuffixes) {

    # Construct the physical table name.
    $TableName = "$StackName-$Suffix"

    # Display the table configuration.
    aws dynamodb describe-table `
        --table-name $TableName `
        --region $AwsRegion `
        --profile $AwsProfile `
        --query "Table.{Name:TableName,Status:TableStatus,BillingMode:BillingModeSummary.BillingMode,DeletionProtection:DeletionProtectionEnabled,Keys:KeySchema}" `
        --output json `
        --no-cli-pager

    # Display the table recovery configuration.
    aws dynamodb describe-continuous-backups `
        --table-name $TableName `
        --region $AwsRegion `
        --profile $AwsProfile `
        --query "ContinuousBackupsDescription.{ContinuousBackups:ContinuousBackupsStatus,PITR:PointInTimeRecoveryDescription.PointInTimeRecoveryStatus}" `
        --output json `
        --no-cli-pager
}
```

Confirm that all four tables are active, use on-demand billing,
have the intended key schemas, and have deletion protection
and point-in-time recovery enabled.

### 13.5 API Gateway Stage

```powershell
# Retrieve the deployed REST API identifier.
$ApiId = aws cloudformation describe-stacks `
    --stack-name $StackName `
    --region $AwsRegion `
    --profile $AwsProfile `
    --query "Stacks[0].Outputs[?OutputKey=='WebinarApiId'].OutputValue | [0]" `
    --output text `
    --no-cli-pager

# Inspect the deployed API stage configuration.
aws apigateway get-stage `
    --rest-api-id $ApiId `
    --stage-name $EnvironmentName `
    --region $AwsRegion `
    --profile $AwsProfile `
    --query "{Stage:stageName,DeploymentId:deploymentId,CacheEnabled:cacheClusterEnabled,TracingEnabled:tracingEnabled,MethodSettings:methodSettings}" `
    --output json `
    --no-cli-pager
```

## 14. Troubleshooting

### 14.1 SAM Transformation Authorization Failure

Observed failure:

CloudFormation could not create the change set because its
execution role was not authorized to process the SAM transformation.

The CloudFormation execution policy requires:

```json
{
    "Sid": "AllowServerlessTransform",
    "Effect": "Allow",
    "Action": "cloudformation:CreateChangeSet",
    "Resource": "arn:aws:cloudformation:us-east-1:aws:transform/Serverless-2016-10-31"
}
```

This statement is included in the exported CloudFormation
execution policy template.

### 14.2 IAM Authorization Failure

Identify the denied action, affected resource, and requesting identity.

Distinguish between:

- Developer identity authorization.
- CloudFormation execution role authorization.
- Lambda runtime execution authorization.

Do not grant unrestricted permissions merely to bypass an
individual deployment error.

Review the intended resource scope before modifying a policy.

### 14.3 Windows HTTPS Client Failure

PowerShell and curl experienced HTTPS transport failures during
the initial temporary API Gateway learning exercise.

The same endpoint was accessible through a browser and Node.js fetch.

Node.js fetch is therefore used for the documented smoke test.

The underlying cause of the earlier transport failure was not
conclusively established.

### 14.4 CloudFormation Deployment Failure

Inspect the CloudFormation stack events and identify the first
resource creation or update failure.

Allow automatic rollback to complete where applicable.

Do not immediately delete retained resources or disable
DynamoDB deletion protection.

The application tables may remain after rollback or stack deletion
because of their retention and protection settings.

### 14.5 Missing CloudWatch Logs

Confirm that the function has been invoked.

Confirm that the designated log group exists.

Review the Lambda execution role and its logging permissions.

Allow for normal log delivery delays before concluding that
logging has failed.

## 15. Resource Cleanup and Data Protection

Temporary learning resources are separate from the permanent
application infrastructure.

Temporary resources use the `-lab-` naming convention.

The initial learning resources have been removed following
successful permanent deployment and verification.

Do not delete the permanent application stack, tables, execution
roles, or deployment artifact bucket as part of routine cleanup.

Permanent environment teardown requires a separate procedure
covering retained data, deletion protection, backups, dependencies,
artifact versions, and continuing AWS charges.

## 16. Deployment Scope

This guide covers the currently implemented development foundation.

Automated CI/CD deployment, GitHub OIDC authorization, production
promotion, and application-specific deployment procedures will be
introduced in subsequent implementation branches.