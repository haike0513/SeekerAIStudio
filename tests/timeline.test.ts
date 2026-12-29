import test from "node:test";
import {pcmWave} from "../src/lib/timeline-audio.ts";

test("WAV 封装写入采样率、交错左右声道并限制峰值",async()=>{
 const wave=pcmWave(new Float32Array([-2,0]),new Float32Array([1.5,0.5]),48000);
 const bytes=new DataView(await wave.arrayBuffer());
 assert.equal(wave.type,"audio/wav");
 assert.equal(bytes.getUint32(24,true),48000);
 assert.equal(bytes.getUint32(40,true),8);
 assert.deepEqual([44,46,48,50].map(i=>bytes.getInt16(i,true)),[-32768,32767,0,16384]);
 assert.throws(()=>pcmWave(new Float32Array(0),new Float32Array(1),48000));
});
import assert from "node:assert/strict";
import { newProject } from "../src/lib/creative.ts";
import {
  activeEpisode,
  changeEpisode,
  envelope,
  episode,
  lanes,
  makeClip,
  readTimeline,
  remapTimeline,
  schedule,
  splitClip,
  subtitles,
  timecode,
  type Timeline,
} from "../src/lib/timeline.ts";
import { draftFor, mergeJob, type MediaJob } from "../src/lib/media-jobs.ts";

const audio = new File(["test"], "sound.wav", { type: "audio/wav" });
const picture = new File(["test"], "scene.png", { type: "image/png" });
const video = new File(["test"], "clip.webm", { type: "video/webm" });
const still = makeClip(0, picture, null);
const sound = makeClip(1, audio, 4);
const shot = makeClip(2, video, 10);

test("画面接续，配音支持重叠，视频时长随画面，音乐时长取最晚结束", () => {
  const clips = [
    still,
    sound,
    { ...sound, start: 1 },
    { ...sound, track: "voice" as const, start: 4 },
    { ...shot, duration: 2 },
  ];
  const s = schedule(clips, true);
  assert.deepEqual(
    s.cues.map((c) => c.at),
    [0, 0, 1, 4, 3],
  );
  assert.equal(s.duration, 5);
  assert.equal(schedule(clips, false).duration, 8);
  assert.equal(lanes(s.cues, "sound").length, 2);
  assert.equal(lanes(s.cues, "picture").length, 1);
});

test("切分保留源入点、总时长、字幕和外侧淡入淡出，拒绝片段边界切分", () => {
  const a = {
    ...shot,
    trim: 2,
    duration: 6,
    caption: "海岸",
    fadeIn: 1,
    fadeOut: 2,
  };
  const list = [still, a];
  const s = schedule(list, true);
  assert.equal(splitClip(list, s.cues[1], 3), list);
  const result = splitClip(list, s.cues[1], 5.5);
  assert.equal(result.length, 3);
  assert.equal(result[1].duration, 2.5);
  assert.equal(result[2].trim, 4.5);
  assert.equal(result[1].fadeOut, 0);
  assert.equal(result[2].fadeIn, 0);
  assert.notEqual(result[1].id, result[2].id);
  const next = schedule(result, true);
  assert.equal(next.duration, s.duration);
  assert.equal(envelope(next.cues[1], 3.5), 0.5);
  assert.equal(envelope(next.cues[2], 8), 0.5);
  assert.equal(envelope(next.cues[2], 9), 0);
  assert.match(subtitles(next), /00:00:05,500 --> 00:00:09,000\n海岸/);
  assert.equal(timecode(3599.9999), "01:00:00,000");
});

function fixture() {
  const p = newProject("series", "海岸");
  p.files = [picture, audio, video];
  const a = episode("A", "第一集", [still, sound]);
  const b = episode("B", "第二集", [shot, makeClip(0, picture, null)]);
  p.timeline = { active: b.id, episodes: [a, b] };
  return { p, a, b };
}
test("素材库重排与移除会同步修正各集引用，不会串片", () => {
  const { p } = fixture();
  const result = remapTimeline(p.timeline!, p.files, [video, picture]);
  assert.deepEqual(
    result.episodes.map((e) => e.clips.map((c) => c.asset)),
    [[1], [0, 1]],
  );
  assert.equal(activeEpisode(result).title, "B");
  assert.equal(p.timeline!.episodes[0].clips.length, 2);
});

test("只在原分集接收后台结果，原集删除后只保留素材库文件", () => {
  const { p, a, b } = fixture();
  const job: MediaJob = {
    ...draftFor(p, "video", 1),
    episodeId: a.id,
    id: "job",
    state: "waiting",
    baseUrl: "http://localhost:8188",
  };
  p.jobs = [job];
  const done = { ...job, state: "done" as const };
  const result = mergeJob(p, done, [video], [shot]);
  assert.equal(activeEpisode(result.timeline!).id, b.id);
  assert.equal(result.timeline!.episodes[0].clips[2].asset, 3);
  const deleted = mergeJob(
    { ...p, timeline: { active: b.id, episodes: [b] } },
    done,
    [video],
    [shot],
  );
  assert.equal(deleted.files.length, 4);
  assert.equal(activeEpisode(deleted.timeline!).clips.length, 2);
});

test("导入严格检查片段对应的文件类型、时间范围和重复标识", () => {
  const { p, a } = fixture();
  const timeline = p.timeline as Timeline;
  assert.deepEqual(readTimeline(timeline, p), timeline);
  for (const invalid of [
    { asset: 99 },
    { asset: 1 },
    { track: "voice" as const },
    { duration: 0 },
    { start: 2 },
    { trim: 1 },
    { volume: 3 },
    { fadeIn: 15 },
    { id: sound.id },
  ]) {
    const value = changeEpisode(timeline, a.id, {
      clips: [{ ...still, ...invalid }, sound],
    });
    assert.throws(() => readTimeline(value, p));
  }
  assert.equal(readTimeline(undefined, p), undefined);
});
