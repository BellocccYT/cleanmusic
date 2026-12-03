# Hinweise zu Drittanbietern

CleanMusic übernimmt für einige Themes die **Farbwerte** freier Farbpaletten
(siehe `renderer/themes.js`). Es wird kein Code und kein sonstiges Material dieser
Projekte verwendet. Alle Paletten stehen unter der MIT-Lizenz.

| Theme in CleanMusic | Projekt | Rechteinhaber | Lizenz |
| --- | --- | --- | --- |
| Catppuccin Mocha, Catppuccin Latte | [catppuccin/catppuccin](https://github.com/catppuccin/catppuccin) | Catppuccin | MIT |
| Dracula | [dracula/dracula-theme](https://github.com/dracula/dracula-theme) | Dracula Team | MIT |
| Nord | [nordtheme/nord](https://github.com/nordtheme/nord) | Sven Greb | MIT |
| Tokyo Night | [enkia/tokyo-night-vscode-theme](https://github.com/enkia/tokyo-night-vscode-theme) | Enkia | MIT |
| Rosé Pine | [rose-pine/rose-pine-theme](https://github.com/rose-pine/rose-pine-theme) | Rosé Pine | MIT |
| Gruvbox Dark | [morhetz/gruvbox](https://github.com/morhetz/gruvbox) | Pavel Pertsev | MIT |
| Everforest | [sainnhe/everforest](https://github.com/sainnhe/everforest) | Sainnhe Park | MIT |

„CleanMusic Nacht“ und „CleanMusic Tag“ sind eigene Paletten von CleanMusic.

Die Namen der Themes werden nur zur Kennzeichnung der jeweiligen Farbpalette
verwendet. CleanMusic steht in keiner Verbindung zu diesen Projekten.

## Hintergrundmusik im Erste-Schritte-Assistenten

`renderer/assets/onboarding/thinking-music.mp3` ist ein 78-Sekunden-Ausschnitt
von „Thinking Music“ von **Kevin MacLeod** (incompetech.com), lizenziert unter
[Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
Der Ausschnitt ist für den Assistenten gekürzt und mit Ein-/Ausblendung versehen.
Der vollständige Credit steht zusätzlich in
`renderer/assets/onboarding/CREDITS.txt`.

## Achievement-Sound

`renderer/assets/achievements/achievement.ogg` ist eine für CleanMusic erzeugte
Opus-Fassung von „Dramatic Game – Angelic Achievement Impact“ von **SoundCrib**
(SoundCrib / Artlist), bereitgestellt vom Nutzer. Die Datei wurde auf 48 kHz
gebracht und am Ende ausgeblendet; sie wird nur als kurze Fanfare bei
freigeschalteten Erfolgen abgespielt. Die Lizenz liegt beim Rechteinhaber, die
Datei wird nicht einzeln weitergegeben. Zusätzlicher Hinweis:
`renderer/assets/achievements/CREDITS.txt`.

## Schriftart „Bebas Neue“ (Songtext-Effekt „Lyric Video“)

`renderer/assets/fonts/bebas-neue-latin.woff2` und
`renderer/assets/fonts/bebas-neue-latin-ext.woff2` sind Untergruppen (Subsets)
von **Bebas Neue** von Ryoichi Tsunekawa (dhgtype), lizenziert unter der
[SIL Open Font License 1.1](https://openfontlicense.org). Die Schrift wird lokal
eingebettet (kein Nachladen aus dem Netz, kein Tracking) und nur für den
Songtext-Effekt „Lyric Video“ verwendet. Der vollständige Lizenztext steht in
`renderer/assets/fonts/LICENSE-BebasNeue.txt`.

## Schriftarten der Motion-Songtexte „Poster“, „Pinsel“ und „Kino“

Alle drei werden lokal eingebettet (Untergruppen als woff2 aus Google Fonts,
kein Nachladen aus dem Netz, kein Tracking) und nur für die Songtext-Effekte
im Vollbild-Player verwendet:

- **Fraunces** (Black, „Soft“) – `renderer/assets/fonts/fraunces-black-latin.woff2`
  und `fraunces-black-latin-ext.woff2`; Copyright 2018/2020 The Fraunces Project
  Authors (Undercase Type, Phaedra Charles, Flavia Zimbardi), lizenziert unter der
  [SIL Open Font License 1.1](https://openfontlicense.org). Lizenztext:
  `renderer/assets/fonts/LICENSE-Fraunces.txt`. Verwendet für „Poster“.
- **Permanent Marker** – `renderer/assets/fonts/permanent-marker-latin.woff2`;
  Copyright (c) 2010 by Font Diner, Inc., lizenziert unter der
  [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). Lizenztext:
  `renderer/assets/fonts/LICENSE-PermanentMarker.txt`. Verwendet für „Pinsel“.
- **Cinzel** (Bold) – `renderer/assets/fonts/cinzel-bold-latin.woff2` und
  `cinzel-bold-latin-ext.woff2`; Copyright 2020 The Cinzel Project Authors
  (Natanael Gama), lizenziert unter der
  [SIL Open Font License 1.1](https://openfontlicense.org). Lizenztext:
  `renderer/assets/fonts/LICENSE-Cinzel.txt`. Verwendet für „Kino“.

## Schriftarten der Motion-Songtexte „Synthwave“ und „Comic“

Auch diese beiden werden lokal eingebettet (Untergruppen als woff2 aus Google
Fonts, kein Nachladen aus dem Netz, kein Tracking) und nur für die
Songtext-Effekte im Vollbild-Player verwendet:

- **Orbitron** (Bold) – `renderer/assets/fonts/orbitron-bold-latin.woff2`;
  Copyright 2018 The Orbitron Project Authors
  (https://github.com/theleagueof/orbitron), with Reserved Font Name:
  „Orbitron“, lizenziert unter der
  [SIL Open Font License 1.1](https://openfontlicense.org). Lizenztext:
  `renderer/assets/fonts/LICENSE-Orbitron.txt`. Verwendet für „Synthwave“.
- **Bangers** – `renderer/assets/fonts/bangers-latin.woff2` und
  `bangers-latin-ext.woff2`; Copyright 2010 The Bangers Project Authors
  (https://github.com/googlefonts/bangers), lizenziert unter der
  [SIL Open Font License 1.1](https://openfontlicense.org). Lizenztext:
  `renderer/assets/fonts/LICENSE-Bangers.txt`. Verwendet für „Comic“.

## MIT-Lizenz (gilt für jede der oben genannten Paletten)

Copyright (c) die jeweiligen oben genannten Rechteinhaber

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## qrcode (MIT)

The Fernbedienung uses the [`qrcode`](https://github.com/soldair/node-qrcode)
package (version 1.5.4) to create QR codes locally. Copyright (c) 2012 Ryan Day.

The MIT License (MIT)

Copyright (c) 2012 Ryan Day

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
