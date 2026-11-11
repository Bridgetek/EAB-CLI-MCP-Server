import { spawnSync } from 'node:child_process';
import {
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { join, resolve } from 'node:path';
import os from 'node:os';

/**
 * Auto-install / update support for Bridgetek EAB.
 *
 * The official command-line distribution lives in the Bridgetek/EAB-CLI
 * repository (https://github.com/Bridgetek/EAB-CLI): a ready-to-run package
 * containing `eab_tools.exe`, `exts/` and `dependencies/`. When the user's PC
 * has no EAB installation (or an outdated one), the MCP server can download
 * that package and unpack it into a per-user install directory, which then
 * becomes part of the normal eab_tools.exe discovery.
 */

export const EAB_CLI_REPO = 'Bridgetek/EAB-CLI';
export const EAB_CLI_REPO_URL = `https://github.com/${EAB_CLI_REPO}`;
const GITHUB_API = 'https://api.github.com';
const DEFAULT_REF = 'main';
const METADATA_FILE = '.eab-cli-install.json';
const TOOL_EXE = 'eab_tools.exe';

export interface EabCliInstallMetadata {
  repo: string;
  ref: string;
  commit: string;
  version?: string;
  installedAt: string;
  source: string;
}

export interface InstalledEabCli {
  installed: boolean;
  installDir: string;
  toolPath?: string;
  version?: string;
  commit?: string;
  ref?: string;
  installedAt?: string;
}

export interface LatestEabCli {
  ref: string;
  commit: string;
  date?: string;
  downloadUrl: string;
  source: string;
}

export interface EabInstallCheck {
  status: 'ok';
  installed: boolean;
  installDir: string;
  toolPath: string | null;
  version: string | null;
  commit: string | null;
  installedAt: string | null;
  discoveredPaths: string[];
  latest: LatestEabCli | null;
  latestError: string | null;
  updateAvailable: boolean;
  recommendation: string;
  nextStep: string;
}

export interface EabInstallResult {
  status: 'confirmation_required' | 'already_installed' | 'installed' | 'failed';
  message: string;
  installDir: string;
  toolPath?: string;
  version?: string;
  commit?: string;
  ref?: string;
  downloadedFrom?: string;
  bytes?: number;
  plan?: string[];
  nextStep?: string;
  error?: string;
}

/** Per-user install directory for the downloaded EAB CLI package. */
export function getEabCliInstallDir(): string {
  const override = process.env.EAB_CLI_INSTALL_DIR?.trim();
  if (override) {
    return resolve(override);
  }
  const localAppData = process.env.LOCALAPPDATA?.trim() || join(os.homedir(), 'AppData', 'Local');
  return join(localAppData, 'EAB-CLI');
}

function metadataPath(installDir: string): string {
  return join(installDir, METADATA_FILE);
}

function readMetadata(installDir: string): EabCliInstallMetadata | undefined {
  try {
    return JSON.parse(readFileSync(metadataPath(installDir), 'utf8')) as EabCliInstallMetadata;
  } catch {
    return undefined;
  }
}

/** Read the build version reported by `eab_tools.exe --version`. */
export function readEabToolVersion(toolPath: string): string | undefined {
  try {
    const result = spawnSync(toolPath, ['--version'], {
      encoding: 'utf8',
      timeout: 20000,
      windowsHide: true,
      shell: false,
    });
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    const match = output.match(/version[,\s]+([0-9][0-9A-Za-z.\-+]*)/i);
    return match?.[1];
  } catch {
    return undefined;
  }
}

/** Inspect the auto-installed EAB CLI package (if any). */
export function getInstalledEabCli(installDir = getEabCliInstallDir()): InstalledEabCli {
  const toolPath = join(installDir, TOOL_EXE);
  if (!existsSync(toolPath)) {
    return { installed: false, installDir };
  }
  const metadata = readMetadata(installDir);
  return {
    installed: true,
    installDir,
    toolPath,
    version: readEabToolVersion(toolPath) ?? metadata?.version,
    commit: metadata?.commit,
    ref: metadata?.ref,
    installedAt: metadata?.installedAt,
  };
}

/**
 * Resolve a GitHub token for the (private) Bridgetek/EAB-CLI repository.
 * Order: explicit argument, EAB_GITHUB_TOKEN, GITHUB_TOKEN, GH_TOKEN, `gh auth token`.
 */
export function resolveGithubToken(explicit?: string): string | undefined {
  const fromEnv =
    explicit?.trim() ||
    process.env.EAB_GITHUB_TOKEN?.trim() ||
    process.env.GITHUB_TOKEN?.trim() ||
    process.env.GH_TOKEN?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  try {
    const result = spawnSync('gh', ['auth', 'token'], {
      encoding: 'utf8',
      timeout: 15000,
      windowsHide: true,
      shell: false,
    });
    const token = (result.stdout ?? '').trim();
    return result.status === 0 && token ? token : undefined;
  } catch {
    return undefined;
  }
}

function githubHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'eab-mcp-server',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function authHint(status: number): string {
  if (status === 401 || status === 403) {
    return (
      `GitHub rejected the request (HTTP ${status}). ${EAB_CLI_REPO} is a private repository, so a token with ` +
      'repo access is required. Set EAB_GITHUB_TOKEN (or GITHUB_TOKEN / GH_TOKEN), pass `token`, or run `gh auth login`.'
    );
  }
  if (status === 404) {
    return (
      `GitHub returned 404 for ${EAB_CLI_REPO}. Either the repository/ref does not exist or the token has no access ` +
      'to this private repository. Set EAB_GITHUB_TOKEN (or GITHUB_TOKEN / GH_TOKEN), pass `token`, or run `gh auth login`.'
    );
  }
  return `GitHub request failed with HTTP ${status}.`;
}

/** Query the latest commit of the EAB-CLI repository (the shipped package). */
export async function fetchLatestEabCli(options: { token?: string; ref?: string } = {}): Promise<LatestEabCli> {
  const ref = options.ref?.trim() || DEFAULT_REF;
  const token = resolveGithubToken(options.token);
  const url = `${GITHUB_API}/repos/${EAB_CLI_REPO}/commits/${encodeURIComponent(ref)}`;
  const response = await fetch(url, { headers: githubHeaders(token), redirect: 'follow' });
  if (!response.ok) {
    throw new Error(authHint(response.status));
  }
  const payload = (await response.json()) as {
    sha?: string;
    commit?: { committer?: { date?: string }; author?: { date?: string } };
  };
  const commit = payload.sha;
  if (!commit) {
    throw new Error(`Unexpected GitHub response for ${EAB_CLI_REPO}: no commit sha.`);
  }
  return {
    ref,
    commit,
    date: payload.commit?.committer?.date ?? payload.commit?.author?.date,
    downloadUrl: `${GITHUB_API}/repos/${EAB_CLI_REPO}/zipball/${commit}`,
    source: `${EAB_CLI_REPO_URL}/tree/${ref}`,
  };
}

async function downloadArchive(url: string, token: string | undefined, destination: string): Promise<number> {
  const response = await fetch(url, { headers: githubHeaders(token), redirect: 'follow' });
  if (!response.ok || !response.body) {
    throw new Error(authHint(response.status));
  }
  await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(destination));
  try {
    return statSync(destination).size;
  } catch {
    return Number(response.headers.get('content-length') ?? 0);
  }
}

