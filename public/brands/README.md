# Verified brand marks

Byway links an existing mapped shop to the exact OpenStreetMap node that supplies its `brand:wikidata` identity. [The manifest](index.json) records the node, date, Wikidata P154 statement, image file, author, and Commons source page. The text of a shop name never supplies its brand identity.

This snapshot contains unchanged Wikimedia Commons files explicitly identified as public domain text logos. Each file's bytes were checked against its Commons metadata. Trademark rights still apply. A displayed mark identifies the mapped business and does not imply endorsement, current operation, or an exact photograph of its sign.

A missing, ambiguous, expired, restricted, or unverified statement leaves the ordinary name label. Starbucks uses its listed wordmark. No current verified file was selected for Chipotle or Subway. Refresh with `node scripts/brands.mjs` from the project root.

Node data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [Wikidata](https://www.wikidata.org/) structured data is CC0. See each [Wikimedia Commons](https://commons.wikimedia.org/) file page for its individual source and authorship.

The 172 local node records also supply a pool of 15 verified marks. On custom routes, the current restaurant node must itself carry a matching Wikidata brand ID. The app retains that node’s location and source link and reuses only the logo and its media credits. Storefront photography stays tied to a single node, matching name and address.
