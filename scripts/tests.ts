const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
assert.equal(packageJson.scripts['port:integration:rdp-local-bridge:help'], 'node scripts/build-rdp-port.js --help');
assert.equal(packageJson.scripts['port:integration:novnc-local-bridge:help'], 'node scripts/build-novnc-port.js --help');
const rdpBuildSource = fs.readFileSync(path.join(root, 'scripts', 'build-rdp-port.js'), 'utf8');
assert.match(rdpBuildSource, /FPASOTERM_RDP_TARGET=tcp:\/\/host:3389/);
assert.match(rdpBuildSource, /parsed\.protocol !== 'tcp:'/);
assert.doesNotMatch(rdpBuildSource, /\['tcp:', 'tls:'\]/);
assert.match(fs.readFileSync(path.join(root, 'scripts', 'build-novnc-port.js'), 'utf8'), /novnc-local-bridge:configure -- tcp:\/\/host:port/);
assert.match(fs.readFileSync(path.join(root, 'scripts', 'build-novnc-port.js'), 'utf8'), /Safe default after reset: \$\{defaultTarget\}/);
assert.match(fs.readFileSync(path.join(root, 'scripts', 'build-novnc-port.js'), 'utf8'), /Currently configured target: \$\{target\}/);
assert.match(fs.readFileSync(path.join(root, 'scripts', 'build-novnc-port.js'), 'utf8'), /Vine Server example:[\s\S]*--rfb-3\.3/);
assert.match(fs.readFileSync(path.join(root, 'scripts', 'build-novnc-port.js'), 'utf8'), /Currently configured RFB mode: \$\{rfbMode\}/);
assert.match(fs.readFileSync(path.join(root, 'scripts', 'build-novnc-port.js'), 'utf8'), /const defaultTarget = 'tcp:\/\/127\.0\.0\.1:53390'/);
const portsApi = require('./ports');
const portsSource = fs.readFileSync(path.join(root, 'scripts', 'ports.ts'), 'utf8');
assert.doesNotMatch(portsSource, /command === 'install'/);
assert.doesNotMatch(portsSource, /command === 'update'/);
assert.doesNotMatch(portsSource, /command === 'uninstall'/);
const ports = portsApi.discoverPorts();
assert.equal(portsApi.readPortIndex().length, 18);
for (const identifier of [
  'appearance/amber',
  'terminal/hello',
  'terminal/welcome-banner',
  'terminal/status-banner',
  'terminal/theme',
  'appearance/teal',
  'appearance/high-contrast',
  'integration/doom-wad-inspector',
  'integration/doom-wasm-local',
  'integration/youtube-web-panel',
  'integration/novnc-local-bridge',
  'productivity/git-status',
  'productivity/plugin-search',
  'productivity/clipboard-translate',
  'productivity/session-marker',
  'integration/rdp-local-bridge',
  'integration/terminal-browser-helper',
  'integration/sync-tools',
]) {
  assert.ok(ports.some((port) => port.id === identifier));
}

