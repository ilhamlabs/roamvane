import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve("..");
const interpreter = process.platform === "win32"
  ? path.join(root, ".venv", "Scripts", "python.exe")
  : path.join(root, ".venv", "bin", "python");
const data = process.env.ROAMVANE_E2E_DATA_DIR ?? mkdtempSync(path.join(tmpdir(), "roamvane-e2e-"));
if (path.dirname(data) !== path.resolve(tmpdir()) || !path.basename(data).startsWith("roamvane-e2e-")) {
  throw new Error("E2E data must be an isolated temporary directory.");
}
const child = spawn(existsSync(interpreter) ? interpreter : "python", ["-m", "app.main"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, PYTHONPATH: path.join(root, "backend"),
    ROAMVANE_DATA_DIR: data, ROAMVANE_DEMO_MODE: "true", ROAMVANE_LOG_LEVEL: "WARNING",
    ROAMVANE_ALLOWED_HOSTS: "localhost,127.0.0.1,::1" },
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => {
  // data is the exact unique directory created above, never a user directory.
  rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  process.exit(code ?? 0);
});
