# Sync Tools

This official plugin moves the Sync user interface out of fpasoterm's core
window menu. It shows the configured sync-folder health, removes only expired
or invalid sync command files, and manages FpasoTerm-owned SSHFS mounts.

Install it with a compatible fpasoterm release:

```bash
fpasoterm --plugin-install integration/sync-tools --enable
```

The plugin needs fpasoterm 1.7.4 or later. It never receives the sync command
secret, direct filesystem handles, or an unrestricted process launcher. The
native host continues to own HMAC signing, config updates, sync-folder path
validation, SSHFS process management, and Windows mapped-drive handling.

Passwords entered for an SSHFS mount are used once, cleared from the plugin
form immediately after the request, and are not written to configuration,
Diagnostics, sync files, or mount records. Use only a trusted local plugin
source, as with every fpasoterm plugin.

The command opens **Sync Tools** under the hamburger menu's **Plugins** section.
Use **Refresh** to read redacted health and mount state, **Clean expired sync
commands** to remove only safe stale files, and the SSHFS controls to create,
unmount, or forget FpasoTerm-managed mounts. For platform prerequisites and
the SSHFS-Win behavior, see fpasoterm's SSHFS documentation.
