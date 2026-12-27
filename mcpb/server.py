"""The start of the bundle: the command `itwalks mcp`, with the folder that the person chose."""
import runpy
import sys
from pathlib import Path

script = Path(__file__).resolve().parent / "itwalks" / "scripts" / "itwalks.py"
sys.argv = [str(script), "mcp", *sys.argv[1:]]
sys.path.insert(0, str(script.parent))
runpy.run_path(str(script), run_name="__main__")
