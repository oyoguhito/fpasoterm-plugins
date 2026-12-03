import init, { ClipboardData, DesktopSize, DeviceEvent, Extension, InputTransaction, IronErrorKind, RotationUnit, SessionBuilder, setup } from 'ironrdp-wasm';
const wasmBase64 = __FPASOTERM_RDP_WASM_BASE64__;

// The port build replaces this inert default with FPASOTERM_RDP_TARGET and
// writes the same exact target to the generated capability header.
const target = __FPASOTERM_RDP_TARGET__;
const api = window.fpasotermPluginApi;
const DESKTOP_WIDTH = 1280;
const DESKTOP_HEIGHT = 720;

function wasmBytes() {
  const binary = atob(wasmBase64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

// wasm-bindgen rejects with IronError objects rather than JavaScript Error.
// Do not collapse their useful kind/details into "[object Object]".
function formatRdpError(error) {
  if (error instanceof Error) return error.message || error.name;
  if (!error || typeof error !== 'object') return String(error);
  const details = [];
  try {
    if (typeof error.kind === 'function') {
      const kind = error.kind();
      details.push(`IronRDP ${IronErrorKind[kind] || `error ${kind}`}`);
    }
  } catch (_) {}
  try {
    if (typeof error.rdcleanpathDetails === 'function') {
      const cleanPath = error.rdcleanpathDetails();
      if (cleanPath) {
        for (const field of ['httpStatusCode', 'tlsAlertCode', 'wsaErrorCode']) {
          if (cleanPath[field] !== undefined) details.push(`${field}=${cleanPath[field]}`);
        }
      }
    }
  } catch (_) {}
  try {
    if (typeof error.backtrace === 'function') {
      const backtrace = error.backtrace().trim();
      if (backtrace) details.push(backtrace.slice(0, 500));
    }
  } catch (_) {}
  if (typeof error.message === 'string' && error.message) details.unshift(error.message);
  return details.join('; ') || error.constructor?.name || 'unknown IronRDP error';
}

// PS/2 Set 1 keyboard codes expected by IronRDP.  The mapping follows the
// upstream ironrdp-wasm example input handler (MIT; see this port's third-party
// notice), but the listeners remain scoped to this plugin canvas.
const SCANCODE_MAP = {
  Escape: 0x01, Digit1: 0x02, Digit2: 0x03, Digit3: 0x04, Digit4: 0x05, Digit5: 0x06,
  Digit6: 0x07, Digit7: 0x08, Digit8: 0x09, Digit9: 0x0a, Digit0: 0x0b, Minus: 0x0c,
  Equal: 0x0d, Backspace: 0x0e, Tab: 0x0f,
  KeyQ: 0x10, KeyW: 0x11, KeyE: 0x12, KeyR: 0x13, KeyT: 0x14, KeyY: 0x15,
  KeyU: 0x16, KeyI: 0x17, KeyO: 0x18, KeyP: 0x19, BracketLeft: 0x1a, BracketRight: 0x1b,
  Enter: 0x1c, ControlLeft: 0x1d,
  KeyA: 0x1e, KeyS: 0x1f, KeyD: 0x20, KeyF: 0x21, KeyG: 0x22, KeyH: 0x23,
  KeyJ: 0x24, KeyK: 0x25, KeyL: 0x26, Semicolon: 0x27, Quote: 0x28, Backquote: 0x29,
  ShiftLeft: 0x2a, Backslash: 0x2b,
  KeyZ: 0x2c, KeyX: 0x2d, KeyC: 0x2e, KeyV: 0x2f, KeyB: 0x30, KeyN: 0x31,
  KeyM: 0x32, Comma: 0x33, Period: 0x34, Slash: 0x35, ShiftRight: 0x36,
  NumpadMultiply: 0x37, AltLeft: 0x38, Space: 0x39, CapsLock: 0x3a,
  F1: 0x3b, F2: 0x3c, F3: 0x3d, F4: 0x3e, F5: 0x3f, F6: 0x40,
  F7: 0x41, F8: 0x42, F9: 0x43, F10: 0x44, NumLock: 0x45, ScrollLock: 0x46,
  Numpad7: 0x47, Numpad8: 0x48, Numpad9: 0x49, NumpadSubtract: 0x4a,
  Numpad4: 0x4b, Numpad5: 0x4c, Numpad6: 0x4d, NumpadAdd: 0x4e,
  Numpad1: 0x4f, Numpad2: 0x50, Numpad3: 0x51, Numpad0: 0x52, NumpadDecimal: 0x53,
  F11: 0x57, F12: 0x58,
  NumpadEnter: 0xe01c, ControlRight: 0xe01d, NumpadDivide: 0xe035, PrintScreen: 0xe037,
  AltRight: 0xe038, Home: 0xe047, ArrowUp: 0xe048, PageUp: 0xe049, ArrowLeft: 0xe04b,
  ArrowRight: 0xe04d, End: 0xe04f, ArrowDown: 0xe050, PageDown: 0xe051, Insert: 0xe052,
  Delete: 0xe053, MetaLeft: 0xe05b, MetaRight: 0xe05c, ContextMenu: 0xe05d, Pause: 0xe11d45,
};

function applyInput(session, event) {
  const transaction = new InputTransaction();
  transaction.addEvent(event);
  session.applyInputs(transaction);
}

// Keep a shortcut's modifier press, key press/release, and modifier release
// together.  Sending the modifier from a toolbar click and the target key
// from a later DOM event creates separate RDP input transactions; some RDP
// peers do not observe those transactions as one keyboard chord.
function applyInputSequence(session, events) {
  const transaction = new InputTransaction();
  for (const event of events) transaction.addEvent(event);
  session.applyInputs(transaction);
}

const REMOTE_MODIFIER_CODES = new Set(['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']);

function rdpKeyLabel(code) {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return ({ ControlLeft: 'Ctrl', AltLeft: 'Alt', MetaLeft: 'Command / Windows' })[code] || code;
}

// object-fit: contain can place letterbox space inside the canvas element.
// Translate browser coordinates from the rendered remote-desktop rectangle,
// rather than the wider element rectangle, before sending RDP coordinates.
function rdpPointerCoordinates(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height || !canvas.width || !canvas.height) return null;
  const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
  const renderedWidth = canvas.width * scale;
  const renderedHeight = canvas.height * scale;
  const localX = event.clientX - rect.left - (rect.width - renderedWidth) / 2;
  const localY = event.clientY - rect.top - (rect.height - renderedHeight) / 2;
  if (localX < 0 || localY < 0 || localX > renderedWidth || localY > renderedHeight) return null;
  return {
    x: Math.min(canvas.width - 1, Math.max(0, Math.round(localX / scale))),
    y: Math.min(canvas.height - 1, Math.max(0, Math.round(localY / scale))),
  };
}

function setupRdpInputHandlers(canvas, session, options = {}) {
  let pendingPointerMove = null;
  let pointerFrame = 0;
  const pressedPointerButtons = new Set();
  const consumedChordKeyups = new Set();
  const flushPointerMove = () => {
    pointerFrame = 0;
    const coordinates = pendingPointerMove;
    pendingPointerMove = null;
    if (coordinates) applyInput(session, DeviceEvent.mouseMove(coordinates.x, coordinates.y));
  };
  canvas.addEventListener('keydown', (event) => {
    const clipboardShortcut = (event.ctrlKey || event.metaKey) && !event.altKey;
    event.preventDefault(); event.stopPropagation();
    const scancode = SCANCODE_MAP[event.code];
    const remoteModifiers = scancode !== undefined && !REMOTE_MODIFIER_CODES.has(event.code)
      ? options.consumeRemoteModifiers?.(event.code) || []
      : [];
    if (scancode !== undefined && remoteModifiers.length) {
      applyInputSequence(session, [
        ...remoteModifiers.map((code) => DeviceEvent.keyPressed(SCANCODE_MAP[code])),
        DeviceEvent.keyPressed(scancode),
        DeviceEvent.keyReleased(scancode),
        ...remoteModifiers.slice().reverse().map((code) => DeviceEvent.keyReleased(SCANCODE_MAP[code])),
      ]);
      // The physical keyup still reaches this canvas.  Its matching remote
      // release was already included above, so consume it instead of sending
      // a second release in a later transaction.
      consumedChordKeyups.add(event.code);
      options.remoteModifierChordSent?.(remoteModifiers, event.code);
      if ((clipboardShortcut || remoteModifiers.includes('ControlLeft')) && event.code === 'KeyC' && options.clipboardSyncEnabled?.()) {
        options.remoteCopyStarted?.();
      }
      return;
    }
    if (scancode !== undefined) applyInput(session, DeviceEvent.keyPressed(scancode));
    if (clipboardShortcut && event.code === 'KeyC' && options.clipboardSyncEnabled?.()) {
      options.remoteCopyStarted?.();
    }
  });
  canvas.addEventListener('keyup', (event) => {
    event.preventDefault(); event.stopPropagation();
    if (consumedChordKeyups.delete(event.code)) return;
    const scancode = SCANCODE_MAP[event.code];
    if (scancode !== undefined) applyInput(session, DeviceEvent.keyReleased(scancode));
  });
  canvas.addEventListener('mousemove', (event) => {
    const coordinates = rdpPointerCoordinates(canvas, event);
    if (!coordinates) return;
    // High-DPI pointing devices can emit hundreds of events per second. Each
    // applyInputs call crosses the JS/Wasm boundary and creates an RDP input
    // transaction, which can starve canvas painting. Keep only the newest
    // position and send at most one move per rendered browser frame.
    pendingPointerMove = coordinates;
    if (!pointerFrame) pointerFrame = requestAnimationFrame(flushPointerMove);
  });
  canvas.addEventListener('mousedown', (event) => {
    event.preventDefault(); event.stopPropagation(); canvas.focus();
    const coordinates = rdpPointerCoordinates(canvas, event);
    // A button PDU is interpreted at IronRDP's last pointer position. The
    // preceding move must therefore share the same input transaction: a
    // separate request can be overtaken by a busy renderer and makes a click
    // appear to affect only hover or a previous cell in a nested terminal.
    if (!coordinates) return;
    if (pointerFrame) cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    pendingPointerMove = null;
    applyInputSequence(session, [
      DeviceEvent.mouseMove(coordinates.x, coordinates.y),
      DeviceEvent.mouseButtonPressed(event.button),
    ]);
    pressedPointerButtons.add(event.button);
  });
  canvas.addEventListener('mouseup', (event) => {
    event.preventDefault(); event.stopPropagation();
    if (!pressedPointerButtons.delete(event.button)) return;
    const coordinates = rdpPointerCoordinates(canvas, event);
    if (pointerFrame) cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    pendingPointerMove = null;
    if (coordinates) {
      applyInputSequence(session, [
        DeviceEvent.mouseMove(coordinates.x, coordinates.y),
        DeviceEvent.mouseButtonReleased(event.button),
      ]);
    } else {
      applyInput(session, DeviceEvent.mouseButtonReleased(event.button));
    }
  });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault(); event.stopPropagation();
    if (event.deltaY) applyInput(session, DeviceEvent.wheelRotations(true, event.deltaY > 0 ? -1 : 1, RotationUnit.Line));
    if (event.deltaX) applyInput(session, DeviceEvent.wheelRotations(false, event.deltaX > 0 ? -1 : 1, RotationUnit.Line));
  }, { passive: false });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
}

