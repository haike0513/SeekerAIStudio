export interface Choice {
  label: string;
  target: string;
}
export interface Scene {
  name: string;
  body: string;
  choices: Choice[];
}
type Problem =
  | "format"
  | "duplicate"
  | "empty"
  | "dangling"
  | "entry"
  | "unreachable"
  | "trapped";
interface Issue {
  code: Problem;
  index: number;
  detail?: string;
}

// 允许暂时缺失的字段。无法无损拆分的行只能在原稿中编辑。
export function inspectStory(text: string) {
  const scenes: Scene[] = [];
  const issues: Issue[] = [];
  const lines = text.split(/\r?\n/);
  for (const [line, raw] of lines.entries()) {
    if (!raw.trim()) continue;
    const [name, body, ...links] = raw.split("／");
    if (body === undefined || links.some((l) => l.split(">").length !== 2)) {
      issues.push({ code: "format", index: line });
      continue;
    }
    scenes.push({
      name: name.trim(),
      body,
      choices: links.map((link) => {
        const [label, target] = link.split(">");
        return { label, target: target.trim() };
      }),
    });
  }
  if (issues.length) return { scenes: [], issues };
  const positions = new Map<string, number>();
  const incoming = scenes.map(() => new Set<number>());
  for (const [index, s] of scenes.entries()) {
    if (
      !s.name ||
      !s.body.trim() ||
      s.choices.some((c) => !c.label.trim() || !c.target)
    )
      issues.push({ code: "empty", index });
    if (positions.has(s.name))
      issues.push({ code: "duplicate", index, detail: s.name });
    positions.set(s.name, index);
  }
  if (!scenes[0]?.choices.length) issues.push({ code: "entry", index: 0 });
  for (const [index, s] of scenes.entries()) {
    for (const c of s.choices) {
      const next = positions.get(c.target);
      if (next === undefined)
        issues.push({ code: "dangling", index, detail: c.target });
      else incoming[next].add(index);
    }
  }
  if (issues.length) return { scenes, issues };
  const reachable = new Set([0]);
  for (const i of reachable)
    for (const c of scenes[i].choices) reachable.add(positions.get(c.target)!);
  // 从所有结局反向遍历，区分有出口的循环和无法离开的分支。
  const finish = new Set<number>();
  scenes.forEach((s, i) => {
    if (!s.choices.length) finish.add(i);
  });
  for (const i of finish) for (const prev of incoming[i]) finish.add(prev);
  scenes.forEach((_, index) => {
    if (!reachable.has(index)) issues.push({ code: "unreachable", index });
    else if (!finish.has(index)) issues.push({ code: "trapped", index });
  });
  return { scenes, issues };
}
export function storyText(scenes: Scene[]) {
  return scenes
    .map((s) =>
      [s.name, s.body, ...s.choices.map((c) => c.label + ">" + c.target)].join(
        "／",
      ),
    )
    .join("\n");
}
export function renameScene(scenes: Scene[], index: number, value: string) {
  const name = value.trim();
  const previous = scenes[index].name;
  if (
    !name ||
    /[／>\r\n]/.test(name) ||
    scenes.some((s, i) => i !== index && s.name === name)
  )
    return;
  const unique =
    previous && scenes.filter((s) => s.name === previous).length === 1;
  return scenes.map((s, i) => ({
    ...s,
    name: i === index ? name : s.name,
    choices: s.choices.map((c) =>
      unique && c.target === previous ? { ...c, target: name } : c,
    ),
  }));
}
export function parseStory(text: string) {
  const { scenes, issues } = inspectStory(text);
  if (issues.length) throw Error(issues[0].code);
  return scenes.map((s) => ({
    ...s,
    body: s.body.trim(),
    choices: s.choices.map((c) => ({ ...c, label: c.label.trim() })),
  }));
}
