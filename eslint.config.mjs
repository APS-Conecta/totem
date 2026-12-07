import { recommendedJavascript } from '@nextcloud/eslint-config'

// Nextcloud's ESLint config as shipped (rule 13 of «Estándares de código»): its code style, Vue 3, and JavaScript in
// .vue files. The theme check is the shared style check (ci.yml's job style).
export default [
	...recommendedJavascript,
	{
		// aps-common's synced copies: make aps-sync writes them and make aps-drift compares them with aps-common's main.
		ignores: ['src/aps/'],
	},
	{
		// The e2e suite's helpers and scripts/ run in Node, as the preset's config and test files do: they take the
		// preset's Node globals.
		files: ['e2e/**/*.js', 'scripts/**/*.mjs'],
		languageOptions: recommendedJavascript.find((config) => config.name === 'nextcloud/node/setup').languageOptions,
	},
	{
		files: ['src/**/*.{js,vue}'],
		// The preset declares the browser's globals. __webpack_public_path__: src/lib/public-path.js points the lazily
		// loaded chunks at the app's js/.
		languageOptions: {
			globals: {
				__webpack_public_path__: 'writable',
			},
		},
		rules: {
			// A rule with teeth, named so that no preset change drops it: undeclared identifiers (territorio's "Guardar
			// never submitted the form" lesson).
			'no-undef': 'error',
		},
	},
	{
		// Each page's entry (webpack.config.js) imports src/lib/public-path.js first, so webpack's public path is set
		// before any other module runs (src/lib/public-path.test.js): no import sort may move it.
		files: ['src/*/main.js'],
		rules: {
			'perfectionist/sort-imports': 'off',
		},
	},
]
