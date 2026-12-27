const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { test } = require("node:test");
const onig = require("vscode-oniguruma");
const textmate = require("vscode-textmate");
const d2 = require("../syntaxes/d2.tmLanguage.json");

test("D2 arrows and endpoint patterns have separate scopes", async (t) => {
  const wasm = await readFile(require.resolve("vscode-oniguruma/release/onig.wasm"));
  await onig.loadWASM(wasm);
  const registry = new textmate.Registry({
    onigLib: onig,
    loadGrammar: async (scope) => (scope === "source.d2" ? d2 : null),
  });
  t.after(() => registry.dispose());
  const grammar = await registry.loadGrammar("source.d2");
  function tokens(source, scope) {
    let state = textmate.INITIAL;
    return source.split("\n").flatMap((line) => {
      const result = grammar.tokenizeLine(line, state);
      state = result.ruleStack;
      return result.tokens
        .filter((token) => token.scopes.includes(scope))
        .map((token) => line.slice(token.startIndex, token.endIndex));
    });
  }

  for (const arrow of ["--", "->", "<-", "<->", "----", "--->", "<---", "<--->"]) {
    for (const gap of ["", " "]) {
      const line = "svc-*" + gap + arrow + gap + "*db";
      assert.deepEqual(tokens(line, "punctuation.edge.d2"), [arrow], line);
      assert.deepEqual(tokens(line, "keyword.operator.glob.d2"), ["*", "*"], line);
    }
  }
  for (const line of [
    "svc-*.style.fill: red",
    "<stdin>",
    "x > y",
    '"x < y"',
    "x: a < b",
    "a <> b",
  ]) {
    assert.deepEqual(tokens(line, "punctuation.edge.d2"), [], line);
  }
  assert.deepEqual(tokens("svc-*", "entity.name.tag.unquoted.d2"), ["svc-"]);
  assert.deepEqual(tokens("style-*", "entity.name.tag.unquoted.d2"), ["style-"]);
  assert.deepEqual(tokens("src-><sink>", "punctuation.edge.d2"), ["->"]);
  assert.deepEqual(tokens("api --\\\n  > db", "punctuation.edge.d2"), ["--", ">"]);
  assert.deepEqual(tokens("api <\\\n  - db", "punctuation.edge.d2"), ["<", "-"]);
  assert.deepEqual(tokens("api --\\\n  *db", "keyword.operator.glob.d2"), ["*"]);
});
