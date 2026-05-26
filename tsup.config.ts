import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node20",
  outDir: "dist",
  clean: true,
  dts: false,
  sourcemap: false,

  external: ["@myfinal/plugin-runtime"],
  noExternal: ["reflect-metadata", "rss-parser"],

  // 注入 require shim，解决 rss-parser 等 CommonJS 包的 require() 调用
  banner: {
    js: `import { createRequire } from 'module'; const require = createRequire(import.meta.url);`,
  },
});
