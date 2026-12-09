# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""lb-setup's closing check that the agent's MCP config registers LaunchBridge's servers.

`skills/lb-setup/scripts/check_mcp_config.py` reads every config file lb-setup
writes for an agent and reports a file that is missing or doesn't parse, and a
server the MCP template defines for the installed skills that is absent or not
built from the template with this repository's paths. An agent whose file tools
silently drop a write to its settings folder (Kiro's `.kiro/settings/`) leaves no
config, and lb-setup warns from this check.
"""

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parents[2] / "skills" / "lb-setup" / "scripts"
SCRIPT = SCRIPTS / "check_mcp_config.py"
TEMPLATES = SCRIPTS.parent / "templates"

spec = importlib.util.spec_from_file_location("check_mcp_config", SCRIPT)
cmc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cmc)

needs_tomllib = pytest.mark.skipif(cmc.tomllib is None, reason="needs Python 3.11+")

STATUS = """# LaunchBridge Setup Status

| Skill / Task    | Status        |
| --------------- | ------------- |
| venv-setup      | complete      |
| mcp-setup       | complete      |
| indexing-and-qa | {indexing}    |
"""


def write_status(root: Path, indexing: str = "complete") -> None:
    (root / cmc.STATUS_FILE).write_text(STATUS.format(indexing=indexing))


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    """A repository whose .venv_lb lb-setup sealed, with indexing-and-qa installed."""
    root = tmp_path / "repo"
    (root / ".venv_lb").mkdir(parents=True)
    home = Path(sys.executable).resolve().parent
    (root / ".venv_lb" / "pyvenv.cfg").write_text(f"home = {home}\n")
    (root / ".lb_workspace" / "config").mkdir(parents=True)
    write_status(root)
    cmc.lb_guard.seal_venv(root)
    return root


def built_servers(root: Path, template: str = "lb_mcp.json") -> dict:
    """The servers lb-setup's Step 2 builds from the template for `root`."""
    text = (TEMPLATES / template).read_text()
    for placeholder, real in (
        (cmc.BASE_PYTHON_PLACEHOLDER, cmc.lb_guard._load_seal(root)["base_python"]),
        (cmc.GUARD_PLACEHOLDER, str(cmc.lb_guard.repo_state(root) / "lb_guard.py")),
        (cmc.CODEBASE_PLACEHOLDER, str(root)),
    ):
        text = text.replace(placeholder, real)
    if template.endswith(".toml"):
        return text
    return json.loads(text)["mcpServers"]


def write_json(path: Path, servers: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"mcpServers": servers}, indent=2))


def kiro_config(root: Path) -> Path:
    return root / ".kiro" / "settings" / "mcp.json"


def test_a_config_built_from_the_template_passes(repo):
    write_json(kiro_config(repo), built_servers(repo))
    problems, servers = cmc.check(repo, "kiro")
    assert problems == []
    assert servers == ["launchbridge-qa-server", "aws-documentation-mcp-server"]
    assert cmc.main(["x", str(repo), "--agent", "kiro"]) == 0


def test_servers_the_user_added_and_kept_fields_are_left_alone(repo):
    servers = built_servers(repo)
    servers["aws-documentation-mcp-server"]["autoApprove"] = ["search_documentation"]
    servers["aws-documentation-mcp-server"]["disabled"] = True
    servers["my-own-server"] = {"command": "node", "args": ["server.js"]}
    write_json(kiro_config(repo), servers)
    assert cmc.check(repo, "kiro")[0] == []


def test_a_config_the_agent_never_wrote_is_reported(repo):
    """Kiro's file tools can report a write to .kiro/settings/ that never happened."""
    problems, _ = cmc.check(repo, "kiro")
    assert problems == [f"{kiro_config(repo)} does not exist"]
    assert cmc.main(["x", str(repo), "--agent", "kiro"]) == 1


def test_a_missing_server_is_reported(repo):
    servers = built_servers(repo)
    del servers["aws-documentation-mcp-server"]
    write_json(kiro_config(repo), servers)
    assert cmc.check(repo, "kiro")[0] == [
        f"{kiro_config(repo)} does not register aws-documentation-mcp-server"
    ]


def test_the_qa_server_is_expected_only_with_indexing_and_qa(repo):
    servers = built_servers(repo)
    del servers["launchbridge-qa-server"]
    write_json(kiro_config(repo), servers)
    assert any("launchbridge-qa-server" in p for p in cmc.check(repo, "kiro")[0])

    write_status(repo, indexing="not installed")
    problems, expected = cmc.check(repo, "kiro")
    assert problems == []
    assert expected == ["aws-documentation-mcp-server"]


def test_an_entry_with_the_template_placeholders_left_in_is_reported(repo):
    template = json.loads((TEMPLATES / "lb_mcp.json").read_text())["mcpServers"]
    write_json(kiro_config(repo), template)
    problems = cmc.check(repo, "kiro")[0]
    assert len(problems) == 2
    assert all("not with the command and args" in p for p in problems)


