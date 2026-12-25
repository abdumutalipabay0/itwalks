"""cat: the gait found by itwalks, as plain numpy. All angles in radians.

    act(t, qpos, qvel, forward=1) -> {joint: angle}

Call it 50 times a second with the time in seconds. It starts from the standing pose, whatever t it first gets. qpos and qvel are
those of robot.xml; this gait does not read them.
forward: 1 = full speed, 0 = stand still, -1 = back. side: 1 = left, -1 = right. turn: 1 = left, -1 = right. This robot did not learn to step sideways or turn.

In MuJoCo, without names, and with go=0 to stand still, so that forward=0 can also mean stepping on the spot:

    model = mujoco.MjModel.from_xml_path("robot.xml"); data = mujoco.MjData(model)
    mujoco.mj_resetDataKeyframe(model, data, 0)
    c = Controller(model); data.ctrl[:] = c.act(model, data)
"""
import numpy as np

JOINTS = ["FL_hip", "FL_knee", "FR_hip", "FR_knee", "RL_hip", "RL_knee", "RR_hip", "RR_knee"]
FREQ = 1.80882      # steps per second
HOME = np.array([0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0])      # the standing pose
LOW, HIGH = np.array([[-0.5236, -0.5236, -0.5236, -0.5236, -0.5236, -0.5236, -0.5236, -0.5236],
                      [0.5236, 0.5236, 0.5236, 0.5236, 0.5236, 0.5236, 0.5236, 0.5236]])
GAIT = np.array([[-0.05817, 0.08372, -0.05817, 0.08372, -0.123, 0.37962, -0.123, 0.37962], [0.08429, -0.14088, -0.08429, 0.14088, -0.04292, 0.10279, 0.04292, -0.10279], [0.04762, 0.20564, -0.04762, -0.20564, 0.00095, -0.17975, -0.00095, 0.17975], [0.02473, 0.00629, 0.02473, 0.00629, 0.00076, -0.00507, 0.00076, -0.00507], [-0.0292, 0.01235, -0.0292, 0.01235, -0.01041, 0.00275, -0.01041, 0.00275]])      # offset, sin, cos, sin 2a, cos 2a; one column per joint
STEER = np.array([[[0.09375, -0.2466, 0.09375, -0.2466, 0.00814, -0.08572, 0.00814, -0.08572], [0.00061, -0.03067, -0.00061, 0.03067, 0.00414, 0.03842, -0.00414, -0.03842], [0.11646, -0.01964, -0.11646, 0.01964, -0.05702, -0.05163, 0.05702, 0.05163], [0.02267, -0.00248, 0.02267, -0.00248, 0.00035, -0.00183, 0.00035, -0.00183], [-0.01204, 0.00191, -0.01204, 0.00191, -0.00522, -0.00518, -0.00522, -0.00518]], [[0.0, -0.0, -0.0, 0.0, 0.0, -0.0, -0.0, 0.0], [-0.0, -0.0, -0.0, -0.0, -0.0, 0.0, -0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, -0.0, 0.0, -0.0], [0.0, 0.0, -0.0, -0.0, 0.0, 0.0, -0.0, -0.0], [-0.0, 0.0, 0.0, -0.0, -0.0, -0.0, 0.0, 0.0]], [[-0.0, 0.0, 0.0, -0.0, -0.0, -0.0, 0.0, 0.0], [0.0, -0.0, 0.0, -0.0, 0.0, 0.0, 0.0, 0.0], [-0.0, 0.0, -0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [-0.0, 0.0, 0.0, -0.0, 0.0, 0.0, -0.0, -0.0], [0.0, -0.0, -0.0, 0.0, 0.0, 0.0, -0.0, -0.0]]])      # what forward - 1, side and turn add to GAIT
BACK = 1.0     # how hard it may go backwards
FEEDBACK = np.array([[0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]])   # per joint: roll, pitch, heading, and their rates / 10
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


_walk, _t, _last, _going = None, 0.0, 0.0, False


def act(t, qpos, qvel, forward=1):
    global _walk, _t, _last, _going
    if _walk is None or t < _last:                  # the first call, or the clock was set back: a new start
        _walk, _t, _last, _going = Controller(), 0.0, t, False
        _walk.stick[3] = 0
    dt, _last = min(t - _last, 0.1), t              # after a pause it goes on where it was
    go = any((forward,))
    if _going:
        _t += dt
    elif go:                                        # until it is told to walk for the first time it just stands
        _going, _walk.stick[3], dt = True, 1, 0.02
    u = _walk.targets(_t, qpos, qvel, forward, go=go, dt=dt * _going)
    return {n: float(x) for n, x in zip(JOINTS, u)}
