/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { MainContext, ExtHostThemingShape, ExtHostContext, MainThreadThemingShape, IThemeTokenColors } from '../common/extHost.protocol.js';
import { extHostNamedCustomer, IExtHostContext } from '../../services/extensions/common/extHostCustomers.js';
import { IDisposable } from '../../../base/common/lifecycle.js';
import { IColorTheme, IThemeService } from '../../../platform/theme/common/themeService.js';
import { editorForeground } from '../../../platform/theme/common/colorRegistry.js';
import type { ColorThemeData } from '../../services/themes/common/colorThemeData.js';

/**
 * Representative TextMate scope chains for each syntax category we expose
 * via the `themeTokenColors` proposed API. Ordered most-specific first —
 * `resolveScopes` picks the best matching rule from the theme.
 */
const TOKEN_COLOR_PROBES: readonly { readonly key: keyof IThemeTokenColors; readonly scope: readonly string[] }[] = [
	{ key: 'keyword', scope: ['keyword.control', 'keyword'] },
	{ key: 'string', scope: ['string'] },
	{ key: 'number', scope: ['constant.numeric', 'constant'] },
	{ key: 'comment', scope: ['comment'] },
	{ key: 'function', scope: ['entity.name.function', 'support.function'] },
	{ key: 'type', scope: ['entity.name.type', 'support.type', 'storage.type'] },
	{ key: 'variable', scope: ['variable'] },
	{ key: 'operator', scope: ['keyword.operator', 'keyword'] },
	{ key: 'constant', scope: ['constant.language', 'constant'] },
];

function computeTokenColors(theme: IColorTheme): IThemeTokenColors {
	const out: Record<string, string | undefined> = {};
	out.default = theme.getColor(editorForeground)?.toString();

	// resolveScopes only exists on the workbench impl (ColorThemeData); the
	// platform IColorTheme interface doesn't expose it. Cast to the impl
	// type — all registered color themes flow through this class.
	const impl = theme as unknown as Partial<ColorThemeData>;
	if (typeof impl.resolveScopes === 'function') {
		for (const probe of TOKEN_COLOR_PROBES) {
			try {
				const style = impl.resolveScopes([[...probe.scope]]);
				const fg = style?.foreground?.toString();
				if (fg) {
					out[probe.key] = fg;
				}
			} catch {
				// swallow — theme data may be mid-load or a probe scope may be rejected
			}
		}
	}
	return out as IThemeTokenColors;
}

@extHostNamedCustomer(MainContext.MainThreadTheming)
export class MainThreadTheming implements MainThreadThemingShape {

	private readonly _themeService: IThemeService;
	private readonly _proxy: ExtHostThemingShape;
	private readonly _themeChangeListener: IDisposable;

	constructor(
		extHostContext: IExtHostContext,
		@IThemeService themeService: IThemeService
	) {
		this._themeService = themeService;
		this._proxy = extHostContext.getProxy(ExtHostContext.ExtHostTheming);

		this._themeChangeListener = this._themeService.onDidColorThemeChange(e => {
			const theme = this._themeService.getColorTheme();
			this._proxy.$onColorThemeChange(theme.type, computeTokenColors(theme));
		});
		const initial = this._themeService.getColorTheme();
		this._proxy.$onColorThemeChange(initial.type, computeTokenColors(initial));
	}

	dispose(): void {
		this._themeChangeListener.dispose();
	}
}
