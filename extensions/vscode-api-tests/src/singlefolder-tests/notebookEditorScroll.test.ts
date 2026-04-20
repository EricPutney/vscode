/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Integration tests for the `notebookEditorScroll` proposed API.
//
// Drop this file into extensions/vscode-api-tests/src/singlefolder-tests/
// and add `'notebookEditorScroll'` to vscode-api-tests' package.json
// `enabledApiProposals` array.

import * as assert from 'assert';
import * as vscode from 'vscode';
import * as utils from '../utils';

(vscode.env.uiKind === vscode.UIKind.Web ? suite.skip : suite)('API: notebookEditorScroll (proposed)', function () {

	// Reuse the `notebookCoreTest` type already declared in vscode-api-tests'
	// package.json `notebooks` contribution — lets us open untitled notebooks
	// with our own NotebookData without adding a new contribution.
	const notebookType = 'notebookCoreTest';

	const serializer = new class implements vscode.NotebookSerializer {
		deserializeNotebook() { return new vscode.NotebookData([]); }
		serializeNotebook() { return new Uint8Array(); }
	};

	const disposables: vscode.Disposable[] = [];

	suiteSetup(function () {
		disposables.push(vscode.workspace.registerNotebookSerializer(notebookType, serializer));
	});

	suiteTeardown(async function () {
		utils.assertNoRpc();
		await utils.closeAllEditors();
		utils.disposeAll(disposables);
	});

	async function openTestNotebook(): Promise<vscode.NotebookEditor> {
		// Many tall cells so scrollHeight comfortably exceeds the viewport —
		// otherwise setScrollTop has no room to move.
		const data = new vscode.NotebookData(
			Array.from({ length: 30 }, (_, i) =>
				new vscode.NotebookCellData(
					vscode.NotebookCellKind.Code,
					Array.from({ length: 15 }, (_, j) => `// cell ${i} line ${j}`).join('\n'),
					'javascript'
				))
		);
		const doc = await vscode.workspace.openNotebookDocument(notebookType, data);
		return vscode.window.showNotebookDocument(doc);
	}

	test('NotebookEditor exposes scroll state after first layout', async function () {
		// Subscribe before opening: the first layout event can fire during
		// showNotebookDocument, so wiring the listener afterwards races.
		const firstEvent = utils.asPromise(vscode.window.onDidChangeNotebookEditorScroll);
		const editor = await openTestNotebook();
		await firstEvent;

		assert.strictEqual(typeof editor.scrollTop, 'number', 'scrollTop should be a number');
		assert.strictEqual(typeof editor.scrollHeight, 'number', 'scrollHeight should be a number');
		assert.strictEqual(typeof editor.viewportHeight, 'number', 'viewportHeight should be a number');
		assert.ok(editor.scrollHeight! >= editor.viewportHeight!,
			'scrollHeight should be >= viewportHeight');
	});

	test('onDidChangeNotebookEditorScroll fires with correct shape', async function () {
		const firstEvent = utils.asPromise(vscode.window.onDidChangeNotebookEditorScroll);
		await openTestNotebook();
		const evt = await firstEvent;

		assert.ok(evt.notebookEditor, 'event carries the editor');
		assert.strictEqual(typeof evt.scrollTop, 'number');
		assert.strictEqual(typeof evt.scrollHeight, 'number');
		assert.strictEqual(typeof evt.viewportHeight, 'number');
		// cellLayout is either undefined (no change) or a number[] of length cellCount+1
		if (evt.cellLayout !== undefined) {
			assert.strictEqual(evt.cellLayout.length, evt.notebookEditor.notebook.cellCount + 1,
				'cellLayout length should equal cellCount + 1');
			assert.strictEqual(evt.cellLayout[0], 0, 'first cell top is 0');
			assert.strictEqual(evt.cellLayout[evt.cellLayout.length - 1], evt.scrollHeight,
				'last cellLayout entry equals scrollHeight');
			for (let i = 1; i < evt.cellLayout.length; i++) {
				assert.ok(evt.cellLayout[i] >= evt.cellLayout[i - 1],
					'cellLayout must be monotonic non-decreasing');
			}
		}
	});

	test('cellLayout arrives in an early event', async function () {
		const received: (readonly number[] | undefined)[] = [];
		// Subscribe before opening so we catch the bootstrap sequence.
		const sub = vscode.window.onDidChangeNotebookEditorScroll(e => {
			received.push(e.cellLayout);
		});
		disposables.push(sub);

		await openTestNotebook();
		// Scroll state and cellLayout can arrive in separate events; wait
		// until any one of the early events has shipped cellLayout.
		await utils.poll(
			async () => received.find(cl => cl !== undefined),
			cl => cl !== undefined,
			'cellLayout-carrying event'
		);
	});

	test('setScrollTop moves the viewport and fires an event', async function () {
		const firstEvent = utils.asPromise(vscode.window.onDidChangeNotebookEditorScroll);
		const editor = await openTestNotebook();
		await firstEvent;

		const maxScroll = (editor.scrollHeight ?? 0) - (editor.viewportHeight ?? 0);
		assert.ok(maxScroll > 0,
			`test notebook must be scrollable; got scrollHeight=${editor.scrollHeight} viewport=${editor.viewportHeight}`);
		const target = Math.min(50, maxScroll);

		// Observe events to find one whose scrollTop matches — layout may
		// produce a cluster of events between the call and the final state.
		const seen: number[] = [];
		const sub = vscode.window.onDidChangeNotebookEditorScroll(e => seen.push(e.scrollTop));
		disposables.push(sub);

		editor.setScrollTop(target);

		await utils.poll(
			async () => seen.find(st => Math.abs(st - target) < 2),
			v => v !== undefined,
			`scrollTop settling near ${target}; saw ${JSON.stringify(seen)}`
		);
	});
});
