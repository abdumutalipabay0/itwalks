"""Makes a walk softer for the teeth of the knee servos: the same walk, changed little by little, as fast and as sturdy as before, with smaller blows at every step. Needs mujoco. A minute on four cores.

    python gentle.py [SERVO=MG996R] walk/gait.json gentle.json [speed in m/s to aim at]

Then let itwalks examine it: itwalks.py walk robot.xml ... --start gentle.json --walks 0
Two judges look at every change. First the robot of loads.py, with soft feet and gears that wind up: how hard is the blow at landing, how warm do the servos get. That takes milliseconds, so many are tried.
The best of them go through worlds of itwalks, with everything wrong at once: does it stay up, and does it still turn, go back and step sideways with what the old walk had learned. The search of itwalks alone does not see that blow.
It stops when nothing gets better any more.
"""
import copy
import json
import math
import os
import sys
import time
from pathlib import Path

import mujoco
import numpy as np
from mujoco import rollout

import loads
from loads import d
from itwalks_core.exam import feeding
from itwalks_core.gait import steers
from itwalks_core.learn import choose
from itwalks_core.limits import QUICK
from itwalks_core.rules import CTRL_DT, OFF
from itwalks_core.simulation import Trial

KEYS = ("off", "sin", "cos", "sin2", "cos2")
PHASE = np.array([1, -1, -1, 1, 1.0])[:, None]                  # the right leg does the same half a step later,
MIRROR = np.array([-1, 1, 1.0])                                 # and its roll joint turns the other way
LIMIT, WARM = .55, .25                                          # of what blocks a servo: the largest blow, and what it should bear all the time. Warmer, and nothing is left for turning and side steps
SOFT, MILD = .58, .27                                           # up to here a walk stays as it is
STEP, FULL = .001, mujoco.mjtState.mjSTATE_FULLPHYSICS
TRY, LOOK, KEEP = 32, 8, 6                                      # so many walks in each round; so many of them go through the worlds; so many of these make the next one


def pack(g):
    W = np.array([g[k] for k in KEYS])
    return np.concatenate([W[:, 0:3].ravel(), W[:, 6:9].ravel(), [math.log(g["freq"])]])


def unpack(x):
    a, b = x[:15].reshape(5, 3), x[15:30].reshape(5, 3)
    W = np.concatenate([a, a * PHASE * MIRROR, b, b * PHASE * MIRROR], 1)
    return dict(zip(KEYS, W)), math.exp(x[30])


WAYS = (("back_speed", (-1, 0, 0, 1), "dx", -1), ("side_speed", (0, 1, 0, 1), "dy", 1), ("turn_rate", (0, 0, 1, 1), "yaw", 180 / math.pi), ("curve_rate", (1, 0, 1, 1), "yaw", 180 / math.pi))      # what it is asked for, and where its answer stands
TIRED = .38                                                     # hotter than this in a turn, and the exam lets it turn only gently


