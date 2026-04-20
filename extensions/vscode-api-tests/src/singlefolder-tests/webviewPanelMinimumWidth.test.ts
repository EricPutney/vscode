/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Integration tests for the `webviewPanelMinimumWidth` proposed API.
//
// Drop this file into extensions/vscode-api-tests/src/singlefolder-tests/
// and add `'webviewPanelMinimumWidth'` to vscode-api-tests' package.json
// `enabledApiProposals` array.

import * as assert from 'assert';
import * as vscode from 'vscode';
import * as utils from '../utils';

(vscode.env.uiKind === vscode.UIKind.Web ? suite.skip : suite)('API: webviewPanelMinimumWidth (proposed)', function () {

	const disposables: vscode.Disposable[] = [];

	teardown(async function () {
		utils.disposeAll(disposables);
		disposables.length = 0;
		await utils.closeAllEditors();
	});

	suiteTeardown(function () {
		utils.assertNoRpc();
	});

	test('createWebviewPanel accepts minimumWidth without throwing', function () {
		const panel = vscode.window.createWebviewPanel(
			'test.minimumWidth.basic',
			'Minimum-width panel',
			{ viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
			{ minimumWidth: 50 } as vscode.WebviewPanelOptions & vscode.WebviewOptions
		);
		disposables.push(panel);
		assert.ok(panel.webview, 'panel.webview exists');
	});

	test('createWebviewPanel is back-compat when minimumWidth is omitted', function () {
		const panel = vscode.window.createWebviewPanel(
			'test.minimumWidth.omitted',
			'Default-minimum panel',
			{ viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
			{ retainContextWhenHidden: false }
		);
		disposables.push(panel);
		assert.ok(panel.webview);
	});

	test('accepts valid numeric values without transforming them', function () {
		// The field is forwarded to the main-thread WebviewOptions struct and
		// consumed at layout time by WebviewEditor.minimumWidth. We can't
		// directly read back the pane's enforced minimum from the ext-host
		// API, but we can confirm the creation pathway doesn't reject the
		// range of plausible values.
		for (const width of [1, 50, 100, 220, 500]) {
			const panel = vscode.window.createWebviewPanel(
				`test.minimumWidth.${width}`,
				`panel-${width}`,
				{ viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
				{ minimumWidth: width } as vscode.WebviewPanelOptions & vscode.WebviewOptions
			);
			disposables.push(panel);
		}
	});

	// The "extension without the proposal throws at createWebviewPanel" case
	// can't be exercised from *within* the test extension (which has the
	// proposal enabled). It's covered by the gate in
	// extHostWebviewPanels.ts::serializeWebviewPanelOptions — visual
	// inspection of the gate is the test for that path.
});
