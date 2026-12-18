#!/usr/bin/env node

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const portsRoot = path.join(root, 'ports');
const indexPath = path.join(root, 'INDEX');

// INDEX points at immutable reviewed source commits, rather than mutable main.
// Add a new current entry only after its port-source commit is available.
const stableHistory: Record<string, { revision: string; previousVersion: string; previousRevision: string }> = {
  'integration/terminal-browser-helper': {
    revision: '648f1cb1e0e17a8175002a1556368bf972e6e69d', previousVersion: '1.1.14', previousRevision: '34d1b3fb554e06c8fb51b48d5f9fa63d0cf12b4b',
  },
  'integration/novnc-local-bridge': {
    revision: '68156e024482928e6bcfbf4a173227e8b70f7015', previousVersion: '1.0.6', previousRevision: '967a47f80c96030434ab185480a32701665f743c',
  },
  'integration/rdp-local-bridge': {
    revision: '68156e024482928e6bcfbf4a173227e8b70f7015', previousVersion: '0.1.2', previousRevision: '1ced046834a8f0f9c0aadc0f5032430e4f148074',
  },
  'integration/sync-tools': {
    revision: 'c72b0c91d19cdbc1a3318f7f0f14485423eb4c70', previousVersion: '1.0.0', previousRevision: 'c72b0c91d19cdbc1a3318f7f0f14485423eb4c70',
  },
};

type Port = Record<string, string> & {
  directory: string;
  manifestPath: string;
};

// Reads the small, intentionally restricted TOML metadata format used by a port.
function readPort(portDirectory: string): Port {
  const manifestPath = path.join(portDirectory, 'port.toml');
  const text = fs.readFileSync(manifestPath, 'utf8');
  const values: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z][A-Za-z0-9]*)\s*=\s*"([^"]*)"\s*$/);
    if (match) {
      values[match[1]] = match[2];
      continue;
    }
    const integerMatch = line.match(/^([A-Za-z][A-Za-z0-9]*)\s*=\s*([0-9]+)\s*$/);
    if (integerMatch) {
      values[integerMatch[1]] = integerMatch[2];
    }
  }
  return { ...values, directory: portDirectory, manifestPath };
}

// Finds every checked-in port manifest below the ports root.
function discoverPorts(directory: string = portsRoot): Port[] {
  const ports: Port[] = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      ports.push(...discoverPorts(entryPath));
    } else if (entry.isFile() && entry.name === 'port.toml') {
      ports.push(readPort(path.dirname(entryPath)));
    }
  }
  return ports.sort((left, right) => left.id.localeCompare(right.id));
}

// Rejects malformed port metadata before catalog and compatibility operations use it.
function validatePort(port: Port): void {
  const relativeDirectory = path.relative(portsRoot, port.directory).replaceAll(path.sep, '/');
  if (!port.id || port.id !== relativeDirectory) {
    throw new Error(`${port.manifestPath}: id must match ${relativeDirectory}`);
  }
  if (!port.name || !port.version || !port.description || !port.author || !port.license || !port.minFpasotermVersion) {
    throw new Error(`${port.manifestPath}: required port metadata is missing`);
  }
  if (/[\r\n@]/.test(port.author)) {
    throw new Error(`${port.manifestPath}: author must be a public name or GitHub account, not an email address`);
  }
  if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(port.version)) {
    throw new Error(`${port.manifestPath}: version must use major.minor.patch`);
  }
  if (!port.source || !/\.([jt]s)$/.test(port.source) || path.basename(port.source) !== port.source) {
    throw new Error(`${port.manifestPath}: source must be a local .js or .ts file name`);
  }
  if (port.maxSourceBytes && (!/^[0-9]+$/.test(port.maxSourceBytes)
    || !Number.isSafeInteger(Number(port.maxSourceBytes))
    || Number(port.maxSourceBytes) < 1024 * 1024
    || Number(port.maxSourceBytes) > 8 * 1024 * 1024)) {
    throw new Error(`${port.manifestPath}: maxSourceBytes must be an integer from 1048576 to 8388608`);
  }
  if (!port.installPath || !/\.([jt]s)$/.test(port.installPath) || path.isAbsolute(port.installPath)) {
    throw new Error(`${port.manifestPath}: installPath must be a relative .js or .ts path`);
  }
  const sourcePath = path.join(port.directory, port.source);
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`${port.manifestPath}: source file ${port.source} does not exist`);
  }
  if (!fs.existsSync(path.join(port.directory, 'README.md'))) {
    throw new Error(`${port.manifestPath}: README.md does not exist`);
  }
  const installPath = path.normalize(port.installPath);
  if (installPath.startsWith(`..${path.sep}`) || installPath === '..') {
    throw new Error(`${port.manifestPath}: installPath must not escape User/plugins`);
  }
  const source = fs.readFileSync(sourcePath, 'utf8');
  if (!source.includes(`@fpasoterm-plugin version: ${port.version}`)) {
    throw new Error(`${port.manifestPath}: plugin version header must match port.version`);
  }
  if (!source.includes('window.fpasotermPluginApi')) {
    throw new Error(`${port.manifestPath}: plugin source must use window.fpasotermPluginApi`);
  }
}

