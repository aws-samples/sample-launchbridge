<!-- Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved. -->
<!-- SPDX-License-Identifier: MIT-0 -->

# Security and Data Use

What LaunchBridge sends to AWS, what you are responsible for, and known dependency caveats. For how the pieces connect and where the trust boundaries are, see [Architecture](ARCHITECTURE.md).

## Data Use by AWS AI Services

LaunchBridge sends repository content and project artifacts to AWS services in your account, under your AWS profile. It doesn't detect or redact personal data (PII) before sending it: its pre-send scan looks only for credentials. Keep personal data out of indexed files and artifacts, or exclude those files, unless the engagement's data-handling terms allow sending it. Amazon Bedrock does not use your prompts or model responses to train AWS models and does not share them with model providers (see [Amazon Bedrock data protection](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html)).

Some optional steps use other AWS AI services: Amazon Textract (document text from artifacts), Amazon Transcribe (video transcription) and Amazon Polly (synthetic audio in data-wrangler). These services may use content to improve the service unless your organization opts out. To opt out, apply an [AI services opt-out policy](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_ai-opt-out.html) in AWS Organizations; see also the [AWS Service Terms](https://aws.amazon.com/service-terms/). Setting this is your responsibility as the account owner.

## Security

LaunchBridge is sample code for proof-of-concept and non-production use. It was scanned with automated security tools before publication, but it is not guaranteed to receive ongoing security patches or dependency updates. Review all code, and the code and configuration its skills write into your project, before using it in production.

LaunchBridge follows the [AWS Shared Responsibility Model](https://aws.amazon.com/compliance/shared-responsibility-model/). You are responsible for security _in_ the cloud, including the AWS profile and IAM permissions you run LaunchBridge with (see [AWS Credentials](INSTALLATION.md#aws-credentials)), the settings of the coding agent you use (see [Recommended Agent Permissions](USER_GUIDE.md#recommended-agent-permissions)), keeping dependencies up to date, and your organization's security and compliance requirements.

Known, unfixed dependency advisory (details in `version.txt`): the optional `ai-human-pdf` skill's upstream lock file pins Pillow 12.3.0, whose image-decoder advisories are fixed only in Pillow 13; it decodes the cover logo a document names, so don't export a document that names an untrusted logo.

Python dependencies are pinned to exact versions in `project_dependencies/constraints.txt`, without hashes, and lb-setup installs them with pip. pip downloads them from whatever package index your pip configuration names (`pip.conf`, `PIP_INDEX_URL`, `PIP_EXTRA_INDEX_URL`), so check that it is PyPI or a mirror you trust before running lb-setup; an extra index can serve a different package under the same name and version.

Release tags are signed; see [Verifying a release](INSTALLATION.md#verifying-a-release).

## Reporting a Vulnerability

If you discover a potential security issue in this project, notify AWS/Amazon Security through the [vulnerability reporting page](https://aws.amazon.com/security/vulnerability-reporting/). Please do not create a public GitHub issue.
