const BLUE = '\x1b[38;5;39m'
const RESET = '\x1b[0m'

// Render the startup banner shown when the terminal app boots.
export function renderBanner(): string {
  return `${BLUE}
██████╗ ███████╗██████╗ ███████╗██╗  ██╗
██╔══██╗██╔════╝██╔══██╗██╔════╝╚██╗██╔╝
██████╔╝█████╗  ██║  ██║█████╗   ╚███╔╝
██╔═══╝ ██╔══╝  ██║  ██║██╔══╝   ██╔██╗
██║     ███████╗██████╔╝███████╗██╔╝ ██╗
╚═╝     ╚══════╝╚═════╝ ╚══════╝╚═╝  ╚═╝
${RESET}`
}