class Judges:
    def __init__(self, folder, threads, drive=None):
        self.drive = drive
        r = self.r = loads.load_robot(str(folder / "robot.xml"), "flat", d.SERVO)
        m = loads.springy(r, rings=False)
        m.opt.timestep = STEP

        def other(mass, grip, strong):
            q = copy.copy(m)
            q.body_mass[:] *= mass
            q.body_inertia[:] *= mass
            q.geom_friction[:, 0] *= grip
            q.actuator_forcerange[:] *= strong
            return q
        self.models = [m, other(1.12, .6, .8)]                                                  # as drawn, and one that is worse: a walk that is soft only once is no soft walk
        self.stall = loads.servo(d.SERVO)["torque"]
        r.supply = loads.POWER                                                                  # with the volts that the battery leaves, as `walk` counts them
        amps = float((r.amps * (r.idle + (1 - r.idle) * sum(QUICK["walk"]) / 2)).sum())
        r.fed = np.maximum(feeding(r, loads.POWER, amps)[1], OFF)
        self.trial, self.pool, self.data = Trial(r, threads), rollout.Rollout(nthread=threads), [mujoco.MjData(m) for _ in range(threads)]
        joint, gear = [m.joint(n).id for n in r.names], [m.joint(n + "_gear").id for n in r.names]
        self.motor, self.q, self.v = [m.actuator(n).id for n in r.names], m.jnt_qposadr[gear], m.jnt_dofadr[gear]
        self.stiff, self.damp = (np.reshape(a, (len(gear), -1))[:, 0] for a in (m.jnt_stiffness[gear], m.dof_damping[self.v]))
        self.free = m.jnt_qposadr[[j for j in range(m.njnt) if m.jnt_type[j] == mujoco.mjtJoint.mjJNT_FREE][0]]
        D = mujoco.MjData(m)
        D.qpos[m.jnt_qposadr[joint]] = r.home[r.qadr]
        D.qpos[self.free:self.free + 7] = r.home[r.fq:r.fq + 7]
        D.qpos[self.free + 2] += .001
        self.start = np.zeros(mujoco.mj_stateSize(m, FULL))
        mujoco.mj_getState(m, D, self.start, FULL)

    def blows(self, X, seconds=3.4, begin=1.0):
        """-> speed, sideways, turn, the largest load on the teeth of each servo and the lasting one as shares of what blocks it; fell. One row for each walk"""
        r, m, n, i = self.r, self.models[0], int(seconds / STEP), int(begin / STEP)
        t, (lo, hi), home = np.arange(0, n, 20) * STEP, r.range.T, r.home[r.qadr]
        U = np.zeros((len(X), n, m.nu))
        for k, x in enumerate(X):
            W, f = unpack(x)
            a = (2 * np.pi * f * t)[:, None]
            u = home + np.minimum(1, t / .4)[:, None] * (W["off"] + W["sin"] * np.sin(a) + W["cos"] * np.cos(a) + W["sin2"] * np.sin(2 * a) + W["cos2"] * np.cos(2 * a))
            U[k][:, self.motor] = np.repeat(np.clip(u, lo, hi), 20, 0)
        many = len(self.models)
        S, _ = self.pool.rollout([w for w in self.models for _ in X], self.data, np.tile(self.start, (many * len(X), 1)), np.tile(U, (many, 1, 1)))
        q, v = S[:, i:, 1:1 + m.nq], S[:, i:, 1 + m.nq:1 + m.nq + m.nv]
        load = (self.stiff * q[:, :, self.q] + self.damp * v[:, :, self.v]) / self.stall        # what the wound up gear passes on
        body = q[:, :, self.free:self.free + 7]
        fell = ((body[:, :, 4] ** 2 + body[:, :, 5] ** 2 > .25).any(1) | ~np.isfinite(body).all((1, 2))).reshape(many, -1).any(0)
        a, b = body[:len(X), 0], body[:len(X), -1]
        yaw = lambda q: np.arctan2(2 * (q[:, 3] * q[:, 6] + q[:, 4] * q[:, 5]), 1 - 2 * (q[:, 5] ** 2 + q[:, 6] ** 2))
        long = seconds - begin
        return (b[:, 0] - a[:, 0]) / long, abs(b[:, 1] - a[:, 1]) / long, abs(yaw(b) - yaw(a)) / long, abs(load).max(1).reshape(many, len(X), -1), np.sqrt((load ** 2).mean(1)).reshape(many, len(X), -1).mean(0).max(1), fell

    def worlds(self, X, seed, flat=12, bumpy=4):
        """What itwalks thinks of these walks in the same new worlds: [{flat, bumps: shares that kept walking, hottest: of stall torque, rank}]"""
        both = [unpack(x) for x in X]
        G = {k: np.array([W[k] for W, _ in both]) for k in KEYS} | {"freq": np.array([f for _, f in both]), "fb": np.zeros((len(X), self.r.nu, 6))}
        return choose(self.trial, G, np.random.default_rng(seed), flat, bumpy, 6.0)

    def steering(self, X, seed, n=8, seconds=4.0):
        """How these walks turn, go back and step sideways with the steering of the old walk. -> {name: rate of each walk}, how many fell in the worst of these, the hottest servo in it as a share of what blocks it"""
        ways, steps = [w for w in WAYS if self.drive.get(w[0])], int(round((2 + seconds) / CTRL_DT))
        both = [unpack(x) for x in X for _ in ways]
        G = {k: np.array([W[k] for W, _ in both]) for k in KEYS} | {"freq": np.array([f for _, f in both]), "fb": np.zeros((len(both), self.r.nu, 6)), "D": np.repeat(np.array(self.drive["waves"])[None], len(both), 0)}
        lead = np.array([50 + int(50 / both[0][1] * (.618 * i % 1)) for i in range(n)])      # as the exam of the steering has it: in every world the command comes at another moment of the step,
        want = np.repeat(np.tile(np.array([s for _, s, *_ in ways], float), (len(X), 1))[:, None], n, 1)
        want[:, 1::2] *= (1, -1, -1, 1)                                                          # every other world to the other side,
        want[..., 0] = np.array([s[0] for _, s, *_ in ways] * len(X), float)[:, None]
        first = np.where((np.arange(n) % 3 == 1)[None, :, None], np.zeros(4), np.array((1, 0, 0, 1.0)))
        sticks = np.where((np.arange(steps)[:, None] < lead)[:, None, :, None], first[None], want[None])
        M = self.trial.rough(G, steps * CTRL_DT, n, 0, np.random.default_rng(seed), sticks=sticks, since=lead)      # out of walking or standing, with everything wrong at once
        turned = np.where(np.arange(n) % 2 == 1, -1, 1)
        rate = lambda q, by: by * np.median(M[q] / ((steps - lead) * CTRL_DT) * (1 if q == "dx" else turned), 1)
        fell = M["fell"].mean(1).reshape(len(X), -1).max(1)
        hot = (M["torque_rms"].mean(1) / self.r.full).reshape(len(X), -1).max(1)
        return {name: rate(q, by).reshape(len(X), len(ways))[:, i] for i, (name, _, q, by) in enumerate(ways)}, fell, hot


