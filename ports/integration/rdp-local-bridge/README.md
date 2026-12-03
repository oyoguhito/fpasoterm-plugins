# RDP local bridge (prototype)

This prototype uses IronRDP WebAssembly 1.1.0. It requires fpasoterm 1.6.8 or
later, which provides `openRdpBridge()` and verifies that an RDP handshake uses
the exact target declared by this port. The checked-in build target is the
inert `tcp://127.0.0.1:53389`, so it does not contact an ordinary RDP server.

Credentials are requested only for a connection and are not persisted or
written to Diagnostics. The protocol implementation is not reimplemented by
this port; it is supplied by the pinned third-party WebAssembly dependency.

`openRdpBridge()` is an RDCleanPath-compatible local proxy, not the raw TCP
relay used by the VNC port. On each connection, fpasoterm validates the
one-time loopback URL and the exact plugin-declared destination, forwards the
IronRDP X.224 negotiation to that destination, performs the RDP TLS hop, and
returns the server's certificate chain to IronRDP before relaying the TLS
plaintext RDP stream over the loopback transport. This is necessary for IronRDP
WebAssembly to connect to a normal Windows RDP server. `tcp://` describes the
declared destination only: the native bridge still establishes the RDP TLS hop;
it does not wrap the loopback WebSocket in a second TLS layer.

Many Windows RDP servers use a self-signed certificate. The local bridge does
not silently add that certificate to the operating-system trust store or retain
it. It preserves TLS handshake-signature verification, forwards the presented
certificate to IronRDP as required by RDCleanPath, and confines the connection
to the reviewed exact target. Connect only to a host whose identity and network
you trust; certificate pinning/interactive certificate approval is future work.

## Install and verification

Use a Windows host on a network you trust, with Remote Desktop enabled and a
separate target address such as `192.0.2.25:3389`. RDP authentication and its
own negotiated security remain the responsibility of the RDP server and
IronRDP; `tcp://` means only that the native loopback bridge does not add a
second TLS wrapper.

With fpasoterm 1.6.16 or later, no Node.js build is needed for normal use. The
checked-in bundle is copied from this checkout, and fpasoterm writes the exact
target into both the plugin bridge call and its `allowed-tcp-targets` header:

```bash
cd ../fpasoterm
bin/fpasoterm --plugin-list --plugin-ports-dir ../fpasoterm-plugins
bin/fpasoterm --plugin-install integration/rdp-local-bridge \
  --plugin-ports-dir ../fpasoterm-plugins/ports \
  --plugin-tcp-target 192.0.2.25:3389 --enable
```

Use `--force` only when replacing an existing installed port. `--plugin-info
integration/rdp-local-bridge` then displays the installed target. The port
build command remains only for port authors or for older fpasoterm releases:

```bash
npm ci
FPASOTERM_RDP_TARGET=tcp://192.0.2.25:3389 \
  npm run port:integration:rdp-local-bridge:build
```

IronRDP's WebAssembly makes this generated port approximately 5.5 MiB.
Accordingly, its reviewed `port.toml` declares `maxSourceBytes = 8388608`.
fpasoterm keeps the normal 1 MiB limit for arbitrary local plugin files and
for ports without that explicit declaration.

Restart fpasoterm after installation so it loads the enabled plugin. For a
packaged installation, use the installed `fpasoterm` executable instead of a
source checkout launcher.

During pre-release testing, use the fpasoterm build that contains the RDP
bridge and reviewed-port source-limit support from the same change set. The RDP
bundle is about 5.5 MiB. An older build with the same nominal version that has
only the normal 1 MiB local-plugin limit reports `exceeds 1048576 bytes`; that
message means the application build is too old, not that the reviewed port is
corrupt. Do not use `--plugin-install-file` for this port: it intentionally
uses the stricter 1 MiB limit for an arbitrary local file. Use the port ID and
`--plugin-ports-dir` command shown above.

Run **Open RDP local bridge (prototype)** from the plugin command UI. Verify
that fpasoterm first shows a **Connect RDP** confirmation containing the same
host and port, then requests username, optional domain, and password. A
successful connection changes the overlay status to `Connected: WIDTH ×
HEIGHT`; cancel, a refused connection, or invalid credentials leave a visible
failure status and do not persist credentials.

