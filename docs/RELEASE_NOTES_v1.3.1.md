# Atlas v1.3.1 — Upload Workflow Hotfix

## Problem addressed
The supplied `superstore.xlsx` workbook was not giving the user visible feedback during upload. Inspection found that Atlas had no upload-stage status indicator, and its first-sheet data serialized to about 5.36 MB—larger than the previous 4.5 MB saved-dataset cap and 5 MB JSON request limit.

## Changes
- Added a live upload status for preparation, reading, analysis, saving, success, and failure.
- Added a spinner while upload work is in progress and disabled duplicate file selection during processing.
- Yielded to the browser before parsing and before synchronous analysis so progress messages can paint.
- Increased Express JSON body limit to 8 MB.
- Increased saved dataset JSON payload limit to 7.5 MB, which accommodates the supplied Superstore Orders data.
- Clarified that Excel uploads import only the first worksheet. For this workbook, that is `Orders`; `People` and `Returns` are not imported by this version.
- Kept local analysis visible when server persistence fails and show a warning that Ask Atlas requires a saved dataset.
- Updated README and verification/roadmap documentation.

## Supplied workbook check
- Workbook file size: approximately 1.29 MiB.
- First worksheet: `Orders`.
- Data rows: 9,994.
- Columns: 21.
- Compact JSON representation of the Orders data: 5,360,186 bytes (about 5.11 MiB).
- The analytical core processed the extracted Orders rows in about 452 ms in the local Node benchmark. This is a core-only benchmark, not a browser end-to-end measurement.

## Important limitation
The analysis pass still runs synchronously on the browser main thread. The new status is painted before analysis starts, but very large files may still briefly block interaction during analysis. A Web Worker is the next step if browser testing shows noticeable freezing.
