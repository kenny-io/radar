// A crawl of a site most of whose links lead nowhere: how many requests it makes. No robots.txt.
export default [
  { kind: 'crawl', links: 4000 },
  { kind: 'crawl', links: 20000 },
  { kind: 'crawl', addresses: 75000 },
  { kind: 'crawl', links: 8000, linkPaths: 'product', addresses: 75000 },
  // 98 pages that are there (with the home page, one short of the page limit), each linking to 20,000 addresses that are not
  { kind: 'crawl', live: 98, deadPerPage: 20000 },
  // the same with a crawl delay of one second in robots.txt: one request at a time, a second apart
  { kind: 'crawl', shape: 'plain', rules: 1, delay: 1, links: 4000 },
];
