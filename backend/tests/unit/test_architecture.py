"""Keep the framework-independent engine and ports independent of adapters."""

import ast
import sys
from pathlib import Path

import pytest


@pytest.mark.parametrize("layer", ["domain", "application"])
def test_dependency_boundaries(layer: str) -> None:
    root = Path(__file__).resolve().parents[2] / "app" / layer
    allowed = ("app.domain", "app.application") if layer == "application" else ("app.domain",)
    for path in root.rglob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            modules = (
                [alias.name for alias in node.names]
                if isinstance(node, ast.Import)
                else [node.module or ""]
                if isinstance(node, ast.ImportFrom)
                else []
            )
            for module in modules:
                assert (
                    module.startswith(allowed) or module.split(".")[0] in sys.stdlib_module_names
                ), f"{path.relative_to(root)} imports forbidden dependency {module}"
