import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';

// pkgs: pacotes proibidos; dirs: pastas de src/ proibidas, bloqueadas pelo alias (@/x/*) E pelo caminho relativo (../x, ../../x/…)
const layer = (pkgs, dirs, message) => [
  'error',
  {
    patterns: [
      { group: [...pkgs, ...dirs.map((d) => `@/${d}/*`)], message },
      ...(dirs.length ? [{ regex: `^(\\.\\./)+(${dirs.join('|')})(/|$)`, message }] : []),
    ],
  },
];

export default tseslint.config(
  {
    ignores: ['dist', 'dev-dist', 'android', 'coverage', 'src/assets/gen', 'playwright-report', 'test-results', 'assets'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  reactHooks.configs.flat['recommended-latest'],
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'react-refresh': reactRefresh },
    rules: { 'react-refresh/only-export-components': ['warn', { allowConstantExport: true }] },
  },
  // JS (eslint.config.js, scripts/*.mjs) não está em nenhum tsconfig: sem regras com tipo
  { files: ['**/*.{js,mjs,cjs}'], extends: [tseslint.configs.disableTypeChecked] },
  {
    // CAMADA 1: motor puro
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': layer(
        ['react', 'react-dom', 'zustand', 'motion', 'motion/*', 'howler', '@capacitor/*'],
        ['store', 'ui', 'game', 'controller', 'layout', 'services', 'fx'],
        'O motor é puro (camada 1).',
      ),
      'no-restricted-globals': ['error', 'window', 'document', 'performance', 'localStorage', 'navigator'],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random' },
        { object: 'Date', property: 'now' },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: "NewExpression[callee.name='Date']", message: 'Datas entram por parâmetro.' },
      ],
    },
  },
  {
    // Testes e benchmarks do motor podem usar o relógio do Node para medir
    files: ['src/engine/**/*.test.ts', 'src/engine/**/*.bench.ts'],
    rules: { 'no-restricted-globals': 'off', 'no-restricted-properties': 'off', 'no-restricted-syntax': 'off' },
  },
  {
    files: ['src/controller/**/*.ts'],
    rules: { 'no-restricted-imports': layer(['react-dom'], ['ui', 'game'], 'O controlador recebe o diretor por injeção.') },
  },
  {
    files: ['src/layout/**/*.ts'],
    ignores: ['src/layout/useViewport.ts'],
    rules: { 'no-restricted-imports': layer(['react'], ['store', 'ui', 'game'], 'Layout é geometria pura.') },
  },
  {
    files: ['src/store/**/*.ts'],
    rules: { 'no-restricted-imports': layer([], ['ui', 'game'], 'Stores não importam componentes.') },
  },
  {
    files: ['src/services/**/*.ts'],
    rules: {
      'no-restricted-imports': layer([], ['store', 'ui', 'game'], 'Serviços recebem configuração e callbacks por parâmetro.'),
    },
  },
  { files: ['scripts/**', '*.config.{ts,js}'], languageOptions: { globals: globals.node } },
);
