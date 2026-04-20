/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI, UriComponents } from '../../../base/common/uri.js';
import { ILanguageService } from '../../../editor/common/languages/language.js';
import { IModelService } from '../../../editor/common/services/model.js';
import { IDocumentLineTokenDto, MainThreadLanguagesShape, MainContext, ExtHostContext, ExtHostLanguagesShape } from '../common/extHost.protocol.js';
import { TokenizationRegistry } from '../../../editor/common/languages.js';
import { Color } from '../../../base/common/color.js';
import { extHostNamedCustomer, IExtHostContext } from '../../services/extensions/common/extHostCustomers.js';
import { IPosition } from '../../../editor/common/core/position.js';
import { IRange, Range } from '../../../editor/common/core/range.js';
import { StandardTokenType } from '../../../editor/common/encodedTokenAttributes.js';
import { ITextModelService } from '../../../editor/common/services/resolverService.js';
import { ILanguageStatus, ILanguageStatusService } from '../../services/languageStatus/common/languageStatusService.js';
import { Disposable, DisposableMap, IDisposable } from '../../../base/common/lifecycle.js';

@extHostNamedCustomer(MainContext.MainThreadLanguages)
export class MainThreadLanguages extends Disposable implements MainThreadLanguagesShape {

	private readonly _proxy: ExtHostLanguagesShape;

	private readonly _status = this._register(new DisposableMap<number>());

	constructor(
		_extHostContext: IExtHostContext,
		@ILanguageService private readonly _languageService: ILanguageService,
		@IModelService private readonly _modelService: IModelService,
		@ITextModelService private _resolverService: ITextModelService,
		@ILanguageStatusService private readonly _languageStatusService: ILanguageStatusService,
	) {
		super();
		this._proxy = _extHostContext.getProxy(ExtHostContext.ExtHostLanguages);

		this._proxy.$acceptLanguageIds(_languageService.getRegisteredLanguageIds());
		this._register(_languageService.onDidChange(_ => {
			this._proxy.$acceptLanguageIds(_languageService.getRegisteredLanguageIds());
		}));
	}

	async $changeLanguage(resource: UriComponents, languageId: string): Promise<void> {

		if (!this._languageService.isRegisteredLanguageId(languageId)) {
			return Promise.reject(new Error(`Unknown language id: ${languageId}`));
		}

		const uri = URI.revive(resource);
		const ref = await this._resolverService.createModelReference(uri);
		try {
			ref.object.textEditorModel.setLanguage(this._languageService.createById(languageId));
		} finally {
			ref.dispose();
		}
	}

	async $tokensAtPosition(resource: UriComponents, position: IPosition): Promise<undefined | { type: StandardTokenType; range: IRange }> {
		const uri = URI.revive(resource);
		const model = this._modelService.getModel(uri);
		if (!model) {
			return undefined;
		}
		model.tokenization.tokenizeIfCheap(position.lineNumber);
		const tokens = model.tokenization.getLineTokens(position.lineNumber);
		const idx = tokens.findTokenIndexAtOffset(position.column - 1);
		return {
			type: tokens.getStandardTokenType(idx),
			range: new Range(position.lineNumber, 1 + tokens.getStartOffset(idx), position.lineNumber, 1 + tokens.getEndOffset(idx))
		};
	}

	async $getDocumentTokens(resource: UriComponents): Promise<readonly (readonly IDocumentLineTokenDto[])[] | undefined> {
		const uri = URI.revive(resource);
		// Notebook cells load their TextModels lazily; IModelService.getModel
		// returns null for cells that aren't currently bound to a cell editor.
		// Use ITextModelService to create (or reuse) a reference that forces
		// the model to be resolved, then release it after tokenizing.
		let model = this._modelService.getModel(uri);
		let ref: IDisposable | undefined;
		if (!model) {
			try {
				const modelRef = await this._resolverService.createModelReference(uri);
				ref = modelRef;
				model = modelRef.object.textEditorModel;
			} catch {
				return undefined;
			}
		}
		try {
			const colorMap = TokenizationRegistry.getColorMap();
			const lineCount = model.getLineCount();
			const result: IDocumentLineTokenDto[][] = new Array(lineCount);
			for (let line = 1; line <= lineCount; line++) {
				model.tokenization.forceTokenization(line);
				const lineTokens = model.tokenization.getLineTokens(line);
				const count = lineTokens.getCount();
				const tokens: IDocumentLineTokenDto[] = new Array(count);
				for (let i = 0; i < count; i++) {
					const colorId = lineTokens.getForeground(i);
					const color = colorMap && colorId > 0 ? colorMap[colorId] : undefined;
					tokens[i] = {
						startCharacter: lineTokens.getStartOffset(i),
						endCharacter: lineTokens.getEndOffset(i),
						foreground: color ? Color.Format.CSS.formatHex(color) : undefined,
					};
				}
				result[line - 1] = tokens;
			}
			return result;
		} finally {
			ref?.dispose();
		}
	}

	// --- language status

	$setLanguageStatus(handle: number, status: ILanguageStatus): void {
		this._status.set(handle, this._languageStatusService.addStatus(status));
	}

	$removeLanguageStatus(handle: number): void {
		this._status.deleteAndDispose(handle);
	}
}
