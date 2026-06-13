# StellarClient

A custom, high-performance offline Minecraft launcher built from the ground up with Electron and Node.js. Designed for ultimate speed, aesthetics, and user experience.

![StellarClient Demo](./assets/icon.ico) <!-- Replace with a real screenshot when you push to GitHub -->

## 🌟 Features

*   **Modern, Tabbed Interface:** A beautiful, responsive glassmorphism UI separated into Mods, Shaders, Textures, and Settings.
*   **One-Click Content Syncing:** 
    *   Directly search and download **Mods**, **Shaders**, and **Texture Packs** from Modrinth within the launcher.
    *   Smart caching ensures content isn't downloaded twice.
*   **Aggressive Optimizations (FPS Boost):**
    *   Automatically injects Aikar's optimized Garbage Collection JVM flags.
    *   Forces the dedicated GPU (High Performance) on Windows via the registry.
    *   Elevates the game process to **High Priority** in Windows to prevent background stutters.
    *   Disables Windows Fullscreen Optimizations for the game executable to minimize input lag.
*   **Advanced Settings Engine:** Easily control RAM allocation, custom Java paths, JVM arguments, screen resolution, fullscreen mode, and launcher close behavior.
*   **Streaming Java Downloads:** Automatically fetches and streams Adoptium Java 21 to disk with a live progress bar.

## 🚀 Getting Started

### Prerequisites
*   [Node.js](https://nodejs.org/) (v16 or higher)
*   [Git](https://git-scm.com/)

### Installation

1.  Clone the repository:
    ```bash
    git clone https://github.com/YourUsername/StellarClient.git
    cd StellarClient
    ```

2.  Install dependencies:
    ```bash
    npm install
    ```

3.  Start the launcher in development mode:
    ```bash
    npm start
    ```

### Building for Production
To package the app into a standalone `.exe` installer for Windows:
```bash
npm run dist
```
The resulting executable will be placed in the `dist/` directory.

## 🛠️ Built With
*   [Electron](https://www.electronjs.org/) - Desktop framework
*   [minecraft-launcher-core](https://www.npmjs.com/package/minecraft-launcher-core) - Core launch engine
*   [Axios](https://axios-http.com/) - Network requests
*   [Modrinth API](https://docs.modrinth.com/api-spec/) - Content discovery

## 📄 License
This project is licensed under the ISC License.
