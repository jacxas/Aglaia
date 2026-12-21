# bin/ — binario del motor local (llama-server)

Este directorio se copia **íntegro** al instalador de escritorio como
`extraResources` (ver `electron-builder.yml`) y, en Docker, se monta como
volumen `/app/bin`.

## Qué colocar aquí

El binario de [llama.cpp](https://github.com/ggml-org/llama.cpp) correspondiente
a la **plataforma objetivo del instalador**:

| Plataforma | Archivo esperado |
| --- | --- |
| Windows | `llama-server.exe` |
| Linux / macOS | `llama-server` (chmod +x) |

Descargalo desde los releases oficiales de `ggml-org/llama.cpp` (builds CUDA /
Vulkan / Metal según el hardware de tus usuarios) o compilalo con `cmake`.

## Notas comerciales

- Un binario por plataforma: generá el instalador **en** la plataforma objetivo
  (o usá CI con matrices `windows-latest` / `macos-latest` / `ubuntu-latest`).
- Los modelos `.gguf` NO van aquí: pesan 1.5–4 GB y harían inviable la
  descarga. `modelLoader.ts` los descarga con verificación SHA-256 a
  `userData/models` en el primer arranque.
- En modo desarrollo (`npm run electron:start`), el binario se resuelve desde
  `./bin` relativo al proyecto.
