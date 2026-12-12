# DevKit Plugins

[简体中文](README.zh-CN.md) · [Developer guide](docs/development.md) · [开发手册](docs/development.zh-CN.md) · [Downloads](https://github.com/suyh1/DevKit-Plugins/releases/tag/official-plugins)

Build DevKit's official plugins without a desktop checkout. This repository contains the source, package builder, development examples and independent GitHub Actions workflow. The initial five packages reproduce the SHA-256 digests shipped by [DevKit](https://github.com/suyh1/DevKit) at commit [4cac55e](https://github.com/suyh1/DevKit/commit/4cac55e).

<!-- downloads -->
Choose the SSH target platform. Offline upgrades also need the [signed catalog](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/official-plugins.json). Search requires a host with plugin API 2. DevKit 3.5.0 includes search.

### Intelligence

- Offline smart search · [task-search-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/task-search-1.0.0.devkit-plugin)

### Graphics and design

- Mermaid diagrams · [mermaid-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/mermaid-1.0.0.devkit-plugin)

### Documents and collaboration

- Todo lists · [project-todos-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/project-todos-1.0.0.devkit-plugin)

### Runtimes and drivers

- Remote Node.js runtime (Windows x64) · [ssh-node-win32-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-win32-x64-1.0.0.devkit-plugin)
- Remote Node.js runtime (Linux x64) · [ssh-node-linux-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-x64-1.0.0.devkit-plugin)
- Remote Node.js runtime (Linux ARM64) · [ssh-node-linux-arm64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-arm64-1.0.0.devkit-plugin)
<!-- end downloads -->

## Build

Use Node.js 24 and npm. Full builds also need tar and, on Linux and macOS, unzip.

```sh
git clone https://github.com/suyh1/DevKit-Plugins.git
cd DevKit-Plugins
npm ci --ignore-scripts
npm test
npm run build
npm run verify
```

Find the archives and `official-plugins.json` in `dist/`. To build only one plugin, run `npm run build -- mermaid`. A partial build leaves the catalog untouched.

## Try the SDK

```sh
npm run plugin -- create my-tool
npm run plugin -- validate my-tool
npm run plugin -- dev my-tool "  Hello  "
npm run plugin -- build my-tool
```

The sample runs as local Node.js code. Run only your own or reviewed source. SDK text tools are development examples. Desktop DevKit currently accepts only compatible official packages from a signed catalog. To install an official package offline, match its filename to `devkit plugin list --json` and run `devkit plugin import "./mermaid-1.0.0.devkit-plugin"` from the download folder.

## License

See [LICENSE](LICENSE) for the DevKit terms and earlier notices. Third-party components retain their own licenses.
