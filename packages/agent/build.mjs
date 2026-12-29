import { build } from "esbuild";
import {
  chmodSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  copyFileSync,
} from "node:fs";

const outfile = "dist/marketmind.cjs";
const result = await build({
  entryPoints: ["src/cli.mjs"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  outfile,
  metafile: true,
  banner: { js: "#!/usr/bin/env node" },
});
chmodSync(outfile, 0o755);
copyFileSync("../../LICENSE", "dist/LICENSE");

// Ship the license for each dependency included in the standalone executable.
const packages = new Set();
for (const file of Object.keys(result.metafile.inputs)) {
  const match = file.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/);
  if (match) packages.add(match[1]);
}
const notices = [...packages].sort().map((dir) => {
  const license = readdirSync(dir).find((file) =>
    /^licen[cs]e(\..*)?$/i.test(file),
  );
  if (!license) throw new Error("Missing license for " + dir);
  return dir + "\n" + readFileSync(dir + "/" + license, "utf8");
});
writeFileSync("dist/THIRD-PARTY.txt", notices.join("\n\n"));
