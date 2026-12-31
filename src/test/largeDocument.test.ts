/* global __dirname */
import * as assert from "assert";
import * as fs from "fs";
import { suite, setup, teardown, test } from "mocha";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";

import {
  LargeCsvDocument,
  type LargeCsvDocumentOptions,
  type LargeDocumentOpenOptions,
} from "../large/largeCsvDocument";
import type { LargeOp } from "../message/largeMessages";
import { ControlledRowIndex } from "./helpers/controlledRowIndex";

/** 大容量モードの編集・保存・読み直しの整合性（largeDocument.feature）。文書を直接操作する */

const TEXT = "h1,h2,h3\na1,a2,a3\nb1,b2,b3\nc1,c2,c3\n";

suite("大容量モードの編集・保存・読み直しの整合性", () => {
  let dir = "";
  let documents: LargeCsvDocument[] = [];

  setup(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "csv-large-document-"));
    documents = [];
  });

  teardown(async () => {
    for (const document of documents) {
      document.dispose();
      await document.whenClosed();
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const writeFile = (text: string = TEXT) => {
    const file = path.join(dir, "data.csv");
    fs.writeFileSync(file, text);
    return file;
  };

  /** 外部のアプリがファイルを書き換える（更新日時も必ず変える） */
  const changeExternally = (file: string, text: string) => {
    fs.writeFileSync(file, text);
    const later = new Date(Date.now() + 10_000);
    fs.utimesSync(file, later, later);
  };

  const open = (
    file: string,
    options: LargeCsvDocumentOptions = {},
    openOptions: LargeDocumentOpenOptions = {}
  ) => {
    const document = LargeCsvDocument.open(vscode.Uri.file(file), "utf-8", options, openOptions);
    documents.push(document);
    return document;
  };

  /** 作り終えるのを待って開く */
  const openReady = async (file: string, options: LargeCsvDocumentOptions = {}) => {
    const document = open(file, options);
    await document.indexDone;
    return document;
  };

  const rowsOf = async (document: LargeCsvDocument) => (await document.readDataRows(0, 100)).rows;

  /** 行全体と、そのうち書き換える列を送る（webview と同じ形） */
  const edit = (handle: number, row: string[], ...cols: number[]): LargeOp => ({
    type: "setRow",
    handle,
    row,
    cols,
  });

  test("続けて届いた同じ行の別の列の編集は両方残る", async () => {
    const document = await openReady(writeFile());
    await document.applyOps([edit(1, ["X", "a2", "a3"], 0)]);
    await document.applyOps([edit(1, ["a1", "Y", "a3"], 1)]);
    assert.deepStrictEqual((await rowsOf(document))[0], ["X", "Y", "a3"]);

    // 1回の編集に同じ行が2度あるとき・追加した行でも同じ
    await document.applyOps([
      { type: "insertRows", beforeHandle: null, handles: [-1], rows: [["", "", ""]] },
      edit(-1, ["p", "", ""], 0),
      edit(-1, ["", "q", ""], 1),
    ]);
    assert.deepStrictEqual((await rowsOf(document))[3], ["p", "q", ""]);
  });

  test("元に戻した後に古い行を元にした編集が届いても、元に戻した値は復活しない", async () => {
    const document = await openReady(writeFile());
    await document.applyOps([edit(1, ["X", "a2", "a3"], 0)]);
    assert.strictEqual(await document.undo(0), "done");
    await document.applyOps([edit(1, ["X", "Y", "a3"], 1)]);
    assert.deepStrictEqual((await rowsOf(document))[0], ["a1", "Y", "a3"]);
  });

  test("絞り込み中に下へ挿入した行は、選んだ行のすぐ下に保存される", async () => {
    const file = writeFile("h\nx1\ny\nx2\n");
    const document = await openReady(file, {
      workerPath: path.resolve(__dirname, "../../dist/largeCsvWorker.js"),
    });
    await document.filter([{ column: 0, text: "x" }]).result;
    assert.deepStrictEqual(await rowsOf(document), [["x1"], ["x2"]]);
    await document.applyOps([
      { type: "insertRows", beforeHandle: null, afterHandle: 1, handles: [-1], rows: [["new"]] },
    ]);
    assert.deepStrictEqual(await rowsOf(document), [["x1"], ["new"], ["x2"]]);
    await document.save();
    assert.strictEqual(fs.readFileSync(file, "utf8"), "h\nx1\nnew\ny\nx2\n");
  });

  test("書き出している間に外部で変更されたファイルは上書きしない", async () => {
    const file = writeFile();
    const external = "h1,h2,h3\nz1,z2,z3\nb1,b2,b3\nc1,c2,c3\n";
    let changed = false;
    const document = await openReady(file, {
      writer: {
        onProgress: () => {
          if (!changed) {
            changed = true;
            changeExternally(file, external);
          }
        },
      },
    });
    await document.applyOps([edit(2, ["b1", "Y", "b3"], 1)]);
    await assert.rejects(document.save(), /ほかのアプリで変更されている/);
    assert.ok(changed, "書き出している間に変更した");
    assert.strictEqual(fs.readFileSync(file, "utf8"), external);
    assert.strictEqual(document.isDirty, true);
    assert.deepStrictEqual(fs.readdirSync(dir), ["data.csv"], "一時ファイルが残らない");
  });

  test("置き換えた直後の外部変更は、自分の保存とみなさない", async () => {
    const file = writeFile();
    const document = await openReady(file, {
      writer: {
        rename: async (from, to) => {
          await fs.promises.rename(from, to);
          changeExternally(file, "h\nother\n");
        },
      },
    });
    await document.applyOps([edit(1, ["X", "a2", "a3"], 0)]);
    await document.save();
    assert.strictEqual(await document.checkFile(), "changed");
  });

  test("変更を保持して読み直している間も未保存の変更はバックアップに残る", async () => {
    const file = writeFile();
    const controlled = await ControlledRowIndex.factory(file);
    const document = open(file, { buildIndex: controlled.build });
    controlled.created[0].finish();
    await document.indexDone;
    await document.applyOps([edit(1, ["X", "a2", "a3"], 0)]);
    changeExternally(file, TEXT);

    const reloaded = document.reload(true);
    const backup = await document.backupData();
    assert.strictEqual(controlled.created.length, 2, "読み直しが始まっている");
    assert.strictEqual(document.isDirty, true);
    assert.strictEqual(backup.ops.length, 1);

    controlled.created[1].finish();
    assert.deepStrictEqual(await reloaded, {});
    assert.strictEqual(document.isDirty, true);
    assert.deepStrictEqual((await rowsOf(document))[0], ["X", "a2", "a3"]);
    assert.strictEqual((await document.backupData()).ops.length, 1);
  });

  test("変更を保持して読み直すと、編集していない列は外部で変更された値になる", async () => {
    const file = writeFile();
    const document = await openReady(file);
    await document.applyOps([edit(1, ["a1", "Y", "a3"], 1)]);
    changeExternally(file, TEXT.replace("a1", "external"));
    assert.deepStrictEqual(await document.reload(true), {});
    assert.deepStrictEqual((await rowsOf(document))[0], ["external", "Y", "a3"]);
  });

  /** バックアップから開き、行インデックスの作成を止めたままにする */
  const openRestoring = async (restoreOps: LargeOp[]) => {
    const file = writeFile();
    const controlled = await ControlledRowIndex.factory(file);
    const document = open(file, { buildIndex: controlled.build }, { restoreOps });
    return { document, controlled };
  };

  test("復元を当てる前に元に戻すと、復元しない", async () => {
    const { document, controlled } = await openRestoring([edit(1, ["X", "a2", "a3"], 0)]);
    const restored = document.applyPendingRestore();
    await document.revert();
    assert.strictEqual(document.isDirty, false);
    controlled.created[0].finish();
    await restored;
    assert.strictEqual(document.isDirty, false);
    assert.deepStrictEqual((await rowsOf(document))[0], ["a1", "a2", "a3"]);
  });

  test("復元を当てる前に変更を保持して読み直しても、復元の失敗は知らされない", async () => {
    const { document, controlled } = await openRestoring([
      { type: "insertRows", beforeHandle: 1, handles: [-1], rows: [["n1", "n2", "n3"]] },
    ]);
    const restored = document.applyPendingRestore();
    const reloaded = document.reload(true);
    await document.checkFile();
    controlled.created[1].finish();
    await restored;
    assert.deepStrictEqual(await reloaded, {});
    assert.strictEqual(document.isDirty, true);
    assert.strictEqual(document.dataRowCount, 4);
  });

  test("復元を当てる前でも、追加行の番号はバックアップの追加行と重ならない", async () => {
    const { document } = await openRestoring([
      { type: "insertRows", beforeHandle: 1, handles: [-1, -2], rows: [[""], [""]] },
    ]);
    assert.strictEqual(document.nextHandle, -3);
  });

  test("外部変更を調べた直後に届いた編集があれば、読み直さない", async () => {
    const file = writeFile();
    const document = await openReady(file);
    changeExternally(file, TEXT.replace("b1", "external"));
    assert.strictEqual(await document.checkFile(), "changed");
    const edited = document.applyOps([edit(1, ["X", "a2", "a3"], 0)]);
    assert.strictEqual(await document.reloadIfClean(), false);
    assert.strictEqual(await edited, true);
    assert.strictEqual(document.isDirty, true);
    assert.deepStrictEqual((await rowsOf(document))[0], ["X", "a2", "a3"]);
  });
});
