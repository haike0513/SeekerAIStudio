import assert from "node:assert/strict";
import test from "node:test";
import { newProject } from "../src/lib/creative.ts";
import { episode, makeClip, remapTimeline } from "../src/lib/timeline.ts";
import { shotRows, editShot, missingShots } from "../src/lib/motion.ts";
import {
  mergeJob,
  readMediaResult,
  remapJob,
  type MediaJob,
} from "../src/lib/media-jobs.ts";
import { archive } from "../src/lib/project-export.ts";
import { restoreArchive } from "../src/lib/project-import.ts";

const still = (name: string) =>
  new File(["img"], name + ".png", { type: "image/png" });
const movie = (name: string) =>
  new File(["video"], name + ".webm", { type: "video/webm" });
function setup() {
  const p = newProject("series", "海港");
  p.files = [still("a"), still("b"), still("c")];
  const [x, y, z] = p.files.map((f, i) => makeClip(i, f, null));
  x.prompt = "码头";
  y.caption = "上船";
  const a = episode("一", "起航", [x, y]),
    b = episode("二", "抵达", [z]);
  p.timeline = { active: a.id, episodes: [a, b] };
  p.timeline = editShot(p, shotRows(p, false)[0], {
    prompt: "靠近码头",
    link: true,
    seconds: 7,
    seed: 29,
  });
  const shots = shotRows(p, true).map((row) => row.shot);
  const job: MediaJob = {
    ...shots[0],
    shots,
    state: "waiting",
    id: "batch",
    nodes: ["902", "11", "631"],
    baseUrl: "http://localhost:8188",
  };
  return { p, job, shots, a, b };
}

test("动态分镜只连接同集相邻画面，项目包保留自定义运镜与种子", async () => {
  const { p, shots } = setup();
  assert.equal(shotRows(p, false).length, 2);
  assert.deepEqual(
    shots.map((s) => s.lastFrame),
    [1, undefined, undefined],
  );
  assert.equal(shots[0].seconds, 7);
  assert.equal(shots[0].seed, 29);
  const restored = await restoreArchive(await archive(p, "demo"));
  assert.deepEqual(
    shotRows(restored, true).map((r) => r.shot),
    shots,
  );
});

test("按实际保存节点匹配乱序视频，忽略预览和额外节点，失败时保留可用分支", () => {
  const { job } = setup();
  const out = (name: string) => ({
    images: [{ type: "output", filename: name + ".webm" }],
  });
  assert.equal(
    readMediaResult({ batch: { status: { completed: false } } }, job).status,
    "waiting",
  );
  const result = readMediaResult(
    {
      batch: {
        status: { status_str: "error", completed: false },
        outputs: {
          631: out("third"),
          11: { images: [{ filename: "preview.webm", type: "temp" }] },
          902: out("first"),
          999: out("unknown"),
        },
      },
    },
    job,
  );
  assert.equal(result.status, "ready");
  if (result.status === "ready") {
    assert.deepEqual(result.received, [0, 2]);
    assert.deepEqual(
      result.outputs.map((o) => o.filename),
      ["first.webm", "third.webm"],
    );
  }
});

test("跨集回填保留编辑与重排，仅重试缺失且仍为空的静图", () => {
  const { p, job, b } = setup();
  const files = [p.files[2], p.files[1], p.files[0]];
  const current = remapJob(job, p.files, files);
  const timeline = remapTimeline(p.timeline!, p.files, files);
  timeline.active = b.id;
  timeline.episodes[0].clips[0].caption = "新字幕";
  const pending = { ...p, files, timeline, jobs: [current] };
  assert.ok(shotRows(pending, true).every((row) => row.pending));
  const output = [movie("first"), movie("third")];
  const done: MediaJob = { ...job, state: "done", received: [0, 2] };
  const result = mergeJob(
    pending,
    done,
    output,
    output.map((f, i) => makeClip(i, f, 4)),
  );
  assert.equal(result.timeline!.active, b.id);
  assert.deepEqual(
    result.timeline!.episodes.flatMap((e) => e.clips.map((c) => c.asset)),
    [3, 1, 4],
  );
  assert.equal(result.timeline!.episodes[0].clips[0].caption, "新字幕");
  assert.equal(result.jobs![0].shots![0].firstFrame, 2);
  assert.deepEqual(result.jobs![0].placed, [0, 2]);
  assert.deepEqual(missingShots(result, result.jobs![0]), [current.shots![1]]);
  assert.equal(mergeJob(result, done, output), result);
  result.timeline!.episodes[0].clips.pop();
  assert.deepEqual(missingShots(result, result.jobs![0]), []);
});

test("镜头已被手动更换，回填只保存到素材库，其他集继续", () => {
  const { p, job } = setup();
  p.jobs = [job];
  p.timeline!.episodes[0].clips[0].asset = 1;
  const output = [movie("first"), movie("third")];
  const result = mergeJob(
    p,
    { ...job, state: "done", received: [0, 2] },
    output,
    output.map((f, i) => makeClip(i, f, 4)),
  );
  assert.deepEqual(result.jobs![0].placed, [2]);
  assert.equal(result.files.length, 5);
  assert.equal(result.timeline!.episodes[0].clips[0].asset, 1);
});
