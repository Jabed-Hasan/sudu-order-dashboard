/**
 * Jest transformer for Vue single-file components. Compiles `<script setup lang="ts">` with its template
 * inlined, using Vue's own SFC compiler (the same one Vite uses), then transpiles the TypeScript to CommonJS.
 * Styles are ignored: tests check behaviour and markup, not CSS.
 */
const { createHash } = require('node:crypto');
const { compileScript, parse } = require('vue/compiler-sfc');
const ts = require('typescript');

module.exports = {
  process(source, filename) {
    const { descriptor, errors } = parse(source, { filename });
    if (errors.length) throw errors[0];

    const id = createHash('sha256').update(filename).digest('hex').slice(0, 8);
    const script = compileScript(descriptor, { id, inlineTemplate: true });

    const { outputText } = ts.transpileModule(script.content, {
      fileName: `${filename}.ts`,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        verbatimModuleSyntax: false,
      },
    });
    return { code: outputText };
  },
};
