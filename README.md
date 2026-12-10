<!-- Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved. -->
<!-- SPDX-License-Identifier: MIT-0 -->

<h1 align="center"><img src="docs/images/launchbridge-title.png" alt="launchbridge - agent skills" style="max-width: 80%"/></h1>

<p align="center">
  <a href="https://github.com/aws-samples/sample-launchbridge/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/aws-samples/sample-launchbridge/ci.yml?branch=main&label=CI" alt="CI status" /></a>
  <a href="https://github.com/aws-samples/sample-launchbridge/releases"><img src="https://img.shields.io/github/v/release/aws-samples/sample-launchbridge?sort=semver" alt="Latest release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT--0-EAB308.svg" alt="MIT-0 license" /></a>
  <a href="docs/INSTALLATION.md#prerequisites"><img src="https://img.shields.io/badge/node-%E2%89%A522.13-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22.13+" /></a>
  <a href="docs/INSTALLATION.md#prerequisites"><img src="https://img.shields.io/badge/python-3.12%2B-3776AB?logo=python&logoColor=white" alt="Python 3.12+" /></a>
  <a href="docs/INSTALLATION.md#aws-credentials"><img src="https://img.shields.io/badge/Amazon%20Bedrock-FF9900" alt="Amazon Bedrock" /></a>
</p>

LaunchBridge is a suite of AI agent skills installed into any codebase to give your coding agent deep, persistent understanding of that project. Instead of re-explaining your codebase every session, LaunchBridge indexes it once and updates as needed, so your agent always has context, coding guardrails, and tooling ready to go.

Built for FDE engagements. Install it at kickoff or when you join an engagement. It indexes the code and the project documents, so the agent knows the project from the first session. Deliver it with the PoC, so the customer can measure each change against a baseline and keep only the changes that help.

It ships as a CLI installer (`launchbridge`) that installs the skills for Kiro, Claude Code, Codex, Cline, Roo Code, Pi or any compatible agent — globally for every project (the default), or locally into one repository. Once a project is set up, the skills work together across the development lifecycle:

- **Understand** — `indexing-and-qa` indexes source files and project documents (PDFs, decks, meeting notes) into queryable summaries via an MCP server
- **Govern** — `code-guardrails` generates project context, scope, and best-practice files that keep the agent aligned with your architecture
- **Track** — `config-prompt-registry` maintains a single source of truth for every model ID, config value, and prompt template
- **Test** — `testing-framework` discovers, creates, and runs tests
- **Evaluate** — `data-wrangler` → `generate-predictions` → `evaluate-predictions` runs the repo's model and scores its output against ground truth
- **Measure** — `operational-metrics` instruments GenAI calls and produces cost/latency reports with scaling projections
- **Recommend** — `feature-recommendations` suggests future development areas and gauges production readiness

**AI skills** from the open-source [ai-skills](https://github.com/aws-samples/sample-ai-skills) library add spec-driven development (`/ai-create → /ai-research → /ai-plan → /ai-implement`), architecture decision records, agent-context files, and document export. They need no AWS credentials. See [AI Skills](docs/USER_GUIDE.md#ai-skills-optional-add-on).

## Quick Install

**Prerequisites:** Node.js 22.13+, npm, git, Python 3.12+, and AWS CLI v2 with a profile scoped to Amazon Bedrock inference ([details](docs/INSTALLATION.md#aws-credentials)).

1. Install the `launchbridge` command:

   ```bash
   npm install -g github:aws-samples/sample-launchbridge
   ```

2. Run it from any folder and keep the default scope, **Global**:

   ```bash
   launchbridge
   ```

   Pick your agents, scope, install method and skills:

   ![Selecting agents in the launchbridge installer](docs/images/cli-select-agents.png)

   ![Selecting skills in the launchbridge installer](docs/images/cli-select-skills.png)

   When it finishes, the installer shows what it installed and what to do next:

   ![The launchbridge installer's completion summary](docs/images/cli-install-complete.png)

3. Open your agent in a repository and run **`lb-setup`**. It configures your AWS profile, creates `.lb_workspace/` and `.venv_lb`, and registers the MCP servers. Run it once in each repository you use LaunchBridge in.

To install into one repository only, run `launchbridge` inside it and choose **Local**. To verify signed releases or develop LaunchBridge itself, clone the repository instead of using npm. Both are covered in [Installing LaunchBridge](docs/INSTALLATION.md).

### Updating

```bash
launchbridge update
```

This previews incoming changes and applies them only after you confirm. Then say "update launchbridge" in your agent to re-run `lb-setup` for the changed skills. See [Updating LaunchBridge](docs/INSTALLATION.md#updating-launchbridge).

## Documentation

| Document                                        | What's in it                                                                                         |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [Quick Start Install](QUICKSTART_INSTALL.md)    | Step-by-step install in under 5 minutes                                                              |
| [Installing LaunchBridge](docs/INSTALLATION.md) | Prerequisites, AWS credentials and IAM, npm vs. clone, global vs. local, updates, verifying releases |
| [User Guide](docs/USER_GUIDE.md)                | Post-install configuration, every skill, AI skills, workflows and use cases                          |
| [Architecture](docs/ARCHITECTURE.md)            | System diagram and trust boundaries, repository layout, `.lb_workspace/` structure                   |
| [Security and Data Use](docs/SECURITY.md)       | What is sent to AWS, shared responsibility, dependency caveats                                       |
| [Releasing](RELEASING.md)                       | Maintainer steps: signing key, signed tags, SBOMs on the GitHub release                              |

## Data Use and Security

LaunchBridge runs on your workstation under your own AWS profile and sends repository content and project artifacts to Amazon Bedrock (and, for optional features, Textract, Transcribe and Polly) in your account. It scans for credentials before sending but does not redact personal data. Read [Security and Data Use](docs/SECURITY.md) before indexing a repository.

If you discover a potential security issue in this project, notify AWS/Amazon Security through the [vulnerability reporting page](https://aws.amazon.com/security/vulnerability-reporting/). Please do not create a public GitHub issue.

## Contributing

See [CONTRIBUTING](CONTRIBUTING.md). Run `./run_lint.sh` for lint and format checks (Prettier runs with `--write`, so fixes are applied automatically) and `npm test` for the installer tests.

## License

This project is licensed under the MIT-0 License. See the [LICENSE](LICENSE) file.

## Disclaimer

> **Sample code for proof-of-concept and non-production use.** LaunchBridge, its
> IAM policy template, and the code and configuration its skills write into your
> project are provided as starting points. Before using any of it in production,
> review it with your security, legal and compliance teams and adapt it to your
> organization's requirements.
