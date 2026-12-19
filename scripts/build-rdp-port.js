#!/usr/bin/env node
const esbuild = require('esbuild');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const entry = path.join(root, 'scripts', 'rdp-plugin-entry.js');
const output = path.join(root, 'ports', 'integration', 'rdp-local-bridge', 'plugin.js');
const wasm = path.join(root, 'node_modules', 'ironrdp-wasm', 'pkg', 'rdp_client_bg.wasm');
const defaultTarget = 'tcp://127.0.0.1:53389';
const portManifest = fs.readFileSync(path.join(root, 'ports', 'integration', 'rdp-local-bridge', 'port.toml'), 'utf8');
const portVersion = /^version\s*=\s*"([0-9]+\.[0-9]+\.[0-9]+)"/m.exec(portManifest)?.[1];
if (!portVersion) throw new Error('RDP port version is missing from port.toml');
const usage = `Usage:
  npm run port:integration:rdp-local-bridge:build
  FPASOTERM_RDP_TARGET=tcp://host:3389 npm run port:integration:rdp-local-bridge:build

The target must be one exact tcp://host:port URL. The native bridge performs
the RDP TLS negotiation over that TCP transport when the server requires it.
The default target is ${defaultTarget}.`;

function configuredTarget(value = process.env.FPASOTERM_RDP_TARGET || defaultTarget) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('FPASOTERM_RDP_TARGET must be an exact tcp://host:port URL');
  }
  if (parsed.protocol !== 'tcp:' || !parsed.hostname || !parsed.port
    || parsed.username || parsed.password || !['', '/'].includes(parsed.pathname) || parsed.search || parsed.hash) {
    throw new Error('FPASOTERM_RDP_TARGET must be an exact tcp://host:port URL');
  }
  const port = Number(parsed.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('FPASOTERM_RDP_TARGET must use a port from 1 through 65535');
  }
  return `${parsed.protocol.slice(0, -1)}://${parsed.hostname.toLowerCase()}:${port}`;
}

function build() {
  const target = configuredTarget();
  // Identifies the actual build inputs, including uncommitted edits, without
  // falsely presenting a dirty working tree as a clean Git commit.
  const wasmBytes = fs.readFileSync(wasm);
  const buildId = crypto.createHash('sha256')
    .update(fs.readFileSync(entry)).update(fs.readFileSync(__filename))
    .update(wasmBytes).update(portVersion).update(target).digest('hex').slice(0, 16);
  esbuild.buildSync({
    entryPoints: [entry], bundle: true, format: 'iife', target: 'es2020',
    define: {
      '__FPASOTERM_RDP_WASM_BASE64__': JSON.stringify(wasmBytes.toString('base64')),
      '__FPASOTERM_RDP_TARGET__': JSON.stringify(target),
      '__FPASOTERM_RDP_VERSION__': JSON.stringify(portVersion),
      '__FPASOTERM_RDP_BUILD__': JSON.stringify(buildId),
    },
    outfile: output,
    banner: { js: `// @fpasoterm-plugin version: ${portVersion}\n// @fpasoterm-plugin build: ${buildId}\n// @fpasoterm-plugin description: Prototype RDP client using the declared local bridge.\n// @fpasoterm-plugin allowed-tcp-targets: ${target}\n// Third-party: ironrdp-wasm 1.1.0 (MIT), https://github.com/electerm/ironrdp-wasm\n// License: ports/integration/rdp-local-bridge/THIRD_PARTY_LICENSES/ironrdp-wasm-MIT.txt` },
  });
  console.log(`built RDP prototype port for ${target}`);
}
function main(args = process.argv.slice(2)) {
  if (args.length === 1 && ['--help', '-h', 'help'].includes(args[0])) {
    console.log(usage);
    return;
  }
  if (args.length > 0) {
    console.error(`Error: unsupported argument: ${args.join(' ')}`);
    console.error(`\n${usage}`);
    process.exitCode = 2;
    return;
  }
  try {
    build();
  } catch (error) {
    console.error(`Error: ${error?.message || error}`);
    console.error(`\n${usage}`);
    process.exitCode = 1;
  }
}
if (require.main === module) main();
module.exports = { build, configuredTarget, main, usage };
