# eBoard - Infinite Canvas Whiteboard 🎨

eBoard is a high-performance, modern, infinite-canvas whiteboard application built with Vanilla JS and Vite. It is designed to be lightweight, lightning-fast, and vector-based.

## Features ✨

- **Infinite Canvas:** Pan seamlessly in any direction with middle-mouse click or spacebar+drag.
- **Vector Engine:** Drawn paths, shapes, and elements are treated as independent vectors.
- **Smart Object Eraser:** Erase entire strokes and objects precisely.
- **Proportional Scaling & Multi-Selection:** Select multiple elements via marquee dragging and scale them proportionally without distortion.
- **Smart PDF Export:** Intelligently exports the selected objects, or the full bounding box of all drawn items.
- **Shapes & Colors:** Easily switch between pens, rectangles, circles, and an array of colors via beautiful Popover menus.
- **Progressive Web App (PWA):** Works completely offline with Service Workers.

## Technology Stack 🛠️

- **Core:** Vanilla JavaScript (No heavy frameworks!)
- **Styling:** Vanilla CSS (Modern CSS variables, flex/grid, glassmorphism)
- **Bundler:** Vite
- **Dependencies:** `jspdf` (for PDF exports)

## Installation & Setup 🚀

1. **Clone the repository:**
   ```bash
   git clone https://github.com/yourusername/eboard.git
   cd eboard
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Run the development server:**
   ```bash
   npm run dev
   ```

4. **Build for production:**
   ```bash
   npm run build
   ```

## Folder Structure 📂

- `src/core/` - The core vector canvas engine (`canvas.js`).
- `src/utils/` - Utility classes for storage, media exporting (`storage.js`, `media.js`).
- `src/styles/` - CSS styling for the interface (`style.css`).
- `src/main.js` - Main entry point connecting UI and logic.
- `public/` - Static assets, PWA manifest, and service worker.

## License 📜

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

> Built with ❤️ by Mukhammad
