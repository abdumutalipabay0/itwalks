"""Which leg layout can turn? Every robot learns to walk and then to steer, with each seed once; nothing is picked by hand.

    python validation/turning.py turning.json --seeds 0 1 --robots same/legs-down same/legs-out dog8 gallery/cat ...

A robot is a built-in one, `gallery/...` with the servo and the battery of its about.json, a file as `robot.xml:MG90S`, or `same/...`. These are drawings of one body: equal trunk, links, places of hips and feet, servos and weight. Only the axes of the joints differ
(and with 12 servos there are four more of them).
--gaits FOLDER keeps the walks, and a second run finds them there: so two versions of the steering can be compared on the same walks.
--floors also turns each robot on three floors.
"""
import argparse
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "skills/itwalks/scripts"))
import itwalks as w  # noqa: E402

SAME = {"legs-down": ["pitch", "pitch"],                    # dog8, the cat: hip and knee swing forward and back
        "legs-out": ["yaw", "roll"],                        # spider8, the turtle: the hip swings, the knee lifts
        "lift-hip": ["roll", "pitch"],                      # the hip lifts sideways, the knee swings
        "dog-12": ["roll", "pitch", "pitch"],               # dog
        "spider-12": ["yaw", "roll", "roll"]}               # hexapod, spider12


def same(name):
    """One body, 8 or 12 MG90S. The leg goes down and out, with the knee bent backwards, so that every kind of joint can move the foot."""
    layout, *more = name.split("+")
    out = .015 if "narrow" in more else .06                 # `+narrow`: the feet nearly under the hips, as dogs and cats are mostly drawn
    hip = next((int(k) / 100 for k in more if k.isdigit()), .06)        # `+9`: a longer trunk, the hips 9 cm from the middle instead of 6
    axes = SAME[layout]
    links = [{"axis": a, "range": [-40, 40]} for a in axes]
    links[-2].update(to=[-.025, out / 2, -.03], radius=.006)
    links[-1].update(to=[.025, out / 2, -.055], radius=.005, foot={"shape": "sphere", "radius": .008})
    legs = [{"name": n, "mirror": True, "at": [x, .04, 0], "links": links} for n, x in (("fore", hip), ("hind", -hip))]
    return {"name": name.replace("+", "-"), "servo": "MG90S", "body": [{"shape": "box", "size": [2 * hip + .04, .07, .035], "mass": .15}], "limbs": legs}


def robot(name):
    where, _, what = name.partition("/")
    if where == "same":
        return w.Robot(same(what))
    if where != "gallery":
        file, _, servo = name.partition(":")
        return w.load_robot(file, "flat", servo or None)
    at = ROOT / "gallery" / what
    a = json.loads((at / "about.json").read_text(encoding="utf-8"))
    r = w.load_robot(at / ("robot.xml" if (at / "robot.xml").exists() else "robot.json"), "flat", a["servo"])
    r.supply = a["power"]                                   # as cmd_walk does it
    guess = 0.0 if r.amps is None else float((r.amps * (r.idle + (1 - r.idle) * sum(w.QUICK["walk"]) / 2)).sum())
    r.fed = w.np.maximum(w.feeding(r, a["power"], guess)[1], w.OFF)
    return r


def floors(r, g, threads):
    """Turning on the spot, deg/s, the slower side: on the exam's hard floor with loose gears, slippery and grippy, and in the world of the 3D page: soft floor, tight gears.
    A foot that slips in a turn slips less on rubber, so for such legs the floor decides."""
    out, steps = {}, 350                                    # it walks for 1.5 s, and from 2 s on its turn is measured
    stick = w.np.tile([[0.0, 0, 1, 1], [0, 0, -1, 1]], (steps, 1, 1))
    stick[:75] = 1, 0, 0, 1
    for what, body, grip in (("slippery", w.with_play(r, r.play, fine=False), .5), ("grippy", w.with_play(r, r.play, fine=False), 1.2), ("page", r, None)):
        m, sim = body.model.__copy__(), w.Sim(body, threads)
        if grip:
            m.geom_friction[:, 0] = grip
            w.hard_floor(m)
        M = sim.run(w.as_batch(dict(g, D=g["drive"]["waves"]), 2), steps * w.CTRL_DT, [m, m], drive=w.commands(stick, steps), since=w.np.full(2, 100))
        sim.close()
        out[what] = round(float((w.np.degrees(M["yaw"]) * [1, -1]).min() / ((steps - 100) * w.CTRL_DT)), 1)
    return out


def one(name, seed, threads, gaits, ground=False):
    r, kept = robot(name), Path(gaits or ".") / f"{re.sub('[/:]', '-', name).strip('-')}-{seed}.json"
    if gaits and kept.exists():
        g, e = json.loads(kept.read_text())
    else:
        g, e, _ = w.practise(r, None, len(r.feet) < 4, seed, threads, log=lambda s: None)
        e = dict(verdict=e["verdict"], speed=round(e["speed"], 3), worlds=e["disturbed"]["walked"], hottest=round(max(e["load"].values()), 3))
        if gaits:
            kept.write_text(json.dumps([g, e]))
    P = w.np.array([p for _, p, _ in r.feet]) - r.com0
    out = dict(robot=name, seed=seed, servos=r.nu, kg=round(r.mass, 3), feet_long=round(float(w.np.ptp(P[:, 0])), 3), feet_wide=round(float(w.np.ptp(P[:, 1])), 3), **e)
    if e["verdict"] != "DOES NOT WALK":
        t0 = time.time()
        d = w.learn_steering(r, g, threads, log=lambda s: None)
        loose = w.Sim(w.with_play(r, r.play, fine=False), threads)
        d, stop = w.ride_it(r, g, d, dict(upright=None, worlds=None), e["speed"], loose, threads)       # the rides, and stop, go and turn, as `finish` asks for them
        loose.close()
        if ground and d["turn"]:
            out["floors"] = floors(r, g, threads)
        out.update({k: round(d[k], 3) for k in ("back_speed", "side_speed", "turn_rate", "curve_rate", "back", "side", "turn")}, stayed_up=d["upright"], rides=d["rides"], stop_go_turn=[stop["upright"], stop["worlds"]], seconds=round(time.time() - t0))
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("out")
    p.add_argument("--seeds", type=int, nargs="+", default=[0, 1])
    p.add_argument("--robots", nargs="+", required=True)
    p.add_argument("--threads", type=int)
    p.add_argument("--gaits")
    p.add_argument("--floors", action="store_true")
    a = p.parse_args()
    rows = []
    for name in a.robots:
        for seed in a.seeds:
            t0 = time.time()
            rows.append(one(name, seed, a.threads, a.gaits, a.floors))
            x = rows[-1]
            print(f"{name:<24} seed {seed}  {x['verdict']:<20} {x['speed']:.2f} m/s  back {x.get('back_speed', 0):.2f}  side {x.get('side_speed', 0):.2f}  "
                  f"turns {x.get('turn_rate', 0):.0f}, in a curve {x.get('curve_rate', 0):.0f} deg/s  {x.get('stayed_up', 0)}/64  {x.get('stop_go_turn')}  {time.time() - t0:.0f} s  {x.get('floors', '')}", flush=True)
            Path(a.out).write_text(json.dumps(rows, indent=1) + "\n")
