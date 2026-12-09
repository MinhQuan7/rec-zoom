import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cargoBin = path.join(os.homedir(), ".cargo", "bin");
const npmBin = path.join(root, "node_modules", ".bin");

process.env.PATH = [cargoBin, npmBin, process.env.PATH ?? ""].join(path.delimiter);

const tauriBin =
  process.platform === "win32"
    ? path.join(npmBin, "tauri.cmd")
    : path.join(npmBin, "tauri");

if (!fs.existsSync(tauriBin)) {
  console.error(`tauri CLI not found at ${tauriBin}. Run: npm install`);
  process.exit(1);
}

if (!fs.existsSync(path.join(cargoBin, process.platform === "win32" ? "cargo.exe" : "cargo"))) {
  console.error(`cargo not found in ${cargoBin}. Install Rust from https://rustup.rs`);
  process.exit(1);
}

const args = process.argv.slice(2);
const child = spawn(tauriBin, args, {
  stdio: "inherit",
  shell: true,
  env: process.env,
  cwd: root,
});
child.on("exit", (code) => process.exit(code ?? 1));
