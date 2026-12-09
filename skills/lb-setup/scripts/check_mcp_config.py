# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Check that lb-setup registered LaunchBridge's MCP servers for the agent.

lb-setup writes the agent's MCP config with the agent's own file tools, and some
agents deny those tools their settings folder (Kiro's `.kiro/settings/`), or
report a write that never happened. This reads every config file lb-setup writes
for the agent, from outside the agent's tools, and checks that each server the
MCP template defines for the installed skills is registered in the appropriate
file with the command and arguments lb-setup builds from the template. In
Codex, Q&A must be absent from the global config.

Usage:
    python3 check_mcp_config.py <codebase_abs_path> --agent AGENT

AGENT is one of kiro, claude (Claude Code), roo (Roo Code), codex or cline.

Exit codes: 0 every server is registered; 1 a server is missing or differs, or a
config file can't be read (each reason is printed); 2 bad arguments.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import types
from pathlib import Path


def _load_sibling(name: str) -> types.ModuleType:
    """The module `name`.py beside this script, compiled from its source. Putting
    this folder on sys.path would let any file in it stand in for a standard
    library module these modules import, and the normal loader would run a
    `__pycache__/*.pyc` there without comparing it to the source."""
    path = Path(__file__).resolve().parent / f"{name}.py"
    module = types.ModuleType(name)
    module.__file__ = str(path)
    exec(compile(path.read_bytes(), str(path), "exec"), module.__dict__)  # nosec B102 - LaunchBridge's own module, from source
    return module


lb_guard = _load_sibling("lb_guard")
bootstrap_workspace = _load_sibling("bootstrap_workspace")

try:
    import tomllib
except ImportError:  # Python 3.10 and earlier
    tomllib = None

TEMPLATES = Path(__file__).resolve().parent.parent / "templates"
STATUS_FILE = Path(".lb_workspace") / "setup_status.md"
CODEBASE_PLACEHOLDER = "/path/to/your/codebase"
BASE_PYTHON_PLACEHOLDER = "/path/to/launchbridge/base-python"
GUARD_PLACEHOLDER = "/path/to/launchbridge/lb_guard.py"
QA_SERVER = "launchbridge-qa-server"
AGENTS = ("kiro", "claude", "roo", "codex", "cline")
CLINE_SETTINGS = Path(
    "Code",
    "User",
    "globalStorage",
    "saoudrizwan.claude-dev",
    "settings",
    "cline_mcp_settings.json",
)


def _cline_extension_settings(home: Path) -> Path:
    """The Cline VS Code extension's MCP settings file on this platform."""
    if sys.platform == "darwin":
        return home / "Library" / "Application Support" / CLINE_SETTINGS
    if os.name == "nt":
        appdata = os.environ.get("APPDATA")
        base = Path(appdata) if appdata else home / "AppData" / "Roaming"
        return base / CLINE_SETTINGS
    return home / ".config" / CLINE_SETTINGS


def config_files(agent: str, root: Path) -> list[Path]:
    """The config files lb-setup's Step 2 writes the MCP servers to for `agent`."""
    home = Path.home()
    if agent == "kiro":
        return [root / ".kiro" / "settings" / "mcp.json"]
    if agent == "claude":
        return [root / ".mcp.json"]
    if agent == "roo":
        return [root / ".roo" / "mcp.json"]
    if agent == "codex":
        return [root / ".codex" / "config.toml", home / ".codex" / "config.toml"]
    if agent == "cline":
        return [
            _cline_extension_settings(home),
            home / ".cline" / "data" / "settings" / "cline_mcp_settings.json",
        ]
    raise ValueError(f"unknown agent {agent}")


def _servers(text: str, toml: bool) -> dict:
    """The MCP server table of a config file's text; ValueError if it doesn't parse."""
    data = tomllib.loads(text) if toml else json.loads(text)
    servers = (
        data.get("mcp_servers" if toml else "mcpServers")
        if isinstance(data, dict)
        else None
    )
    return servers if isinstance(servers, dict) else {}


def expected_servers(template: dict, rows: dict[str, str]) -> dict[str, dict]:
    """The template's servers for the installed skills: a server gated by a skill
    is expected only when setup_status.md has that skill's row, not `not installed`."""
    expected = {}
    for name, entry in template.items():
        gate = entry.get("gatedBySkill") if isinstance(entry, dict) else None
        if gate and rows.get(gate, "not installed") == "not installed":
            continue
        expected[name] = entry
    return expected


def _same(value: object) -> object:
    """A path string as compared: Windows paths ignore case and slash direction."""
    if isinstance(value, str) and os.name == "nt":
        return value.replace("\\", "/").casefold()
    return value


def _built(template_entry: dict, base_python: str, guard: str, codebase: str) -> tuple:
    """The command and args lb-setup builds from a template entry."""

    def fill(value: object) -> object:
        if not isinstance(value, str):
            return value
        value = value.replace(BASE_PYTHON_PLACEHOLDER, base_python)
        value = value.replace(GUARD_PLACEHOLDER, guard)
        return value.replace(CODEBASE_PLACEHOLDER, codebase)

    args = template_entry.get("args") or []
    return _same(fill(template_entry.get("command"))), [_same(fill(a)) for a in args]


def check_file(
    path: Path,
    expected: dict[str, dict],
    base_python: str,
    guard: str,
    codebases: list[str],
    *,
    codex_global: bool = False,
) -> list[str]:
    """Report entries that differ from the registrations required for `path`."""
    toml = path.suffix == ".toml"
    if not path.is_file():
        return [f"{path} does not exist"]
    if toml and tomllib is None:
        version = ".".join(str(n) for n in sys.version_info[:2])
        return [
            f"{path} was not checked: Python {version} can't read TOML (3.11 or later can)"
        ]
    try:
        servers = _servers(path.read_text(encoding="utf-8"), toml)
    except OSError as exc:
        return [f"{path} could not be read: {exc.strerror or exc}"]
    except UnicodeDecodeError as exc:
        return [f"{path} could not be read: {exc}"]
    except ValueError as exc:
        return [f"{path} is not valid {'TOML' if toml else 'JSON'}: {exc}"]

    problems = []
    if codex_global and QA_SERVER in servers:
        problems.append(
            f"{path} registers {QA_SERVER}. Remove its global entry so Codex "
            "loads Q&A only from the project config."
        )
    for name, template_entry in expected.items():
        if codex_global and name == QA_SERVER:
            continue
        entry = servers.get(name)
        if not isinstance(entry, dict):
            problems.append(f"{path} does not register {name}")
            continue
        if not base_python:
            continue  # reported once, by check()
        actual = (
            _same(entry.get("command")),
            [_same(a) for a in entry.get("args") or []],
        )
        if not any(
            actual == _built(template_entry, base_python, guard, codebase)
            for codebase in codebases
        ):
            problems.append(
                f"{path} registers {name}, but not with the command and args lb-setup "
                "builds from its template for this repository"
            )
    return problems


def check(root: Path, agent: str) -> tuple[list[str], list[str]]:
    """(problems, the servers expected) for `agent` in the repository `root`."""
    files = config_files(agent, root)
    template_name = "lb_mcp.toml" if agent == "codex" else "lb_mcp.json"
    if agent == "codex" and tomllib is None:
        template_name = "lb_mcp.json"  # the same servers; each file is reported unread
    try:
        template_text = (TEMPLATES / template_name).read_text(encoding="utf-8")
        template = _servers(template_text, template_name.endswith(".toml"))
    except (OSError, ValueError) as exc:
        return [
            f"the MCP template {TEMPLATES / template_name} could not be read: {exc}"
        ], []
    try:
        rows = bootstrap_workspace.parse_status(
            (root / STATUS_FILE).read_text(encoding="utf-8")
        )
    except OSError as exc:
        return [f"{root / STATUS_FILE} could not be read: {exc.strerror or exc}"], []
    except UnicodeDecodeError as exc:
        return [f"{root / STATUS_FILE} could not be read: {exc}"], []
    expected = expected_servers(template, rows)

    problems = []
    seal = lb_guard._load_seal(root.resolve())
    base_python = seal.get("base_python", "")
    if not base_python:
        problems.append(
            f"{root / lb_guard.VENV} has no sealed base interpreter, so no server's "
            "command can be checked: lb-setup's venv step (Step 0b) has not finished"
        )
    guard = str(lb_guard.repo_state(root.resolve()) / lb_guard.GUARD_COPY)
    codebases = list(dict.fromkeys([str(root), str(root.resolve())]))
    for path in files:
        problems += check_file(
            path,
            expected,
            base_python,
            guard,
            codebases,
            codex_global=agent == "codex" and path == files[1],
        )
    return problems, list(expected)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(
        prog="check_mcp_config.py",
        description="Check that lb-setup registered LaunchBridge's MCP servers for the agent.",
    )
    parser.add_argument("codebase_abs_path")
    parser.add_argument("--agent", required=True, choices=AGENTS)
    args = parser.parse_args(argv[1:])
    root = Path(args.codebase_abs_path)
    if not root.is_dir():
        print(f"{root} is not a directory", file=sys.stderr)
        return 2
    problems, servers = check(root, args.agent)
    if problems:
        print("LaunchBridge's MCP servers are not registered as lb-setup builds them:")
        for problem in problems:
            print(f"  - {problem}")
        return 1
    files = ", ".join(str(p) for p in config_files(args.agent, root))
    print(f"MCP server registrations verified ({', '.join(servers)}). Checked {files}.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
