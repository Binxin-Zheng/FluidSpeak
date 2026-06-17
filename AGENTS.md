# Agent Notes

## Local Server Verification

- Avoid launching long-running dev servers with `cmd /c start /b`, shell redirection, or nested `cmd.exe /c` wrappers from tool calls. These can keep stdio handles attached and cause the shell tool to hang while the server keeps running.
- Avoid using `System.Diagnostics.ProcessStartInfo` through `cmd.exe` for foreground server commands unless stdio detachment is proven. It can still inherit captured handles and block the tool.
- For FastAPI backend QA, prefer in-process tests with `fastapi.testclient.TestClient` for `/health` and WebSocket smoke tests. This avoids binding ports and is more reliable in this workspace.
- If a real persistent dev server is required, use a tool/session intended for long-running processes, or run it with an explicit short timeout only for startup validation.
- Keep commands simple and fully quoted. Do not compose fragile Windows background-launch commands with unmatched quotes, redirection, and shell control operators.
