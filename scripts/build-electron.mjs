import esbuild from "esbuild";

const common = {
  bundle: true,
  platform: "node",
  format: "cjs",
  sourcemap: true,
  external: ["electron", "bufferutil", "utf-8-validate"]
};

await esbuild.build({
  ...common,
  entryPoints: ["src/main/index.ts"],
  outfile: "dist-electron/main.cjs"
});

await esbuild.build({
  ...common,
  entryPoints: ["src/preload/index.ts"],
  outfile: "dist-electron/preload.cjs"
});

console.log("[build-electron] main.cjs e preload.cjs compilados com sucesso.");