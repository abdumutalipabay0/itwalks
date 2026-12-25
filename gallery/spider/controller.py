"""creepy-spider: the gait found by itwalks, as plain numpy. All angles in radians.

    act(t, qpos, qvel, forward=1, side=0, turn=0) -> {joint: angle}

Call it 50 times a second with the time in seconds. It starts from the standing pose, whatever t it first gets. qpos and qvel are
those of robot.xml; this gait does not read them.
forward: 1 = full speed, 0 = stand still, -1 = back. side: 1 = left, -1 = right. turn: 1 = left, -1 = right. It learned all of these.

In MuJoCo, without names, and with go=0 to stand still, so that forward=0 can also mean stepping on the spot:

    model = mujoco.MjModel.from_xml_path("robot.xml"); data = mujoco.MjData(model)
    mujoco.mj_resetDataKeyframe(model, data, 0)
    c = Controller(model); data.ctrl[:] = c.act(model, data)
"""
import numpy as np

JOINTS = ["L1_swing", "L1_lift", "R1_swing", "R1_lift", "L2_swing", "L2_lift", "R2_swing", "R2_lift", "L3_swing", "L3_lift", "R3_swing", "R3_lift", "L4_swing", "L4_lift", "R4_swing", "R4_lift"]
FREQ = 1.43757      # steps per second
HOME = np.array([0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0])      # the standing pose
LOW, HIGH = np.array([[-0.31416, -0.62832, -0.31416, -0.62832, -0.31416, -0.62832, -0.31416, -0.62832, -0.31416, -0.62832, -0.31416, -0.62832, -0.31416, -0.62832, -0.31416, -0.62832],
                      [0.31416, 0.62832, 0.31416, 0.62832, 0.31416, 0.62832, 0.31416, 0.62832, 0.31416, 0.62832, 0.31416, 0.62832, 0.31416, 0.62832, 0.31416, 0.62832]])
