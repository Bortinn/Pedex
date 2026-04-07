import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

export type Strength = 'weak' | 'medium' | 'strong'

export type PedexConfig = {
  baseUrl: string
  approvalMode: 'manual' | 'auto'
  currentStrength: Strength
  models: Record<Strength, string>
}

// Keep the config in the project root so it is easy to inspect and edit in VS Code.
export const CONFIG_PATH = join(process.cwd(), 'pedex.config.json')

// These defaults are written on first run and can be customized later.
const DEFAULT_CONFIG: PedexConfig = {
  baseUrl: 'http://127.0.0.1:11434',
  approvalMode: 'manual',
  currentStrength: 'medium',
  models: {
    weak: 'qwen2.5-coder:7b',
    medium: 'qwen3:8b',
    strong: 'qwen2.5-coder:14b',
  },
}

// Load the saved config if it exists, otherwise create a fresh config file.
export function loadConfig(): PedexConfig {
  // First run: create the config file with safe defaults.
  if (!existsSync(CONFIG_PATH)) {
    saveConfig(DEFAULT_CONFIG)
    return DEFAULT_CONFIG
  }

  // Merge the saved file with defaults so missing keys do not break startup.
  const raw = readFileSync(CONFIG_PATH, 'utf8')
  const parsed = JSON.parse(raw) as Partial<PedexConfig>
  return {
    baseUrl: parsed.baseUrl ?? DEFAULT_CONFIG.baseUrl,
    approvalMode: parsed.approvalMode ?? DEFAULT_CONFIG.approvalMode,
    currentStrength: parsed.currentStrength ?? DEFAULT_CONFIG.currentStrength,
    models: {
      weak: parsed.models?.weak ?? DEFAULT_CONFIG.models.weak,
      medium: parsed.models?.medium ?? DEFAULT_CONFIG.models.medium,
      strong: parsed.models?.strong ?? DEFAULT_CONFIG.models.strong,
    },
  }
}

// Persist config changes made by REPL commands such as /model or /approve.
export function saveConfig(config: PedexConfig): void {
  writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n', 'utf8')
}

// Resolve the active Ollama model name from the selected strength profile.
export function resolveModel(config: PedexConfig): string {
  return config.models[config.currentStrength]
}