function printUsage() {
  console.log(`Usage:
  npm run ports -- list
  npm run ports -- index [--check]
  npm run ports -- sync
  npm run ports -- search <query>
  npm run ports -- info <category/name>
  npm run ports -- check
  npm run ports -- compat [category/name[,category/name...]|all] [--fpasoterm <command>]
  npm run ports -- --help
`);
}

// Produces the public, portable metadata catalog consumed by tools and reviewers.
function portIndex() {
  return discoverPorts().map((port) => {
    validatePort(port);
    const fields = [
      port.id,
      port.name,
      port.version,
      port.author,
      port.description,
      port.license,
      port.minFpasotermVersion,
      port.installPath,
    ];
    if (fields.some((value) => /[|\r\n]/.test(value))) {
      throw new Error(`${port.manifestPath}: INDEX fields must not contain | or line breaks`);
    }
    return {
      id: port.id,
      name: port.name,
      version: port.version,
      author: port.author,
      description: port.description,
      license: port.license,
      minFpasotermVersion: port.minFpasotermVersion,
      installPath: port.installPath,
    };
  });
}

// Uses a BSD Ports-style line-oriented format to keep the catalog compact.
function serializedPortIndex() {
  return portIndex().map((port) => {
    const history = stableHistory[port.id] || {
      revision: 'b525c5ef42ae140300363f4fb6be0dae8c6b189b',
      previousVersion: port.version,
      previousRevision: 'e9e6c20e114da9d3d82e42ec1cf170c6eb3767d4',
    };
    return [
    port.id,
    port.name,
    port.version,
    port.author,
    port.description,
    port.license,
    port.minFpasotermVersion,
    port.installPath,
    history.revision,
    history.previousVersion,
    history.previousRevision,
  ].join('|');
  }).join('\n') + '\n';
}

// Reads the compact local catalog that `sync` and `index` have already validated.
function readPortIndex() {
  if (!fs.existsSync(indexPath)) {
    throw new Error('INDEX does not exist; run: npm run ports -- sync');
  }
  return fs.readFileSync(indexPath, 'utf8').split(/\r?\n/).filter(Boolean).map((line, number) => {
    const fields = line.split('|');
    if (fields.length !== 11 || fields.some((field) => !field)) {
      throw new Error(`${indexPath}:${number + 1}: malformed INDEX record`);
    }
    const [id, name, version, author, description, license, minFpasotermVersion, installPath] = fields;
    return { id, name, version, author, description, license, minFpasotermVersion, installPath };
  });
}

// Writes the checked-in catalog after all manifests have passed validation.
function writePortIndex() {
  fs.writeFileSync(indexPath, serializedPortIndex());
  console.log(`wrote ${indexPath}`);
}

// Git may check INDEX out with CRLF on Windows even though generation uses LF.
function normalizeIndexLineEndings(text) {
  return text.replace(/\r\n?/g, '\n');
}

// Rejects a stale checked-in catalog in CI before contributors publish a port change.
function assertPortIndexCurrent() {
  if (!fs.existsSync(indexPath)
    || normalizeIndexLineEndings(fs.readFileSync(indexPath, 'utf8')) !== serializedPortIndex()) {
    throw new Error('INDEX is stale; run: npm run ports -- index');
  }
  console.log(`INDEX contains ${portIndex().length} ports`);
}

// Updates only the current Git checkout; plugin files are never copied or run here.
function syncCheckout() {
  const result = childProcess.spawnSync('git', ['pull', '--ff-only'], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    const detail = result.error?.message || `exit status ${result.status}`;
    throw new Error(`could not sync the Git checkout: ${detail}`);
  }
  assertPortIndexCurrent();
  console.log('synced checkout; review changes, then use fpasoterm --plugin-install <id> --plugin-ports-dir .');
}

function selectPort(id) {
  const port = discoverPorts().find((candidate) => candidate.id === id);
  if (!port) {
    throw new Error(`unknown port: ${id}`);
  }
  validatePort(port);
  return port;
}

// Parses comma-separated IDs and removes duplicates while preserving command order.
function selectPorts(selectors, allowAll = false) {
  const identifiers = [...new Set(String(selectors).split(',').map((value) => value.trim()).filter(Boolean))];
  if (identifiers.length === 0) {
    throw new Error('at least one port ID is required');
  }
  if (identifiers.includes('all')) {
    if (!allowAll || identifiers.length !== 1) {
      throw new Error("'all' must be used alone with compat");
    }
    return discoverPorts();
  }
  return identifiers.map(selectPort);
}