GAIT = np.array([[-0.01349, -0.05544, 0.01349, -0.05544, -0.0229, -0.08562, 0.0229, -0.08562, 0.08266, -0.14158, -0.08266, -0.14158, 0.03229, 0.02609, -0.03229, 0.02609], [-0.06764, 0.14402, -0.06764, -0.14402, 0.40819, -0.18699, 0.40819, 0.18699, -0.00697, -0.27742, -0.00697, 0.27742, -0.39916, -0.0609, -0.39916, 0.0609], [0.28874, -0.18463, 0.28874, 0.18463, 0.05355, -0.30023, 0.05355, 0.30023, -0.37261, -0.12952, -0.37261, 0.12952, -0.01194, 0.32821, -0.01194, -0.32821], [-0.03225, 0.02649, 0.03225, 0.02649, 0.0541, 0.02985, -0.0541, 0.02985, -0.09418, 0.00713, 0.09418, 0.00713, 0.04689, 0.02083, -0.04689, 0.02083], [-0.01547, -0.01957, 0.01547, -0.01957, 0.00701, -0.01473, -0.00701, -0.01473, 0.01395, 0.01844, -0.01395, 0.01844, 0.00761, -0.06005, -0.00761, -0.06005]])      # offset, sin, cos, sin 2a, cos 2a; one column per joint
STEER = np.array([[[0.03179, -0.05726, -0.03179, -0.05726, 0.05991, -0.06233, -0.05991, -0.06233, 0.07309, -0.03003, -0.07309, -0.03003, 0.06286, -0.03414, -0.06286, -0.03414], [-0.14583, 0.0502, -0.14583, -0.0502, 0.50274, -0.2014, 0.50274, 0.2014, -0.03004, -0.05709, -0.03004, 0.05709, -0.23624, -0.17887, -0.23624, 0.17887], [0.31431, -0.23163, 0.31431, 0.23163, 0.10718, -0.03994, 0.10718, 0.03994, -0.37999, -0.16512, -0.37999, 0.16512, 0.08548, 0.07053, 0.08548, -0.07053], [-0.03902, 0.02395, 0.03902, 0.02395, 0.06155, -0.02211, -0.06155, -0.02211, -0.09168, -0.03427, 0.09168, -0.03427, 0.03349, 0.02159, -0.03349, 0.02159], [-0.00667, 0.00475, 0.00667, 0.00475, 0.01242, -0.00485, -0.01242, -0.00485, 0.01304, 0.00546, -0.01304, 0.00546, -0.01053, -0.01433, 0.01053, -0.01433]], [[0.03926, 0.00853, 0.03926, -0.00853, 0.04393, 0.0397, 0.04393, -0.0397, 0.0112, 0.09362, 0.0112, -0.09362, -0.03705, 0.09043, -0.03705, -0.09043], [0.12399, 0.11469, -0.12399, 0.11469, -0.10031, -0.42676, 0.10031, -0.42676, -0.08643, 0.07011, 0.08643, 0.07011, -0.21756, 0.19263, 0.21756, 0.19263], [-0.23164, -0.26599, 0.23164, -0.26599, -0.08531, -0.07041, 0.08531, -0.07041, -0.13542, 0.31283, 0.13542, 0.31283, 0.11177, -0.1008, -0.11177, -0.1008], [0.02764, 0.03142, 0.02764, -0.03142, -0.00959, -0.05691, -0.00959, 0.05691, -0.03041, 0.07343, -0.03041, -0.07343, 0.02509, -0.02642, 0.02509, 0.02642], [0.00717, 0.00443, 0.00717, -0.00443, -0.00815, -0.00751, -0.00815, 0.00751, 0.01627, -0.01409, 0.01627, 0.01409, -0.01582, 0.01446, -0.01582, -0.01446]], [[-0.21993, -0.04298, -0.21993, 0.04298, -0.15705, -0.04945, -0.15705, 0.04945, -0.07255, -0.0568, -0.07255, 0.0568, -0.05741, -0.00516, -0.05741, 0.00516], [0.38672, 0.10914, -0.38672, 0.10914, -0.81738, -0.00123, 0.81738, -0.00123, 0.00517, -0.12509, -0.00517, -0.12509, 0.78563, -0.06011, -0.78563, -0.06011], [-0.67312, -0.00107, 0.67312, -0.00107, -0.37125, -0.09034, 0.37125, -0.09034, 0.64737, 0.02357, -0.64737, 0.02357, -0.28136, 0.08474, 0.28136, 0.08474], [0.08093, 0.00838, 0.08093, -0.00838, -0.09448, 0.00204, -0.09448, -0.00204, 0.16873, 0.01023, 0.16873, -0.01023, -0.10702, 0.00634, -0.10702, -0.00634], [0.02746, 0.00733, 0.02746, -0.00733, -0.03421, -0.01385, -0.03421, 0.01385, -0.01421, 0.02324, -0.01421, -0.02324, 0.03327, -0.01571, 0.03327, 0.01571]]])      # what forward - 1, side and turn add to GAIT
BACK = 1.0     # how hard it may go backwards
FEEDBACK = np.array([[0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]])   # per joint: roll, pitch, heading, and their rates / 10
YAW0, QADR, VADR = 0.0, 0, 0


