import fs from "fs";
let s = fs.readFileSync("scripts/fetch_dem.mjs", "utf8");
s = s.replace("const Z = 8, TS = 256", "const Z = 9, TS = 256");
s = s.replace('const tileDir = path.join(ROOT, "scripts", "tiles", String(Z));', 'const tileDir = "D:/mapdem/tiles/" + Z;');
s = s.replace("const cache = path.join(ROOT, \"scripts\", `mosaic_z${Z}.bin`);", "const cache = `D:/mapdem/mosaic_z${Z}.bin`;");
fs.writeFileSync("scripts/fetch_dem9.mjs", s);
console.log("fetch_dem9 written", s.includes("D:/mapdem"));