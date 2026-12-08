<!-- Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved. -->
<!-- SPDX-License-Identifier: MIT-0 -->

# LaunchBridge Architecture

How LaunchBridge's pieces fit together, where they run, and what they write. For installation, see [Installing LaunchBridge](INSTALLATION.md); for security and data handling, see [Security and Data Use](SECURITY.md).

## System Overview

Everything runs on the developer's workstation, under the developer's own AWS profile. There is no hosted LaunchBridge service. Dashed boxes are trust boundaries: content crossing one is treated as untrusted on the far side. The coding agent is outside LaunchBridge's control: it sends what it reads, including Q&A answers and repository files, to its own model provider, which for most agents is not AWS.

```mermaid
flowchart LR
    subgraph Publisher["LaunchBridge repository"]
        Remote["Public git repository<br/>(release tags, pinned dependencies,<br/>frozen constraints)"]
    end

    subgraph Upstream["Upstream sources"]
        PyPI["PyPI / npm"]
        GH["GitHub: IRIS<br/>(pinned commit)"]
        AISkills["ai-skills submodule<br/>(aws-samples/sample-ai-skills, pinned)"]
        MetricLib["metric-library submodule<br/>(aws-samples/sample-metric-library, pinned)"]
    end

    subgraph Workstation["Developer workstation"]
        Installer["Installer<br/>(launchbridge CLI)"]
        Agent["Coding agent<br/>(Claude Code, Kiro, Codex,<br/>Cline, Roo Code, Pi)"]
        UserCfg["User-level agent configs<br/>(Cline MCP settings,<br/>~/.codex/config.toml)"]
        GlobalSkills["User-level skills folders<br/>(global install: ~/.claude/skills,<br/>~/.agents/skills, …)"]
        Profile["AWS profile"]
        State["LaunchBridge state directory<br/>(~/.config/launchbridge/repos/key:<br/>venv seal, guard copy, venv ID,<br/>consent records, install source;<br/>global/: the global install record<br/>and lb-setup's generated files)"]
        Guard["Guard (lb_guard.py, sealed copy)<br/>checks .venv_lb, launcher, links,<br/>tracked files; then starts Python"]
        subgraph Target["Target repository (untrusted content)"]
            Code["Source and .project_artifacts/"]
            Skills["Installed skills (local install)<br/>SKILL.md, AGENTS.md, CLAUDE.md"]
            ProjCfg["Project agent MCP configs<br/>(.mcp.json, .kiro, .roo, .codex)"]
            Venv[".venv_lb and staged launcher<br/>(mcp_v1_compat.py)"]
            Scripts["Skill scripts<br/>(indexing, setup, tests)"]
            Workspace[".lb_workspace/"]
        end
        subgraph MCP["Local MCP servers (stdio)"]
            QA["launchbridge-qa-server<br/>(IRIS Q&A, via launcher)"]
            Docs["aws-documentation-mcp-server"]
        end
    end

    subgraph Provider["Agent's model provider (non-AWS for most agents)"]
        LLM["Agent model API"]
    end

    subgraph Internet["Public internet"]
        DocsSite["AWS documentation<br/>endpoints"]
    end

    subgraph AWS["Customer AWS account"]
        Bedrock["Amazon Bedrock<br/>(models, optional Guardrail)"]
        AISvc["Textract, Transcribe,<br/>Polly (optional)"]
        S3["S3 transcription bucket<br/>(optional)"]
        IAM["IAM / STS<br/>(read-only scope check)"]
    end

    Remote -->|"git clone; update: preview,<br/>then fast-forward to the shown commit"| Installer
    AISkills -->|AI skill bundles| Installer
    MetricLib -->|evaluation metrics| Installer
    Installer -->|"local install: writes skills,<br/>AGENTS.md, CLAUDE.md;<br/>refuses symlinked targets"| Skills
    Installer -->|"global install: writes skills;<br/>no repository changed"| GlobalSkills
    Installer -->|"global install record and<br/>lb-setup's generated files"| State
    GlobalSkills -->|instructions| Agent
    Agent -->|"lb-setup prepares the repository<br/>(bootstrap_workspace.py: checks,<br/>then .lb_workspace/, AGENTS.md)"| Workspace
    PyPI -->|frozen constraints| Venv
    GH -->|pinned commit| Venv
    Skills -->|instructions| Agent
    Agent <-->|"prompts: files it reads,<br/>Q&A answers"| LLM
    Agent -->|"lb-setup writes MCP entries<br/>(paths checked first)"| ProjCfg
    Agent -->|"lb-setup writes MCP entries<br/>(paths checked first)"| UserCfg
    Agent -->|"runs"| Scripts
    Agent -->|"edits source (operational-metrics,<br/>config registry, guardrails, tests, prompts)"| Code
    Agent <-->|tool calls| MCP
    Installer -->|"dependency file hashes,<br/>install source"| State
    Scripts -->|"lb-setup seals .venv_lb<br/>and the launcher"| State
    State -->|"seal and guard copy"| Guard
    Venv -->|"checked against the seal"| Guard
    Guard -->|"starts every MCP server"| MCP
    Guard -->|"starts skill Python and uv"| Scripts
    QA -.->|"rechecks before a question<br/>after git changes the repository"| Guard
    Code -->|"confirmed destinations, ceiling,<br/>classification, credential scan"| Scripts
    Profile --> Scripts
    Profile --> MCP
    Scripts -->|summaries| Bedrock
    Scripts -->|artifact text, transcription| AISvc
    Scripts -->|"upload, then delete video"| S3
    Scripts -->|read-only checks| IAM
    Scripts --> Workspace
    QA -->|"questions (Guardrail on<br/>the orchestrator)"| Bedrock
    QA -->|"answers labelled<br/>repository-derived"| Agent
    Docs -->|search and fetch| DocsSite

    classDef boundary stroke-dasharray: 5 5
    class Publisher,Upstream,Target,AWS,Provider,Internet boundary
```

