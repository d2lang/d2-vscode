const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const repoRoot = path.resolve(__dirname, "..");

function loadBrowserWindow() {
  const messages = [];
  let receive;
  const webview = {
    html: "",
    postMessage: (message) => {
      messages.push(message);
      return Promise.resolve(true);
    },
    onDidReceiveMessage: (listener) => {
      receive = listener;
      return { dispose() {} };
    },
  };
  const panel = {
    webview,
    reveal() {},
    dispose() {},
    onDidDispose: () => ({ dispose() {} }),
  };
  const vscode = {
    Uri: { file: (filePath) => ({ path: filePath, fsPath: filePath }) },
    ViewColumn: { Beside: 2 },
    window: {
      createWebviewPanel: () => panel,
      showErrorMessage() {},
      showTextDocument() {},
    },
    workspace: { openTextDocument: async () => ({}) },
  };
  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "vscode") {
      return vscode;
    }
    if (parent?.filename.endsWith("browserWindow.js")) {
      if (request === "./extension") {
        return {
          extContext: { extensionPath: repoRoot, subscriptions: [] },
          previewGenerator: { generateAll() {} },
        };
      }
      if (request === "./utility") {
        return { util: { openWithDefaultApp() {} } };
      }
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    const modulePath = require.resolve("../node_modules/.cache/d2-test/browserWindow.js");
    delete require.cache[modulePath];
    return {
      BrowserWindow: require(modulePath).BrowserWindow,
      messages,
      receive: (message) => receive(message),
    };
  } finally {
    Module._load = originalLoad;
  }
}

test("replays the latest rendered state when the preview webview reloads", () => {
  const { BrowserWindow, messages, receive } = loadBrowserWindow();
  const preview = new BrowserWindow({
    inputDoc: { fileName: path.join(repoRoot, "diagram.d2") },
  });

  preview.showToast();
  preview.setToastMsg("Loading...");
  preview.showBusy();
  preview.setSvg('<svg id="diagram"></svg>');
  preview.hideToast();
  preview.hideBusy();

  messages.length = 0;
  receive({ command: "ready" });

  assert.deepEqual(messages, [
    { command: "render", data: '<svg id="diagram"></svg>' },
    { command: "setToastMsg", data: "Loading..." },
    { command: "hideToast" },
    { command: "hideBusy" },
  ]);
});

test("replays error toast state when the preview webview reloads", () => {
  const { BrowserWindow, messages, receive } = loadBrowserWindow();
  const preview = new BrowserWindow({
    inputDoc: { fileName: path.join(repoRoot, "diagram.d2") },
  });

  preview.setSvg('<svg id="old"></svg>');
  preview.setToastMsg("Errors");
  preview.setToastList("<li>syntax error</li>");
  preview.showToast();
  preview.showBusy();
  preview.setSvg('<svg id="new"></svg>');

  messages.length = 0;
  receive({ command: "ready" });

  assert.deepEqual(messages, [
    { command: "render", data: '<svg id="new"></svg>' },
    { command: "setToastMsg", data: "Errors" },
    { command: "setToastList", data: "<li>syntax error</li>" },
    { command: "showToast" },
    { command: "showBusy" },
  ]);
});

test("preview page requests the current state after loading", () => {
  const html = fs.readFileSync(path.join(repoRoot, "pages/previewPage.html"), "utf8");
  const script = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(script, "previewPage.html should contain an inline script");

  const posted = [];
  const listeners = {};
  const elements = {};
  const sandbox = {
    document: {
      getElementById: (id) => {
        elements[id] ??= {
          style: {},
          innerText: "",
          innerHTML: "",
          value: 100,
          clientWidth: 200,
          clientHeight: 100,
        };
        return elements[id];
      },
    },
    window: {
      addEventListener: (type, listener) => {
        (listeners[type] ??= []).push(listener);
      },
      postMessage() {},
    },
    visualViewport: { width: 200, height: 200 },
    acquireVsCodeApi: () => ({
      postMessage: (message) => posted.push(message),
    }),
  };

  vm.runInNewContext(script[1], sandbox);
  for (const listener of listeners.DOMContentLoaded ?? []) {
    listener();
  }

  assert.deepEqual(
    posted.map((message) => ({ ...message })),
    [{ command: "ready" }],
  );
});
