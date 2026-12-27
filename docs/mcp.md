# itwalks for agents that speak MCP

Claude Code and others that read skills need only the [skill](any-robot.md#install). Claude Desktop, Cursor and every other client of the Model Context Protocol get the same as tools. You need [uv](https://docs.astral.sh/uv/) and git; nothing else has to be installed.

Say then: *"Make me the robot dog for my twelve MG996R"*, *"10 mm longer legs"*, *"put my camera on it"*, *"does this robot.xml walk?"*

Replace `/path/to/robots` by a folder of yours. The tools take and write files only in there.

**Claude Desktop**: Settings, Developer, Edit Config. **Cursor**: `~/.cursor/mcp.json`, or `.cursor/mcp.json` in a project. The same lines for both:

```json
{"mcpServers": {"itwalks": {
  "command": "uvx",
  "args": ["--with", "manifold3d==4.0.0", "--from", "git+https://github.com/abdumutalipabay0/itwalks", "itwalks", "mcp", "--folder", "/path/to/robots"]}}}
```

If it is not found, write the whole path of `uvx` (`which uvx`), and restart the client. The first start downloads Python packages and takes a minute.

**Claude Code**, if you prefer tools to the skill:

```bash
claude mcp add itwalks -- uvx --with "manifold3d==4.0.0" --from git+https://github.com/abdumutalipabay0/itwalks itwalks mcp
```

## The tools

| | |
|---|---|
| `make_dog` | the finished robot dog for your servos in a new folder, in seconds |
| `change_dog` | its numbers: longer legs, another battery, colors, your own parts. Without numbers it lists them with their limits |
| `rebuild_dog` | everything new after a change: check, print files, guide, walk, exam, program, strength. 3 to 10 minutes, with `quick` 10 seconds |
| `look` | a picture of the dog, of one part, or with `compare` of the dog before and now |
| `check_robot` | any robot from four sides, and what is wrong with it |
| `walk_robot` | finds a walk for it and examines it: 35 seconds to 14 minutes |
| `exam` | examines a robot with a controller of your own |

What takes long says how far it is. If your client gives up waiting, the work goes on: the same call again finds it and brings the result, with `stop` it ends it. In one folder only the newest job works: a new number or a new call ends the one before.

It speaks the protocol of 2026-07-28 and, for older clients, 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05. It needs the network once, for the finished dog, and sends nothing. 
**Programs run with your rights, without a sandbox.** `look` and `rebuild_dog` run the Python files of the dog in your folder, `exam` a controller that is a `.py`. What `make_dog` and `change_dog` wrote runs at once; whatever somebody else wrote or changed, your agent too, runs only when the call says `trust`. Read a dog from elsewhere first.