/** Extract a zip archive with bsdtar (Windows 10+), falling back to PowerShell. */
function extractArchive(archivePath: string, destination: string): void {
  mkdirSync(destination, { recursive: true });

  const tar = spawnSync('tar', ['-xf', archivePath, '-C', destination], {
    encoding: 'utf8',
    timeout: 600000,
    windowsHide: true,
    shell: false,
  });
  if (tar.status === 0) {
    return;
  }

  const ps = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${destination.replace(/'/g, "''")}' -Force`,
    ],
    { encoding: 'utf8', timeout: 600000, windowsHide: true, shell: false },
  );
  if (ps.status !== 0) {
    throw new Error(
      `Could not extract the EAB CLI archive. tar: ${(tar.stderr ?? '').trim() || 'failed'}; ` +
        `powershell: ${(ps.stderr ?? '').trim() || 'failed'}`,
    );
  }
}

/** GitHub zipballs wrap everything in a single `<owner>-<repo>-<sha>/` folder. */
function findExtractedRoot(destination: string): string {
  const entries = readdirSync(destination, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  if (entries.length === 1) {
    return join(destination, entries[0].name);
  }
  const withExe = entries.find((entry) => existsSync(join(destination, entry.name, TOOL_EXE)));
  if (withExe) {
    return join(destination, withExe.name);
  }
  throw new Error(`The downloaded EAB CLI archive did not contain a ${TOOL_EXE} package.`);
}

/** Move the freshly extracted package into the install directory. */
function replaceInstallDir(extractedRoot: string, installDir: string): void {
  mkdirSync(resolve(installDir, '..'), { recursive: true });
  const backup = `${installDir}.old-${Date.now()}`;
  const hadPrevious = existsSync(installDir);

  if (hadPrevious) {
    try {
      renameSync(installDir, backup);
    } catch {
      // Locked files (e.g. a running eab_tools.exe) — fall back to in-place copy.
      rmSync(installDir, { recursive: true, force: true });
    }
  }

  try {
    renameSync(extractedRoot, installDir);
  } catch {
    // Cross-device rename — copy instead.
    mkdirSync(installDir, { recursive: true });
    for (const entry of readdirSync(extractedRoot, { withFileTypes: true })) {
      const from = join(extractedRoot, entry.name);
      const to = join(installDir, entry.name);
      if (entry.isDirectory()) {
        rmSync(to, { recursive: true, force: true });
      }
      cpSync(from, to, { recursive: true, force: true });
    }
  }

  rmSync(backup, { recursive: true, force: true });
}

export interface InstallEabCliOptions {
  confirm?: boolean;
  force?: boolean;
  installDir?: string;
  ref?: string;
  token?: string;
}

/**
 * Download and install (or update) the EAB CLI package from Bridgetek/EAB-CLI.
 * Without `confirm: true` this only returns the plan — nothing is downloaded.
 */
export async function installEabCli(options: InstallEabCliOptions = {}): Promise<EabInstallResult> {
  const installDir = options.installDir?.trim() ? resolve(options.installDir.trim()) : getEabCliInstallDir();
  const installed = getInstalledEabCli(installDir);
  const ref = options.ref?.trim() || DEFAULT_REF;

  let latest: LatestEabCli | undefined;
  let latestError: string | undefined;
  try {
    latest = await fetchLatestEabCli({ token: options.token, ref });
  } catch (error) {
    latestError = error instanceof Error ? error.message : String(error);
  }

  const upToDate = Boolean(installed.installed && latest && installed.commit === latest.commit);
  if (installed.installed && upToDate && !options.force) {
    return {
      status: 'already_installed',
      message: `EAB CLI is already installed at ${installed.toolPath} and matches the latest ${EAB_CLI_REPO}@${ref} build.`,
      installDir,
      toolPath: installed.toolPath,
      version: installed.version,
      commit: installed.commit,
      ref: installed.ref,
    };
  }

  const plan = [
    `Download ${EAB_CLI_REPO}@${ref}${latest ? ` (${latest.commit.slice(0, 8)})` : ''} from ${EAB_CLI_REPO_URL}.`,
    `Extract eab_tools.exe, exts/ and dependencies/ into ${installDir}.`,
    installed.installed ? `Replace the existing installation (${installed.version ?? 'unknown version'}).` : 'Create a new installation.',
    'Verify the downloaded eab_tools.exe by running --version.',
  ];

  if (!options.confirm) {
    return {
      status: 'confirmation_required',
      message:
        'EAB CLI is not installed (or is outdated). Ask the user to approve the download, then call install_eab_cli again with confirm=true.',
      installDir,
      toolPath: installed.toolPath,
      version: installed.version,
      commit: installed.commit,
      ref,
      downloadedFrom: latest?.downloadUrl,
      plan,
      error: latestError,
    };
  }

  if (!latest) {
    return {
      status: 'failed',
      message: 'Could not resolve the latest EAB CLI build from GitHub.',
      installDir,
      ref,
      plan,
      error: latestError,
    };
  }

  const token = resolveGithubToken(options.token);
  const workDir = mkdtempSync(join(os.tmpdir(), 'eab-cli-install-'));
  const archivePath = join(workDir, 'eab-cli.zip');
  const extractDir = join(workDir, 'extract');

  try {
    const bytes = await downloadArchive(latest.downloadUrl, token, archivePath);
    extractArchive(archivePath, extractDir);
    const extractedRoot = findExtractedRoot(extractDir);
    const extractedExe = join(extractedRoot, TOOL_EXE);
    if (!existsSync(extractedExe)) {
      throw new Error(`The downloaded package does not contain ${TOOL_EXE}.`);
    }

    replaceInstallDir(extractedRoot, installDir);

    const toolPath = join(installDir, TOOL_EXE);
    const version = readEabToolVersion(toolPath);
    const metadata: EabCliInstallMetadata = {
      repo: EAB_CLI_REPO,
      ref: latest.ref,
      commit: latest.commit,
      version,
      installedAt: new Date().toISOString(),
      source: latest.source,
    };
    writeFileSync(metadataPath(installDir), `${JSON.stringify(metadata, null, 2)}\n`, 'utf8');

    return {
      status: 'installed',
      message: `EAB CLI ${version ?? latest.commit.slice(0, 8)} installed at ${toolPath}.`,
      installDir,
      toolPath,
      version,
      commit: latest.commit,
      ref: latest.ref,
      downloadedFrom: latest.downloadUrl,
      bytes,
      plan,
      nextStep:
        `Pass this toolPath as EAB_TOOL_PATH when preparing commands (the server already switched to the matching spec). ` +
        `Set EAB_TOOLS_PATH to make it the default for every call.`,
    };
  } catch (error) {
    return {
      status: 'failed',
      message: 'EAB CLI download/install failed.',
      installDir,
      ref,
      plan,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

/** Combined local + remote status used by the `check_eab_installation` tool. */
export async function checkEabInstallation(options: {
  installDir?: string;
  ref?: string;
  token?: string;
  checkRemote?: boolean;
  discoveredPaths?: string[];
} = {}): Promise<EabInstallCheck> {  const installDir = options.installDir?.trim() ? resolve(options.installDir.trim()) : getEabCliInstallDir();
  const installed = getInstalledEabCli(installDir);

  let latest: LatestEabCli | null = null;
  let latestError: string | null = null;
  if (options.checkRemote !== false) {
    try {
      latest = await fetchLatestEabCli({ token: options.token, ref: options.ref });
    } catch (error) {
      latestError = error instanceof Error ? error.message : String(error);
    }
  }

  const updateAvailable = Boolean(installed.installed && latest && installed.commit !== latest.commit);
  const discovered = options.discoveredPaths ?? [];

  let recommendation: string;
  let nextStep: string;
  if (!installed.installed && discovered.length > 0) {
    recommendation =
      `EAB is installed on this PC (${discovered.length} eab_tools.exe found) but not in the managed install folder ` +
      `${installDir}. The managed copy is what install_eab_cli keeps up to date.`;
    nextStep =
      'Use the discovered eab_tools.exe, or call install_eab_cli with confirm=true to download the latest EAB from ' +
      `${EAB_CLI_REPO_URL} into ${installDir}.`;
  } else if (!installed.installed) {
    recommendation = `EAB is not installed on this PC. Install it from ${EAB_CLI_REPO_URL}.`;
    nextStep = 'Call install_eab_cli with confirm=true (after the user approves) to download and unpack EAB.';
  } else if (updateAvailable) {
    recommendation = `EAB ${installed.version ?? ''} is installed but a newer ${EAB_CLI_REPO}@${latest?.ref} build is available.`.trim();
    nextStep = 'Call install_eab_cli with confirm=true to update to the latest build.';
  } else {
    recommendation = `EAB ${installed.version ?? ''} is installed and up to date.`.trim();
    nextStep = 'Use the eab_* tools directly.';
  }

  return {
    status: 'ok',
    installed: installed.installed,
    installDir,
    toolPath: installed.toolPath ?? null,
    version: installed.version ?? null,
    commit: installed.commit ?? null,
    installedAt: installed.installedAt ?? null,
    discoveredPaths: options.discoveredPaths ?? [],
    latest,
    latestError,
    updateAvailable,
    recommendation,
    nextStep,
  };
}