class Controller:
    def __init__(self, model=None):
        self.k, self.stick, self.ref = 0, np.array([1.0, 0, 0, 1]), 0.0

    def act(self, model, data, forward=1, side=0, turn=0, go=1):
        self.k += 1
        return self.targets((self.k - 1) * 0.02, data.qpos, data.qvel, forward, side, turn, go)

    def targets(self, t, qpos, qvel, forward=1, side=0, turn=0, go=1, dt=0.02):
        """t: seconds since the first step. dt: since the last one."""
        want = np.array([np.clip(forward, -BACK, 1), np.clip(side, -1, 1), np.clip(turn, -1, 1), float(bool(go))])
        self.stick += np.clip(want - self.stick, -2.5 * dt, 2.5 * dt)       # a command takes effect over 0.4 s
        v, s, r, on = self.stick
        e = np.array([v - 1, s, r * (1 - 0.6 * abs(v))])            # turns less sharply while it also walks
        a = 2 * np.pi * FREQ * t
        W = GAIT if STEER is None else GAIT + np.tensordot(e, STEER, 1)
        u = HOME + min(1, t / 0.4) * on * (np.array([1, np.sin(a), np.cos(a), np.sin(2 * a), np.cos(2 * a)]) @ W)
        if FEEDBACK.any():
            w, x, y, z = qpos[QADR + 3:QADR + 7]
            c, s = np.cos(YAW0 / 2), -np.sin(YAW0 / 2)
            w, x, y, z = w * c - z * s, x * c + y * s, y * c - x * s, w * s + z * c
            roll = np.arctan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y))
            pitch = np.arcsin(np.clip(2 * (w * y - z * x), -1, 1))
            yaw = np.arctan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))
            if STEER is not None and abs(e[2]) > 0.02:
                self.ref = yaw                                      # while it turns, any heading is the right one
            yaw = (yaw - self.ref + np.pi) % (2 * np.pi) - np.pi
            g = qvel[VADR + 3:VADR + 6]
            c, s = np.cos(YAW0), np.sin(YAW0)
            sig = np.array([roll, pitch, yaw, (c * g[0] - s * g[1]) / 10, (s * g[0] + c * g[1]) / 10, g[2] / 10])
            u = u + FEEDBACK @ np.clip(sig, -1, 1)
        return np.clip(u, LOW, HIGH)


# ---- the creepy part, on top of the walk: run, freeze in mid-step, feel the air with the front legs, crouch, run ----
PROWL = True            # False: the plain walk
WALK, FREEZE, FEEL, CROUCH = range(4)
ACTS = [(0, 1.4, 0), (1, 0.9, 0), (0, 0.7, 0), (2, 2.8, 0), (0, 2.0, 0.5), (1, 0.5, 0), (0, 0.5, 0), (3, 1.5, 0), (0, 1.7, -0.5), (1, 1.3, 0), (0, 0.6, 0), (1, 0.3, 0), (0, 0.6, 0), (1, 0.3, 0), (0, 1.2, 0), (2, 2.2, 0)]      # what, seconds, turn


class Spider:
    """50 ticks a second, the same sums as in the sketch"""
    def __init__(self):
        self.walk = Controller()
        self.walk.stick[:] = [1, 0, 0, 1]
        self.tick, self.k, self.at, self.dip, self.feel, self.u, self.started = 0, 0, 0, 0.0, 0.0, HOME.copy(), False

    def step(self, qpos, qvel, forward, side, turn, prowl):
        go, kind = bool(forward or side or turn), WALK
        if go and prowl:
            kind, seconds, t = ACTS[self.k]
            turn = turn + t
            self.at += 1
            if self.at > round(seconds * 50): self.k, self.at = (self.k + 1) % len(ACTS), 0
            go = kind in (WALK, FREEZE)
        if not (self.started or go): return self.u
        self.started = True
        if kind != FREEZE:                      # frozen: every servo stays where it is, legs in the air too
            self.u = self.walk.targets(self.tick * 0.02, qpos, qvel, forward if go else self.walk.stick[0], side, turn, go)
            self.tick += 1
        self.dip += np.clip((kind == CROUCH) - self.dip, -0.08, 0.08)
        self.feel += np.clip((kind == FEEL) - self.feel, -0.18, 0.03)
        u, s = self.u.copy(), self.at * 0.02
        u[1::2] += 0.16 * self.dip
        for i in (0, 1):
            u[2 * i] += self.feel * 0.16 * np.sin(5.7 * s + 1.3 * i)
            u[2 * i + 1] += self.feel * (0.46 + 0.12 * np.sin(8.2 * s + 2.1 * i))
        return np.clip(u, LOW, HIGH)


_spider, _last = None, 0.0


def act(t, qpos, qvel, forward=1, side=0, turn=0):
    global _spider, _last
    if _spider is None or t < _last:
        _spider = Spider()
    _last = t
    return {n: float(x) for n, x in zip(JOINTS, _spider.step(qpos, qvel, forward, side, turn, PROWL))}
