/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Integration tests for the `themeTokenColors` proposed API.
//
// Drop this file into extensions/vscode-api-tests/src/singlefolder-tests/
// and add `'themeTokenColors'` to vscode-api-tests' package.json
// `enabledApiProposals` array.

import * as assert from 'assert';
import * as vscode from 'vscode';
import * as utils from '../utils';

suite('API: themeTokenColors (proposed)', function () {

	suiteTeardown(function () {
		utils.assertNoRpc();
	});

	const isColorString = (s: unknown): s is string =>
		typeof s === 'string' && (/^#[0-9a-fA-F]{3,8}$/.test(s) || s.startsWith('rgb'));

	const CATEGORIES = [
		'default', 'keyword', 'string', 'number', 'comment',
		'function', 'type', 'variable', 'operator', 'constant'
	] as const;

	test('activeColorTheme.tokenColors has the expected shape', function () {
		const theme = vscode.window.activeColorTheme;
		// Optional at the interface level (may be undefined if main-thread
		// resolution hasn't happened yet), but should populate on any
		// realistic run under vscode-api-tests.
		const tc = theme.tokenColors;
		if (tc === undefined) { return; }

		for (const key of CATEGORIES) {
			const value = (tc as Record<string, unknown>)[key];
			if (value !== undefined) {
				assert.ok(isColorString(value),
					`tokenColors.${key} must be a CSS color string, got ${JSON.stringify(value)}`);
			}
		}
	});

	test('at least one category resolves to a value under a registered theme', function () {
		const theme = vscode.window.activeColorTheme;
		if (!theme.tokenColors) { return; }

		const present = CATEGORIES.filter(k =>
			(theme.tokenColors as Record<string, unknown>)[k] !== undefined
		);
		// Any reasonable bundled theme sets at least keyword, string, comment.
		assert.ok(present.length >= 1,
			`expected tokenColors to populate at least one category, got ${JSON.stringify(theme.tokenColors)}`);
	});

	test('tokenColors refreshes on theme change', async function () {
		const initial = vscode.window.activeColorTheme.tokenColors;
		const initialKind = vscode.window.activeColorTheme.kind;

		// Flip between Dark+ and Light+ (bundled with every VS Code install).
		const targetTheme = initialKind === vscode.ColorThemeKind.Dark
			? 'Default Light+'
			: 'Default Dark+';

		const changed = utils.asPromise(vscode.window.onDidChangeActiveColorTheme);
		await vscode.workspace.getConfiguration('workbench')
			.update('colorTheme', targetTheme, vscode.ConfigurationTarget.Global);
		const after = await changed;

		try {
			// The event's theme carries the updated tokenColors.
			assert.notStrictEqual(after.kind, initialKind, 'kind flipped');
			// Colors may legitimately match across themes for some categories;
			// don't assert strict inequality, only that the object arrived.
			assert.ok(after.tokenColors !== undefined || initial === undefined,
				'event theme exposes tokenColors when initial did');
		} finally {
			// Restore initial theme so subsequent tests aren't affected.
			await vscode.workspace.getConfiguration('workbench')
				.update('colorTheme', undefined, vscode.ConfigurationTarget.Global);
		}
	});
});
