@echo off
rem ============================================================================
rem  eab-mcp-server.cmd — Windows bootstrap for the EAB MCP server.
rem
rem  Finds a Node.js runtime and runs eab-mcp-launcher.mjs with it. Works on any
rem  machine; there is NO hardcoded user/profile path here. Node is located in
rem  this order:
rem    1. %EAB_MCP_NODE%          (explicit override, if set)
rem    2. node on PATH            (Node.js 18+ installed)
rem    3. Node bundled with the OpenAI Codex runtime
rem    4. %ProgramFiles%\nodejs\node.exe
rem
rem  The launcher then resolves the server bundle + spec dynamically and spawns
rem  the server with stdio inherited (MCP JSON-RPC passes straight through).
rem ============================================================================
setlocal EnableExtensions

set "NODE="

if defined EAB_MCP_NODE (
  if exist "%EAB_MCP_NODE%" set "NODE=%EAB_MCP_NODE%"
)

if not defined NODE (
  for /f "delims=" %%N in ('where node 2^>nul') do if not defined NODE set "NODE=%%N"
)

if not defined NODE (
  rem Newest node.exe shipped with the Codex runtime (sorted by date, last = newest).
  for /f "delims=" %%N in ('dir /b /s /od "%LOCALAPPDATA%\OpenAI\Codex\runtimes\node.exe" 2^>nul') do set "NODE=%%N"
)

if not defined NODE (
  if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
)

if not defined NODE (
  echo [eab-mcp-server] ERROR: Node.js not found. Install Node.js 18+ or set EAB_MCP_NODE. 1>&2
  exit /b 1
)

"%NODE%" "%~dp0eab-mcp-launcher.mjs" %*
exit /b %ERRORLEVEL%