## Repository Layout

```
launchbridge/
├── README.md
├── QUICKSTART_INSTALL.md           # Short install guide
├── RELEASING.md                    # Maintainer release steps
├── LICENSE                         # MIT-0
├── version.txt                     # Release version and release notes
├── run_lint.sh                     # Lint and format checks
├── package.json                    # CLI entry point, dependencies and npm scripts
├── project_dependencies/           # Git submodules (metric-library = public sample-metric-library, ai-skills = public sample-ai-skills) + pyproject.toml
│
├── docs/                           # User-facing docs (not shipped to agents)
│   ├── INSTALLATION.md             # Full install, update and release-verification reference
│   ├── ARCHITECTURE.md             # This file
│   ├── SECURITY.md                 # Security, data use and responsibilities
│   ├── USER_GUIDE.md               # Skills reference, workflows and use cases
│   └── images/                     # Screenshots used by the README
│
├── agent_steering/                 # Agent-level steering doc
│   └── AGENTS.md
│
├── install_script/                 # CLI installer source code
│   ├── index.js
│   └── lib/
│
├── skills/                         # All skill definitions
│
└── tests/                          # All test infrastructure (not shipped)
    └── unit/                       # Script-level tests
```

## `.lb_workspace` Folder Structure

The files and artifacts generated by the LaunchBridge skills and tools should go into `.lb_workspace` folders. Project artifacts (engagement documents) go into `.project_artifacts/`. A local install creates both when it installs; for a global install, lb-setup creates them the first time it runs in the repository:

```
.lb_workspace/                  # Local workspace for LaunchBridge artifacts
├── indexing_and_qa/            # Indexing and Q&A configs and codebase & artifacts indexes
├── config/                     # Configuration inventory
├── data/                       # Data preparation artifacts (data-wrangler)
├── evaluations/                # Evaluation runs and results
├── feature_recommendations/    # Feature recommendation outputs
├── guardrails/                 # Governance files (code-guardrails)
├── operational_metrics/        # Cost and latency analysis
├── metric_analysis/            # Cross-run comparison reports (comparative-metric-analysis)
├── predictions/                # Prediction runs from generate-predictions skill
├── ai_workflow/                # ai-workflow state: readout, references/, workflow_state.md
└── tests/                      # Functional tests generated by the test skill
.project_artifacts/             # Engagement/project artifacts (PPTX, DOCX, PDF, MD, etc.)
    ├── pre-project/                # Kickoff readouts, design docs, scope/requirements
    ├── during-project/             # Presentations, meeting notes, reports, technical docs
    └── post-project/               # Final readouts, roadmaps, production readiness docs
```