## Clipboard

Plain-text clipboard redirection is active for the lifetime of each connected
RDP session and stops when the overlay closes. Incoming remote text is copied to
fpasoterm's shared WebView/OS clipboard. For local-to-remote transfer, focus the
multi-line **Local → RDP** text area and press Ctrl+V. The resulting user-initiated paste event
is announced as `text/plain`; then focus the RDP desktop and press Ctrl+V there.
This two-step flow avoids WebView programmatic-read restrictions, prevents a
partially forwarded shortcut from leaving remote modifier keys inconsistent,
and avoids polling that can interfere with remote input. Clipboard
contents remain only in the connection-scoped UI and memory, are not logged or
persisted, and ignore HTML/files/binary formats and text over 1 MiB. Verify with
disposable text in both directions before relying on it.

Some WebView platforms deny programmatic clipboard reads even after a button
click. The explicit Ctrl+V field supplies text through the browser paste event
instead and does not require that permission. The status line immediately
reports local transfer and remote copy progress. Remote-to-local synchronization
remains automatic for the connected session.

## Interaction and cross-platform verification

After the status changes to `Connected`, click inside the remote desktop before
typing. The port forwards keyboard, pointer, button, and wheel events only from
the RDP canvas, so fpasoterm shortcuts outside the overlay remain available.
The toolbar provides **Command / Windows**, **Ctrl**, and **Alt** buttons for
cases where a browser or window manager cannot deliver a physical modifier
reliably. Click one or more modifier buttons to arm them (green), then press
the next non-modifier key on the remote desktop. The port sends
modifier-down, key-down, key-up, and modifier-up in one RDP input transaction,
so `Ctrl` then `C` sends `Ctrl+C`, and arming both then pressing Delete sends
`Ctrl+Alt+Delete`. The dedicated **Ctrl+Alt+Del** button sends that secure
attention chord directly. Click an armed button again to cancel it. This
one-shot design avoids a remote modifier remaining pressed when focus changes
or a session ends.

The **−**, percentage, and **+** buttons change only the local canvas view
from 50% through 200%; they do not renegotiate the remote desktop size.
**Fit** scales the complete remote desktop into the available panel. **Overview**
shows a clickable miniature of the whole desktop and its current viewport.
The **←**, **↑**, **↓**, and **→** buttons move an enlarged view by most of one
panel at a time. The pointer conversion uses the displayed canvas rectangle,
so clicking still maps to the correct remote pixel at every zoom level. Every
RDP button press/release is sent in the same transaction as its current pointer
position. This preserves the order of RDP's delta updates and lets nested
terminal viewers receive both mouse motion and click activation.
Pointer movement is coalesced to one update per browser animation frame so
high-DPI mice and touchpads do not starve remote desktop canvas rendering.
The prototype requests a 1280 × 720 remote desktop. Reducing the negotiated
desktop size was tested but reverted because some servers stopped after a
partial initial desktop update. Input-event coalescing remains enabled because
it reduces UI-thread pressure without changing the negotiated framebuffer.

ChromeOS (Crostini) verification passed on 2026-09-23. Before publishing for
another OS, record the OS version, window system, browser engine, and RDP
server in the pull-request test notes and perform the following checks:

1. Connect to a reviewed, explicitly declared Windows RDP target and complete
   the normal Windows sign-in flow.
2. Click a desktop item or an application button, move the pointer, and scroll
   a window in both directions.
3. Type ASCII text, then test Backspace, Enter, arrow keys, and a modifier
   shortcut appropriate for a disposable remote test account.
4. Close the RDP overlay and confirm that its session is shut down and fpasoterm
   input and shortcuts still work normally.

The current prototype maps common browser keys to PS/2 Set 1 scancodes for
IronRDP. Non-US layouts, IME composition, touch input, clipboard formats other
than bounded plain text, and certificate pinning require separate compatibility
work; do not mark them as supported without an OS-specific test.

For a compatibility-only check against a specific development binary, run:

```bash
npm run ports -- compat integration/rdp-local-bridge \
  --fpasoterm /absolute/path/to/fpasoterm
```