function listPorts() {
  for (const port of discoverPorts()) {
    validatePort(port);
    console.log(`${port.id}\t${port.version}\t${port.author}\t${port.description}`);
  }
}

// Searches the generated local INDEX, then returns the matching local port recipes.
function searchPorts(query) {
  assertPortIndexCurrent();
  const needle = query.toLocaleLowerCase();
  const localPorts = new Map(discoverPorts().map((port) => [port.id, port]));
  return readPortIndex()
    .filter((port) => [port.id, port.name, port.author, port.description]
      .some((value) => value.toLocaleLowerCase().includes(needle)))
    .map((entry) => {
      const port = localPorts.get(entry.id);
      if (!port) {
        throw new Error(`INDEX references a missing local port: ${entry.id}`);
      }
      return port;
    });
}

function printPorts(ports) {
  for (const port of ports) {
    validatePort(port);
    console.log(`${port.id}\t${port.version}\t${port.author}\t${port.description}`);
  }
}

const terminalStyle = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
  yellow: '\x1b[33m',
};

// Renders the small README subset used by ports without requiring a Markdown dependency.
function formatMarkdownForTerminal(markdown) {
  let fencedCode = false;
  return markdown.replace(/\r\n?/g, '\n').split('\n').map((line) => {
    if (/^```/.test(line)) {
      fencedCode = !fencedCode;
      return fencedCode ? `${terminalStyle.dim}--- code ---${terminalStyle.reset}` : `${terminalStyle.dim}------------${terminalStyle.reset}`;
    }
    if (fencedCode) {
      return `${terminalStyle.yellow}${line}${terminalStyle.reset}`;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      return `${terminalStyle.bold}${terminalStyle.cyan}${heading[2]}${terminalStyle.reset}`;
    }
    return line
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, `$1 ${terminalStyle.dim}<$2>${terminalStyle.reset}`)
      .replace(/\*\*([^*]+)\*\*/g, `${terminalStyle.bold}$1${terminalStyle.reset}`)
      .replace(/`([^`]+)`/g, `${terminalStyle.yellow}$1${terminalStyle.reset}`);
  }).join('\n').trimEnd();
}

// Prints public port metadata and its human-oriented README without reading plugin source.
function printPortInfo(port) {
  validatePort(port);
  const readmePath = path.join(port.directory, 'README.md');
  const relativeReadmePath = path.relative(root, readmePath).replaceAll(path.sep, '/');
  console.log(`${terminalStyle.bold}${port.id}${terminalStyle.reset}`);
  console.log(`name: ${port.name}`);
  console.log(`version: ${port.version}`);
  console.log(`author: ${port.author}`);
  console.log(`license: ${port.license}`);
  console.log(`requires fpasoterm: >= ${port.minFpasotermVersion}`);
  console.log(`install path: ${port.installPath}`);
  console.log(`readme: ${relativeReadmePath}\n`);
  console.log(formatMarkdownForTerminal(fs.readFileSync(readmePath, 'utf8')));
}

// Finds Windows command wrappers explicitly instead of relying on shell:true.
function resolveWindowsCommand(command: string, environment = process.env): string {
  if (path.extname(command) || command.includes('/') || command.includes('\\')) {
    return command;
  }
  const pathEntries = [environment.Path, environment.PATH]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .flatMap((value) => value.split(';'));
  const directories = [
    process.cwd(),
    environment.APPDATA && path.join(environment.APPDATA, 'npm'),
    environment.USERPROFILE && path.join(environment.USERPROFILE, '.local', 'bin'),
    ...pathEntries,
  ].filter((value): value is string => typeof value === 'string' && value.length > 0)
    .map((value) => value.replace(/^"|"$/g, ''));
  for (const extension of ['.cmd', '.exe', '.bat', '']) {
    for (const directory of directories) {
      const candidate = path.join(directory, `${command}${extension}`);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return command;
}

// Quotes one argv component for cmd.exe when a Windows .cmd/.bat wrapper is selected.
function quoteWindowsCommandArgument(value: string): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

// Builds a shell-free child-process invocation for native executables and Windows wrappers.
function fpasotermInvocation(command: string, args: string[], platform = process.platform, environment = process.env) {
  const resolved = platform === 'win32' ? resolveWindowsCommand(command, environment) : command;
  if (platform === 'win32' && /\.(?:cmd|bat)$/i.test(resolved)) {
    // Release artifacts ship fpasoterm.cmd beside fpasoterm.exe. Prefer the
    // native executable so cmd.exe does not reinterpret relative path arguments.
    const nativeExecutable = resolved.replace(/\.(?:cmd|bat)$/i, '.exe');
    if (fs.existsSync(nativeExecutable)) {
      return { command: nativeExecutable, args };
    }
    const commandLine = [resolved, ...args].map(quoteWindowsCommandArgument).join(' ');
    return {
      command: environment.ComSpec || 'cmd.exe',
      args: ['/d', '/s', '/c', commandLine],
    };
  }
  return { command: resolved, args };
}

// Compares stable major.minor.patch versions used by the port compatibility field.
function compareVersions(left, right) {
  const parse = (value) => value.split('.').map((part) => Number.parseInt(part, 10));
  const leftParts = parse(left);
  const rightParts = parse(right);
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] !== rightParts[index]) {
      return leftParts[index] - rightParts[index];
    }
  }
  return 0;
}

function parseFpasotermVersion(output) {
  const match = output.match(/fpasoterm\s+(\d+\.\d+\.\d+)/i);
  if (!match) {
    throw new Error('cannot determine fpasoterm version from --version output');
  }
  return match[1];
}

// Reads the application version from an installed binary or fpasoterm.cmd wrapper.
function readFpasotermVersion(command = 'fpasoterm') {
  const invocation = fpasotermInvocation(command, ['--version']);
  const result = childProcess.spawnSync(invocation.command, invocation.args, {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    const detail = result.error?.message || result.stderr?.trim() || `exit status ${result.status}`;
    const hint = process.platform === 'win32'
      ? ' Specify the installed wrapper explicitly, for example: --fpasoterm C:\\path\\to\\fpasoterm.cmd'
      : '';
    throw new Error(`cannot run ${command} --version: ${detail}.${hint}`);
  }
  try {
    return parseFpasotermVersion(`${result.stdout}\n${result.stderr}`);
  } catch {
    throw new Error(`cannot determine fpasoterm version from ${command} --version output`);
  }
}

function assertCompatible(port, fpasotermVersion) {
  validatePort(port);
  if (compareVersions(fpasotermVersion, port.minFpasotermVersion) < 0) {
    throw new Error(`${port.id} requires fpasoterm >= ${port.minFpasotermVersion}; found ${fpasotermVersion}`);
  }
}

function checkCompatibility(ports, command) {
  const fpasotermVersion = readFpasotermVersion(command);
  for (const port of ports) {
    assertCompatible(port, fpasotermVersion);
    console.log(`compatible ${port.id}\tfpasoterm ${fpasotermVersion}\trequires >= ${port.minFpasotermVersion}`);
  }
  return fpasotermVersion;
}

function readFpasotermCommand(arguments_) {
  const commandIndex = arguments_.indexOf('--fpasoterm');
  if (commandIndex === -1) {
    return 'fpasoterm';
  }
  const command = arguments_[commandIndex + 1] || '';
  if (!command) {
    throw new Error('--fpasoterm requires a command path');
  }
  return command;
}

function main() {
  const [command, firstArgument, ...remaining] = process.argv.slice(2);
  if (command === '--help' || command === '-h') {
    printUsage();
    return 0;
  }
  const optionOnlyCommand = command === 'compat' && firstArgument?.startsWith('--');
  const identifier = optionOnlyCommand ? undefined : firstArgument;
  const rest = optionOnlyCommand ? [firstArgument, ...remaining] : remaining;
  if (command === 'list') {
    listPorts();
  } else if (command === 'sync' && !firstArgument) {
    syncCheckout();
  } else if (command === 'index') {
    if (firstArgument && firstArgument !== '--check') {
      throw new Error('index accepts only --check');
    }
    if (firstArgument === '--check') {
      assertPortIndexCurrent();
    } else {
      writePortIndex();
    }
  } else if (command === 'search' && identifier) {
    const matches = searchPorts(identifier);
    printPorts(matches);
    if (matches.length === 0) {
      return 1;
    }
  } else if (command === 'info' && identifier && rest.length === 0) {
    printPortInfo(selectPort(identifier));
  } else if (command === 'check') {
    discoverPorts().forEach(validatePort);
    console.log(`checked ${discoverPorts().length} ports`);
  } else if (command === 'compat') {
    const ports = !identifier ? discoverPorts() : selectPorts(identifier, true);
    checkCompatibility(ports, readFpasotermCommand(rest));
  } else {
    printUsage();
    return command ? 2 : 0;
  }
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`fpasoterm-plugins: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = {
  assertCompatible,
  checkCompatibility,
  compareVersions,
  discoverPorts,
  fpasotermInvocation,
  portIndex,
  readPortIndex,
  normalizeIndexLineEndings,
  serializedPortIndex,
  assertPortIndexCurrent,
  syncCheckout,
  printPorts,
  printPortInfo,
  formatMarkdownForTerminal,
  parseFpasotermVersion,
  readFpasotermVersion,
  searchPorts,
  selectPort,
  selectPorts,
  validatePort,
};
