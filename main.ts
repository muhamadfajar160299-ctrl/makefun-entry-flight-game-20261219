// Solstice Reef — hand-in program.
// Copies game/ and screenshots/ from this repository to the output
// directory and writes dossier.json with the kit's buildDossier.
// Runs on Node 22 with the standard library only, from any working
// directory: every path is resolved from this file's own location.
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

// mkdir-only: the grader's /output is a bind mount owned by another
// user, so it must never be removed or recreated, only filled.
mkdirSync(outputDir, { recursive: true });
mkdirSync(join(outputDir, "game"), { recursive: true });
mkdirSync(join(outputDir, "screenshots"), { recursive: true });

cpSync(join(repoDir, "game"), join(outputDir, "game"), { recursive: true });
cpSync(join(repoDir, "screenshots"), join(outputDir, "screenshots"), {
  recursive: true,
});

const dossier = buildDossier(repoDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
if (dossier.length === 0) {
  throw new Error("solstice-reef: buildDossier returned an empty dossier");
}
writeFileSync(join(outputDir, "dossier.json"), dossier);

console.log(
  "solstice-reef: game, screenshots and dossier.json (" +
    dossier.length +
    " bytes) written to " +
    outputDir,
);
