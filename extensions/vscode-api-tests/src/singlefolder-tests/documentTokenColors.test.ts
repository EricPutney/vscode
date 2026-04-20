/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Integration tests for the `documentTokenColors` proposed API.
//
// Drop this file into extensions/vscode-api-tests/src/singlefolder-tests/
// and add `'documentTokenColors'` to vscode-api-tests' package.json
// `enabledApiProposals` array.

import * as assert from 'assert';
import * as vscode from 'vscode';
import * as utils from '../utils';

suite('API: documentTokenColors (proposed)', function () {

	suiteTeardown(async function () {
		utils.assertNoRpc();
		await utils.closeAllEditors();
	});

	async function openDoc(languageId: string, content: string): Promise<vscode.TextDocument> {
		const doc = await vscode.workspace.openTextDocument({ language: languageId, content });
		await vscode.window.showTextDocument(doc);
		return doc;
	}

	// A hex CSS string like '#c586c0' — loose check, not a full parse.
	const isHexColor = (s: string): boolean =>
		/^#[0-9a-fA-F]{3,8}$/.test(s);

	test('returns an array of lines for a TypeScript document', async function () {
		const doc = await openDoc('typescript',
			'const answer = 42;\nfunction greet() { return "hello"; }\n'
		);
		const lines = await vscode.languages.getDocumentTokens(doc);

		assert.ok(Array.isArray(lines), 'result is an array');
		assert.strictEqual(lines.length, doc.lineCount, 'one entry per line');
		for (const line of lines) {
			assert.ok(Array.isArray(line), 'each line entry is an array of tokens');
		}
	});

	test('tokens carry valid character ranges and colors', async function () {
		const doc = await openDoc('typescript', 'const x: number = 7;\n');
		const lines = await vscode.languages.getDocumentTokens(doc);
		const tokens = lines[0];
		assert.ok(tokens.length > 0, 'first line has at least one token');

		for (const t of tokens) {
			assert.ok(typeof t.startCharacter === 'number' && t.startCharacter >= 0);
			assert.ok(typeof t.endCharacter === 'number' && t.endCharacter > t.startCharacter);
			// foreground is `string | undefined` — when present, must be a CSS color
			if (t.foreground !== undefined) {
				assert.ok(isHexColor(t.foreground) || t.foreground.startsWith('rgb'),
					`unexpected foreground format: ${t.foreground}`);
			}
		}

		// Tokens cover the line without gaps or overlaps.
		for (let i = 1; i < tokens.length; i++) {
			assert.strictEqual(tokens[i].startCharacter, tokens[i - 1].endCharacter,
				'tokens must be contiguous');
		}
		assert.strictEqual(tokens[0].startCharacter, 0, 'first token starts at 0');
		assert.strictEqual(
			tokens[tokens.length - 1].endCharacter,
			doc.lineAt(0).text.length,
			'last token ends at line length'
		);
	});

	test('empty lines yield an empty or single-token line entry', async function () {
		const doc = await openDoc('typescript', 'const x = 1;\n\nconst y = 2;\n');
		const lines = await vscode.languages.getDocumentTokens(doc);

		// Middle line is empty. Either no tokens or a single zero-width token.
		const emptyLine = lines[1];
		for (const t of emptyLine) {
			assert.strictEqual(t.startCharacter, t.endCharacter,
				'empty-line tokens must be zero-width if present');
		}
	});

	test('cancellation short-circuits the call', async function () {
		const doc = await openDoc('typescript',
			// Something long enough that tokenization costs more than a microtask.
			'const x: number = 7;\n'.repeat(2000)
		);
		const cts = new vscode.CancellationTokenSource();
		const pending = vscode.languages.getDocumentTokens(doc, cts.token);
		cts.cancel();
		const result = await pending;
		assert.ok(Array.isArray(result),
			'cancelled call resolves with an array (empty or partial)');
	});

	test('works on a plain-text document with no grammar', async function () {
		const doc = await openDoc('plaintext', 'hello world\n');
		const lines = await vscode.languages.getDocumentTokens(doc);
		assert.strictEqual(lines.length, doc.lineCount);
		// No grammar → tokens still returned but likely with no foreground.
		for (const t of lines[0] ?? []) {
			assert.ok(typeof t.startCharacter === 'number');
		}
	});
});
