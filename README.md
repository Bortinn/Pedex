<h1 align="center">Pedex</h1>

<p align="center">
  <img src="https://github.com/user-attachments/assets/be77188d-42f5-4fe3-9366-4b90c3fcc7df" alt="Pedex banner" width="100%" />
</p>

<p align="center">
  Local-first terminal coding agent built for study and modification.
</p>

Pedex is a local-first terminal coding agent designed for those who want a local coding agent they can inspect, study, and modify.

It includes:

- a separate copy of the `vsc` source tree under `claude-src/` for reference
- a runnable terminal app under `src/`
- local model profiles: `weak`, `medium`, `strong`
- permission-gated tools for shell, file reading, file writing, and search

## Requirements

- `bun` installed
- `ollama` installed and running at `http://127.0.0.1:11434`

## Run

```bash
cd /home/user/Pedex
bun run src/main.ts
```

## Commands

- `/help` show commands
- `/model` show current model mapping
- `/model weak|medium|strong` switch profile
- `/model set weak qwen2.5-coder:7b` remap a profile
- `/status` show runtime status
- `/approve on|off` toggle permission prompts
- `/quit` exit

## Notes

- The app expects an Ollama-compatible chat endpoint.
- The model is instructed to request tools using `<tool_call>...</tool_call>` JSON blocks.
- Shell and file operations are always scoped to the current workspace root.