// RDP clipboard redirection carries multiple formats.  This reviewed port
// intentionally accepts only bounded plain text, which keeps clipboard data
// out of diagnostics and avoids transferring files, HTML, or binary payloads.
const MAX_CLIPBOARD_BYTES = 1024 * 1024;
function boundedClipboardText(value) {
  const text = String(value || '');
  return new TextEncoder().encode(text).byteLength <= MAX_CLIPBOARD_BYTES ? text : null;
}

function remotePlainText(content) {
  for (const item of content?.items?.() || []) {
    const mimeType = item.mimeType?.().toLowerCase();
    if (mimeType === 'text/plain' || mimeType === 'text/plain;charset=utf-8' || mimeType === 'text') {
      const value = item.value?.();
      if (typeof value === 'string') return boundedClipboardText(value);
    }
  }
  return '';
}

api.registerCommand('rdp-local-bridge', 'Open RDP local bridge (prototype)', async () => {
  if (typeof api.openRdpBridge !== 'function') {
    throw new Error('RDP local bridge requires fpasoterm 1.6.8 or later.');
  }
  const username = await api.promptText({ title: 'RDP username', message: 'Username for the configured target.', approve: 'Continue' });
  if (username === null) return;
  const domain = await api.promptText({ title: 'RDP domain', message: 'Optional; leave blank for a local account.', approve: 'Continue' });
  if (domain === null) return;
  const password = await api.promptSecret({ title: 'RDP password', message: 'Held only for this connection.', approve: 'Connect' });
  if (password === null) return;

  let session = null;
  let releaseRdpKeyCapture = () => {};
  let clearArmedModifiers = () => {};
  let stopDesktopOverview = () => {};
  const overlay = api.openElementOverlay({
    title: 'RDP local bridge (prototype)', width: 1280, height: 820,
    onClose: () => { releaseRdpKeyCapture(); clearArmedModifiers(); stopDesktopOverview(); session?.shutdown(); },
  });
  const root = overlay.element;
  root.replaceChildren();
  root.style.cssText = 'display:flex;flex-direction:column;gap:8px;height:100%;box-sizing:border-box;padding:10px;background:#15171c;color:#eee';
  const status = document.createElement('div'); status.textContent = `Connecting to ${target}…`;
  const controls = document.createElement('div'); controls.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:8px';
  const buttonStyle = 'padding:5px 8px;border:1px solid #666;border-radius:4px;background:#263b4e;color:#eee';
  const metaNext = document.createElement('button');
  metaNext.type = 'button'; metaNext.textContent = 'Command / Windows';
  metaNext.title = 'Apply the remote Command/Windows modifier to the next key only';
  metaNext.style.cssText = buttonStyle;
  const ctrlModifier = document.createElement('button');
  const altModifier = document.createElement('button');
  for (const [button, label, title] of [
    [ctrlModifier, 'Ctrl', 'Apply remote Ctrl to the next non-modifier key'],
    [altModifier, 'Alt', 'Apply remote Alt to the next non-modifier key'],
  ]) {
    button.type = 'button'; button.textContent = label; button.title = title;
    button.disabled = true; button.setAttribute('aria-pressed', 'false');
    button.style.cssText = buttonStyle;
  }
  const ctrlAltDelete = document.createElement('button');
  ctrlAltDelete.type = 'button'; ctrlAltDelete.textContent = 'Ctrl+Alt+Del';
  ctrlAltDelete.title = 'Send Ctrl+Alt+Delete to the remote desktop';
  ctrlAltDelete.disabled = true; ctrlAltDelete.style.cssText = buttonStyle;
  const zoomOut = document.createElement('button');
  zoomOut.type = 'button'; zoomOut.textContent = '−';
  zoomOut.title = 'Make the local RDP desktop view smaller';
  zoomOut.disabled = true; zoomOut.style.cssText = buttonStyle;
  const zoomReset = document.createElement('button');
  zoomReset.type = 'button'; zoomReset.textContent = '100%';
  zoomReset.title = 'Reset the local RDP desktop view zoom';
  zoomReset.disabled = true; zoomReset.style.cssText = buttonStyle;
  const zoomIn = document.createElement('button');
  zoomIn.type = 'button'; zoomIn.textContent = '+';
  zoomIn.title = 'Make the local RDP desktop view larger';
  zoomIn.disabled = true; zoomIn.style.cssText = buttonStyle;
  const fit = document.createElement('button');
  fit.type = 'button'; fit.textContent = 'Fit';
  fit.title = 'Fit the complete remote desktop into this view';
  fit.disabled = true; fit.style.cssText = buttonStyle;
  const overview = document.createElement('button');
  overview.type = 'button'; overview.textContent = 'Overview';
  overview.title = 'Show or hide a clickable overview of the remote desktop';
  overview.disabled = true; overview.setAttribute('aria-pressed', 'false'); overview.style.cssText = buttonStyle;
  const panLeft = document.createElement('button');
  const panUp = document.createElement('button');
  const panDown = document.createElement('button');
  const panRight = document.createElement('button');
  for (const [button, label, title] of [
    [panLeft, '←', 'Move the local RDP view left'],
    [panUp, '↑', 'Move the local RDP view up'],
    [panDown, '↓', 'Move the local RDP view down'],
    [panRight, '→', 'Move the local RDP view right'],
  ]) {
    button.type = 'button'; button.textContent = label; button.title = title;
    button.disabled = true; button.style.cssText = buttonStyle;
  }
  // Keep the overview outside the scrolling element. If it were a child of
  // desktopViewport, scrolling a zoomed desktop could carry the navigator
  // outside the visible panel just when it is needed to recover the view.
  const desktopShell = document.createElement('div');
  desktopShell.style.cssText = 'position:relative;display:flex;flex:1;min-width:0;min-height:0;overflow:hidden;background:#000';
  const desktopViewport = document.createElement('div');
  desktopViewport.style.cssText = 'display:block;flex:1;min-width:0;min-height:0;overflow:auto;background:#000';
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.style.cssText = 'display:block;width:1280px;height:720px;max-width:none;background:#000;outline:none';
  const navigator = document.createElement('canvas');
  navigator.width = 220; navigator.height = 124;
  navigator.style.cssText = 'display:none;position:absolute;right:12px;bottom:12px;z-index:2;width:220px;height:124px;border:2px solid #9ac7ee;background:#111;cursor:crosshair';
  const clipboardPaste = document.createElement('textarea'); clipboardPaste.rows = 3;
  clipboardPaste.placeholder = 'Local → RDP: click here, then press Ctrl+V';
  clipboardPaste.title = 'Uses a user-initiated paste event when this WebView blocks clipboard reads';
  clipboardPaste.spellcheck = false;
  clipboardPaste.style.cssText = 'box-sizing:border-box;width:100%;min-height:4.5em;resize:vertical';
  clipboardPaste.disabled = true;
  controls.append(
    status, metaNext, ctrlModifier, altModifier, ctrlAltDelete,
    zoomOut, zoomReset, zoomIn, fit, overview, panLeft, panUp, panDown, panRight,
  );
  desktopViewport.append(canvas);
  desktopShell.append(desktopViewport, navigator);
  root.append(controls, desktopShell, clipboardPaste);
  // Let fpasoterm record this remote desktop directly. Overlay-tree discovery
  // is retained as a fallback, but macOS WebViews can transiently reparent a
  // local overlay while an RDP surface is focused.
  canvas.setAttribute('data-fpasoterm-video-capture', 'front');
  let metaNextArmed = false;
  const clearMetaNext = () => {
    metaNextArmed = false;
    metaNext.setAttribute('aria-pressed', 'false');
    metaNext.style.background = '#263b4e';
  };
  const armedModifiers = new Map();
  const updateModifierButton = (button, armed) => {
    button.setAttribute('aria-pressed', String(armed));
    button.style.background = armed ? '#2d7d46' : '#263b4e';
  };
  const clearRdpModifiers = () => {
    for (const button of armedModifiers.values()) {
      updateModifierButton(button, false);
    }
    armedModifiers.clear();
  };
  clearArmedModifiers = () => { clearMetaNext(); clearRdpModifiers(); };
  const toggleRdpModifier = (code, button, label) => {
    if (!session) return;
    if (armedModifiers.has(code)) {
      armedModifiers.delete(code);
      updateModifierButton(button, false);
      status.textContent = `Remote ${label} modifier cancelled.`;
    } else {
      armedModifiers.set(code, button);
      updateModifierButton(button, true);
      status.textContent = `Remote ${label} armed for the next key.`;
    }
    canvas.focus();
  };
  metaNext.addEventListener('click', () => {
    metaNextArmed = !metaNextArmed;
    metaNext.setAttribute('aria-pressed', String(metaNextArmed));
    metaNext.style.background = metaNextArmed ? '#2d7d46' : '#263b4e';
    status.textContent = metaNextArmed
      ? 'Command / Windows armed for the next key.'
      : 'Command / Windows modifier cancelled.';
    canvas.focus();
  });
  ctrlModifier.addEventListener('click', () => toggleRdpModifier('ControlLeft', ctrlModifier, 'Ctrl'));
  altModifier.addEventListener('click', () => toggleRdpModifier('AltLeft', altModifier, 'Alt'));
  ctrlAltDelete.addEventListener('click', () => {
    if (!session) return;
    clearArmedModifiers();
    applyInputSequence(session, [
      DeviceEvent.keyPressed(SCANCODE_MAP.ControlLeft),
      DeviceEvent.keyPressed(SCANCODE_MAP.AltLeft),
      DeviceEvent.keyPressed(SCANCODE_MAP.Delete),
      DeviceEvent.keyReleased(SCANCODE_MAP.Delete),
      DeviceEvent.keyReleased(SCANCODE_MAP.AltLeft),
      DeviceEvent.keyReleased(SCANCODE_MAP.ControlLeft),
    ]);
    status.textContent = 'Remote Ctrl+Alt+Delete sent.';
    canvas.focus();
  });
  let desktopZoomPercent = 100;
  let overviewVisible = false;
  let overviewFrame = 0;
  const canvasScale = () => desktopZoomPercent / 100;
  const setDesktopZoom = (requested, { focus = true, announce = true } = {}) => {
    desktopZoomPercent = Math.min(200, Math.max(50, requested));
    const scale = canvasScale();
    canvas.style.width = `${Math.max(1, Math.round(canvas.width * scale))}px`;
    canvas.style.height = `${Math.max(1, Math.round(canvas.height * scale))}px`;
    zoomReset.textContent = `${desktopZoomPercent}%`;
    if (announce) status.textContent = `Local RDP view zoom: ${desktopZoomPercent}%.`;
    if (focus) canvas.focus();
    drawDesktopOverview();
  };
  const fitDesktop = () => {
    if (!canvas.width || !canvas.height || !desktopViewport.clientWidth || !desktopViewport.clientHeight) return;
    const requested = 100 * Math.min(
      desktopViewport.clientWidth / canvas.width,
      desktopViewport.clientHeight / canvas.height,
    );
    setDesktopZoom(requested, { focus: false, announce: false });
    desktopViewport.scrollTo({ left: 0, top: 0 });
    status.textContent = `RDP desktop fitted at ${desktopZoomPercent}%.`;
    canvas.focus();
  };
  const drawDesktopOverview = () => {
    if (!overviewVisible || !canvas.width || !canvas.height) return;
    const context = navigator.getContext('2d');
    if (!context) return;
    const imageScale = Math.min(navigator.width / canvas.width, navigator.height / canvas.height);
    const imageWidth = Math.max(1, Math.round(canvas.width * imageScale));
    const imageHeight = Math.max(1, Math.round(canvas.height * imageScale));
    const offsetX = Math.floor((navigator.width - imageWidth) / 2);
    const offsetY = Math.floor((navigator.height - imageHeight) / 2);
    context.fillStyle = '#111'; context.fillRect(0, 0, navigator.width, navigator.height);
    context.drawImage(canvas, offsetX, offsetY, imageWidth, imageHeight);
    const scale = canvasScale();
    context.strokeStyle = '#fff'; context.lineWidth = 2;
    context.strokeRect(
      offsetX + (desktopViewport.scrollLeft / scale) * imageScale,
      offsetY + (desktopViewport.scrollTop / scale) * imageScale,
      Math.min(imageWidth, (desktopViewport.clientWidth / scale) * imageScale),
      Math.min(imageHeight, (desktopViewport.clientHeight / scale) * imageScale),
    );
  };
  const scheduleDesktopOverview = () => {
    if (!overviewVisible || overviewFrame) return;
    overviewFrame = requestAnimationFrame(() => {
      overviewFrame = 0;
      drawDesktopOverview();
      scheduleDesktopOverview();
    });
  };
  stopDesktopOverview = () => {
    if (overviewFrame) cancelAnimationFrame(overviewFrame);
    overviewFrame = 0;
  };
  const setDesktopOverview = (visible) => {
    overviewVisible = visible;
    navigator.style.display = visible ? 'block' : 'none';
    overview.setAttribute('aria-pressed', String(visible));
    overview.style.background = visible ? '#2d7d46' : '#263b4e';
    if (visible) {
      drawDesktopOverview();
      scheduleDesktopOverview();
      status.textContent = 'RDP desktop overview is shown; click it to move the view.';
    } else {
      stopDesktopOverview();
      status.textContent = 'RDP desktop overview is hidden.';
    }
    canvas.focus();
  };
  const panDesktop = (horizontal, vertical) => {
    const left = horizontal * Math.max(80, Math.floor(desktopViewport.clientWidth * 0.7));
    const top = vertical * Math.max(80, Math.floor(desktopViewport.clientHeight * 0.7));
    desktopViewport.scrollBy({ left, top, behavior: 'smooth' });
    status.textContent = 'RDP view moved.';
    canvas.focus();
  };
  zoomOut.addEventListener('click', () => setDesktopZoom(desktopZoomPercent - 10));
  zoomIn.addEventListener('click', () => setDesktopZoom(desktopZoomPercent + 10));
  zoomReset.addEventListener('click', () => setDesktopZoom(100));
  fit.addEventListener('click', fitDesktop);
  overview.addEventListener('click', () => setDesktopOverview(!overviewVisible));
  panLeft.addEventListener('click', () => panDesktop(-1, 0));
  panUp.addEventListener('click', () => panDesktop(0, -1));
  panDown.addEventListener('click', () => panDesktop(0, 1));
  panRight.addEventListener('click', () => panDesktop(1, 0));
  desktopViewport.addEventListener('scroll', drawDesktopOverview, { passive: true });
  navigator.addEventListener('click', (event) => {
    event.preventDefault(); event.stopPropagation();
    if (!canvas.width || !canvas.height) return;
    const bounds = navigator.getBoundingClientRect();
    const scaleX = navigator.width / Math.max(1, bounds.width);
    const scaleY = navigator.height / Math.max(1, bounds.height);
    const imageScale = Math.min(navigator.width / canvas.width, navigator.height / canvas.height);
    const imageWidth = canvas.width * imageScale;
    const imageHeight = canvas.height * imageScale;
    const offsetX = (navigator.width - imageWidth) / 2;
    const offsetY = (navigator.height - imageHeight) / 2;
    const remoteX = ((event.clientX - bounds.left) * scaleX - offsetX) / imageScale;
    const remoteY = ((event.clientY - bounds.top) * scaleY - offsetY) / imageScale;
    const scale = canvasScale();
    desktopViewport.scrollTo({
      left: Math.max(0, Math.min(canvas.width * scale - desktopViewport.clientWidth, remoteX * scale - desktopViewport.clientWidth / 2)),
      top: Math.max(0, Math.min(canvas.height * scale - desktopViewport.clientHeight, remoteY * scale - desktopViewport.clientHeight / 2)),
      behavior: 'smooth',
    });
    status.textContent = 'RDP view moved from the overview.';
    canvas.focus();
  });
  let clipboardSyncEnabled = false;
  let lastLocalClipboard = '';
  let lastRemoteClipboard = '';
  const sendLocalClipboard = async (text, logSuccess = true) => {
    if (!clipboardSyncEnabled || !session || !text) return;
    const content = new ClipboardData();
    try {
      // IronRDP and Windows advertise the generic plain-text format here.
      // Adding only a charset-qualified MIME type can leave the remote side
      // with no format it recognises and therefore no data request.
      content.addText('text/plain', text);
      await session.onClipboardPaste(content);
      if (logSuccess) api.log(`RDP clipboard local-to-remote synced bytes=${new TextEncoder().encode(text).byteLength}`);
    } finally {
      content.free?.();
    }
  };
  clipboardPaste.addEventListener('paste', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!clipboardSyncEnabled || !session) return;
    const text = boundedClipboardText(event.clipboardData?.getData('text/plain') || '');
    if (text === null) {
      api.log('RDP clipboard sync skipped local text over 1048576 bytes');
      return;
    }
    if (!text) {
      api.log('RDP clipboard paste event contained no plain text');
      return;
    }
    try {
      await sendLocalClipboard(text);
      lastLocalClipboard = text;
      clipboardPaste.value = text;
      status.textContent = 'Local clipboard sent to RDP. Click the desktop and press Ctrl+V.';
    } catch (error) {
      api.log(`RDP clipboard local announce failed: ${error}`);
    }
  });
  try {
    const proxyAddress = await api.openRdpBridge({ target });
    await init(wasmBytes()); setup('warn');
    const builder = new SessionBuilder();
    builder.username(username); builder.password(password); builder.destination(target.replace(/^(?:tcp|tls):\/\//, ''));
    if (domain.trim()) builder.serverDomain(domain.trim());
    builder.proxyAddress(proxyAddress); builder.authToken('none');
    builder.desktopSize(new DesktopSize(DESKTOP_WIDTH, DESKTOP_HEIGHT)); builder.renderCanvas(canvas);
    builder.extension(new Extension('enable_credssp', true));
    builder.forceClipboardUpdateCallback(async () => {
      // CLIPRDR is announce-then-request. Re-send the last value already
      // announced instead of attempting a new WebView read while RDP has focus.
      try { await sendLocalClipboard(lastLocalClipboard, false); }
      catch (error) { api.log(`RDP clipboard cached update failed: ${error}`); }
    });
    builder.remoteClipboardChangedCallback(async (content) => {
      const mimeTypes = Array.from(content?.items?.() || [], (item) => item.mimeType?.() || 'unknown');
      if (!clipboardSyncEnabled) return;
      const text = remotePlainText(content);
      if (text === null) {
        api.log('RDP clipboard remote-to-local skipped text over 1048576 bytes');
        return;
      }
      if (!text) {
        api.log(`RDP clipboard remote update contained no supported plain text formats=${mimeTypes.join(',') || 'none'}`);
        return;
      }
      if (text === lastRemoteClipboard) return;
      try {
        await api.writeClipboard(text);
        lastRemoteClipboard = text;
        status.textContent = 'Remote clipboard copied to the local clipboard.';
        api.log(`RDP clipboard remote-to-local synced bytes=${new TextEncoder().encode(text).byteLength}`);
      } catch (error) {
        api.log(`RDP clipboard remote write failed: ${error}`);
      }
    });
    // IronRDP requires a cursor callback before connect(). Keep the callback
    // local to the canvas so a remote cursor never changes the terminal UI.
    builder.setCursorStyleCallbackContext(canvas);
    builder.setCursorStyleCallback((style) => { canvas.style.cursor = style || 'default'; });
    session = await builder.connect();
    clipboardSyncEnabled = true;
    clipboardPaste.disabled = false;
    ctrlModifier.disabled = false;
    altModifier.disabled = false;
    ctrlAltDelete.disabled = false;
    zoomOut.disabled = false;
    zoomReset.disabled = false;
    zoomIn.disabled = false;
    const desktop = session.desktopSize(); canvas.width = desktop.width; canvas.height = desktop.height;
    fit.disabled = false;
    overview.disabled = false;
    panLeft.disabled = false;
    panUp.disabled = false;
    panDown.disabled = false;
    panRight.disabled = false;
    setDesktopZoom(100, { focus: false, announce: false });
    fitDesktop();
    setupRdpInputHandlers(canvas, session, {
      clipboardSyncEnabled: () => clipboardSyncEnabled,
      remoteCopyStarted: () => { status.textContent = 'Waiting for the remote clipboard…'; },
      consumeRemoteModifiers: () => {
        const modifiers = Array.from(armedModifiers.keys());
        clearRdpModifiers();
        if (metaNextArmed) {
          clearMetaNext();
          modifiers.unshift('MetaLeft');
        }
        return modifiers;
      },
      remoteModifierChordSent: (modifiers, code) => {
        status.textContent = `Remote ${[...modifiers.map(rdpKeyLabel), rdpKeyLabel(code)].join('+')} sent.`;
      },
    });
    // Keep Escape on the RDP input path even if focus is temporarily inside a
    // child element. The host overlay reserves no keyboard shortcut for Close;
    // its explicit Close button is the only action that ends the session.
    releaseRdpKeyCapture = overlay.captureKeys?.((event) => {
      if (event.code !== 'Escape' && event.key !== 'Escape') return false;
      const scancode = SCANCODE_MAP[event.code];
      if (scancode === undefined) return true;
      if (event.type === 'keydown') applyInput(session, DeviceEvent.keyPressed(scancode));
      if (event.type === 'keyup') applyInput(session, DeviceEvent.keyReleased(scancode));
      return true;
    }) || (() => {});
    status.textContent = `Connected: ${desktop.width} × ${desktop.height} — clipboard sync is active.`; canvas.focus();
    session.run().finally(() => {
      releaseRdpKeyCapture(); clearArmedModifiers();
      clipboardSyncEnabled = false; clipboardPaste.disabled = true;
      ctrlModifier.disabled = true; altModifier.disabled = true;
      ctrlAltDelete.disabled = true;
      zoomOut.disabled = true;
      zoomReset.disabled = true;
      zoomIn.disabled = true;
      fit.disabled = true;
      overview.disabled = true;
      panLeft.disabled = true;
      panUp.disabled = true;
      panDown.disabled = true;
      panRight.disabled = true;
      overviewVisible = false;
      navigator.style.display = 'none';
      stopDesktopOverview();
      status.textContent = 'RDP session ended.'; session = null;
    });
  } catch (error) {
    const detail = formatRdpError(error);
    status.textContent = `Connection failed: ${detail}`;
    api.log(`RDP prototype connection failed for ${target}: ${detail}`);
  }
});
