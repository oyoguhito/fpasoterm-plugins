/// <reference path="../../../api/fpasoterm-plugin.d.ts" />
// @fpasoterm-plugin version: 1.0.0
// @fpasoterm-plugin description: Manages sync-folder health, safe cleanup, and FpasoTerm-owned SSHFS mounts.

// The privileged parts remain native: this UI receives redacted status only
// and asks fpasoterm to perform each validated operation.
const api = window.fpasotermPluginApi;

function createButton(label, title) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.title = title || label;
  button.style.cssText = 'padding:6px 9px;border:1px solid #59738c;border-radius:4px;background:#263b4e;color:#edf5fc;cursor:pointer';
  return button;
}

function createField(label, {
  type = 'text', value = '', placeholder = '', required = false, min = undefined, max = undefined,
} = {}) {
  const wrapper = document.createElement('label');
  wrapper.style.cssText = 'display:grid;gap:4px;min-width:0;color:#d8e7f5';
  const caption = document.createElement('span');
  caption.textContent = label;
  const input = document.createElement('input');
  input.type = type;
  input.value = value;
  input.placeholder = placeholder;
  input.autocomplete = 'off';
  input.style.cssText = 'min-width:0;padding:7px;border:1px solid #59738c;border-radius:4px;background:#101820;color:#edf5fc';
  if (required) input.required = true;
  if (min) input.min = String(min);
  if (max) input.max = String(max);
  wrapper.append(caption, input);
  return { wrapper, input };
}

function syncStatusText(status) {
  const lines = [
    `Status: ${status.enabled ? 'enabled' : 'disabled'}`,
    `Health: ${status.health || 'unknown'}`,
    `Provider: ${status.provider || 'folder'}`,
    `Path: ${status.path || '(not configured)'}`,
    `Channel: ${status.channel || '(not configured)'}`,
    `Root: exists=${Boolean(status.rootExists)} readable=${Boolean(status.rootReadable)} writable=${Boolean(status.rootWritable)}`,
    `Diagnostics: ${Boolean(status.diagnosticsExists)} (${Number(status.diagnosticsBytes || 0)} bytes)`,
    `Command directory: ${status.commandsPath || '(not available)'}`,
    `Commands: active=${Number(status.activeCommands || 0)} stale=${Number(status.staleCommands || 0)} invalid=${Number(status.invalidCommands || 0)} temporary=${Number(status.temporaryFiles || 0)}`,
    `Message: ${status.message || ''}`,
    '',
    'Channels:',
  ];
  const channels = Array.isArray(status.channels) ? status.channels : [];
  if (!channels.length) lines.push('  (none found)');
  channels.forEach((item) => lines.push(
    `  ${item.name}: diagnostics=${Boolean(item.diagnosticsExists)} active=${Number(item.activeCommands || 0)} stale=${Number(item.staleCommands || 0)} invalid=${Number(item.invalidCommands || 0)} temporary=${Number(item.temporaryFiles || 0)}`,
  ));
  return lines.join('\n');
}

