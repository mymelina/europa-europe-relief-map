import fs from "fs";
const s = fs.readFileSync("C:/Users/dream/Desktop/map/cn/中国地理-原版备份.html", "utf8");
console.log("len", s.length);
const keys = ["decodeHeight", "height.txt", "const W", "const H", "W =", "H =", "srcW", "srcH", "TIERS", "seg:", "chunks:", "overlay:", "night:", "shSteps", "const Z", "Z =", "zoom", "terrarium", "base64,", "satellite", "imagery", "arcgis", "World_Imagery", "sentinel", "uSat", "satTex", "MeshStandard", "planeSeg", "SEG"];
for (const k of keys) {
  let i = s.indexOf(k);
  let n = 0;
  const hits = [];
  while (i !== -1 && n < 4) { hits.push(i); n++; i = s.indexOf(k, i + 1); }
  if (hits.length) console.log("KEY", JSON.stringify(k), "count>=", n, "first@", hits[0], "ctx:", JSON.stringify(s.slice(Math.max(0, hits[0] - 60), hits[0] + 120)));
}
// total base64 payload size (scan without regex)
let total = 0, cnt = 0, i = s.indexOf("base64,");
const sizes = [];
while (i !== -1 && cnt < 60) {
  const j = i + 7;
  const ends = ['"', "'", ")", "\n", " ", ";"].map((c) => s.indexOf(c, j)).filter((x) => x !== -1);
  const end = ends.length ? Math.min(...ends) : s.length;
  const L = end - j;
  if (L > 1000) { total += L; cnt++; sizes.push(L); }
  i = s.indexOf("base64,", end);
}
console.log("bigBase64 blobs", cnt, "totalChars", total, "sizes", sizes.slice(0, 12));