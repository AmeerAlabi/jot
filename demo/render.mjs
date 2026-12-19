// Cuts, speeds up waits, frames the recording in a rounded window on a gradient wallpaper, and adds music + click sounds.
// Run: node demo/render.mjs   (uses demo/out/raw.mp4 + meta.json written by record.mjs)
import ffmpeg from "ffmpeg-static";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "out");
const P = (f) => path.join(OUT, f);
const run = (args) => execFileSync(ffmpeg, ["-y", "-loglevel", "error", ...args], { stdio: ["ignore", "ignore", "inherit"], maxBuffer: 1 << 28 });
const { fast, total, clicks = [], cardStart = 7.6, videoStart = 0, caps = [] } = JSON.parse(readFileSync(P("meta.json"), "utf8"));
const SPEED = Number(process.env.SPEED ?? 24);
const TARGET = Number(process.env.TARGET ?? 158);

// 1. Frames are stamped on the script clock, so raw video time = script time - videoStart.
const OFFSET = -videoStart;
console.log("video offset vs script clock:", OFFSET.toFixed(2) + "s");

// 2. Timeline: fast-forward waits, keep story cards at 1x, compress the middle evenly to hit TARGET.
const totalRaw = total + OFFSET;
const shift = (t) => t + OFFSET;
const fastM = fast.map(([x, y, sp = SPEED]) => [x === 0 ? 0 : shift(x), shift(y), sp]);
const INTRO_END = cardStart + OFFSET + 15.1;
const END_START = totalRaw - 5.4;
const capW = caps.map(([x, y]) => [shift(x), shift(y)]);
// protected = story cards + a full reading window for every caption (never sped up)
const prot = [[0.0, 0.0], [cardStart + OFFSET, INTRO_END], [END_START, totalRaw], ...capW];
const pts = [...new Set([0, totalRaw, ...fastM.flatMap(([x, y]) => [x, y]), ...prot.flat()].map((v) => Math.min(Math.max(v, 0), totalRaw)))].sort((x, y) => x - y);
const inP = (m) => prot.some(([x, y]) => m >= x && m < y);
const fastAt = (m) => fastM.find(([x, y]) => m >= x && m < y);
const cls = [];
for (let i = 0; i + 1 < pts.length; i++) { const x = pts[i], y = pts[i + 1]; if (y - x < 1e-3) continue; const m = (x + y) / 2; cls.push([x, y, inP(m) ? "P" : fastAt(m) ? fastAt(m)[2] : "M"]); }
const durOf = (t) => cls.filter(([, , c]) => c === t).reduce((s, [x, y]) => s + (y - x), 0);
const protLen = durOf("P");
const fastLen = cls.filter(([, , c]) => typeof c === "number").reduce((s, [x, y, c]) => s + (y - x) / c, 0);
const midLen = durOf("M");
const k = Math.min(3.5, Math.max(1, midLen / Math.max(1, TARGET - protLen - fastLen)));
const parts = cls.map(([x, y, c]) => [x, y, c === "P" ? 1 : c === "M" ? k : c]);
console.log("protected", protLen.toFixed(1) + "s, fast", fastLen.toFixed(1) + "s, other", midLen.toFixed(1) + "s -> other sped " + k.toFixed(2) + "x");
const outLen = parts.reduce((t, [x, y, sp]) => t + (y - x) / sp, 0);
console.log("mid compression", k.toFixed(2) + "x; output length", outLen.toFixed(1) + "s");
const mapT = (t) => { let acc = 0; for (const [x, y, sp] of parts) { if (t < x) return acc; if (t <= y) return acc + (t - x) / sp; acc += (y - x) / sp; } return acc; };

