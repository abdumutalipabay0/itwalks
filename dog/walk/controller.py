"""dog-DS3235: the gait found by itwalks, as plain numpy. All angles in radians.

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
FREQ = 1.99103      # steps per second
HOME = np.array([0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0])      # the standing pose
LOW, HIGH = np.array([[-0.24435, -0.62832, -1.32645, -0.24435, -0.62832, -1.32645, -0.24435, -0.62832, -1.32645, -0.24435, -0.62832, -1.32645],
                      [0.24435, 0.62832, 0.90757, 0.24435, 0.62832, 0.90757, 0.24435, 0.62832, 0.90757, 0.24435, 0.62832, 0.90757]])
GAIT = np.array([[-0.07505, 0.04744, 0.00421, 0.07505, 0.04744, 0.00421, -0.0299, -0.08284, 0.2689, 0.0299, -0.08284, 0.2689], [0.04928, 0.0743, -0.10486, 0.04928, -0.0743, 0.10486, 0.0167, -0.02228, 0.13605, 0.0167, 0.02228, -0.13605], [-0.01908, 0.10954, 0.11091, -0.01908, -0.10954, -0.11091, -0.0264, -0.0465, -0.12183, -0.0264, 0.0465, 0.12183], [0.00638, -0.00062, 0.03272, -0.00638, -0.00062, 0.03272, 0.02362, 0.02218, 0.01783, -0.02362, 0.02218, 0.01783], [-0.02826, -0.00377, 0.03685, 0.02826, -0.00377, 0.03685, 0.01518, 0.00427, 0.00335, -0.01518, 0.00427, 0.00335]])      # offset, sin, cos, sin 2a, cos 2a; one column per joint
STEER = np.array([[[-0.02052, 0.01397, 0.07773, 0.02052, 0.01397, 0.07773, -0.0212, 0.07744, -0.04243, 0.0212, 0.07744, -0.04243], [-0.01078, 0.03782, -0.01826, -0.01078, -0.03782, 0.01826, -0.01367, 0.03606, 0.02687, -0.01367, -0.03606, -0.02687], [0.0384, 0.13593, 0.03462, 0.0384, -0.13593, -0.03462, 0.03521, -0.12991, -0.00543, 0.03521, 0.12991, 0.00543], [0.00063, 0.01815, -0.00093, -0.00063, 0.01815, -0.00093, 0.003, 0.03007, 0.01173, -0.003, 0.03007, 0.01173], [-0.00361, 0.01098, 0.00549, 0.00361, 0.01098, 0.00549, 0.00192, 0.00441, -0.00015, -0.00192, 0.00441, -0.00015]], [[0.08457, 0.00535, -0.03698, 0.08458, -0.00517, 0.03651, 0.14174, -0.01755, 0.00253, 0.14174, 0.0178, -0.00313], [0.0066, -0.00763, -0.00454, -0.00659, -0.00754, -0.00449, 0.03675, 0.00501, 0.04472, -0.03673, 0.00495, 0.04465], [-0.12584, 0.04074, -0.06163, 0.12588, 0.0407, -0.06169, 0.11932, -0.05933, 0.0948, -0.11934, -0.05935, 0.09484], [-0.01192, 0.00189, -0.00523, -0.01193, -0.0019, 0.00524, -0.03115, 0.01606, -0.0264, -0.03116, -0.01606, 0.02641], [-0.01132, 0.00509, -0.00313, -0.01133, -0.00509, 0.00315, 0.01351, -0.00175, 0.01208, 0.01351, 0.00177, -0.01208]], [[-0.07579, -0.02249, 0.01879, -0.0758, 0.02223, -0.01845, -0.0382, -0.04052, 0.0506, -0.03821, 0.04022, -0.05017], [-0.04016, 0.00724, -0.03537, 0.04016, 0.00725, -0.03529, 0.01301, -0.0289, 0.01653, -0.013, -0.0288, 0.01648], [-0.10034, -0.02774, -0.05388, 0.10037, -0.02745, -0.05391, -0.14879, 0.09985, -0.12383, 0.14877, 0.09966, -0.12383], [-0.01136, -0.00299, -0.00451, -0.01136, 0.00296, 0.00453, 0.03566, -0.02515, 0.0261, 0.03566, 0.02511, -0.02611], [-0.00647, -0.00479, 0.00028, -0.00647, 0.00475, -0.00025, -0.00306, 0.00094, -0.00403, -0.00306, -0.00094, 0.00402]]])      # what forward - 1, side and turn add to GAIT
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
