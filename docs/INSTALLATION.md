<!-- Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved. -->
<!-- SPDX-License-Identifier: MIT-0 -->

# Installing LaunchBridge

The full installation reference: prerequisites, AWS credentials, both install paths, global and local scope, updates, and release verification. For the short version, see the [README](../README.md#quick-install) or the [Quick Start Install Guide](../QUICKSTART_INSTALL.md). After installing, the [User Guide](USER_GUIDE.md) covers configuration and every skill.

## Contents

- [Prerequisites](#prerequisites)
- [AWS Credentials](#aws-credentials)
- [Option A: install the command with npm (recommended)](#option-a-install-the-command-with-npm-recommended)
- [Option B: clone and link (development and signed releases)](#option-b-clone-and-link-development-and-signed-releases)
- [What the installer does](#what-the-installer-does)
- [Copy or symlink](#copy-or-symlink)
- [Global or local](#global-or-local)
- [Updating LaunchBridge](#updating-launchbridge)
- [Verifying a release](#verifying-a-release)

## Prerequisites

- Python version 3.12 or higher
- [Node.js](https://nodejs.org/) (v22.13 or higher recommended)
- npm (comes with Node.js)
- git
- AWS Profile with Credentials

## AWS Credentials

AWS CLI v2 with at least one profile configured is required — see [AWS CLI v2 installation guide](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html).

**Setting up an AWS profile:** use temporary credentials from AWS IAM Identity Center where you can. Configure the profile once, then sign in when the session expires:

```bash
aws configure sso --profile my-profile
aws sso login --profile my-profile
```

If you must use long-term IAM user access keys, `aws configure --profile my-profile` stores them in `~/.aws/credentials`; rotate them regularly.

**Use a profile scoped to Bedrock inference.** The core skills need only `bedrock:InvokeModel` and `bedrock:InvokeModelWithResponseStream` (plus `bedrock:ApplyGuardrail` if you enable the optional Q&A guardrail) and create no AWS resources; the optional features in the table below need more, and video transcription writes S3 objects and Transcribe jobs. Anything broader is inherited by any prompt injection through indexed content, or any compromised package in `.venv_lb`. A least-privilege policy to start from is in [`skills/lb-setup/templates/bedrock-least-privilege-policy.json`](../skills/lb-setup/templates/bedrock-least-privilege-policy.json) (replace `ACCOUNT_ID`, trim models and regions to the ones you use). lb-setup checks the profile's effective permissions and asks before indexing if it finds a broader one.

Optional features need more, only when you turn them on. Scope each to its resources:

| Feature                                                        | Actions                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Textract OCR for artifacts (`artifact_ocr_provider: textract`) | `textract:DetectDocumentText`                                                                                                                                                                                                                                |
| Video transcription (`artifact_transcription_enabled`)         | `transcribe:StartTranscriptionJob`, `transcribe:GetTranscriptionJob`, `transcribe:DeleteTranscriptionJob`; on the transcription bucket, `s3:GetBucketLocation`, and on its `iris-transcribe-temp/` prefix, `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` |
| Synthetic audio in data-wrangler (Amazon Polly)                | `polly:SynthesizeSpeech`, `polly:DescribeVoices`                                                                                                                                                                                                             |

For example, the S3 part of transcription can be limited to `arn:aws:s3:::<bucket>` for `s3:GetBucketLocation` and `arn:aws:s3:::<bucket>/iris-transcribe-temp/*` for the object actions.

> **Note:** AWS credentials and profile selection are handled by `lb-setup` (the agent skill), not the CLI installer. Run `lb-setup` in your agent after installation to configure your AWS profile and complete setup.

## Option A: install the command with npm (recommended)

Install the `launchbridge` command once:

```bash
npm install -g github:aws-samples/sample-launchbridge
```

Then run it, from any folder for a global install, or in the target repository for a local one:

```bash
launchbridge
```

The first `launchbridge` run clones `main`, with its submodules, into `~/.launchbridge` and installs its npm packages there. Every run installs from that one clone, so a symlink install links the installed skills to `~/.launchbridge`. `launchbridge update` updates the clone once, and brings a global install up to date with it; each repository picks up the changes the next time lb-setup runs there. Run it in a repository with a local install to update that install too.

`~/.launchbridge` must hold only the clone. If it exists but isn't a clone of this repository, `launchbridge` stops and changes nothing.

Notes:

- **After switching Node versions** (nvm and similar tools), the command isn't found until you run `npm install -g github:aws-samples/sample-launchbridge` again under the new version. Your skill links point at `~/.launchbridge`, so they aren't affected.
- **Permission errors from `npm install -g`** come from a system-wide Node install; follow npm's guide to [resolving EACCES permissions errors](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally) rather than using `sudo`.
- **No signature check.** This path tracks `main` and doesn't verify release signatures; use Option B and [Verifying a release](#verifying-a-release) when that matters to you.

## Option B: clone and link (development and signed releases)

Clone the repository, then run the setup script once. It initializes the submodules, installs the CLI dependencies from the lockfile, and links the `launchbridge` command globally:

```bash
git clone https://github.com/aws-samples/sample-launchbridge.git
cd sample-launchbridge
npm run setup
```

Next, run `launchbridge` to install the skills: from any folder for a global install, or in your target repository for a local one:

```bash
launchbridge
```

## What the installer does

The installer will:

1. Prompt you to select which agents to install for (Kiro, Claude Code, etc.)
2. Prompt you to choose the scope: **Global** (default) or **Local** (the default in a folder that already has a local install)
3. Prompt you to choose the installation method (symlink or copy)
4. Install the skills you select into the agents' skills folders
5. For a global install: record the install in `~/.config/launchbridge/global/` (under `$XDG_CONFIG_HOME` when that is an absolute path), and generate the files lb-setup prepares each repository from beside the record, in `generated/`. No repository is changed.
6. For a local install: create the `.lb_workspace` folder structure in the repository and generate `.lb_workspace/config/python_deps/pyproject.toml` with the correct dependencies

> **Note:** For a global install, run `lb-setup` in each repository you use LaunchBridge in; the first run creates `.lb_workspace/` and `.venv_lb` there.

For scripted installs, the installer also takes `--skills`, `--agent`, `--scope`, `--method` and `--yes`; see [Non-Interactive CLI Flags](USER_GUIDE.md#non-interactive-cli-flags).

## Copy or symlink

For active development, use 'symlink' so edits to skills in this repo are immediately available in your target project without reinstalling. A symlink install makes each skill folder a link to its folder in the LaunchBridge clone (a junction on Windows); an AI skill that an agent gets its own `SKILL.md` for is copied for that agent instead.

> **Note:** Codex skips a skill whose `SKILL.md` alone is a link but loads a linked skill folder ([openai/codex#15844](https://github.com/openai/codex/issues/15844)). Older Cline releases don't load skill folders that are links ([cline/cline#11113](https://github.com/cline/cline/pull/11113)): the installer warns when a symlink install is for Cline, and if the skills don't show up there, install again with 'copy' (`--method copy`). Older Kiro IDE releases had the same limit ([kirodotdev/Kiro#6401](https://github.com/kirodotdev/Kiro/issues/6401)); update Kiro or use copy if the skills don't show up.

## Global or local

|                                 | Global (default)                                                                                                                                                | Local                                                                                           |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Skills                          | Each agent's user-level folder: `~/.claude/skills`, `~/.kiro/skills`, `~/.cline/skills`, `~/.roo/skills`, and `~/.agents/skills` for Codex, Pi and other agents | The repository's agent folders: `.claude/skills`, `.kiro/skills`, … (`.codex/skills` for Codex) |
| `.lb_workspace/` and `.venv_lb` | Created by `lb-setup` in each repository, the first time it runs there, after checking the folder is safe to prepare                                            | `.lb_workspace/` created by the installer; `.venv_lb` by `lb-setup`                             |
| Record of the install           | `~/.config/launchbridge/global/`                                                                                                                                | `.lb_workspace/config/version_manifest.json` and `skill_digests.json`                           |
| Run `launchbridge` from         | Any folder                                                                                                                                                      | The repository                                                                                  |

A local install keeps a repository self-contained (for example a delivered codebase), and a global install serves every project. Keep one of them for each repository: where a repository has a local install and you also have a global one, Claude Code and Cline run the global skills and Kiro and Roo Code the local ones, and lb-setup from the global install refuses to prepare that repository. So a global install for Claude Code or Cline doesn't combine with a local install you use from those agents: remove one of the two ([how](USER_GUIDE.md#global-or-local-install)), or set the repository up from Kiro or Roo Code when its local install is for them. On Windows the global folders are under `%USERPROFILE%`. Older Cline and Kiro IDE releases don't load linked skill folders, so use copy for them if the skills don't show up (see [Copy or symlink](#copy-or-symlink)). The [User Guide](USER_GUIDE.md#global-or-local-install) has the details.

## Updating LaunchBridge

To pull the latest changes and sync them in one command (this updates `~/.launchbridge` if you installed with npm, or your own clone), run it from any folder for a global install, or from your target project for a local one:

```bash
launchbridge update
```

This fetches the current branch and shows what would change — incoming commits, changed `SKILL.md` instructions, installer files and submodule pointers — and applies it only after you confirm (default **no**; for scripted use, review the preview and run `launchbridge update --apply <commit>`). For a global install, it then copies changed skills again (a symlink install's links already show them), restores missing ones, regenerates the files lb-setup prepares repositories from, and updates the global record; each repository picks up the changes the next time lb-setup runs there. It leaves as it is an edited copy (whether or not the skill changed), a real folder where a link should be, and an agent's skills folder that is gone as a whole. It keeps a skill, or the generated files, at the recorded version while the clone has changes that are not committed to it or to the files they are built from, and takes nothing new from the clone when git can't tell. It says which, and how to fix each. It updates a global install only from the clone that install came from; after you move or re-clone LaunchBridge, run `launchbridge` from the new one and choose Global once to record it. For a local install in the current folder, it re-copies changed skills (for copy installs), resets their setup status, and regenerates dependencies if needed. It exits 1 when it could not bring every install up to date. Then open your agent and say "update launchbridge" to re-run lb-setup for the changed skills; for a local install, lb-setup holds back changed skills until you have reviewed them and refreshed the digest baseline.

**On a release tag.** `launchbridge update` follows the branch your clone is on. If you checked out a release tag, the clone has no branch to follow, so the command stops and shows these steps instead. To move to a newer release, verify and check out its tag, then run the installer again: in your target project with `--scope local` for a local install, as below, or from any folder with `--scope global` for a global one:

```bash
cd /path/to/launchbridge
git fetch --tags origin
git -c gpg.ssh.allowedSignersFile=~/.config/launchbridge/allowed_signers verify-tag <new-tag>
git checkout <new-tag>
git submodule update --init --recursive
cd /path/to/your-target-repo
launchbridge --scope local
```

If you need to change your skill selection or agents, `git pull` (or check out the new release tag) in the LaunchBridge clone, then run `launchbridge` again: in your target project, choosing **Local**, for a local install, or from any folder, choosing **Global**, for a global one. See [Changing Skills or Agents](USER_GUIDE.md#changing-skills-or-agents).

## Verifying a release

Release tags are signed with the LaunchBridge release SSH key:

- Public key: `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICDEh/WIQ2rf05S0AR+Kg18OC1P1G3N7pKOK22nmReP+`
- Fingerprint: `SHA256:0ChZsz0VJGeyUCI8MWNwGRCitwinXeVUlvB2SqQOKrA`

Check that the fingerprint matches the one shown on the GitHub release page, then verify the tag you check out:

```bash
mkdir -p ~/.config/launchbridge
echo 'launchbridge-release namespaces="git" ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICDEh/WIQ2rf05S0AR+Kg18OC1P1G3N7pKOK22nmReP+' > ~/.config/launchbridge/allowed_signers
git -c gpg.ssh.allowedSignersFile=~/.config/launchbridge/allowed_signers verify-tag v1.3.0
```

A good signature prints `Good "git" signature for launchbridge-release`. Do not use a tag that fails verification. `launchbridge update` shows the incoming commits for review but does not itself verify tag signatures, and `npm install -g github:…` performs no verification at all; clone and verify the tag when that matters to you.