// 3. Wallpaper, window mask and shadow (single frames).
const R = 26;
run(["-f", "lavfi", "-i", "color=c=white:s=1700x956", "-vf", `format=gray,geq=lum='if(gt(abs(X-W/2)-(W/2-${R}),0)*gt(abs(Y-H/2)-(H/2-${R}),0)*gt(hypot(abs(X-W/2)-(W/2-${R}),abs(Y-H/2)-(H/2-${R})),${R}),0,255)'`, "-frames:v", "1", P("mask.png")]);
const T = "((X/W+(H-Y)/H)/2)";
run(["-f", "lavfi", "-i", "color=c=black:s=1920x1080", "-vf", `format=gbrp,geq=r='14+30*${T}+215*pow(${T},4)':g='58+48*${T}+105*pow(${T},4)':b='44+30*${T}-14*pow(${T},4)'`, "-frames:v", "1", P("wall.png")]);
run(["-i", P("wall.png"), "-i", P("mask.png"), "-filter_complex", "[1:v]pad=1920:1080:110:86:black,boxblur=46:4,lutyuv=y=val*0.6,format=gray[sh];color=c=black:s=1920x1080[blk];[blk][sh]alphamerge,format=rgba[shadow];[0:v]format=rgba[bg];[bg][shadow]overlay=format=auto,format=rgb24[o]", "-map", "[o]", "-frames:v", "1", P("base.png")]);

// 4. Sound: the supplied track (quiet, looped with a crossfade to fill the length) + tiny click sounds on taps.
const HERE = path.dirname(fileURLToPath(import.meta.url));
run(["-i", path.join(HERE, "music.mp3"), "-i", path.join(HERE, "music.mp3"), "-filter_complex", "[0:a][1:a]acrossfade=d=5,aformat=channel_layouts=stereo:sample_rates=44100", "-t", (outLen + 1).toFixed(1), P("music.wav")]);
const clickT = [...new Set(clicks.map((c) => +mapT(c + OFFSET).toFixed(2)))].filter((t) => t > 0.2);
const clickExpr = clickT.map((c) => `gte(t,${c})*lt(t-${c},0.09)*sin(2*PI*1500*max(0,t-${c}))*exp(-55*max(0,t-${c}))`).join("+") || "0";
run(["-f", "lavfi", "-i", `aevalsrc='0.22*(${clickExpr})':s=22050:d=${(outLen + 1).toFixed(1)}`, "-af", "aformat=channel_layouts=stereo,aresample=44100", P("clicks.wav")]);

// 5. Cut piece by piece (keeps memory low), then frame in the window and mix audio.
const list = [];
parts.forEach(([x, y, sp], i) => {
  const f = P("seg" + i + ".mp4");
  run(["-ss", x.toFixed(3), "-t", (y - x).toFixed(3), "-i", P("raw.mp4"), "-an", "-vf", `setpts=(PTS-STARTPTS)/${sp},fps=30,scale=1700:956:flags=lanczos`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", f]);
  list.push("file '" + f.replace(/\\/g, "/") + "'");
});
writeFileSync(P("list.txt"), list.join("\n"));
const graph = `[0:v]format=yuva420p[vs];[vs][1:v]alphamerge[win];[2:v][win]overlay=110:62:shortest=1,format=yuv420p[out];[3:a]volume=0.2[m];[4:a]volume=0.5[c];[m][c]amix=inputs=2:normalize=0,alimiter=limit=0.8,afade=t=in:d=1.5,afade=t=out:st=${(outLen - 3).toFixed(2)}:d=3[aout]`;
writeFileSync(P("graph.txt"), graph);
run(["-f", "concat", "-safe", "0", "-i", P("list.txt"), "-loop", "1", "-framerate", "30", "-i", P("mask.png"), "-loop", "1", "-framerate", "30", "-i", P("base.png"), "-i", P("music.wav"), "-i", P("clicks.wav"),
  "-filter_complex_script", P("graph.txt"), "-map", "[out]", "-map", "[aout]", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-t", outLen.toFixed(2), "-movflags", "+faststart", P("jot-demo.mp4")]);
console.log("done:", P("jot-demo.mp4"), "length", outLen.toFixed(1) + "s");