def test_an_entry_for_another_repository_is_reported(repo, tmp_path):
    servers = built_servers(repo)
    other = str(tmp_path / "other")
    args = servers["launchbridge-qa-server"]["args"]
    servers["launchbridge-qa-server"]["args"] = [
        a.replace(str(repo), other) for a in args
    ]
    write_json(kiro_config(repo), servers)
    problems = cmc.check(repo, "kiro")[0]
    assert len(problems) == 1
    assert "launchbridge-qa-server" in problems[0]


def test_a_config_that_does_not_parse_is_reported(repo):
    kiro_config(repo).parent.mkdir(parents=True)
    kiro_config(repo).write_text('{"mcpServers": {')
    problems = cmc.check(repo, "kiro")[0]
    assert len(problems) == 1
    assert "is not valid JSON" in problems[0]


def test_an_unsealed_venv_is_reported(repo):
    write_json(kiro_config(repo), built_servers(repo))
    (cmc.lb_guard.repo_state(repo) / cmc.lb_guard.SEAL_FILE).unlink()
    problems = cmc.check(repo, "kiro")[0]
    assert len(problems) == 1
    assert "no sealed base interpreter" in problems[0]


@pytest.mark.parametrize(
    ("agent", "rel"),
    [("claude", ".mcp.json"), ("roo", ".roo/mcp.json")],
)
def test_each_json_agent_reads_its_project_config(repo, agent, rel):
    assert cmc.check(repo, agent)[0] == [f"{repo / rel} does not exist"]
    write_json(repo / rel, built_servers(repo))
    assert cmc.check(repo, agent)[0] == []


def test_cline_needs_both_the_extension_and_the_cli_config(repo):
    extension, cli = cmc.config_files("cline", repo)
    assert (
        cli == Path.home() / ".cline" / "data" / "settings" / "cline_mcp_settings.json"
    )
    assert extension.name == "cline_mcp_settings.json"
    write_json(cli, built_servers(repo))
    assert cmc.check(repo, "cline")[0] == [f"{extension} does not exist"]
    write_json(extension, built_servers(repo))
    assert cmc.check(repo, "cline")[0] == []


@needs_tomllib
def test_codex_requires_qa_only_in_the_project_config(repo):
    project, user = cmc.config_files("codex", repo)
    both_servers = built_servers(repo, "lb_mcp.toml")
    docs_header = "[mcp_servers.aws-documentation-mcp-server]"
    docs_only = both_servers[both_servers.index(docs_header) :]
    project.parent.mkdir()
    project.write_text(both_servers)
    assert cmc.check(repo, "codex")[0] == [f"{user} does not exist"]
    user.parent.mkdir(parents=True)
    user.write_text('model = "x"\n\n' + docs_only)
    assert cmc.check(repo, "codex")[0] == []

    project.write_text(docs_only)
    assert cmc.check(repo, "codex")[0] == [
        f"{project} does not register launchbridge-qa-server"
    ]


@needs_tomllib
@pytest.mark.parametrize("indexing", ["complete", "not installed"])
def test_codex_reports_legacy_global_qa(repo, indexing):
    write_status(repo, indexing)
    project, user = cmc.config_files("codex", repo)
    both_servers = built_servers(repo, "lb_mcp.toml")
    project.parent.mkdir()
    project.write_text(both_servers)
    user.parent.mkdir()
    user.write_text(both_servers.replace("iris_mcp", "code_intel_mcp"))

    problems, _ = cmc.check(repo, "codex")
    assert len(problems) == 1
    assert f"{user} registers launchbridge-qa-server" in problems[0]


@needs_tomllib
def test_the_json_and_toml_templates_build_the_same_servers():
    json_servers = json.loads((TEMPLATES / "lb_mcp.json").read_text())["mcpServers"]
    toml_servers = cmc.tomllib.loads((TEMPLATES / "lb_mcp.toml").read_text())[
        "mcp_servers"
    ]
    assert json_servers.keys() == toml_servers.keys()
    for name, entry in json_servers.items():
        assert entry["command"] == toml_servers[name]["command"]
        assert entry["args"] == toml_servers[name]["args"]
        assert entry.get("gatedBySkill") == toml_servers[name].get("gatedBySkill")


def run(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(  # nosec B603 - fixed argv, shell=False
        [sys.executable, "-I", str(SCRIPT), *args],
        capture_output=True,
        text=True,
    )


def test_the_command_line_exit_codes(repo, tmp_path):
    missing = run(str(repo), "--agent", "kiro")
    assert missing.returncode == 1
    assert "does not exist" in missing.stdout

    write_json(kiro_config(repo), built_servers(repo))
    ok = run(str(repo), "--agent", "kiro")
    assert ok.returncode == 0, ok.stdout + ok.stderr
    assert "aws-documentation-mcp-server" in ok.stdout

    assert run(str(repo), "--agent", "pi").returncode == 2
    assert run(str(repo)).returncode == 2
    assert run(str(tmp_path / "nowhere"), "--agent", "kiro").returncode == 2
