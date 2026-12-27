import { existsSync, readFileSync } from "fs";
import * as path from "path";
import { Uri, ViewColumn, Webview, WebviewPanel, window, workspace } from "vscode";
import { D2P } from "./docToPreviewGenerator";
import { extContext, previewGenerator } from "./extension";
import { util } from "./utility";

/**
 * BrowserWindow - Wraps the browser window and
 *  adds functionality to update the HTML/SVG
 **/
export class BrowserWindow {
  webViewPanel: WebviewPanel;
  webView: Webview;
  trackerObject?: D2P;
  private lastSvg?: string;
  private busyVisible = false;
  private toastVisible = false;
  private toastMessage?: string;
  private toastList?: string;

  constructor(trkObj: D2P) {
    this.trackerObject = trkObj;

    let fileName = "";
    let filePath = "";
    if (trkObj.inputDoc?.fileName) {
      const p = path.parse(trkObj.inputDoc.fileName);

      fileName = p.base;
      filePath = p.dir;
    }

    this.webViewPanel = window.createWebviewPanel(
      "d2Preview",
      `${fileName} - Preview`,
      ViewColumn.Beside,
      {
        enableFindWidget: true,
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [Uri.file(path.join(extContext.extensionPath, "pages"))],
      }
    );
    this.webView = this.webViewPanel.webview;

    const onDiskPath = path.join(extContext.extensionPath, "pages/previewPage.html");
    const data: string = readFileSync(onDiskPath, "utf-8");

    this.webViewPanel.webview.html = data.toString();

    this.webViewPanel.onDidDispose(() => {
      if (this.trackerObject) {
        this.trackerObject.outputDoc = undefined;
      }
    });

    const isRelative = (p: string) => !/^([a-z]+:)?[\\/]/i.test(p);

    this.webViewPanel.webview.onDidReceiveMessage(
      (message) => {
        switch (message.command) {
          case "refreshPage":
            previewGenerator.generateAll();
            break;
          case "ready":
            this.replayState();
            break;
          case "clickOnTag_A": {
            const f = message.link.trim().toLowerCase();
            const isWeb: boolean = f.startsWith("http://") || f.startsWith("https://");
            const ir = isRelative(f);

            // if it's a website, we can let the default handler deal with it
            // by falling out of this function.
            if (isWeb) {
              return;
            }

            // We have a file, or something that looks like a file, try to open it,
            // let vscode decide if it's possible.
            const filepath = ir ? path.join(filePath, f) : f;

            workspace.openTextDocument(filepath).then(
              (document) => {
                // we opened the document, now show it.
                window.showTextDocument(document);
              },
              () => {
                if (!existsSync(filepath)) {
                  window.showErrorMessage(`File does not exist: ${filepath}`);
                } else {
                  util.openWithDefaultApp(filepath);
                }
              }
            );
          }
        }
      },
      this,
      extContext.subscriptions
    );
  }

  show() {
    this.webViewPanel.reveal();
  }

  private replayState(): void {
    if (this.lastSvg !== undefined) {
      this.webView.postMessage({ command: "render", data: this.lastSvg });
    }
    if (this.toastMessage !== undefined) {
      this.webView.postMessage({ command: "setToastMsg", data: this.toastMessage });
    }
    if (this.toastList !== undefined) {
      this.webView.postMessage({ command: "setToastList", data: this.toastList });
    }
    this.webView.postMessage({ command: this.toastVisible ? "showToast" : "hideToast" });
    this.webView.postMessage({ command: this.busyVisible ? "showBusy" : "hideBusy" });
  }

  setSvg(svg: string): void {
    this.lastSvg = svg;
    this.webView.postMessage({ command: "render", data: svg });
  }

  resetZoom(): void {
    this.webView.postMessage({ command: "resetZoom" });
  }

  showBusy(): void {
    this.busyVisible = true;
    this.webView.postMessage({ command: "showBusy" });
  }

  hideBusy(): void {
    this.busyVisible = false;
    this.webView.postMessage({ command: "hideBusy" });
  }

  showToast(): void {
    this.toastVisible = true;
    this.webView.postMessage({ command: "showToast" });
  }

  hideToast(): void {
    this.toastVisible = false;
    this.webView.postMessage({ command: "hideToast" });
  }

  setToastMsg(msg: string): void {
    this.toastMessage = msg;
    this.webView.postMessage({ command: "setToastMsg", data: msg });
  }

  setToastList(list: string): void {
    this.toastList = list;
    this.webView.postMessage({ command: "setToastList", data: list });
  }

  dispose(): void {
    this.webViewPanel.dispose();
  }
}