const welcomeBanner = portsApi.selectPort('terminal/welcome-banner');
assert.deepEqual(
  portsApi.selectPorts('terminal/hello,terminal/welcome-banner').map((port) => port.id),
  ['terminal/hello', 'terminal/welcome-banner'],
);
assert.equal(portsApi.selectPorts('all', true).length, 18);
assert.throws(() => portsApi.selectPorts('all,terminal/hello', true), /must be used alone/);
assert.deepEqual(
  portsApi.searchPorts('WELCOME').map((port) => port.id),
  ['terminal/welcome-banner'],
);
assert.equal(portsApi.searchPorts('banner').length, 2);
assert.deepEqual(portsApi.searchPorts('session').map((port) => port.id), [
  'productivity/session-marker',
]);
assert.deepEqual(portsApi.searchPorts('search').map((port) => port.id), ['productivity/plugin-search']);
assert.deepEqual(portsApi.searchPorts('translate').map((port) => port.id), ['productivity/clipboard-translate']);
assert.deepEqual(portsApi.searchPorts('doom').map((port) => port.id), [
  'integration/doom-wad-inspector',
  'integration/doom-wasm-local',
]);
assert.equal(portsApi.searchPorts('oyoguhito').length, 18);
assert.deepEqual(portsApi.searchPorts('terminal-browser').map((port) => port.id), [
  'integration/terminal-browser-helper',
]);
const terminalBrowserHelperSource = fs.readFileSync(
  path.join(root, 'ports', 'integration', 'terminal-browser-helper', 'plugin.ts'),
  'utf8',
);
assert.match(terminalBrowserHelperSource, /api\.insertTerminalText/);
assert.match(terminalBrowserHelperSource, /api\.capabilities\.terminalGraphics/);
assert.match(terminalBrowserHelperSource, /terminal-browser is blocked because this fpasoterm build has no safe terminal graphics renderer/);
assert.match(terminalBrowserHelperSource, /terminal-browser open/);
assert.match(terminalBrowserHelperSource, /1006l.*1016l.*1003l.*1002l.*1000l.*1004l.*2004l.*1049l/);
assert.match(terminalBrowserHelperSource, /trapped post-exit terminal recovery/);
assert.match(terminalBrowserHelperSource, /TERMINAL_BROWSER_PRESENT=full/);
assert.match(terminalBrowserHelperSource, /PIXEL_FPS=15/);
assert.match(terminalBrowserHelperSource, /PIXEL_FPS=5/);
assert.match(terminalBrowserHelperSource, /HERDR_PANE_ID/);
assert.match(terminalBrowserHelperSource, /--split right --size 0\.45/);
assert.match(terminalBrowserHelperSource, /Herdr split-pane launch/);
assert.doesNotMatch(terminalBrowserHelperSource, /terminal_browser_fps=1/);
assert.match(terminalBrowserHelperSource, /SOMMELIER_VERSION/);
assert.match(terminalBrowserHelperSource, /WAYLAND_DISPLAY= XDG_SESSION_TYPE=x11/);
assert.match(terminalBrowserHelperSource, /trap terminal_browser_cleanup EXIT/);
assert.doesNotMatch(terminalBrowserHelperSource, /HERDR_PANE_ID[\s\S]{0,300}false/);
assert.match(terminalBrowserHelperSource, /`\$\{cleanup\}; trap terminal_browser_cleanup EXIT/);
assert.match(terminalBrowserHelperSource, /stty sane/);
assert.doesNotMatch(terminalBrowserHelperSource, /TERMINAL_BROWSER_DISABLE_GPU/);
assert.match(terminalBrowserHelperSource, /Ctrl\+Q to return/);
assert.match(terminalBrowserHelperSource, /title-bar − \/ Zoom \/ ＋ controls/);
assert.doesNotMatch(terminalBrowserHelperSource, /terminal-browser-helper\.zoom-/);
assert.match(terminalBrowserHelperSource, /url\.protocol !== 'http:' && url\.protocol !== 'https:'/);
assert.doesNotMatch(terminalBrowserHelperSource, /openWebPanel|fetch\s*\(/);
assert.doesNotThrow(() => new Function(terminalBrowserHelperSource));
const doomWadInspectorSource = fs.readFileSync(
  path.join(root, 'ports', 'integration', 'doom-wad-inspector', 'plugin.ts'),
  'utf8',
);
assert.match(doomWadInspectorSource, /selectLocalAsset/);
assert.match(doomWadInspectorSource, /maxBytes: 64 \* 1024 \* 1024/);
assert.match(doomWadInspectorSource, /crypto\.subtle\.digest\('SHA-256'/);
assert.match(doomWadInspectorSource, /kind !== 'IWAD' && kind !== 'PWAD'/);
assert.match(doomWadInspectorSource, /printableHeader/);
assert.doesNotMatch(doomWadInspectorSource, /\bfetch\s*\(/);
assert.doesNotMatch(doomWadInspectorSource, /openExternalUrl/);
assert.doesNotMatch(doomWadInspectorSource, /localStorage|sessionStorage|\.path\b/);
// The native fpasoterm launcher evaluates installed .ts ports as browser
// scripts. Keep these source files JavaScript-compatible until it transpiles
// TypeScript itself.
assert.doesNotThrow(() => new Function(doomWadInspectorSource));
const doomWasmSource = fs.readFileSync(
  path.join(root, 'ports', 'integration', 'doom-wasm-local', 'plugin.ts'),
  'utf8',
);
assert.match(doomWasmSource, /WebAssembly\.Module\.imports/);
assert.match(doomWasmSource, /validateEngine/);
assert.match(doomWasmSource, /requiredImports/);
assert.match(doomWasmSource, /gameSaving: \{ sizeOfSaveGame: \(\) => 0/);
assert.match(doomWasmSource, /selectLocalAsset/);
assert.match(doomWasmSource, /maxBytes: 16 \* 1024 \* 1024/);
assert.match(doomWasmSource, /selectionStage/);
assert.match(doomWasmSource, /image\.data\[index \+ 3\] = 255/);
assert.match(doomWasmSource, /Waiting for the first rendered frame/);
assert.match(doomWasmSource, /event\.code === 'Enter' \|\| event\.code === 'NumpadEnter'/);
assert.match(doomWasmSource, /Enter: 'KEY_ENTER', Escape: 'KEY_ESCAPE'/);
assert.match(doomWasmSource, /if \(inputKey === ' ' && exports\.KEY_ENTER instanceof WebAssembly\.Global\)/);
assert.match(doomWasmSource, /event\.stopPropagation\(\)/);
assert.match(doomWasmSource, /document\.activeElement !== canvas/);
assert.doesNotMatch(doomWasmSource, /confirmClose/);
assert.match(doomWasmSource, /call_indirect to a signature that does not match/);
assert.doesNotMatch(doomWasmSource, /\bfetch\s*\(|openExternalUrl|localStorage|sessionStorage|\.path\b/);
assert.doesNotThrow(() => new Function(doomWasmSource));
const youtubeWebPanelSource = fs.readFileSync(
  path.join(root, 'ports', 'integration', 'youtube-web-panel', 'plugin.ts'),
  'utf8',
);
assert.match(youtubeWebPanelSource, /@fpasoterm-plugin allowed-origins: https:\/\/www\.youtube-nocookie\.com/);
assert.match(youtubeWebPanelSource, /openWebPanel/);
assert.match(youtubeWebPanelSource, /https:\/\/www\.youtube-nocookie\.com\/embed\//);
assert.doesNotMatch(youtubeWebPanelSource, /\bfetch\s*\(|openExternalUrl|localStorage|sessionStorage|\.path\b/);
assert.doesNotThrow(() => new Function(youtubeWebPanelSource));
assert.deepEqual(portsApi.searchPorts('rdp').map((port) => port.id), [
  'integration/rdp-local-bridge',
]);
const pluginApiDeclaration = fs.readFileSync(path.join(root, 'api', 'fpasoterm-plugin.d.ts'), 'utf8');
assert.match(pluginApiDeclaration, /allowed-tcp-targets[\s\S]*openVncBridge:/);
assert.match(pluginApiDeclaration, /system trust roots[\s\S]*openVncBridge:/);
assert.match(pluginApiDeclaration, /RDCleanPath[\s\S]*openRdpBridge:/);
assert.match(pluginApiDeclaration, /tcp:\/\/host:port[\s\S]*openRdpBridge:/);
assert.match(pluginApiDeclaration, /insertTerminalText:/);
assert.match(pluginApiDeclaration, /terminalGraphics: boolean/);
const vncReadme = fs.readFileSync(
  path.join(root, 'ports', 'integration', 'novnc-local-bridge', 'README.md'),
  'utf8',
);
assert.match(vncReadme, /exact configured target/);
assert.match(vncReadme, /system trust store/);
assert.match(vncReadme, /no insecure override/);
const vncEntrySource = fs.readFileSync(path.join(root, 'scripts', 'novnc-plugin-entry.js'), 'utf8');
assert.match(vncEntrySource, /document\.createElement\('textarea'\)/);
assert.match(vncEntrySource, /const forceRfb33 = false;/);
assert.match(vncEntrySource, /rfb\._rfbMaxVersion = 3\.3/);
assert.match(vncEntrySource, /RFB\.messages\.clientEncodings\(this\._sock, \[5, 0\]\)/);
assert.match(vncEntrySource, /rfb\.addEventListener\('serververification', async \(event\) =>/);
assert.match(vncEntrySource, /crypto\.subtle\.digest\('SHA-256', publickey\)/);
assert.match(vncEntrySource, /promptConfirm/);
assert.match(vncEntrySource, /Select Trust and continue to approve this server key for this connection only/);
assert.match(vncEntrySource, /connectionFailure \|\| \(clean/);
assert.match(vncEntrySource, /noVNC transport: automatic RFB negotiation \(maximum 3\.8\)/);
assert.match(vncEntrySource, /rfb\.approveServer\(\)/);
assert.match(vncEntrySource, /noVNC server-key verification requested type=\$\{keyType\} bytes=\$\{publickey\.byteLength\} sha256=\$\{fingerprint\}/);
assert.match(vncEntrySource, /noVNC server-key approved for this connection/);
assert.doesNotMatch(vncEntrySource, /RA2ne (wire|trace|client key|queue|raw WebSocket)/);
assert.doesNotMatch(vncEntrySource, /import Crypto from '@novnc\/novnc\/lib\/crypto\/crypto\.js';/);
assert.doesNotMatch(vncEntrySource, /_rfbRSAAESAuthenticationState/);
assert.doesNotMatch(vncEntrySource, /forceRfb33 && \(keyEvent\.code === 'KeyC' \|\| keyEvent\.code === 'KeyV'\)/);
assert.match(vncEntrySource, /Local clipboard sent to Vine Server and remote Command\+V issued/);
assert.match(vncEntrySource, /noVNC recovered a missing remote mouse-button release/);
assert.match(vncEntrySource, /pointerOffsetX = forceRfb33 \? 8 : 0/);
assert.match(vncEntrySource, /pointerOffsetY = forceRfb33 \? 8 : 0/);
assert.doesNotMatch(vncEntrySource, /pointerIndicator/);
assert.match(vncEntrySource, /screen\.append\(panCapture, navigator\);/);
assert.match(vncEntrySource, /const restoreRemoteInput = \(\) =>/);
assert.match(vncEntrySource, /rfb\.viewOnly = false/);
assert.match(vncEntrySource, /screen\.addEventListener\('mousedown', \(event\) => \{/);
assert.match(vncEntrySource, /screen\.addEventListener\('touchstart', \(event\) => \{/);
assert.match(vncEntrySource, /remoteSuperKeysym = forceRfb33 \? Keysyms\.XK_Alt_L : Keysyms\.XK_Super_L/);
assert.match(vncEntrySource, /document\.activeElement === clipboardPaste/);
assert.match(vncEntrySource, /event\.composedPath\?\.\(\)\.includes\(clipboardPaste\)/);
assert.doesNotMatch(vncEntrySource, /const superCopy =/);
assert.doesNotMatch(vncEntrySource, /const superPaste =/);
assert.match(vncEntrySource, /\[metaNext, 'Command \/ Windows'\]/);
assert.match(vncEntrySource, /Command \/ Windows armed for the next key/);
assert.match(vncEntrySource, /\[metaNext, 'Command \/ Windows'\], \[shortcuts, 'Shortcuts'\], \[resetKeys, 'Reset keys'\]/);
assert.match(vncEntrySource, /ctrlSpace\.textContent = 'Ctrl\+Space';/);
assert.match(vncEntrySource, /title\.textContent = 'VNC Shortcuts \(drag\):'/);
assert.match(vncEntrySource, /shortcuts\.addEventListener\('click'/);
assert.match(vncEntrySource, /title\.addEventListener\('pointerdown'/);
assert.match(vncEntrySource, /closeButton\.textContent = '×'/);
assert.match(vncEntrySource, /palette\.style\.left = `\$\{Math\.max\(8, Math\.min\(maxLeft, left\)\)\}px`/);
assert.match(vncEntrySource, /sendCtrlChord\(keyEvent\.key, keyEvent\.shiftKey\);/);
assert.doesNotMatch(vncEntrySource, /\[kana, 'かな'\]|\[eisu, '英数'\]|XK_Hiragana|XK_Eisu_toggle/);
assert.match(vncEntrySource, /rfb\._keyboard\?\._allKeysUp\?\.\(\)/);
assert.match(vncEntrySource, /noVNC remote key state reset/);
assert.match(vncEntrySource, /const remoteOptionKeysym = forceRfb33 \? Keysyms\.XK_Super_L : Keysyms\.XK_Alt_L/);
assert.match(vncEntrySource, /const sendMacInputSourceShortcut = \(\) =>/);
assert.match(vncEntrySource, /Remote Ctrl\+Space sent/);
assert.match(vncEntrySource, /noVNC remote Ctrl\+Space sent/);
assert.match(vncReadme, /Control\+Space/);
assert.doesNotMatch(vncReadme, /Control\+Option\+Space/);
assert.doesNotMatch(vncEntrySource, /macOS previous input source|macOS next input source|Control\+Option\+Space/);
assert.match(vncEntrySource, /window\.setTimeout\(\(\) => \{[\s\S]*sendSuperChord\('v'\);[\s\S]*\}, 400\)/);
assert.match(vncEntrySource, /clipboardPaste\.rows = 3/);
assert.match(vncEntrySource, /clipboardPaste\.addEventListener\('paste'/);
assert.match(vncEntrySource, /event\.clipboardData\?\.getData\('text\/plain'\)/);
assert.match(vncEntrySource, /clipboardSyncEnabled = true;\s*clipboardPaste\.disabled = false/);
assert.match(vncEntrySource, /isClipboardPasteEvent\(keyEvent\)/);
assert.match(vncEntrySource, /const normalizePointerCoordinates = \(\) =>/);
assert.match(vncEntrySource, /\(x \/ width\) \* canvas\.width/);
assert.match(vncEntrySource, /canvas\.width \+ remote\._viewportLoc\.x \+ pointerOffsetX/);
assert.match(vncEntrySource, /\(y \/ height\) \* canvas\.height/);
assert.match(vncEntrySource, /let manualZoomActive = false;/);
assert.match(vncEntrySource, /const applyManualViewport = \(\) =>/);
assert.match(vncEntrySource, /rfb\._updateScale = function updateScaleWithManualZoom/);
assert.match(vncEntrySource, /restoreManualViewportSoon\(\);/);
assert.match(vncEntrySource, /Panning at \$\{Math\.round\(zoom \* 100\)\}%/);
assert.doesNotMatch(vncEntrySource, /Panning at 100%/);
assert.match(vncEntrySource, /const handledHostKeyEvents = new WeakSet\(\)/);
assert.match(vncEntrySource, /handledHostKeyEvents\.has\(keyEvent\)/);
assert.match(vncEntrySource, /clipboard local-to-remote announced source=\$\{source\} bytes=/);
assert.match(vncEntrySource, /clipboard remote event bytes=/);
assert.doesNotMatch(vncEntrySource, /Enable clipboard sync/);
assert.doesNotMatch(vncEntrySource, /setInterval\(/);
const configureVncSource = fs.readFileSync(path.join(root, 'scripts', 'configure-novnc-port.js'), 'utf8');
assert.match(configureVncSource, /--rfb-3\.3/);
const resetVncSource = fs.readFileSync(path.join(root, 'scripts', 'reset-novnc-port.js'), 'utf8');
assert.match(resetVncSource, /const forceRfb33 = false/);
assert.match(vncReadme, /automatic modern RFB negotiation \(up to RFB 3\.8\) by default/);
assert.match(vncReadme, /historical Vine Server[\s\S]*configure --[\s\S]*tcp:\/\/host:port --rfb-3\.3/);
const rdpReadme = fs.readFileSync(
  path.join(root, 'ports', 'integration', 'rdp-local-bridge', 'README.md'),
  'utf8',
);
assert.match(rdpReadme, /TLS\s+plaintext RDP stream/);
assert.match(rdpReadme, /does not wrap the loopback WebSocket in a second TLS layer/);
const rdpEntrySource = fs.readFileSync(path.join(root, 'scripts', 'rdp-plugin-entry.js'), 'utf8');
assert.match(rdpEntrySource, /const wasmBase64 = __FPASOTERM_RDP_WASM_BASE64__;/);
assert.match(rdpEntrySource, /const target = __FPASOTERM_RDP_TARGET__;/);
assert.match(rdpEntrySource, /title: `RDP local bridge v\$\{portVersion\}/);
assert.doesNotMatch(rdpEntrySource, /'__FPASOTERM_RDP_(?:WASM_BASE64|TARGET)__'/);
assert.match(rdpEntrySource, /IronErrorKind/);
assert.match(rdpEntrySource, /function formatRdpError\(error\)/);
assert.match(rdpEntrySource, /builder\.setCursorStyleCallbackContext\(canvas\)/);
assert.match(rdpEntrySource, /builder\.setCursorStyleCallback\(/);
assert.match(rdpEntrySource, /DeviceEvent, Extension, InputTransaction/);
assert.match(rdpEntrySource, /function rdpPointerCoordinates\(canvas, event\)/);
assert.match(rdpEntrySource, /const scale = Math\.min\(rect\.width \/ canvas\.width, rect\.height \/ canvas\.height\)/);
assert.match(rdpEntrySource, /renderedWidth/);
assert.match(rdpEntrySource, /function setupRdpInputHandlers\(canvas, session, options = \{\}\)/);
assert.match(rdpEntrySource, /DeviceEvent\.mouseButtonPressed/);
assert.match(rdpEntrySource, /const pressedPointerButtons = new Set\(\)/);
assert.match(rdpEntrySource, /DeviceEvent\.mouseMove\(coordinates\.x, coordinates\.y\),\s*DeviceEvent\.mouseButtonPressed\(event\.button\)/);
assert.match(rdpEntrySource, /DeviceEvent\.mouseMove\(coordinates\.x, coordinates\.y\),\s*DeviceEvent\.mouseButtonReleased\(event\.button\)/);
assert.match(rdpEntrySource, /requestAnimationFrame\(flushPointerMove\)/);
assert.match(rdpEntrySource, /cancelAnimationFrame\(pointerFrame\)/);
assert.match(rdpEntrySource, /const DESKTOP_WIDTH = 1280/);
assert.match(rdpEntrySource, /const DESKTOP_HEIGHT = 720/);
assert.match(rdpEntrySource, /new DesktopSize\(DESKTOP_WIDTH, DESKTOP_HEIGHT\)/);
assert.match(rdpEntrySource, /data-fpasoterm-video-capture', 'front'/);
assert.match(rdpEntrySource, /DeviceEvent\.keyPressed/);
assert.match(rdpEntrySource, /metaNext\.textContent = 'Command \/ Windows'/);
assert.match(rdpEntrySource, /modifiers\.unshift\('MetaLeft'\)/);
assert.match(rdpEntrySource, /\[ctrlModifier, 'Ctrl', 'Apply remote Ctrl to the next non-modifier key'\]/);
assert.match(rdpEntrySource, /\[altModifier, 'Alt', 'Apply remote Alt to the next non-modifier key'\]/);
assert.match(rdpEntrySource, /const toggleRdpModifier = \(code, button, label\) =>/);
assert.match(rdpEntrySource, /function applyInputSequence\(session, events\)/);
assert.match(rdpEntrySource, /options\.consumeRemoteModifiers\?\.\(event\.code\)/);
assert.match(rdpEntrySource, /DeviceEvent\.keyPressed\(SCANCODE_MAP\[code\]\)/);
assert.match(rdpEntrySource, /DeviceEvent\.keyReleased\(SCANCODE_MAP\[code\]\)/);
assert.match(rdpEntrySource, /consumedChordKeyups\.add\(event\.code\)/);
assert.match(rdpEntrySource, /options\.remoteModifierChordSent\?\.\(remoteModifiers, event\.code\)/);
assert.match(rdpEntrySource, /ctrlModifier\.addEventListener\('click'/);
assert.match(rdpEntrySource, /altModifier\.addEventListener\('click'/);
assert.match(rdpEntrySource, /ctrlAltDelete\.textContent = 'Ctrl\+Alt\+Del'/);
assert.match(rdpEntrySource, /zoomOut\.textContent = '−'/);
assert.match(rdpEntrySource, /zoomReset\.textContent = '100%'/);
assert.match(rdpEntrySource, /zoomIn\.textContent = '\+'/);
assert.match(rdpEntrySource, /fit\.textContent = 'Fit'/);
assert.match(rdpEntrySource, /overview\.textContent = 'Overview'/);
assert.match(rdpEntrySource, /const setDesktopZoom = \(requested, \{ focus = true, announce = true \} = \{\}\) =>/);
assert.match(rdpEntrySource, /Math\.round\(Math\.min\(200, Math\.max\(50, requested\)\)\)/);
assert.match(rdpEntrySource, /canvas\.style\.width = `\$\{Math\.max\(1, Math\.round\(canvas\.width \* scale\)\)\}px`/);
assert.match(rdpEntrySource, /const fitDesktop = \(\) =>/);
assert.match(rdpEntrySource, /const setDesktopOverview = \(visible\) =>/);
assert.match(rdpEntrySource, /navigator\.addEventListener\('click'/);
assert.match(rdpEntrySource, /desktopShell\.append\(desktopViewport, navigator\)/);
assert.match(rdpEntrySource, /clearArmedModifiers\(\); stopDesktopOverview\(\); session\?\.shutdown\(\)/);
assert.match(rdpEntrySource, /overlay\.captureKeys\?\.\(\(event\) =>/);
assert.match(rdpEntrySource, /event\.code !== 'Escape' && event\.key !== 'Escape'/);
assert.match(rdpEntrySource, /event\.type === 'keyup'.*DeviceEvent\.keyReleased/);
assert.match(rdpEntrySource, /content\.addText\('text\/plain', text\)/);
assert.match(rdpEntrySource, /const sendLocalClipboard = async \(text, logSuccess = true, allowEmpty = false\) =>/);
assert.match(rdpEntrySource, /clipboardPaste\.addEventListener\('paste'/);
assert.match(rdpEntrySource, /document\.createElement\('textarea'\)/);
assert.match(rdpEntrySource, /clipboardPaste\.rows = 3/);
assert.match(rdpEntrySource, /clipboardPaste\.value = text/);
assert.match(rdpEntrySource, /event\.clipboardData\?\.getData\('text\/plain'\)/);
assert.match(rdpEntrySource, /Local clipboard sent to RDP\. Click the desktop and press Ctrl\+V/);
assert.match(rdpEntrySource, /Remote clipboard copied to the local clipboard/);
assert.doesNotMatch(rdpEntrySource, /if \(text === lastRemoteClipboard\) return/);
assert.doesNotMatch(rdpEntrySource, /clipboardShortcut.*event\.code === 'KeyV'/);
assert.doesNotMatch(rdpEntrySource, /function applyInputs/);
assert.doesNotMatch(rdpEntrySource, /Enable clipboard sync/);
assert.doesNotMatch(rdpEntrySource, /clipboardSync\.addEventListener/);
assert.match(rdpEntrySource, /session = await builder\.connect\(\);\s*clipboardSyncEnabled = true/);
assert.doesNotMatch(rdpEntrySource, /RDP clipboard remote update received formats=/);
assert.match(rdpEntrySource, /sendLocalClipboard\(lastLocalClipboard, false, true\)/);
assert.doesNotMatch(rdpEntrySource, /lastRemoteClipboard = text;\s*lastLocalClipboard = text/);
assert.doesNotMatch(rdpEntrySource, /disconnect\.addEventListener/);
assert.match(rdpEntrySource, /onClose: \(\) => \{ releaseRdpKeyCapture\(\); clearArmedModifiers\(\); stopDesktopOverview\(\); session\?\.shutdown\(\); \}/);
assert.doesNotMatch(rdpEntrySource, /api\.readClipboard\(\)/);
assert.doesNotMatch(rdpEntrySource, /setInterval\(/);
assert.match(rdpEntrySource, /remote update contained no supported plain text/);
assert.doesNotMatch(rdpEntrySource, /disableClipboardSyncAfterReadFailure/);
assert.match(rdpReadme, /WebView platforms deny programmatic clipboard reads/);
assert.match(rdpReadme, /Remote-to-local synchronization\s+remains automatic/);
assert.match(rdpReadme, /dedicated \*\*Ctrl\+Alt\+Del\*\* button/);
assert.match(rdpReadme, /local canvas view\s+from 50% through 200%/);
assert.match(rdpReadme, /\*\*Fit\*\* rounds its scale to a whole percentage/);
assert.match(rdpReadme, /\*\*Overview\*\*\s+shows a clickable miniature/);
assert.match(rdpReadme, /same transaction as its current pointer\s+position/);
assert.match(rdpEntrySource, /setupRdpInputHandlers\(canvas, session, \{/);
const pluginSearchSource = fs.readFileSync(
  path.join(root, 'ports', 'productivity', 'plugin-search', 'plugin.ts'),
  'utf8',
);
assert.match(pluginSearchSource, /getOfficialPluginIndex/);
assert.doesNotMatch(pluginSearchSource, /bundled ports|const catalog:\s*PortEntry/);
assert.doesNotThrow(() => new Function(pluginSearchSource));
const syncToolsSource = fs.readFileSync(
  path.join(root, 'ports', 'integration', 'sync-tools', 'plugin.ts'),
  'utf8',
);
const syncToolsReadme = fs.readFileSync(
  path.join(root, 'ports', 'integration', 'sync-tools', 'README.md'),
  'utf8',
);
assert.match(syncToolsSource, /api\.getSyncStatus\(\)/);
assert.match(syncToolsSource, /api\.cleanSync\(\)/);
assert.match(syncToolsSource, /api\.getSshfsStatus\(\)/);
assert.match(syncToolsSource, /api\.mountSshfs\(/);
assert.match(syncToolsSource, /api\.unmountSshfs\(/);
assert.match(syncToolsSource, /api\.forgetSshfs\(/);
assert.match(syncToolsSource, /password\.input\.value = ''/);
assert.match(syncToolsReadme, /never receives the sync command\s+secret/);
assert.match(syncToolsReadme, /fpasoterm 1\.7\.4 or later/);
assert.doesNotThrow(() => new Function(syncToolsSource));
assert.match(
  portsApi.formatMarkdownForTerminal('# Title\n\nUse **fpasoterm**.\n[Docs](https://example.test)\n```sh\necho ok\n```'),
  /Title[\s\S]*fpasoterm[\s\S]*Docs[\s\S]*https:\/\/example\.test[\s\S]*echo ok/,
);
assert.doesNotThrow(() => portsApi.printPortInfo(welcomeBanner));
assert.equal(portsApi.compareVersions('1.5.7', '1.5.5'), 2);
assert.equal(portsApi.compareVersions('1.5.5', '1.5.5'), 0);
assert.equal(portsApi.parseFpasotermVersion('fpasoterm 1.5.7 (commit abcdef)'), '1.5.7');
const windowsCommandDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'fpasoterm-windows-command-'));
fs.writeFileSync(path.join(windowsCommandDirectory, 'fpasoterm.cmd'), '@echo off\r\n');
fs.writeFileSync(path.join(windowsCommandDirectory, 'fpasoterm.exe'), 'test executable');
assert.deepEqual(
  portsApi.fpasotermInvocation('fpasoterm', ['--version'], 'win32', {
    PATH: windowsCommandDirectory,
    ComSpec: 'cmd-test.exe',
  }),
  {
    command: path.join(windowsCommandDirectory, 'fpasoterm.exe'),
    args: ['--version'],
  },
);
assert.throws(
  () => portsApi.assertCompatible(welcomeBanner, '1.5.4'),
  /requires fpasoterm >= 1.5.5/,
);
portsApi.assertCompatible(welcomeBanner, '1.5.7');
ports.forEach((port) => portsApi.assertCompatible(port, port.minFpasotermVersion));
assert.throws(
  () => portsApi.validatePort({ ...welcomeBanner, author: 'person@example.com' }),
  /must be a public name or GitHub account/,
);
ports.forEach(portsApi.validatePort);
assert.equal(ports.length, 18);
assert.doesNotThrow(() => portsApi.assertPortIndexCurrent());
assert.equal(portsApi.normalizeIndexLineEndings('one\r\ntwo\rthree\n'), 'one\ntwo\nthree\n');
assert.equal(typeof portsApi.syncCheckout, 'function');
console.log('ports checks passed');
