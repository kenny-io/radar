// Cases corrected after the first run (a sitemap over 2 MB; home links that repeated the sitemap's; a site that reached the page limit).
export default [
  { kind: 'crawl', shape: 'plain', rules: 300, addresses: 25000, addressPaths: 'product' },
  { kind: 'crawl', links: 8000, linkPaths: 'product', addresses: 75000 },
  { kind: 'crawl', live: 98, deadPerPage: 20000 },
];
