"""dog-MG996R: the gait found by itwalks, as plain numpy. All angles in radians.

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

JOINTS = ["FL_roll", "FL_thigh", "FL_knee", "FR_roll", "FR_thigh", "FR_knee", "RL_roll", "RL_thigh", "RL_knee", "RR_roll", "RR_thigh", "RR_knee"]
FREQ = 2.55882      # steps per second
HOME = np.array([-0.07195, 0.05075, -0.0921, 0.07195, 0.05075, -0.0921, -0.07195, 0.05075, -0.0921, 0.07195, 0.05075, -0.0921])      # the standing pose
LOW, HIGH = np.array([[-0.24435, -0.55851, -1.32645, -0.24435, -0.55851, -1.32645, -0.24435, -0.55851, -1.32645, -0.24435, -0.55851, -1.32645],
                      [0.24435, 0.55851, 0.62832, 0.24435, 0.55851, 0.62832, 0.24435, 0.55851, 0.62832, 0.24435, 0.55851, 0.62832]])
GAIT = np.array([[-0.10486, -0.00241, 0.20152, 0.10486, -0.00241, 0.20152, -0.0813, 0.15711, 0.04058, 0.0813, 0.15711, 0.04058], [-0.00436, 0.06223, 0.03157, -0.00436, -0.06223, -0.03157, -0.01327, -0.04773, -0.00539, -0.01327, 0.04773, 0.00539], [-0.03644, -0.02712, 0.15311, -0.03644, 0.02712, -0.15311, 0.00458, 0.0316, -0.1151, 0.00458, -0.0316, 0.1151], [-0.00103, 0.00939, 0.01674, 0.00103, 0.00939, 0.01674, -0.00191, -0.00701, 0.00306, 0.00191, -0.00701, 0.00306], [-0.02598, 0.00421, -0.01, 0.02598, 0.00421, -0.01, -0.02005, -0.01209, -0.01327, 0.02005, -0.01209, -0.01327]])      # offset, sin, cos, sin 2a, cos 2a; one column per joint
STEER = np.array([[[-0.02723, 0.18713, -0.25052, 0.02723, 0.18713, -0.25052, -0.0277, 0.15638, -0.18625, 0.0277, 0.15638, -0.18625], [-0.00931, 0.05445, 0.03096, -0.00931, -0.05445, -0.03096, -0.00863, -0.03887, -0.04, -0.00863, 0.03887, 0.04], [0.01839, 0.03924, 0.02324, 0.01839, -0.03924, -0.02324, 0.02106, -0.0245, -0.03168, 0.02106, 0.0245, 0.03168], [-7e-05, 0.01011, 0.0119, 7e-05, 0.01011, 0.0119, -0.00013, -0.00097, -0.00946, 0.00013, -0.00097, -0.00946], [-0.00069, 5e-05, -0.00256, 0.00069, 5e-05, -0.00256, -0.00037, -0.01305, -0.019, 0.00037, -0.01305, -0.019]], [[-0.0754, 0.04022, -0.10676, -0.07539, -0.0401, 0.10628, 0.03191, 4e-05, -0.039, 0.03191, 4e-05, 0.03856], [-0.05683, 0.00829, -0.05893, 0.05686, 0.00833, -0.05886, 0.06977, -0.03335, 0.04088, -0.06979, -0.03335, 0.04081], [-0.05897, -0.00037, -0.04609, 0.05899, -0.00032, -0.04623, 0.02407, -0.01761, -0.027, -0.02409, -0.01764, -0.02691], [-0.01406, 0.00431, -0.00931, -0.01407, -0.00431, 0.00931, 0.00201, -0.00045, 0.00449, 0.00201, 0.00046, -0.00447], [0.00455, -0.00109, 0.0049, 0.00455, 0.0011, -0.00489, 0.02532, -0.01037, 0.01905, 0.02533, 0.01036, -0.01903]], [[-0.09236, 0.01128, -0.00222, -0.09237, -0.01145, 0.00267, -0.00364, -0.01672, 0.04829, -0.00365, 0.01658, -0.04792], [-0.02917, -0.00739, -0.05064, 0.02919, -0.00727, -0.05043, -0.04709, 0.02063, -0.00998, 0.04708, 0.02059, -0.01016], [-0.05501, 0.0033, -0.03806, 0.05503, 0.00347, -0.03798, -0.06386, 0.03937, -0.02201, 0.06385, 0.03928, -0.02207], [-0.01224, 0.00013, -0.01372, -0.01224, -0.00017, 0.01368, -0.00638, 0.00247, -0.00165, -0.00638, -0.00247, 0.00166], [2e-05, -0.00043, 0.00054, 2e-05, 0.00042, -0.00054, -0.02704, 0.01269, -0.00639, -0.02704, -0.01267, 0.00646]]])      # what forward - 1, side and turn add to GAIT
BACK = 1.0     # how hard it may go backwards
FEEDBACK = np.array([[0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]])   # per joint: roll, pitch, heading, and their rates / 10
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


def act(t, qpos, qvel, forward=1, side=0, turn=0):
    global _walk, _t, _last, _going
    if _walk is None or t < _last:                  # the first call, or the clock was set back: a new start
        _walk, _t, _last, _going = Controller(), 0.0, t, False
        _walk.stick[3] = 0
    dt, _last = min(t - _last, 0.1), t              # after a pause it goes on where it was
    go = any((forward, side, turn))
    if _going:
        _t += dt
    elif go:                                        # until it is told to walk for the first time it just stands
        _going, _walk.stick[3], dt = True, 1, 0.02
    u = _walk.targets(_t, qpos, qvel, forward, side=side, turn=turn, go=go, dt=dt * _going)
    return {n: float(x) for n, x in zip(JOINTS, u)}
