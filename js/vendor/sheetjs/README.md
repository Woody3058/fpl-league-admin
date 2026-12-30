# SheetJS Community Edition

## Dependency information

- Version: 0.20.3
- Distribution: Full standalone browser build
- Licence: Apache License 2.0
- Downloaded: 2026-12-30
- Hosting: Local application assets

## Official source

https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js

## Licence source

https://cdn.sheetjs.com/xlsx-0.20.3/package/LICENSE

## File integrity

xlsx-0.20.3.full.min.js
SHA256: CC015130AA8521E7F088F88898EBA949CCDCBFB38DF0BD129B44B7273C3A6F41

LICENSE
SHA256: 4D2A38AC35CDA06A555C84074A819D413339CD3691B822CAE50F8F322FE01F64

## Application usage

Used by historical-import.html and historical-import.js.

Required functions:
- XLSX.read()
- XLSX.utils.sheet_to_json()

Supported spreadsheet formats:
- XLSX
- XLS

## Security

Replaces the unversioned external jsDelivr npm dependency.

Version 0.20.3 addresses the previously identified issues:
- CVE-2023-30533
- CVE-2023-22365

The library is stored in Git to ensure reproducible deployments
and eliminate the runtime dependency on an external CDN.

## Upgrade procedure

1. Review official releases and security advisories.
2. Download the approved version from the official source.
3. Retain the associated licence and required notices.
4. Record file hashes.
5. Update the HTML script reference and integrity hash.
6. Perform spreadsheet parsing and browser regression tests.
7. Commit the approved changes to Git.

Do not modify the third-party library directly.
