import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

type MemoryFile = {
  user?: {
    name?: string
  }
  assistant?: {
    name?: string
  }
}

// Load memory.json from the project root and turn it into a short system-facing text block.
export function loadMemory(): string | null {
  // Keep the memory file in the project root so it is easy to inspect manually.
  const memoryPath = join(process.cwd(), 'memory.json')

  // If the file does not exist yet, simply start without memory.
  if (!existsSync(memoryPath)) return null

  // Parse the JSON file so Pedex can read structured user/assistant identity fields.
  const raw = readFileSync(memoryPath, 'utf8')
  const data = JSON.parse(raw) as MemoryFile
  const lines: string[] = []

  // Add the user's name if it has been saved.
  if (data.user?.name) {
    lines.push(`The user's name is ${data.user.name}.`)
  }

  // Add the assistant's own identity if it has been saved.
  if (data.assistant?.name) {
    lines.push(`Your name is ${data.assistant.name}.`)
  }

  // If there is no usable structured memory, return null so nothing is injected.
  if (lines.length === 0) return null

  // Join all memory facts into one compact system message.
  return lines.join('\n')
}
