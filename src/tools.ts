import { execFile } from 'child_process'
import { mkdir, readFile, readdir } from 'fs/promises'
import type { ExecFileException } from 'child_process'
import { promisify } from 'util'
import { dirname, relative, resolve } from 'path'

const execFileAsync = promisify(execFile)

export type ToolCall =
  | { tool: 'shell'; command: string }
  | { tool: 'read_file'; path: string }
  | { tool: 'write_file'; path: string; content: string }
  | { tool: 'list_files'; path?: string }
  | { tool: 'grep'; pattern: string; path?: string }

// Prevent tool calls from escaping the current workspace root.
function resolveSafePath(root: string, target: string): string {
  const fullPath = resolve(root, target)
  const rel = relative(root, fullPath)
  // Reject attempts to reach parent directories outside the project.
  if (rel.startsWith('..') || rel === '..') {
    throw new Error(`Path escapes workspace: ${target}`)
  }
  return fullPath
}

// Format a short label for approval prompts and tool-result messages.
export function describeToolCall(call: ToolCall): string {
  switch (call.tool) {
    case 'shell':
      return `shell: ${call.command}`
    case 'read_file':
      return `read_file: ${call.path}`
    case 'write_file':
      return `write_file: ${call.path}`
    case 'list_files':
      return `list_files: ${call.path ?? '.'}`
    case 'grep':
      return `grep: ${call.pattern} in ${call.path ?? '.'}`
  }
}

function formatProcessOutput(stdout: string | undefined, stderr: string | undefined): string {
  return [stdout?.trim() ?? '', stderr?.trim() ?? ''].filter(Boolean).join('\n')
}

async function execInWorkspace(
  workspaceRoot: string,
  file: string,
  args: string[],
): Promise<string> {
  try {
    const result = await execFileAsync(file, args, {
      cwd: workspaceRoot,
      maxBuffer: 1024 * 1024,
    })
    return formatProcessOutput(result.stdout, result.stderr) || '(no output)'
  } catch (error) {
    const execError = error as ExecFileException & {
      stdout?: string
      stderr?: string
      code?: number | string
    }
    const output = formatProcessOutput(execError.stdout, execError.stderr)

    // Preserve command output for normal non-zero exits instead of throwing opaque errors.
    if (output) return output
    throw new Error(`Command failed: ${String(execError.code ?? 'unknown error')}`)
  }
}

// Execute a tool call emitted by the model.
export async function executeToolCall(
  workspaceRoot: string,
  call: ToolCall,
): Promise<string> {
  switch (call.tool) {
    case 'shell': {
      // Run shell commands inside the workspace root so the agent behaves like a coding assistant.
      return await execInWorkspace(workspaceRoot, '/usr/bin/env', [
        'bash',
        '-lc',
        call.command,
      ])
    }
    case 'read_file': {
      // Read a file as text so the model can inspect code before changing it.
      const target = resolveSafePath(workspaceRoot, call.path)
      return await readFile(target, 'utf8')
    }
    case 'write_file': {
      // Write a full file payload and create parent folders when needed.
      const target = resolveSafePath(workspaceRoot, call.path)
      await mkdir(dirname(target), { recursive: true })
      await Bun.write(target, call.content)
      return `Wrote ${relative(workspaceRoot, target)}`
    }
    case 'list_files': {
      // List the contents of a directory to help the model explore the repo structure.
      const target = resolveSafePath(workspaceRoot, call.path ?? '.')
      const items = await readdir(target, { withFileTypes: true })
      return items
        .slice(0, 200)
        .map(item => `${item.isDirectory() ? 'dir ' : 'file'} ${item.name}`)
        .join('\n')
    }
    case 'grep': {
      // Use ripgrep for fast text search across the workspace.
      const target = resolveSafePath(workspaceRoot, call.path ?? '.')
      const output = await execInWorkspace(workspaceRoot, 'rg', [
        '-n',
        call.pattern,
        target,
      ])
      return output === '(no output)' ? 'No matches' : output
    }
  }
}

// Parse all tool-call XML wrappers emitted by the model into structured actions.
export function extractToolCalls(text: string): ToolCall[] {
  const matches = [...text.matchAll(/<tool_call>([\s\S]*?)<\/tool_call>/g)]
  const calls: ToolCall[] = []

  // The model may emit multiple tool calls in a single reply, so collect them all.
  for (const match of matches) {
    const payload = match[1]?.trim()
    if (!payload) continue
    try {
      const parsed = JSON.parse(payload) as ToolCall
      calls.push(parsed)
    } catch {
      continue
    }
  }

  return calls
}

// Remove tool-call blocks before printing the visible assistant reply to the terminal.
export function stripToolCalls(text: string): string {
  return text.replace(/<tool_call>[\s\S]*?<\/tool_call>/g, '').trim()
}
