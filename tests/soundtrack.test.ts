import test from "node:test";
import assert from "node:assert/strict";
import { newProject } from "../src/lib/creative.ts";
import {
  makeClip,
  episode,
  schedule,
  readTimeline,
} from "../src/lib/timeline.ts";
import {
  arrangeScore,
  scoreEpisodes,
  gainPoints,
  mixGain,
  speechWindows,
} from "../src/lib/soundtrack.ts";
import { stemSequences } from "../src/lib/timeline-audio.ts";
import { missingDialogue, placeSeriesVoices } from "../src/lib/dubbing.ts";
import { archive } from "../src/lib/project-export.ts";
import { restoreArchive } from "../src/lib/project-import.ts";

const still = new File(["x"], "img.png", { type: "image/png" });
const audio = new File(["a"], "voice.wav", { type: "audio/wav" });
const music = new File(["m"], "score.wav", { type: "audio/wav" });
const settings = { volume: 0.4, duck: 0.75, fade: 1 };
function setup() {
  const p = newProject("series", "潮");
  const e = episode("出发", "", [
    { ...makeClip(0, still, null), caption: "安：早\n林：出发" },
    makeClip(1, audio, 1),
  ]);
  const f = episode("归来", "", [
    { ...makeClip(0, still, null), duration: 5, caption: "林：回来了" },
  ]);
  p.files = [still, audio];
  p.timeline = { episodes: [e, f, episode("待拍")], active: f.id };
  return p;
}
test("多集配乐以画面为界，循环裁尾，只替换自动轨并保留人工音效", async () => {
  const p = setup(),
    timeline = p.timeline!;
  assert.equal(scoreEpisodes(timeline, false)[0].title, "归来");
  const ids = scoreEpisodes(timeline, true).map((e) => e.id);
  const result = arrangeScore(p, music, 2, ids, settings);
  const [first, second, third] = result.timeline.episodes;
  assert.equal(result.files.length, 3);
  assert.equal(third.clips.length, 0);
  assert.equal(first.clips[1], timeline.episodes[0].clips[1]);
  assert.deepEqual(
    second.clips
      .filter((c) => c.score)
      .map((c) => [c.start, c.duration, c.fadeIn, c.fadeOut]),
    [
      [0, 2, 1, 0],
      [2, 2, 0, 0],
      [4, 1, 0, 0.5],
    ],
  );
  const replaced = arrangeScore(
    { ...p, ...result },
    music,
    9,
    [ids[0]],
    settings,
  );
  assert.equal(replaced.files.length, 3);
  assert.equal(
    replaced.timeline.episodes[0].clips.filter((c) => c.score).length,
    1,
  );
  assert.equal(replaced.timeline.episodes[1], second);
  const copy = await restoreArchive(await archive({ ...p, ...result }, "重来"));
  assert.deepEqual(copy.timeline, result.timeline);
  assert.throws(() => arrangeScore(p, music, 0.0001, ids, settings));
  assert.throws(() => arrangeScore(p, music, 2, ids, { ...settings, duck: 2 }));
  first.clips[2].duck = 3;
  assert.throws(() => readTimeline(result.timeline, { ...p, ...result }));
});
test("合并密集人声，消音片段不触发闪避，背景声渐变与分轨对齐", () => {
  const track = { ...makeClip(0, music, 6), duck: 0.75, volume: 0.8 };
  const voice = (start: number, volume = 1) => ({
    ...makeClip(1, audio, 1),
    track: "voice" as const,
    start,
    volume,
  });
  const seq = schedule([track, voice(1), voice(2.2), voice(4, 0)], false);
  const windows = speechWindows(seq);
  assert.deepEqual(windows, [{ start: 1, end: 3.2 }]);
  const cue = seq.cues[0];
  assert.equal(mixGain(cue, windows, 0), 0.8);
  assert.ok(Math.abs(mixGain(cue, windows, 0.94) - 0.5) < 1e-8);
  assert.equal(mixGain(cue, windows, 2.1), 0.2);
  assert.equal(mixGain(cue, windows, 4.5), 0.8);
  assert.equal(mixGain(seq.cues[1], windows, 1.5), 1);
  const points = gainPoints(cue, windows);
  assert.equal(points.at(-1)?.gain, 0.8);
  assert.ok(points.every((v, i) => !i || v.time > points[i - 1].time));
  assert.deepEqual(
    stemSequences(seq).map((x) => x.name),
    ["dialogue", "sound", "mix"],
  );
});
test("跨集配音按台词序号补缺，保留原集选择与已有片段位置", async () => {
  const p = setup();
  const takes = missingDialogue(p).map((line) => ({
    line,
    file: audio,
    seconds: 0.6,
  }));
  const partial = placeSeriesVoices(p, takes.slice(1));
  const next = { ...p, ...partial };
  assert.deepEqual(
    missingDialogue(next).map((l) => l.text),
    ["早"],
  );
  const done = placeSeriesVoices(next, takes.slice(0, 1));
  assert.equal(done.timeline!.active, p.timeline!.active);
  const seq = schedule(done.timeline!.episodes[0].clips, true);
  assert.deepEqual(
    seq.cues.filter((c) => c.track === "voice").map((c) => [c.voiceLine, c.at]),
    [
      [0, 0],
      [1, 0.6],
    ],
  );
  const copy = await restoreArchive(await archive({ ...p, ...done }, "重来"));
  assert.equal(missingDialogue(copy).length, 0);
  assert.equal(placeSeriesVoices(copy, takes).placed, 0);
});
test("合成时改动字幕或删除分集只保存音频，不串入别的镜头", () => {
  const p = setup();
  const takes = missingDialogue(p).map((line) => ({
    line,
    file: audio,
    seconds: 1,
  }));
  p.timeline!.episodes[0].clips[0].caption = "变更";
  p.timeline!.episodes.splice(1, 1);
  const result = placeSeriesVoices(p, takes);
  assert.equal(result.placed, 0);
  assert.equal(result.files.length, 5);
});
