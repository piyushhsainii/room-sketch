// Browser regression bundle uses the repository's installed TypeScript compiler.
module.exports = function(source) {
  return require('typescript').transpileModule(source, { compilerOptions: {
    target: 9, module: 99, jsx: 4, esModuleInterop: true,
  }, fileName: this.resourcePath }).outputText;
};
