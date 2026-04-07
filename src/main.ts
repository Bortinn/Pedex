import { createInterface } from 'readline/promises'
import { stdin as input, stdout as output } from 'process'
import { cwd } from 'process'
import { renderBanner } from './banner.js'
import { runAgentTurn } from './agent.js'
import {
  loadConfig,
  resolveModel,
  saveConfig,
  type PedexConfig,
  type Strength,
} from './config.js'
import { loadMemory } from './memory.js'
import { checkOllama, type ChatMessage } from './ollama.js'

// Show the built-in REPL commands available to the user.
function printHelp(): void {
  console.log(`
Commands:
  /help                      Show this help
  /status                    Show runtime status
  /model                     Show active model profile
  /model weak|medium|strong  Switch profile
  /model set <slot> <model>  Remap a profile to an Ollama model
  /approve on|off            Toggle tool approval prompts
  /quit                      Exit
`.trim())
}

// Print the current runtime configuration and local model server status.
function printStatus(config: PedexConfig, online: boolean): void {
  console.log(`workspace: ${cwd()}`)
  console.log(`base URL: ${config.baseUrl}`)
  console.log(`approval: ${config.approvalMode}`)
  console.log(`strength: ${config.currentStrength}`)
  console.log(`model: ${resolveModel(config)}`)
  console.log(`ollama: ${online ? 'reachable' : 'offline'}`)
}

// Print a direct local-runtime hint when the model server is unavailable.
function printOllamaOfflineHint(config: PedexConfig): void {
  console.log(`\nOllama is offline at ${config.baseUrl}.`)
  console.log('Start Ollama and make sure the selected model is installed before sending prompts.')
}

// Ask the user whether a tool call should be allowed in manual approval mode.
async function confirm(prompt: string, rl: ReturnType<typeof createInterface>): Promise<boolean> {
  try {
    const answer = (await rl.question(`Approve ${prompt}? [y/N] `)).trim().toLowerCase()
    return answer === 'y' || answer === 'yes'
  } catch {
    // Treat closed input as a denial so the app stays safe by default.
    return false
  }
}

// Main REPL loop for the terminal application.
async function main(): Promise<void> {
  let config = loadConfig()
  const online = await checkOllama(config.baseUrl)
  const rl = createInterface({ input, output })
  const history: ChatMessage[] = []
  const scriptedLines = input.isTTY
    ? null
    : (await Bun.stdin.text())
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean)
  let scriptedIndex = 0

  // Load saved long-term memory once at startup so Pedex already knows key facts before the first prompt.
  const memoryText = loadMemory()

  // Inject memory as a system message so it is always seen before user questions.
  if (memoryText) {
    history.push({
      role: 'system',
      content: `Saved memory:\n${memoryText}`,
    })
  }

  // Print the startup screen once when the program launches.
  console.log(renderBanner())
  console.log(`Pedex local coding agent`)
  printStatus(config, online)
  console.log(`Type /help for commands.`)

  // Keep reading commands/messages until the user exits or input closes.
  while (true) {
    let line = ''
    if (scriptedLines) {
      // Consume all piped input lines so Pedex also works in scripted runs and tests.
      if (scriptedIndex >= scriptedLines.length) break
      line = scriptedLines[scriptedIndex++] ?? ''
      console.log(`\npedex> ${line}`)
    } else {
      try {
        // Read one terminal line from the user.
        line = (await rl.question('\npedex> ')).trim()
      } catch {
        // End cleanly on EOF or closed stdin.
        break
      }
    }

    // Ignore empty lines so accidental Enter presses do not trigger model calls.
    if (!line) continue

    // Exit commands stop the REPL immediately.
    if (line === '/quit' || line === '/exit') break

    // Help command prints the available slash commands.
    if (line === '/help') {
      printHelp()
      continue
    }

    // Status command shows the current runtime state and Ollama availability.
    if (line === '/status') {
      printStatus(config, await checkOllama(config.baseUrl))
      continue
    }

    // Plain /model prints the current profile and all configured mappings.
    if (line === '/model') {
      console.log(`active: ${config.currentStrength} -> ${resolveModel(config)}`)
      console.log(`weak=${config.models.weak}`)
      console.log(`medium=${config.models.medium}`)
      console.log(`strong=${config.models.strong}`)
      continue
    }

    // /model set updates one strength slot to point at a different Ollama model.
    if (line.startsWith('/model set ')) {
      const parts = line.split(/\s+/)
      const slot = parts[2] as Strength | undefined
      const model = parts.slice(3).join(' ').trim()

      // Validate the command before writing config changes to disk.
      if (!slot || !['weak', 'medium', 'strong'].includes(slot) || !model) {
        console.log('Usage: /model set weak|medium|strong <model>')
        continue
      }

      // Save the new model mapping so future sessions reuse it.
      config.models[slot] = model
      saveConfig(config)
      console.log(`mapped ${slot} -> ${model}`)
      continue
    }

    // /model weak|medium|strong switches the active profile.
    if (line.startsWith('/model ')) {
      const slot = line.slice('/model '.length).trim() as Strength

      // Reject invalid profile names early.
      if (!['weak', 'medium', 'strong'].includes(slot)) {
        console.log('Usage: /model weak|medium|strong')
        continue
      }

      // Persist the selected strength so the next launch uses the same one.
      config.currentStrength = slot
      saveConfig(config)
      console.log(`switched to ${slot} -> ${resolveModel(config)}`)
      continue
    }

    // /approve toggles whether tool calls require confirmation.
    if (line.startsWith('/approve ')) {
      const mode = line.slice('/approve '.length).trim()

      // "on" means prompts stay enabled for safer local control.
      if (mode === 'on') {
        config.approvalMode = 'manual'
        saveConfig(config)
        console.log('approval prompts enabled')
        continue
      }

      // "off" means tools run automatically without asking.
      if (mode === 'off') {
        config.approvalMode = 'auto'
        saveConfig(config)
        console.log('approval prompts disabled')
        continue
      }

      // Invalid values get a short usage hint.
      console.log('Usage: /approve on|off')
      continue
    }

    try {
      // Fail fast with a clear message instead of letting fetch throw a vague URL/runtime error.
      if (!(await checkOllama(config.baseUrl))) {
        printOllamaOfflineHint(config)
        continue
      }

      // Any non-slash input is treated as a normal prompt for the agent.
      const result = await runAgentTurn(
        config,
        cwd(),
        history,
        line,
        async (label: string) => confirm(label, rl),
      )

      // Save both sides of the conversation so later turns have context.
      history.push({ role: 'user', content: line })
      history.push({ role: 'assistant', content: result.output })
      console.log(`\n${result.output}`)
    } catch (error) {
      // Print runtime/model errors without crashing the whole REPL.
      const message =
        error instanceof Error ? error.message : 'Unknown runtime error'
      console.error(`\nError: ${message}`)

      // Give a direct hint when the local model server is missing or unreachable.
      if (message.includes('Ollama request failed') || message.includes('fetch')) {
        printOllamaOfflineHint(config)
      }
    }
  }

  // Close the readline interface before exiting the process.
  rl.close()
}

// Start the terminal app.
await main()
