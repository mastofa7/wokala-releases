// نواة relaxed-simd في tesseract.js بتقع على Node 26 (دالة ناقصة)، فبنحوّلها لنواة simd العادية.
const Module = require('node:module');
const original = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return original.call(this, request.replace('tesseract-core-relaxedsimd', 'tesseract-core-simd'), ...rest);
};
require('tesseract.js/src/worker-script/node/index.js');
