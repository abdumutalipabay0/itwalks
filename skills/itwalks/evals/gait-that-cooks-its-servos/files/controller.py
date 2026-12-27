import math

def act(t, qpos, qvel):
    """A trot, as agents hand it in: only the clock, a dict, no `forward`."""
    out, go = {}, min(1, max(0, t - .5))
    for leg, phase in dict(FL=0, RR=0, FR=.5, RL=.5).items():
        a = 2 * math.pi * (1.5 * t + phase)
        out[leg + "_hip"] = .25 * go * math.sin(a)
        out[leg + "_knee"] = .35 * go * max(0, math.cos(a))
    return out
