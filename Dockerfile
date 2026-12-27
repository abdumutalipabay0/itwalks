# The MCP server in a container, for directories that start it to see its tools (Glama reads this file).
# By hand: docker build -t itwalks . && docker run -i --rm -v "$PWD/robots:/robots" itwalks
FROM python:3.12-slim
# The graphics library draws the pictures of check_robot and look
RUN apt-get update && apt-get install -y --no-install-recommends libegl1 libgl1-mesa-dri && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY pyproject.toml LICENSE ./
COPY skills/itwalks skills/itwalks
RUN pip install --no-cache-dir . manifold3d && mkdir /robots
LABEL io.modelcontextprotocol.server.name="io.github.abdumutalipabay0/itwalks"
ENTRYPOINT ["itwalks", "mcp", "--folder", "/robots"]
