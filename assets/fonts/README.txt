FONTS
=====
Self-hosted so the guide looks the same everywhere, works offline and from file://.
All four are licensed under the SIL Open Font License 1.1 (see OFL-*.txt here).

  inter-latin-wght-normal.woff2          Inter — body/UI text (variable weight)
  big-shoulders-stencil-eb.ttf           Big Shoulders Stencil EB — headings and the wordmark
  bitter-latin-wght-normal.woff2         Bitter — heading fallback (variable-weight slab serif)
  jetbrains-mono-latin-wght-normal.woff2 JetBrains Mono — code, numbers, diagrams

Source: the Fontsource npm packages (@fontsource-variable/inter, /bitter,
/jetbrains-mono, v5.1.0), Latin subset only (~120 KB total). Characters outside
the subset fall back to the system font automatically.
Big Shoulders Stencil EB comes from the Big Shoulders project
(https://github.com/xotypeco/big_shoulders), OFL-BigShouldersStencil.txt.

They are wired up with @font-face at the top of assets/css/style.css; change the
--font / --font-display / --mono variables there to swap them.
