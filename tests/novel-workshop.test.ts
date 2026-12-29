import test from "node:test";
import assert from "node:assert/strict";
import { flush } from "solid-js";
import * as novel from "../src/features/novel/stores/enhanced-novel-store.ts";

test("小说工坊同步项目、角色、大纲与章节，生成期间拒绝过期正文", () => {
  const id = novel.createProject({ title: "海岸" });
  flush();
  const lead = novel.addCharacter(id, {
    name: "夏",
    role: "protagonist",
    personality: "安静",
    background: "渔村",
    motivation: "出海",
  });
  novel.updateProject(id, { idea: { premise: "寻找灯塔" } });
  novel.setOutline(id, [
    { order: 1, title: "风", summary: "出航", keyEvents: [], characters: [lead] },
  ]);
  flush();
  const p = novel.getCurrentProject()!;
  assert.equal(p.id, id);
  assert.equal(p.idea.premise, "寻找灯塔");
  const first = novel.getCurrentChapter(id)!;
  assert.equal(first.outlineId, p.outline[0].id);
  const current = novel.guardNovelDraft(p);
  assert.ok(current());
  novel.updateChapter(id, first.id, { content: "海岸 sea", notes: "保留" });
  flush();
  assert.ok(!current());
  assert.equal(novel.getProjectWordCount(id), 3);
  novel.updateCharacter(id, lead, { name: "小夏" });
  novel.updateOutlineItem(id, first.outlineId, { title: "风声" });
  novel.addOutlineItem(id, { title: "靠岸", summary: "", keyEvents: [], characters: [] });
  flush();
  assert.equal(p.characters[0].name, "小夏");
  assert.equal(p.chapters.length, 2);
  assert.equal(p.chapters[0].title, "风声");
  assert.equal(p.chapters[0].notes, "保留");
  const pending = novel.guardNovelDraft(p);
  const other = novel.createProject({ title: "群岛" });
  flush();
  assert.ok(!pending());
  novel.deleteProject(other);
  flush();
  assert.equal(novel.getCurrentProject()?.id, id);
  novel.deleteProject(id);
  flush();
  assert.equal(novel.getCurrentProject(), null);
});
