import test from "node:test";
import assert from "node:assert/strict";
import {
  inspectStory,
  parseStory,
  renameScene,
  storyText,
} from "../src/lib/story.ts";

test("区分有出口的环和不能通关的分支", () => {
  const trapped =
    "入口／选择／上>迷宫／下>终点\n迷宫／原地／等待>迷宫\n终点／抵达";
  assert.deepEqual(inspectStory(trapped).issues, [
    { code: "trapped", index: 1 },
  ]);
  assert.throws(() => parseStory(trapped));
  const loop = trapped.replace("等待>迷宫", "等待>迷宫／离开>入口");
  assert.equal(parseStory(loop).length, 3);
});
test("场景改名同步所有跳转，拒绝重名和分隔符", () => {
  const script = "A／出发／1>B／2>C\nB／选择／3>C\nC／结束";
  const scenes = parseStory(script);
  const result = renameScene(scenes, 2, "新结局");
  assert.ok(result);
  assert.equal(storyText(result), script.replace(/C/g, "新结局"));
  assert.equal(storyText(scenes), script);
  for (const name of ["A", " ", "C>", "a／b"])
    assert.equal(renameScene(scenes, 2, name), undefined);
});
test("不完整的草稿可编辑，格式错误定位到源行，不默默丢弃错误项", () => {
  const { scenes, issues } = inspectStory("A／出发／前进>B\nB／");
  assert.deepEqual(issues, [{ code: "empty", index: 1 }]);
  assert.equal(scenes.length, 2);
  assert.deepEqual(inspectStory("\nA／出发／前进>B\nB／结束／错误").issues, [
    { code: "format", index: 2 },
  ]);
  assert.deepEqual(inspectStory("A／出发／前进>B").issues, [
    { code: "dangling", index: 0, detail: "B" },
  ]);
});
