---
tags: [trigger, quick]
max_turns: 15
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Training a PPO locomotion policy for a Unitree Go2 in Isaac Lab (4096 envs, flat terrain). It converges but the feet barely leave the ground, it shuffles. How should I change the reward terms to get real foot clearance?
