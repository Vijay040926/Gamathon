# GHOST WARD • Nava-Nagara, 2029

## How to run offline on Windows

Open PowerShell in the project root. With the existing dependencies installed, rebuild the production bundle.

```powershell
Set-Location frontend
npm --offline run build
npm --offline run lint
Set-Location ..
```

On the prepared Windows demo machine, start the local game and OpenVINO service.

```powershell
.\backend\.venv\Scripts\python.exe -B demo.py
```

Open http://127.0.0.1:8000/ in the browser. To run without inference, use this command instead and open http://127.0.0.1:4173/.

```powershell
.\backend\.venv\Scripts\python.exe -B demo.py --static
```

The launcher serves frontend/dist. The built game requires neither npm nor node_modules at runtime. Keep index.html and assets together. The Python launcher requires the prepared Python environment. For a standalone static host, serve dist at the site root and open /?static=1. Avoid opening index.html directly from the filesystem.

## Graphics

Classic is the default pending a sustained Medium result on the Intel demo PC. During a shift use **P → Graphics → Resume**. The preference is local to the origin. Ghost Replay always uses Classic. WebGL2 failure, context loss or sustained Low performance below 40 FPS switches the running shift back to Classic.

Drag empty ground to pan. Use the wheel or pinch to zoom. Right-drag horizontally to orbit and vertically to tilt. Q/E or two-finger twist also orbit. F or double-click resets framing. Drag a crew to a call, hold an ambulance to counter a takeover, and hold X to scan.

## Offline renderer lab

For history fallback on lab routes, run the following in frontend after the production build.

```powershell
npm --offline run preview -- --host 127.0.0.1 --port 4188
```

Open http://127.0.0.1:4188/dev/render3d?shift=7&tier=1 for the local fixture. Use tier 0, 1 or 2 for Low, Medium or High. Add &still=13 to freeze the weather and stop the simulation at tick 40 for comparisons. Save scene exports the city and gameplay markers. The DOM controls are intentionally excluded. Use &play&pilot for a scripted run without campaign saves. The lab shows CPU submission timings, not GPU timings. WebGL draw includes the whole scene. Static shadows refresh on the first frame and during High lightning.

To compare tiers, keep the viewport, shift and weather identical and record the resolution percentage. Check Chrome DevTools Performance with CPU throttling set to 4× separately. Test live play on the Intel demo PC before changing the default.

# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```


