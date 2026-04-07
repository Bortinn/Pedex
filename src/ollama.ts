export type ChatMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
}

// Send the current conversation to the local Ollama server and return the text reply.
export async function chatWithOllama(
  baseUrl: string,
  model: string,
  messages: ChatMessage[],
): Promise<string> {
  // Use Ollama's chat endpoint so the harness can preserve conversation history.
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      stream: false,
      messages,
      options: {
        temperature: 0.2,
      },
    }),
  })

  // Surface server errors directly because model startup/config problems are common locally.
  if (!response.ok) {
    const text = await response.text()
    throw new Error(`Ollama request failed: ${response.status} ${text}`)
  }

  // Ollama returns the assistant reply inside message.content.
  const data = await response.json() as {
    message?: {
      content?: string
    }
  }

  return data.message?.content?.trim() ?? ''
}

// Quick health check used by /status and startup messaging.
export async function checkOllama(baseUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/api/tags`)
    return response.ok
  } catch {
    return false
  }
}
