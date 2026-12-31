import * as assert from "assert";
import * as vscode from "vscode";
import { suite, test } from "mocha";
import { setTimeout as sleep } from "timers/promises";
import { CSVEditorProvider } from "../editor/csvEditorProvider";
import { LargeCsvEditorProvider } from "../large/largeCsvEditorProvider";
import { PendingEncodings } from "../large/pendingEncodings";
import { useTempDir } from "./helpers/providerHarness";

const NOOP_COMMAND = "csv-editor.handledByTable";
const OPEN_AS_TEXT_COMMAND = "csv-editor.openAsText";
const VIEW_TYPES = ["csv-editor.openEditor", "csv-editor.largeEditor"];

interface Manifest {
  contributes: {
    keybindings?: { command: string; key: string; mac?: string; when?: string }[];
    menus: Record<string, { command: string; when?: string }[] | undefined>;
  };
}

function getExtension() {
  const extension = vscode.extensions.all.find(
    (e) => (e.packageJSON as { name?: string } | undefined)?.name === "csv-editor"
  );
  assert.ok(extension, "csv-editor 拡張機能が読み込まれている");
  return extension;
}

const readManifest = () => getExtension().packageJSON as Manifest;

/** registerCustomEditorProvider に渡された設定を記録する */
function captureEditorOptions(register: () => vscode.Disposable) {
  const original = vscode.window.registerCustomEditorProvider;
  const captured: (vscode.WebviewPanelOptions | undefined)[] = [];
  const window = vscode.window as {
    registerCustomEditorProvider: typeof vscode.window.registerCustomEditorProvider;
  };
  window.registerCustomEditorProvider = (_viewType, _provider, options) => {
    captured.push(options?.webviewOptions);
    return new vscode.Disposable(() => undefined);
  };
  try {
    register().dispose();
  } finally {
    window.registerCustomEditorProvider = original;
  }
  return captured;
}

suite("VSCodeとの連携", () => {
  const temp = useTempDir("integration");

  test("表のショートカットと重なるVSCode標準のコマンドは表の操作中に実行されない", () => {
    const bindings = (readManifest().contributes.keybindings ?? []).filter(
      (b) => b.command === NOOP_COMMAND
    );
    for (const letter of ["d", "i", "b", "l", "r", "h"]) {
      for (const viewType of VIEW_TYPES) {
        const binding = bindings.find(
          (b) =>
            b.key === `ctrl+shift+${letter}` &&
            b.when?.includes(`activeCustomEditorId == ${viewType}`)
        );
        assert.ok(binding, `ctrl+shift+${letter} (${viewType}) が登録されている`);
        assert.strictEqual(binding.mac, `cmd+shift+${letter}`);
        // 他の場所（サイドバー・パネル・入力欄）の操作中は VSCode の割り当てを残す
        for (const focus of ["sideBarFocus", "auxiliaryBarFocus", "panelFocus", "inputFocus"]) {
          assert.ok(binding.when?.includes(`!${focus}`), `${focus} を除外している`);
        }
      }
    }
  });

  test("元に戻す・やり直し・全選択は表だけが処理する", () => {
    const bindings = (readManifest().contributes.keybindings ?? []).filter(
      (b) => b.command === NOOP_COMMAND
    );
    const has = (key: string, mac: string, viewType: string) =>
      bindings.some(
        (b) =>
          b.key === key &&
          b.mac === mac &&
          b.when?.includes(`activeCustomEditorId == ${viewType}`) &&
          b.when.includes("!inputFocus")
      );
    assert.ok(has("ctrl+z", "cmd+z", VIEW_TYPES[0]));
    assert.ok(has("ctrl+y", "cmd+y", VIEW_TYPES[0]));
    assert.ok(has("ctrl+shift+z", "cmd+shift+z", VIEW_TYPES[0]));
    assert.ok(VIEW_TYPES.every((viewType) => has("ctrl+a", "cmd+a", viewType)));
    // 大容量モードの Undo / Redo は VSCode の履歴を使う
    assert.ok(!has("ctrl+z", "cmd+z", VIEW_TYPES[1]));
  });

  test("Excelと同じ挿入・削除・上や左の値で埋めるキーは表だけが処理する", () => {
    const bindings = (readManifest().contributes.keybindings ?? []).filter(
      (b) => b.command === NOOP_COMMAND
    );
    const has = (key: string, viewType: string) =>
      bindings.some(
        (b) =>
          b.key === `ctrl+${key}` &&
          b.mac === `cmd+${key}` &&
          b.when?.includes(`activeCustomEditorId == ${viewType}`) &&
          ["sideBarFocus", "auxiliaryBarFocus", "panelFocus", "inputFocus"].every((focus) =>
            b.when?.includes(`!${focus}`)
          )
      );
    // Ctrl + +（Shift 付き・JIS 配列・テンキーを含む）と Ctrl + - は VSCode の拡大・縮小と重なる
    for (const key of ["=", "shift+=", "shift+;", "numpad_add", "-", "numpad_subtract"]) {
      for (const viewType of VIEW_TYPES) {
        assert.ok(has(key, viewType), `ctrl+${key} (${viewType}) が登録されている`);
      }
    }
    // Ctrl+D / Ctrl+R（上・左の値で埋める）は通常モードだけ
    for (const key of ["d", "r"]) {
      assert.ok(has(key, VIEW_TYPES[0]), `ctrl+${key} が登録されている`);
      assert.ok(!has(key, VIEW_TYPES[1]), `大容量モードでは ctrl+${key} を登録しない`);
    }
  });

  test("何もしないコマンドはコマンドパレットに出ない", async () => {
    await getExtension().activate();
    const commands = await vscode.commands.getCommands(true);
    assert.ok(commands.includes(NOOP_COMMAND));
    const item = readManifest().contributes.menus["commandPalette"]?.find(
      (m) => m.command === NOOP_COMMAND
    );
    assert.strictEqual(item?.when, "false");
  });

  test("タブを切り替えても表の状態を保持する", () => {
    const context = {
      extensionUri: vscode.Uri.file("/extension"),
      subscriptions: [],
    } as unknown as vscode.ExtensionContext;
    const picker = { pick: () => Promise.resolve(undefined) };
    const options = [
      ...captureEditorOptions(() => CSVEditorProvider.register(context)),
      ...captureEditorOptions(() =>
        LargeCsvEditorProvider.register(context, {
          picker: picker as never,
          pending: new PendingEncodings(),
        })
      ),
    ];
    assert.deepStrictEqual(
      options.map((o) => o?.retainContextWhenHidden),
      [true, true]
    );
  });

  test("表からテキストエディタへ切り替えられる", async () => {
    const uri = vscode.Uri.file(temp.writeCsv("as-text.csv", "a,b\n1,2\n"));
    await vscode.commands.executeCommand("vscode.openWith", uri, VIEW_TYPES[0]);
    await vscode.commands.executeCommand(OPEN_AS_TEXT_COMMAND, uri);
    const deadline = Date.now() + 5000;
    const activeUri = () => vscode.window.activeTextEditor?.document.uri.toString();
    while (activeUri() !== uri.toString() && Date.now() < deadline) {
      await sleep(50);
    }
    assert.strictEqual(activeUri(), uri.toString());
  });
});
