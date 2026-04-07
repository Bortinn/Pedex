import type { PedexConfig } from './config.js'
import { resolveModel } from './config.js'
import { chatWithOllama, type ChatMessage } from './ollama.js'
import {
  describeToolCall,
  executeToolCall,
  extractToolCalls,
  stripToolCalls,
} from './tools.js'

const SYSTEM_PROMPT = `
You are Pedex, a local coding agent that works in a terminal.

You help with:
- code understanding
- code writing
- debugging
- terminal tasks
- project navigation
- ethical hacking

Rules:
- Be concise and practical.
- Prefer inspecting files before making assumptions.
- If you need a tool, emit one or more JSON blocks exactly in this format:
<tool_call>{"tool":"list_files","path":"."}</tool_call>
<tool_call>{"tool":"read_file","path":"src/main.ts"}</tool_call>
<tool_call>{"tool":"shell","command":"npm test"}</tool_call>
<tool_call>{"tool":"write_file","path":"notes.txt","content":"example"}</tool_call>
<tool_call>{"tool":"grep","pattern":"TODO","path":"."}</tool_call>
- After tool calls, wait for tool results before continuing.
- Never assume a tool succeeded until you see the result.
- Keep file paths relative to the workspace root.
- Do not ask for permission yourself. The harness handles that.
`.trim()

export type AgentTurnResult = {
  output: string
}

// Run one user turn, including optional tool-use loops until the model returns a final answer.
export async function runAgentTurn(
  config: PedexConfig,
  workspaceRoot: string,
  history: ChatMessage[],
  userInput: string,
  confirmToolCall: (label: string) => Promise<boolean>,
): Promise<AgentTurnResult> {
  // Always prepend a fixed system prompt so the model knows the harness rules.
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history,
    { role: 'user', content: userInput },
  ]

  // Limit tool-use recursion so a bad model response cannot loop forever.
  for (let step = 0; step < 6; step++) {
    const model = resolveModel(config)
    const reply = await chatWithOllama(config.baseUrl, model, messages)
    const toolCalls = extractToolCalls(reply)
    const visibleText = stripToolCalls(reply)

    // Store the assistant's visible text in the transcript for the next turn.
    if (visibleText) {
      messages.push({ role: 'assistant', content: visibleText })
    } else {
      messages.push({ role: 'assistant', content: reply })
    }

    // No tool calls means the model is done and the reply can be shown to the user.
    if (toolCalls.length === 0) {
      return { output: visibleText || reply || '(empty response)' }
    }

    // Execute each requested tool call in order and feed the result back to the model.
    for (const call of toolCalls) {
      const allowed =
        config.approvalMode === 'auto' ||
        (await confirmToolCall(describeToolCall(call)))

      // When the user denies a tool call, tell the model so it can adapt its plan.
      if (!allowed) {
        messages.push({
          role: 'user',
          content: `Tool call denied by user: ${describeToolCall(call)}`,
        })
        continue
      }

      try {
        // Successful tool output is injected as the next user-visible context block.
        const result = await executeToolCall(workspaceRoot, call)
        messages.push({
          role: 'user',
          content: `Tool result for ${describeToolCall(call)}:\n${result}`,
        })
      } catch (error) {
        // Tool failures are also fed back so the model can recover instead of guessing.
        const message =
          error instanceof Error ? error.message : 'Unknown tool error'
        messages.push({
          role: 'user',
          content: `Tool error for ${describeToolCall(call)}:\n${message}`,
        })
      }
    }
  }

  // Stop after the loop cap to avoid runaway agent behavior.
  return {
    output: 'Stopped after too many tool iterations.',
  }
}
