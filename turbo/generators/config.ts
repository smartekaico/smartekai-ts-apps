import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PlopTypes } from "@turbo/gen";

// `npx turbo gen saas-app` — scaffolds a new TanStack Start app in apps/<name>,
// wired to the shared packages (ui, marketing, typescript-config), Tailwind 4
// with @source for the shared packages, and a Dockerfile for Dokploy.

type Answers = { name: string; title: string; port: string };

const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

function usedPorts(root: string): number[] {
  const apps = join(root, "apps");
  return readdirSync(apps).flatMap((app) => {
    const file = join(apps, app, "package.json");
    if (!existsSync(file)) return [];
    const scripts = JSON.parse(readFileSync(file, "utf8")).scripts ?? {};
    const match = /(?:--port\s+|PORT=)(\d+)/.exec(scripts.dev ?? "");
    return match ? [Number(match[1])] : [];
  });
}

export default function generator(plop: PlopTypes.NodePlopAPI): void {
  const root = plop.getDestBasePath();
  const nextPort = Math.max(2999, ...usedPorts(root)) + 1;

  plop.setGenerator("saas-app", {
    description: "New SaaS app in apps/ (TanStack Start + shared ui/marketing, Dokploy-ready)",
    prompts: [
      {
        type: "input",
        name: "name",
        message: "App folder/package name (kebab-case, e.g. dental-os):",
        validate: (input: string) => {
          if (!NAME.test(input)) return "Use kebab-case: lowercase letters, digits and dashes.";
          if (existsSync(join(root, "apps", input))) return `apps/${input} already exists.`;
          return true;
        },
      },
      {
        type: "input",
        name: "title",
        message: "Display name (e.g. Dental OS):",
        // inserted raw into TS string literals and JSX, so no quotes/backslashes/braces
        validate: (input: string) => {
          if (!input.trim()) return "Required.";
          if (/["'`\\{}<>]/.test(input)) return "Avoid quotes, backslashes, braces and angle brackets.";
          return true;
        },
      },
      {
        type: "input",
        name: "port",
        message: "Local dev port:",
        default: String(nextPort),
        validate: (input: string) => {
          const port = Number(input);
          if (!Number.isInteger(port) || port < 1024 || port > 65535) return "Pick a port 1024–65535.";
          if (usedPorts(root).includes(port)) return `Port ${port} is already used by another app.`;
          return true;
        },
      },
    ],
    actions: [
      {
        type: "addMany",
        destination: "{{ turbo.paths.root }}/apps/{{ name }}",
        base: "templates/saas-app",
        templateFiles: "templates/saas-app/**/*",
        globOptions: { dot: true },
        // template files are named *.hbs so editors and tsc ignore them
        stripExtensions: ["hbs"],
      },
      (answers) => {
        const { name } = answers as Answers;
        const file = join(root, "package.json");
        const pkg = JSON.parse(readFileSync(file, "utf8"));
        pkg.scripts[`dev:${name}`] = `turbo run dev --filter=${name} --output-logs=full`;
        writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
        return `added root script dev:${name}`;
      },
      (answers) => {
        const { name } = answers as Answers;
        // link the new workspace, then generate the route tree so type-check
        // passes before the first build (the Vite plugin regenerates it later)
        execSync("npm install --no-audit --no-fund", { cwd: root, stdio: "inherit" });
        execSync("npx tsr generate", { cwd: join(root, "apps", name), stdio: "inherit" });
        return `installed and generated routes for apps/${name}`;
      },
    ],
  });
}
