"""crab: the gait found by itwalks, as plain numpy. All angles in radians.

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

JOINTS = ["front_hip_L", "front_knee_L", "front_hip_R", "front_knee_R", "mid_hip_L", "mid_knee_L", "mid_hip_R", "mid_knee_R", "back_hip_L", "back_knee_L", "back_hip_R", "back_knee_R"]
FREQ = 1.53751      # steps per second
HOME = np.array([0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0])      # the standing pose
LOW, HIGH = np.array([[-0.7854, -0.43633, -0.7854, -0.43633, -0.7854, -0.43633, -0.7854, -0.43633, -0.7854, -0.43633, -0.7854, -0.43633],
                      [0.43633, 0.95993, 0.43633, 0.95993, 0.43633, 0.95993, 0.43633, 0.95993, 0.43633, 0.95993, 0.43633, 0.95993]])
GAIT = np.array([[-0.00934, 0.02973, 0.02156, -0.04151, -0.01739, 0.06067, 0.02411, -0.04429, -0.00934, 0.02973, 0.02156, -0.04151], [0.18727, -0.09526, -0.1697, 0.07779, -0.19409, 0.07349, 0.19441, -0.077, 0.18727, -0.09526, -0.1697, 0.07779], [-0.0337, -0.24523, 0.0612, -0.27073, 0.01399, 0.21567, -0.04049, 0.23519, -0.0337, -0.24523, 0.0612, -0.27073], [-0.00713, -0.0098, 0.00048, 0.0287, 0.00427, -0.03254, -0.01726, 0.01206, -0.00713, -0.0098, 0.00048, 0.0287], [0.01919, 0.00341, -0.01702, 0.01017, 0.01193, 0.00111, 0.01977, 0.0041, 0.01919, 0.00341, -0.01702, 0.01017]])      # offset, sin, cos, sin 2a, cos 2a; one column per joint
STEER = np.array([[[0.0018, 0.00398, -0.06195, 0.02761, 0.00218, 0.00377, -0.06207, 0.02759, 0.0018, 0.00398, -0.06195, 0.02761], [-0.07645, 0.07352, 0.04355, -0.01287, 0.0863, -0.09655, -0.05336, 0.03195, -0.07645, 0.07352, 0.04355, -0.01287], [0.06498, -0.2514, -0.03008, -0.25641, -0.06913, 0.26018, 0.02828, 0.18749, 0.06498, -0.2514, -0.03008, -0.25641], [0.0026, -0.01516, 0.00099, 0.02949, 0.00214, -0.02934, 0.00284, 0.00025, 0.0026, -0.01516, 0.00099, 0.02949], [-0.01064, 0.01697, 0.00503, 0.00143, -0.006, 0.00725, -0.00804, 0.01956, -0.01064, 0.01697, 0.00503, 0.00143]], [[-0.0, 0.0, -0.0, 0.0, 0.0, -0.0, 0.0, -0.0, 0.0, -0.0, 0.0, -0.0], [0.0, -0.0, -0.0, -0.0, 0.0, -0.0, -0.0, -0.0, -0.0, 0.0, 0.0, 0.0], [-0.0, 0.0, 0.0, 0.0, -0.0, 0.0, 0.0, 0.0, 0.0, -0.0, -0.0, -0.0], [-0.0, 0.0, 0.0, -0.0, 0.0, -0.0, 0.0, -0.0, 0.0, -0.0, -0.0, 0.0], [0.0, -0.0, -0.0, -0.0, -0.0, -0.0, -0.0, 0.0, -0.0, 0.0, 0.0, 0.0]], [[-0.0, -0.0, -0.0, 0.0, 0.0, 0.0, 0.0, -0.0, 0.0, 0.0, 0.0, -0.0], [0.0, -0.0, -0.0, 0.0, 0.0, -0.0, -0.0, 0.0, -0.0, 0.0, 0.0, -0.0], [-0.0, -0.0, 0.0, -0.0, -0.0, -0.0, 0.0, -0.0, 0.0, 0.0, -0.0, 0.0], [-0.0, -0.0, 0.0, 0.0, -0.0, 0.0, 0.0, -0.0, 0.0, 0.0, -0.0, -0.0], [0.0, 0.0, -0.0, 0.0, -0.0, 0.0, -0.0, -0.0, -0.0, -0.0, 0.0, -0.0]]])      # what forward - 1, side and turn add to GAIT
BACK = 1.0     # how hard it may go backwards
FEEDBACK = np.array([[0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]])   # per joint: roll, pitch, heading, and their rates / 10
YAW0, QADR, VADR = -1.5708, 0, 0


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
