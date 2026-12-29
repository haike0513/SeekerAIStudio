import test from "node:test";
import assert from "node:assert/strict";
import { newProject } from "../src/lib/creative.ts";
import {
  makeClip,
  episode,
  changeEpisode,
  schedule,
  splitClip,
  readTimeline,
} from "../src/lib/timeline.ts";
import { stemSequences, originalClip } from "../src/lib/timeline-audio.ts";
import { archive } from "../src/lib/project-export.ts";
import { restoreArchive } from "../src/lib/project-import.ts";

function setup() {
  const p = newProject("film", "海岸");
  const files = (p.files = [
    "image/png",
    "video/webm",
    "audio/wav",
    "audio/wav",
  ].map((type, i) => new File(["x"], i + "." + type.split("/")[1], { type })));
  const intro = makeClip(0, files[0], null);
  const video = {
    ...makeClip(1, files[1], 8),
    duration: 4,
    trim: 2,
    volume: 0.6,
    duck: 0.7,
    fadeIn: 0.2,
    fadeOut: 0.4,
  };
  const voice = {
    ...makeClip(2, files[2], 1),
    track: "voice" as const,
    voiceShot: video.id,
  };
  const direct = schedule([intro, video, voice], true);
  const audio = originalClip(direct.cues[1], 3, files[3], 4);
  const muted = { ...video, volume: 0 };
  const e = episode("潮", "", [intro, muted, voice, audio]);
  const timeline = { active: e.id, episodes: [e] };
  p.timeline = timeline;
  return { p, intro, muted, voice, direct, audio, e, timeline };
}

test("视频原声保留裁剪和增益，分离后仅混入一次", () => {
  const { direct, e } = setup();
  const embedded = new Set([1]);
  const parts = stemSequences(direct, embedded);
  assert.deepEqual(
    parts.map((x) => x.name),
    ["dialogue", "original", "mix"],
  );
  const cue = parts[1].cues[0];
  assert.deepEqual(
    [cue.at, cue.trim, cue.volume, cue.duck, cue.fadeIn, cue.fadeOut],
    [3, 2, 0.6, 0.7, 0.2, 0.4],
  );
  const split = stemSequences(schedule(e.clips, true), embedded);
  assert.equal(split[1].cues.length, 1);
  assert.equal(split[2].cues.length, 2);
  assert.deepEqual(split[1].cues[0], { ...e.clips[3], at: 3, end: 7 });
});

test("原声与配音同时跟随镜头，移除画面后保留最后位置", () => {
  const { intro, muted, voice, audio, e, timeline } = setup();
  const moved = changeEpisode(timeline, e.id, {
    clips: [muted, intro, voice, audio],
  });
  assert.deepEqual(
    schedule(moved.episodes[0].clips, true).cues.map((c) => c.at),
    [0, 4, 0, 0],
  );
  const removed = changeEpisode(moved, e.id, { clips: [intro, voice, audio] });
  const last = removed.episodes[0].clips[2];
  assert.equal(last.originalShot, undefined);
  assert.equal(last.start, 0);
});

test("切开画面同步切开原声，重排与归档后仍能定位各段", async () => {
  const { p, e, timeline } = setup();
  const clips = splitClip(e.clips, schedule(e.clips, true).cues[1], 4.5);
  const [intro, a, b, voice, left, right] = clips;
  assert.deepEqual(
    [left.duration, left.fadeOut, right.trim, right.duration, right.fadeIn],
    [1.5, 0, 1.5, 2.5, 0],
  );
  assert.equal(left.originalShot, a.id);
  assert.equal(right.originalShot, b.id);
  p.timeline = changeEpisode(timeline, e.id, {
    clips: [intro, b, a, voice, left, right],
  });
  const restored = await restoreArchive(await archive(p, "重来"));
  const tracks = restored.timeline!.episodes[0].clips;
  assert.deepEqual(
    schedule(tracks, true).cues.map((c) => c.at),
    [0, 3, 5.5, 5.5, 5.5, 3],
  );
  tracks[5].originalShot = voice.id;
  assert.throws(() => readTimeline(restored.timeline, restored));
});
