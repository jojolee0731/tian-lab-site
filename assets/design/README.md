# Design assets · sources and rights

Everything in this folder was added by the December 2026 redesign (second direction, “The Issue”: the lab laid out as a magazine). No file here loads anything from another server, and the design uses no third-party code.

## fonts/

Self-hosted web fonts, all under the SIL Open Font License 1.1 (licence texts beside the files). The `.woff2` files are the unmodified Latin or Greek subsets served by Google Fonts, fetched on 2026-12-14. In the stylesheet they are addressed through the aliases `TL Display`, `TL Sans`, `TL Label` and `TL Mono`.

| File | Family | Copyright | Licence text |
| --- | --- | --- | --- |
| `BodoniModa-VF-latin.woff2`, `BodoniModa-Italic-VF-latin.woff2` | Bodoni Moda (variable, v28) | The Bodoni Moda Project Authors | `OFL-bodonimoda.txt` |
| `Jost-VF-latin.woff2`, `Jost-Italic-VF-latin.woff2` | Jost (variable, v20) | The Jost Project Authors | `OFL-jost.txt` |
| `Michroma-Regular-latin.woff2` | Michroma (v21) | The Michroma Project Authors | `OFL-michroma.txt` |
| `IBMPlexMono-Regular-latin.woff2`, `IBMPlexMono-Medium-latin.woff2` | IBM Plex Mono (v23) | IBM Corp., Reserved Font Name “Plex” | `OFL-ibmplexmono.txt` |
| `GFSDidot-Regular-greek.woff2` | GFS Didot (v18), Greek letters only | Greek Font Society, Reserved Font Name “GFS Didot” | `OFL-gfsdidot.txt` |

Chinese text uses the visitor’s system fonts (Songti SC, Noto Serif CJK, SimSun; PingFang SC, Microsoft YaHei).

## image-copies.json

Lists each smaller WebP copy in `../images/design/opt/` with the original it was made from and that original’s SHA-256. The build uses a copy only while its original is unchanged.

## media/

Recordings and one micrograph from Tian Lab, shown on the homepage with their captions and credits. Each `.jpg` beside an `.mp4` is a frame of that recording. The light-field recording is the homepage cover.

| File | What it is |
| --- | --- |
| `light-field-cortex.mp4` | Light-field recording through a cranial window, acquired with collaborators at Tsinghua University, 2026 |
| `cleared-tissue-volume.mp4` | Twenty-second excerpt of a three-dimensional rendering of cleared tissue, scaled for the web |
| `zebrafish-light-sheet.mp4` | Light-sheet time-lapse in zebrafish, scaled for the web |
| `polymersomes-tem-2011.jpg` | Transmission electron micrograph from the principal investigator’s doctoral research (2011), whole field with its scale bar |

## ../images/design/

| File | What it is |
| --- | --- |
| `news/thno-2026-fig7e.png` | Detail of Fig. 7E in Yusoh et al., Theranostics (doi:10.7150/thno.141380). © The Author(s), CC BY 4.0. |
| `news/alz-2026-fig6e.png` | Detail of Fig. 6E in Yin et al., Alzheimer’s & Dementia 2026 (doi:10.1002/alz.71606). © The Author(s); the article is published under CC BY-NC-ND. |
| `news/acssensors-2026-fig4e.png` | Detail of Fig. 4E in Hu et al., ACS Sensors 2026 (doi:10.1021/acssensors.6c01055). © American Chemical Society. |
| `news/snb-2026-fig4a.png` | Detail of Fig. 4A in Hu et al., Sensors and Actuators B: Chemical 2026 (doi:10.1016/j.snb.2026.140291). © Elsevier B.V. |
| `opt/*.webp` | Smaller copies of supplied images (journal covers, large portraits) and of the four figure details above. The originals stay in place and remain the fallback. |

The four files in `news/` were cut from the image embedded in each article’s PDF at its original pixels and saved as lossless PNG: no scaling, retouching or tone changes.
