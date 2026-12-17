# Desktop (Electron & Tauri) Pre-Launch Audit Checklist

Use this checklist before distributing a desktop application for macOS, Windows, or Linux.

---

## 1. macOS Code Signing & Notarization (`BLOCKER`)

- **Developer ID Signing**: Sign all app bundles, helpers, frameworks, and `.dmg`/`.pkg` installers with a valid **Developer ID Application** (and **Developer ID Installer** for `.pkg`) certificate.
- **Hardened Runtime**: Enable Hardened Runtime (`options: runtime`) and attach only the minimal required entitlements—avoid `com.apple.security.cs.disable-library-validation` or `allow-jit` unless strictly necessary.
- **Apple Notarization & Stapling**: Notarize the final archive via `notarytool` and staple (`xcrun stapler staple`) so Gatekeeper never blocks first launch offline.
- **Architecture Parity**: Ship native `arm64` (Apple Silicon) and `x64` builds or a tested universal binary.

---

## 2. Windows Code Signing & SmartScreen (`BLOCKER` / `WARNING`)

- **Authenticode Signing**: Sign both the installer (`.exe`/`.msi`) and main application binaries with a valid Authenticode certificate (EV/OV or Azure Trusted Signing) to prevent SmartScreen warnings.
- **Publisher & Uninstall Metadata**: Set accurate company/publisher name, app version, icon, and a clean Windows Add/Remove Programs uninstall entry.

---

## 3. Electron & Tauri Security Baseline (`BLOCKER`)

- **Electron**:
  - Enforce `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true` on `BrowserWindow` webPreferences.
  - Never disable `webSecurity: false` or allow arbitrary `will-navigate` / `setWindowOpenHandler` redirects.
  - Validate all `ipcMain.handle` inputs and never expose raw `ipcRenderer` or Node APIs directly via `contextBridge`.
- **Tauri**:
  - Configure minimal `capabilities` / allowlists (scope filesystem and shell permissions to explicit paths/commands, never `*`).
  - Set a strict `Content-Security-Policy` in `tauri.conf.json`.

---

## 4. Auto-Updater, Packaging & UX (`WARNING` / `POLISH`)

- **Signed HTTPS Updates**: Serve update manifests over HTTPS and verify cryptographic signatures before applying updates.
- **Offline & Error Resilience**: Handle offline startup, failed update checks, and corrupted local state gracefully without crashing.
- **Native Polish**: Support standard OS shortcuts (`Cmd+Q`/`Cmd+W`/`Alt+F4`), native menus, window size/position persistence across restarts, and crash reporting.
