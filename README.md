<p align="center">
  <img width=200px src=https://github.com/nats-nui/nui/assets/22039194/626b87c8-66ba-433c-8785-dc934b61cbe2" alt="NATS WebUI Logo"/> 
</p>

# NUI
---
#### Free and Open Source NATS management GUI.
Easily manage your NATS core, streams and buckets, both from Desktop App or Web interface!

<p align="center">
  <img width=650px src="https://github.com/nats-nui/nui/assets/22039194/9a0221e4-b63c-4964-ad89-1fd6d9d54424" alt="NATS WebUI Logo"/> 
</p>



### Features :factory:

- Core NATS Pub/Sub: view and send NATS messages
- Request / reply: send requests and easily view related response
- Multiple format visualization (text, json, hex, protobuf, cbor and much more supported)
- Streams management: view, create adn tweak stream configs
- Stream messages: view, filter and operate with stream messages
- Stream operations like purge and message deletion
- KV Store management: View and create KV buckets
- KV entries: view, filter and edit entries
- KV entries history: acces each entry history to see past updates / deletes
- Object store management with listing and file upload/download
- File preview in Object store
---
### UI :computer:

- Multiple parallel connection allowed at the same time
- Card stack UI to manage the workspace as needed

---
### Coming soon...or later 😸

- Streams backup / restore

---
# Get Started 🚀
- Try the [Live Demo](https://natsnui.app/demo/).
- [Download](https://natsnui.app/downloads/) Desktop app or deploy with [Docker](https://natsnui.app/downloads/#deploying-with-docker) or [Helm](https://github.com/nats-nui/k8s) (Experimental).

#### macOS Desktop App Installation tweak
- Right-click the PKG and select **Open** (to bypass macOS quarantine, [see Apple documentation](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac)).
- If the app installs to`/Users/runner/work/nui/nui/build/bin/nui-app.app`, move it to your **Applications** folder.
---

# Schema handling
- **[Protobuf Message Guide](internal/schemas/PROTOBUF_USAGE.md)** - How to decode protobuf messages with your own schemas
- **[CBOR + CDDL Message Guide](internal/schemas/CDDL_USAGE.md)** — Read and send CBOR with optional CDDL schemas

# Build and run Locally
The projects uses Go and Wails.io as to run the BE and React on Vite on FE.

### Prerequisites
- Go 1.27.4
- Node 22
- Wails v2.17.1 (the Makefile runs the pinned CLI with `go run`; no global installation is needed)
- Linux desktop: GTK3 and WebKitGTK development packages.

  ```sh
  sudo apt-get install build-essential pkg-config libgtk-3-dev libwebkit2gtk-4.0-dev libwebkit2gtk-4.1-dev
  ```

To build and run the project locally:

#### web app
```
npm --prefix frontend install
make dev-web
```
starts the application in web mode, using the `db` dir as persistent data directory

#### desktop app
```
make dev
```
starts wails in development mode, building the application based on the underlying operating system

`make dev` trusts the native webview's `wails.localhost` development host while preserving any additional `WAILS_DEV_ALLOWED_HOSTS`. Desktop mode uses the real backend even when `VITE_API_MOCK=true` is set for browser development.

Use `make build` for a desktop production build and `make test` for Go tests.

#### Docker

`docker compose up -d` runs NATS 2.15.3 (plain and mutual TLS) and the published NUI `edge` image.