api.registerCommand('sync-tools.open', 'Open Sync Tools', async () => {
  if (!api.getSyncStatus || !api.getSshfsStatus) {
    throw new Error('Sync Tools requires fpasoterm 1.7.4 or later.');
  }
  const overlay = api.openElementOverlay({
    title: 'Sync Tools',
    width: 900,
    height: 760,
  });
  const root = overlay.element;
  root.replaceChildren();
  root.style.cssText = 'display:flex;flex-direction:column;gap:10px;height:100%;min-height:0;box-sizing:border-box;padding:12px;background:#15171c;color:#edf5fc;font:13px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';

  const toolbar = document.createElement('div');
  toolbar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center';
  const refreshButton = createButton('Refresh', 'Refresh sync-folder and SSHFS status');
  const cleanButton = createButton('Clean expired sync commands', 'Remove only expired, invalid, or abandoned sync command files');
  const activity = document.createElement('output');
  activity.setAttribute('aria-live', 'polite');
  activity.style.cssText = 'min-width:18em;color:#b8c7d6';
  toolbar.append(refreshButton, cleanButton, activity);

  const syncHeading = document.createElement('h2');
  syncHeading.textContent = 'Sync folder';
  syncHeading.style.cssText = 'margin:2px 0 0;font-size:16px';
  const syncStatus = document.createElement('pre');
  syncStatus.style.cssText = 'margin:0;max-height:210px;overflow:auto;white-space:pre-wrap;border:1px solid #334454;border-radius:4px;padding:9px;background:#101820;color:#d8e7f5';

  const sshfsHeading = document.createElement('h2');
  sshfsHeading.textContent = 'SSHFS mounts';
  sshfsHeading.style.cssText = 'margin:2px 0 0;font-size:16px';
  const sshfsStatus = document.createElement('output');
  sshfsStatus.setAttribute('aria-live', 'polite');
  sshfsStatus.style.cssText = 'color:#b8c7d6';
  const savedMounts = document.createElement('select');
  savedMounts.style.cssText = 'padding:7px;border:1px solid #59738c;border-radius:4px;background:#101820;color:#edf5fc';
  const localPath = document.createElement('output');
  localPath.style.cssText = 'overflow-wrap:anywhere;color:#d8e7f5';
  const copyPathButton = createButton('Copy local path', 'Copy the selected local mount path');
  copyPathButton.disabled = true;
  const savedRow = document.createElement('div');
  savedRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center';
  savedRow.append(savedMounts, copyPathButton, localPath);

  const form = document.createElement('form');
  form.style.cssText = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px';
  const host = createField('SSH host', { required: true, placeholder: 'host.example' });
  const user = createField('SSH user', { required: true, placeholder: 'user' });
  const port = createField('SSH port', { type: 'number', value: '22', min: 1, max: 65535, required: true });
  const remotePath = createField('Remote absolute path', { value: '/', required: true, placeholder: '/home/user/project' });
  const mountName = createField('Local mount name', { required: true, placeholder: 'project' });
  const identityFile = createField('Optional SSH identity file', { placeholder: 'Leave empty for normal SSH selection' });
  const password = createField('Optional SSH password', { type: 'password', placeholder: 'Never saved' });
  password.input.autocomplete = 'new-password';
  form.append(host.wrapper, user.wrapper, port.wrapper, remotePath.wrapper, mountName.wrapper, identityFile.wrapper, password.wrapper);

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px';
  const mountButton = createButton('Mount', 'Mount this SSHFS target');
  mountButton.type = 'submit';
  const unmountButton = createButton('Unmount selected', 'Unmount the selected FpasoTerm-managed mount');
  const unmountAllButton = createButton('Unmount all', 'Unmount every FpasoTerm-managed SSHFS mount');
  const forgetButton = createButton('Forget saved', 'Delete only an inactive saved mount record');
  actions.append(mountButton, unmountButton, unmountAllButton, forgetButton);
  form.append(actions);
  root.append(toolbar, syncHeading, syncStatus, sshfsHeading, sshfsStatus, savedRow, form);

  let mounts = [];
  let mountRoot = '';
  const selectedMount = () => mounts.find((mount) => mount.mountName === savedMounts.value) || null;
  const selectedMountPath = () => {
    const mount = selectedMount();
    if (!mount) return '';
    if (mount.mountPoint) return mount.mountPoint;
    const separator = mountRoot.includes('\\') ? '\\' : '/';
    return mountRoot ? `${mountRoot.replace(/[\\/]$/, '')}${separator}${mount.mountName}` : '';
  };
  const setFields = (mount) => {
    if (!mount) return;
    host.input.value = mount.host || '';
    user.input.value = mount.user || '';
    port.input.value = String(mount.port || 22);
    remotePath.input.value = mount.remotePath || '/';
    mountName.input.value = mount.mountName || '';
    identityFile.input.value = mount.identityFile || '';
    password.input.value = '';
    const path = selectedMountPath();
    localPath.textContent = path || 'Not mounted';
    copyPathButton.disabled = !path;
  };
  const refresh = async () => {
    activity.textContent = 'Refreshing…';
    const [sync, sshfs] = await Promise.all([api.getSyncStatus(), api.getSshfsStatus()]);
    syncStatus.textContent = syncStatusText(sync);
    mountRoot = sshfs.mountRoot || '';
    mounts = Array.isArray(sshfs.mounts) ? sshfs.mounts : [];
    const active = new Set(Array.isArray(sshfs.activeMountNames) ? sshfs.activeMountNames : []);
    const previous = savedMounts.value;
    savedMounts.replaceChildren(new Option('Select a saved mount', ''));
    mounts.forEach((mount) => savedMounts.add(new Option(
      `${mount.mountName}: ${mount.user}@${mount.host}:${mount.remotePath}${active.has(mount.mountName) ? '' : ' (not mounted)'}`,
      mount.mountName,
    )));
    savedMounts.value = mounts.some((mount) => mount.mountName === previous) ? previous : '';
    sshfsStatus.textContent = `${sshfs.available ? 'sshfs is available' : 'sshfs was not found'}; program: ${sshfs.programPath}; active: ${active.size}; saved: ${mounts.length}`;
    setFields(selectedMount());
    activity.textContent = 'Up to date.';
  };
  refreshButton.addEventListener('click', () => refresh().catch((error) => { activity.textContent = `Refresh failed: ${error}`; }));
  cleanButton.addEventListener('click', async () => {
    cleanButton.disabled = true;
    try {
      const result = await api.cleanSync();
      activity.textContent = `Sync clean: ${result.message}`;
      await refresh();
    } catch (error) {
      activity.textContent = `Sync clean failed: ${error}`;
    } finally {
      cleanButton.disabled = false;
    }
  });
  savedMounts.addEventListener('change', () => setFields(selectedMount()));
  copyPathButton.addEventListener('click', async () => {
    const path = selectedMountPath();
    if (!path) return;
    try { await api.writeClipboard(path); activity.textContent = `Local path copied: ${path}`; }
    catch (error) { activity.textContent = `Could not copy local path: ${error}`; }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    mountButton.disabled = true;
    try {
      const result = await api.mountSshfs({
        host: host.input.value.trim(), user: user.input.value.trim(), port: Number(port.input.value),
        remotePath: remotePath.input.value.trim(), mountName: mountName.input.value.trim(),
        identityFile: identityFile.input.value.trim() || null, password: password.input.value || null,
      });
      activity.textContent = `${result.message}: ${result.mountPoint}`;
      password.input.value = '';
      await refresh();
    } catch (error) {
      password.input.value = '';
      activity.textContent = `Mount failed: ${error}`;
    } finally {
      mountButton.disabled = false;
    }
  });
  unmountButton.addEventListener('click', async () => {
    const mount = selectedMount();
    if (!mount) return (activity.textContent = 'Select the saved mount to unmount.');
    try { const result = await api.unmountSshfs(mount.mountName); activity.textContent = `${result.message}: ${result.mountPoint}`; await refresh(); }
    catch (error) { activity.textContent = `Unmount failed: ${error}`; }
  });
  unmountAllButton.addEventListener('click', async () => {
    if (!mounts.length) return (activity.textContent = 'No saved SSHFS mounts to remove.');
    try { activity.textContent = await api.unmountAllSshfs(); await refresh(); }
    catch (error) { activity.textContent = `Unmount all failed: ${error}`; }
  });
  forgetButton.addEventListener('click', async () => {
    const mount = selectedMount();
    if (!mount) return (activity.textContent = 'Select the saved mount to forget.');
    try { const result = await api.forgetSshfs(mount.mountName); activity.textContent = `${result.message}: ${result.mountPoint}`; await refresh(); }
    catch (error) { activity.textContent = `Forget saved mount failed: ${error}`; }
  });
  await refresh();
  savedMounts.focus({ preventScroll: true });
});
