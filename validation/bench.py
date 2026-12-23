"""How reliable is it? Every robot learns from scratch several times; nothing is picked by hand.

    python validation/bench.py results.json --seeds 0 1 2 --robots dog crab ...   (or paths to .xml / .urdf)
"""
import argparse
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "skills/itwalks/scripts"))
import itwalks as w  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("out")
p.add_argument("--seeds", type=int, nargs="+", default=[0, 1, 2])
p.add_argument("--robots", nargs="+", default=sorted(q.stem for q in (ROOT / "skills/itwalks/robots").glob("*.json")))
p.add_argument("--walks", type=int)
p.add_argument("--threads", type=int)
a = p.parse_args()
rows = []
for name in a.robots:
    for seed in a.seeds:
        r = w.load_robot(name)
        t0 = time.time()
        g, e, _ = w.practise(r, a.walks, len(r.feet) < 4, seed, a.threads, log=lambda s: None)
        took = time.time() - t0
        rows.append(dict(robot=r.name, seed=seed, verdict=e["verdict"], speed=round(e["speed"], 3), worlds=e["disturbed"]["walked"],
                         hottest=max(e["load"].values()), fine_speed=round(e["fine_physics"]["distance"] / 10, 3), shove=e["shove"], play=e["play"],
                         evals=g["evals"], seconds=round(took), problems=e["problems"]))
        print(f"{r.name:<11} seed {seed}  {e['speed']:.2f} m/s  {e['disturbed']['walked']:>3}/100  hottest {max(e['load'].values()):.0%}  "
              f"loose gears {' / '.join(f'{v:.2f}' for v in e['play'].values())}  shove {e['shove']}  {took:.0f} s  {e['verdict']}", flush=True)
        Path(a.out).write_text(json.dumps(rows, indent=1))
