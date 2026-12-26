"""The `walk` of the Otto library as four sine waves, written anew from its published numbers: period, swing, phase. No code of the library is in here.
For the simulation:  itwalks.py exam otto.json library_walk.py --trust --power "4 AA alkaline"
"""
import math

PERIOD = 1.0      # seconds: "normal" in the library
HIP = 30          # degrees to each side, both hips in step
FOOT = 20         # degrees to each side, both feet in step, a quarter period behind the hips
LEAN = 4          # degrees that the middle of the feet is off, to opposite sides. Which way is not said: try -4 too


def act(t, qpos, qvel, forward=1):
    t = math.floor(t / 0.03 + 1e-9) * 0.03                       # the servos get a new angle about every 30 ms
    hip = forward * HIP * math.sin(2 * math.pi * t / PERIOD)
    foot = forward * FOOT * math.sin(2 * math.pi * t / PERIOD - math.pi / 2)
    lean = forward * LEAN
    # left and right are mirrored in otto.json: the same turn in the room has the other sign on the right
    return {name: math.radians(a) for name, a in (("hip0_L", hip), ("hip0_R", -hip), ("foot0_L", lean + foot), ("foot0_R", lean - foot))}
