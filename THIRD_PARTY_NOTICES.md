# Third-party notices

## Recognition model

`model/crnn.onnx` was trained from scratch by the project maintainer.

- **Provenance:** trained only on synthetic images generated with Yii 2's CAPTCHA code and the SpicyRice font. No third-party model weights were used.
- **Applies to:** version 2.0.0 and later. Earlier versions contained a different model whose redistribution rights were not established.

## SpicyRice font

The README artwork, social preview, website and training images use SpicyRice, licensed under the SIL Open Font License 1.1. An unmodified copy for the website is in `docs/fonts/`, with its licence.

## Atkinson Hyperlegible font

The website uses unmodified copies of this Braille Institute font, licensed under the SIL Open Font License 1.1. The files and licence are in `docs/fonts/`.

## Website artwork

The 3D images and animation in `docs/` were made for this project in Blender, using SpicyRice letter shapes.

## Yii 2

Yii 2 (BSD 3-Clause) was used to generate training images. Its code is not included in this repository.

## ONNX Runtime Web 1.16.3

`lib/ort.min.js` and `lib/ort-wasm-simd.wasm` come from Microsoft ONNX Runtime.

These files also contain other projects' code, including Protocol Buffers and RE2 (BSD 3-Clause), Eigen (MPL 2.0) and SentencePiece (Apache 2.0). Their notices and licence texts are in [lib/ORT-ThirdPartyNotices.txt](lib/ORT-ThirdPartyNotices.txt), copied unchanged from ONNX Runtime v1.16.3.

The source code of the Eigen version used is at <https://gitlab.com/libeigen/eigen/-/archive/e7248b26a1ed53fa030c5c459f7ea095dfd276ac/eigen-e7248b26a1ed53fa030c5c459f7ea095dfd276ac.zip>.

MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
