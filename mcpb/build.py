#!/usr/bin/env python3
"""Packs itwalks as one file that Claude Desktop installs with a double click, and writes its address and hash into server.json for the MCP registry.

    python3 mcpb/build.py            # Python 3.11 or newer, nothing else -> itwalks-0.4.0.mcpb

Upload the file of the same run to the release: another zlib packs other bytes, and the hash no longer fits. Version and packages come from pyproject.toml."""
import hashlib
import json
import re
import sys
import tomllib
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HERE, SKILL = ROOT / "mcpb", ROOT / "skills" / "itwalks"
LEFT_OUT = {"evals", "examples", "__pycache__", ".DS_Store", "SKILL.md"}

project = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"]
version = project["version"]

manifest = json.loads((HERE / "manifest.json").read_text(encoding="utf-8"))
tools = re.findall(r'^    tool\("(\w+)"', (SKILL / "scripts/itwalks_core/cmd_mcp.py").read_text(encoding="utf-8"), re.M)
if [t["name"] for t in manifest["tools"]] != tools:
    sys.exit(f"mcpb/manifest.json names other tools than cmd_mcp.py, which has: {', '.join(tools)}")
manifest["version"] = version

needs = [*project["dependencies"], "manifold3d"]                       # manifold3d draws the dog
inside = {
    "manifest.json": json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
    "pyproject.toml": f'[project]\nname = "itwalks-bundle"\nversion = "{version}"\nrequires-python = "{project["requires-python"]}"\ndependencies = {json.dumps(needs)}\n\n[tool.uv]\npackage = false\n',
}
inside = {name: text.encode() for name, text in inside.items()}
inside["server.py"] = (HERE / "server.py").read_bytes()
inside["icon.png"] = (ROOT / ".claude-plugin/icon.png").read_bytes()
for f in SKILL.rglob("*"):
    where = f.relative_to(SKILL)
    if f.is_file() and not LEFT_OUT & set(where.parts):
        inside[f"itwalks/{where.as_posix()}"] = f.read_bytes()

out = Path.cwd() / f"itwalks-{version}.mcpb"
with zipfile.ZipFile(out, "w") as z:
    for name in sorted(inside):
        entry = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        entry.compress_type, entry.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
        z.writestr(entry, inside[name], compresslevel=9)
sha = hashlib.sha256(out.read_bytes()).hexdigest()

server = json.loads((ROOT / "server.json").read_text(encoding="utf-8"))
server["version"] = version
server["packages"][0].update(identifier=f"https://github.com/abdumutalipabay0/itwalks/releases/download/v{version}/{out.name}", version=version, fileSha256=sha)
(ROOT / "server.json").write_text(json.dumps(server, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"{out}\n{len(inside)} files, {out.stat().st_size / 1000:.0f} kB\nsha256 {sha}, written into server.json")
