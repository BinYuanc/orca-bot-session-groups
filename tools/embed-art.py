"""Rebuild the Orca panel from its domain sources and original WebP assets."""
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
subprocess.run(["node", str(root / "tools" / "build-panel.cjs")], cwd=root, check=True)
