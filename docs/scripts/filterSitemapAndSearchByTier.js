/*
  `ignoreFilesBasedOnTier.js` stops pages of the other tier from being built, but the sitemap and search
  generators read `locals.pages` directly and would still list them. Hide those pages from both generators.
*/

// `sitemap` is registered by hexo-generator-sitemap, `xml` and `json` by hexo-generator-search.
["sitemap", "xml", "json"].forEach((name) => {
  const generator = hexo.extend.generator.get(name);
  if (!generator) return;

  hexo.extend.generator.register(name, function (locals) {
    const tierToRemove = this.config.theme_config.tier === "opensource" ? "enterprise" : "opensource";
    const filteredLocals = Object.create(locals, {
      pages: { value: locals.pages.filter((page) => page.tier !== tierToRemove) },
    });
    return generator.call(this, filteredLocals);
  });
});
