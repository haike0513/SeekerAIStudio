import test from "node:test";
import assert from "node:assert/strict";
import { newProject } from "../src/lib/creative.ts";
import {
  remapFrames,
  draftFor,
  mergeJob,
  readMediaResult,
  validDraft,
  type MediaJob,
} from "../src/lib/media-jobs.ts";

import { episode, makeClip } from "../src/lib/timeline.ts";
const p = newProject("music", "项目 A");
p.drafts = ["初稿", "风格", "歌词", "编曲"];
const draft = draftFor(p, "music", 1);
const job: MediaJob = {
  ...draft,
  id: "one",
  baseUrl: "http://localhost:8188",
  state: "waiting",
};
const file = new File(["test"], "a.flac", { type: "audio/flac" });

test("按媒体类型填充描述和歌词并检查时间和种子", () => {
  assert.equal(draft.prompt, "风格\n编曲");
  assert.equal(draft.lyrics, "歌词");
  assert.ok(validDraft(draft));
  const video = draftFor(p, "video", 2);
  assert.equal(video.lyrics, "");
  assert.ok(validDraft(video));
  for (const seconds of [3, 16, NaN, 5.5])
    assert.ok(!validDraft({ ...video, seconds }));
  for (const seed of [-1, 2 ** 32, NaN, 1.3])
    assert.ok(!validDraft({ ...draft, seed }));
  assert.ok(!validDraft({ ...draft, prompt: " " }));
});

test("历史只识别该任务的正式音视频输出", () => {
  const entry = {
    outputs: {
      a: {
        audio: [{ filename: "a.flac", type: "output" }],
        images: [{ filename: "a.png", type: "output" }],
      },
      v: { images: [{ filename: "a.mp4", type: "output" }] },
    },
  };
  assert.equal(readMediaResult({ other: entry }, job).status, "waiting");
  assert.deepEqual(readMediaResult({ one: entry }, job), {
    status: "ready",
    outputs: [{ filename: "a.flac", subfolder: "" }],
  });
  assert.deepEqual(readMediaResult({ one: entry }, { ...job, kind: "video" }), {
    status: "ready",
    outputs: [{ filename: "a.mp4", subfolder: "" }],
  });
  assert.equal(
    readMediaResult({ one: { status: { completed: false } } }, job).status,
    "waiting",
  );
  assert.equal(readMediaResult({ one: { outputs: {} } }, job).status, "empty");
  assert.deepEqual(
    readMediaResult(
      {
        one: {
          status: {
            status_str: "error",
            messages: [
              ["execution_error", { exception_message: "out of memory" }],
            ],
          },
        },
      },
      job,
    ),
    { status: "failed", detail: "out of memory" },
  );
});

test("保留编辑，拒绝跨项目、暂停和重复的结果", () => {
  const active = { ...p, jobs: [job], name: "新标题" };
  const done: MediaJob = { ...job, state: "done" };
  const paused = mergeJob(active, { ...job, state: "paused" });
  assert.equal(mergeJob(paused, done, [file]), paused);
  const other = newProject("film", "项目 B");
  assert.equal(mergeJob(other, done, [file]), other);
  const result = mergeJob(mergeJob(paused, job), done, [file]);
  assert.equal(result.files.length, 1);
  assert.equal(result.name, "新标题");
  assert.equal(mergeJob(result, done, [file]), result);
});
test("转为动态镜头时按原分集和静图回填，素材重排、切集和新字幕不丢失", () => {
  const project = newProject("series", "旅程");
  const first = new File(["a"], "a.png", { type: "image/png" });
  const last = new File(["b"], "b.png", { type: "image/png" });
  const output = new File(["v"], "result.webm", { type: "video/webm" });
  const still = { ...makeClip(1, first, null), caption: "新字幕", fadeIn: 2 };
  const ep = episode("一", "", [still]),
    other = episode("二");
  const request = {
    ...job,
    kind: "video" as const,
    firstFrame: 0,
    lastFrame: 1,
    replaceClipId: still.id,
    episodeId: ep.id,
    seconds: 5,
  };
  const files = [last, first];
  const queued = remapFrames(request, [first, last], files);
  assert.equal(queued.firstFrame, 1);
  assert.equal(queued.lastFrame, 0);
  assert.equal(validDraft(remapFrames(request, [first, last], [last])), false);
  const active = {
    ...project,
    files,
    jobs: [queued],
    timeline: { active: other.id, episodes: [ep, other] },
  };
  const finish = (p: typeof active) =>
    mergeJob(
      p,
      { ...request, state: "done" },
      [output],
      [makeClip(0, output, 1)],
    );
  const result = finish(active);
  assert.equal(result.timeline?.active, other.id);
  assert.deepEqual(result.timeline?.episodes[0].clips, [
    { ...still, asset: 2, duration: 1, sourceDuration: 1, fadeIn: 1 },
  ]);
  assert.equal(result.jobs?.[0].firstFrame, 1);
  for (const episodes of [
    [other],
    [{ ...ep, clips: [] }, other],
    [{ ...ep, clips: [{ ...still, asset: 0 }] }, other],
  ]) {
    const stale = finish({
      ...active,
      timeline: { ...active.timeline, episodes },
    });
    assert.deepEqual(stale.timeline?.episodes, episodes);
    assert.equal(stale.files[2], output);
  }
});
