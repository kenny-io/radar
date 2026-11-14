// A crawl whose home page links or sitemap addresses are all checked against robots.txt. Every address but the home
// page answers 404, so what is timed is the checking (and, on the unbounded code, the requests that follow).
// lateMs is the longest a 10 ms timer in the crawling process was late.
export default [
  // ordinary large sites
  { kind: 'crawl', shape: 'plain', rules: 300, links: 4000, linkPaths: 'product' },
  { kind: 'crawl', shape: 'plain', rules: 300, addresses: 25000, addressPaths: 'product' },
  { kind: 'crawl', shape: 'plain', rules: 300, addresses: 75000 },
  // more rules
  { kind: 'crawl', shape: 'plain', rules: 1000, addresses: 75000 },
  { kind: 'crawl', shape: 'plain', rules: 10000, links: 8000, linkPaths: 'product' },
  { kind: 'crawl', shape: 'plain', rules: 10000, addresses: 75000 },
  { kind: 'crawl', shape: 'plain', rules: 45000, links: 20000 },
  // wildcard rules and long addresses: few of either are enough
  { kind: 'crawl', shape: 'stars', rules: 300, links: 240, linkPaths: 'long' },
  { kind: 'crawl', shape: 'dense', rules: 7, links: 240, linkPaths: 'long' },
  { kind: 'crawl', shape: 'dense', rules: 1000, links: 3, linkPaths: 'long' },
  { kind: 'crawl', shape: 'dense', rules: 1000, addresses: 950, addressPaths: 'long' },
];
