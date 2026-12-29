import test from "node:test";
import assert from "node:assert/strict";
import { newProject } from "../src/lib/creative.ts";
import {
  changeEpisode,
  episode,
  makeClip,
  schedule,
} from "../src/lib/timeline.ts";
import {
  dialogue,
  captionLines,
  placeVoices,
  readCast,
} from "../src/lib/dubbing.ts";
import { archive } from "../src/lib/project-export.ts";
import { restoreArchive } from "../src/lib/project-import.ts";

const image = new File(["image"], "a.png", { type: "image/png" });
const audio = new File(["voice"], "b.wav", { type: "audio/wav" });
function setup() {
  const p = newProject("series", "海");
  const intro = makeClip(0, image, null);
  const shot = {
    ...makeClip(0, image, null),
    caption: "阿兰：天亮了\n小明: 走吧",
  };
  const first = episode("首集", "", [intro, shot]);
  const second = episode("次集");
  p.timeline = { active: second.id, episodes: [first, second] };
  p.files = [image];
  const takes = captionLines(first).map((line) => ({
    line,
    file: audio,
    seconds: 1.6,
  }));
  return { p, first, second, shot, intro, takes };
}
test("旁白、角色台词和长段落按语义分行，过滤标题与书中插图", () => {
  assert.deepEqual(
    dialogue("# 标题\r\n![图](assets/1.png)\nA: hi\n旁边有人\nhttps://a"),
    [
      { role: "A", text: "hi" },
      { role: "", text: "旁边有人" },
      { role: "", text: "https://a" },
    ],
  );
  const input = "海".repeat(280) + "。" + "😀".repeat(280);
  const lines = dialogue("甲：" + input);
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => l.role === "甲"));
  assert.equal(lines.map((l) => l.text).join(""), input);
});

test("跨批次多角色配音接续，跟随原集画面重排，超时提醒且不截短素材", () => {
  const { p, first, second, takes } = setup();
  const partial = placeVoices(p, first.id, takes.slice(0, 1));
  assert.equal(partial.overrun, false);
  const result = placeVoices(
    { ...p, files: partial.files, timeline: partial.timeline },
    first.id,
    takes.slice(1),
  );
  assert.equal(result.timeline!.active, second.id);
  assert.equal(result.overrun, true);
  const [intro, shot, a, b] = result.timeline!.episodes[0].clips;
  assert.deepEqual([a.start, b.start], [3, 4.6]);
  assert.deepEqual([a.asset, b.asset], [1, 2]);
  const seq = schedule([shot, intro, a, b], true);
  assert.deepEqual(
    seq.cues.slice(2).map((c) => c.at),
    [0, 1.6],
  );
  assert.equal(b.duration, 1.6);
  const moved = changeEpisode(result.timeline!, first.id, {
    clips: [shot, intro, a, b],
  });
  const removed = changeEpisode(moved, first.id, { clips: [intro, a, b] });
  assert.deepEqual(
    removed.episodes[0].clips.slice(1).map((c) => [c.start, c.voiceShot]),
    [
      [0, undefined],
      [1.6, undefined],
    ],
  );
});

test("删除分集、修改字幕后只保留文件，不污染其他镜头", () => {
  const { p, first, shot, takes } = setup();
  shot.caption = "字幕已更新";
  for (const key of [first.id, "deleted", undefined]) {
    const result = placeVoices(p, key, takes);
    assert.equal(result.placed, 0);
    assert.equal(result.files.length, 3);
    assert.deepEqual(result.timeline, p.timeline);
  }
});

test("归档保留自定义台词、角色音色与镜头关联，过滤无效设置", async () => {
  const { p, first, takes } = setup();
  const result = placeVoices(p, first.id, takes);
  const cast = [{ role: "阿兰", voice: "test", rate: 1.5 }];
  assert.deepEqual(
    readCast([...cast, null, { role: "b", voice: "a", rate: 9 }]),
    cast,
  );
  const next = await restoreArchive(
    await archive(
      {
        ...p,
        files: result.files,
        timeline: result.timeline,
        cast,
        narration: "海上",
      },
      "demo",
    ),
  );
  assert.deepEqual(next.cast, cast);
  assert.equal(next.narration, "海上");
  assert.deepEqual(next.timeline, result.timeline);
});
