import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

// SOURCE-OF-TRUTH: env loading for the server process — Next.js auto-loaded
// .env.local into process.env; Vite does not, and @smartekai/ai reads
// process.env at call time. Load the app's env files (no VITE_ prefix filter)
// into process.env without clobbering vars already set in the shell.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }

  return {
    resolve: { tsconfigPaths: true },
    plugins: [nitro(), tanstackStart(), viteReact(), tailwindcss()],
    // @smartekai/* packages are JIT (exports point at TypeScript source), so
    // Vite compiles them for both client and SSR — they must not be externalized.
    ssr: {
      // lucide-react is installed at different versions across workspace
      // packages; externalizing it in SSR resolves a single hoisted copy and
      // diverges from the client's importer-relative resolution, causing
      // hydration mismatches on icons. Keep it in the vite graph for both.
      noExternal: ["lucide-react"],
    },
  };
});