def lost(rates, fell, hot, drive):
    """What of its steering is gone: 0 = turns and goes as before. One number for each walk"""
    return sum(np.maximum(0, .95 - v / drive[k]) * (.3 if k == "curve_rate" else 1) for k, v in rates.items()) + 10 * np.maximum(0, fell - .01) + 25 * np.maximum(0, hot - TIRED)


def cost(blows, aim):
    """The smaller the better. -> without the heat, and the heat that this robot shows"""
    v, side, turn, peak, heat, fell = blows
    P = peak.mean(0)
    knee, other = P[:, 2::3].max(1), np.delete(P, slice(2, None, 3), 1).max(1)
    return np.where(fell, 60.0, 8 * np.maximum(0, 1 - v / aim) + 10 * side + turn + 3 * knee + 8 * np.maximum(0, knee - LIMIT) + 6 * np.maximum(0, other - LIMIT)), heat, knee


def warm(h):
    return 80 * np.maximum(0, h - WARM) + 12 * h


def main(start, out, aim=None, rounds=18, sigma=.018, say=print, threads=None):
    folder = Path(os.environ.get("ROBOT") or d.HOME)
    g = json.loads(Path(start).read_text())
    x, rng, began = pack(g), np.random.default_rng(1), time.time()
    drive = steers(g)
    j = Judges(folder, threads or int(os.environ.get("JOBS") or min(os.cpu_count() or 4, 16)), drive)

    def tell(word, x):
        v, *_, peak, heat, _ = j.blows([x])
        w, P, turns, steady = j.worlds([x], 0, 60, 30)[0], peak[0, 0] * j.stall, "", True
        if drive:
            rates, *worn = j.steering([x], 0, 24)
            say_ = dict(turn_rate="turns {:.0f} degrees a second", back_speed="back {:.2f} m/s", side_speed="sideways {:.2f} m/s")
            turns, steady = "; " + ", ".join(say_[k].format(rates[k][0]) for k in say_ if k in rates) + f", falls in {worn[0][0]:.0%} of the turns", lost(rates, *worn, drive)[0] < .2
        say(f"{word}: {v[0]:.2f} m/s, blows on the knees at most {P[2:6:3].max():.2f} N m in front, {P[8::3].max():.2f} behind ({P[2::3].max() / j.stall:.0%} of what blocks the servo); hottest servo {w['hottest']:.0%}; keeps walking in {w['flat']:.0%} of the worlds, {w['bumps']:.0%} with bumps{turns}", flush=True)
        soft = peak.mean(0)[0, 2::3].max() < SOFT and w["hottest"] <= MILD and w["flat"] >= .98 and w["bumps"] >= .95 and steady
        return float(v[0]), w["hottest"] / heat[0], soft
    v, scale, soft = tell("before", x)                                                                # scale: how much warmer the servos get in those worlds than on this robot
    if soft and v > .95 * (aim or v):
        Path(out).write_text(json.dumps(g))
        say("soft enough already: it stays as it is", flush=True)
        j.trial.close()
        return
    aim = aim or v
    n = len(x)
    w = math.log(KEEP + .5) - np.log(np.arange(1, KEEP + 1))
    w /= w.sum()

    def found_(X, seed, flat=12, bumpy=4, sticks=8):
        out = np.array([12 * max(0, .98 - q["flat"]) + 6 * max(0, .98 - q["bumps"]) + warm(q["hottest"]) for q in j.worlds(X, seed, flat, bumpy)])
        return out + 3 * lost(*j.steering(X, seed, sticks), drive) if drive else out
    step, C, best_, seen = sigma, np.ones(n), [], []
    for k in range(rounds):                                                                     # an evolution strategy with a spread of its own for every number
        Z = rng.standard_normal((TRY, n))
        Z[TRY // 2:] = -Z[:TRY // 2]
        Z[-1] = 0
        X = x + step * np.sqrt(C) * Z
        f, heat, knee = cost(j.blows(X), aim)
        first = np.argsort(f + warm(heat * scale))[:LOOK]
        found = found_(X[first], k + 1)
        best = first[np.argsort(f[first] + found)[:KEEP]]
        x = x + (w[:, None] * (X[best] - x)).sum(0)
        C = .85 * C + .15 * np.maximum((w[:, None] * Z[best] ** 2).sum(0), .2)
        step *= .985
        best_.append(float((f + warm(heat * scale))[best].mean()))                              # judged by the robot that is the same in every round
        seen.append(x)
        if k >= 9 and knee[best].mean() < LIMIT and min(best_[-6:]) > .96 * min(best_[:-6]):
            break
    last = np.array(seen[-1:-10:-3])                                                            # a few worlds in each round are luck: the last ones once more, in many
    f, heat, _ = cost(j.blows(last), aim)
    x = last[np.argmin(f + warm(heat * scale) + found_(last, 99, 40, 20, 30))]
    W, f = unpack(x)
    g.update({k: [float(v) for v in q] for k, q in W.items()}, freq=float(f), idea="softer for the knees")
    Path(out).write_text(json.dumps(g))
    tell("after", x)
    say(f"{k + 1} rounds, {time.time() - began:.0f} s", flush=True)
    j.trial.close()


if __name__ == "__main__":
    a = [w for w in sys.argv[1:] if "=" not in w]
    if len(a) < 2:
        sys.exit(__doc__)
    main(a[0], a[1], float(a[2]) if len(a) > 2 else None)
