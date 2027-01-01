# Gameweek Captain and Early Chip Import Enhancements

## Section 11.5 - Administrator Website

Completed: 2027-01-01

Environment: Development
Database: fpl_league_dev

## Implementation

The administrator Scores page supports two independent
gameweek-specific FPL import workflows.

### Early selections

- Original captain and vice-captain selections.
- Eligible provisional chip usage.
- Independent gameweek selection.
- Backend-controlled eligibility.
- Preview and explicit confirmation.
- Gameweek-specific import timestamps.
- No publication of final scores.

### Final results

- Confirmed gameweek scores and transfer deductions.
- Original captain and vice-captain selections.
- Effective captain, captain points and multiplier.
- Confirmed chip usage and reconciliation.
- Explicit preview and confirmation.
- Transactional publication through the backend.
- Safe repeat imports.

## Import safeguards

- Eligibility is obtained from the backend.
- Eligibility is refreshed before job submission.
- Confirmation requires a successful matching preview.
- Season, gameweek and workflow identity are validated.
- Changing the gameweek invalidates the preview.
- Eligibility failures disable import actions.
- Automatic chip removal remains blocked.
- Historical previews cannot authorise new imports.
- Retired scores and captains jobs cannot be submitted.
- Manual score saving disables import operations.
- Backend eligibility and import validation remain authoritative.

## Dashboard presentation

The Scores page displays:

- Independent selections and results import panels.
- Official FPL eligibility and refresh control.
- Gameweek-specific import timestamps.
- Original selections import status.
- Effective captain completeness.
- Score completeness.
- Provisional, legacy or confirmed chip usage.
- Pending, legacy or published results status.
- Background job progress and history.

Original selections status uses the backend gameweek import
timestamp. Individual selection completeness is not inferred
from effective captain score records.

## Compatibility

The following existing functionality has been retained:

- Administrator authentication and session handling.
- Shared API client.
- Background job polling and recovery.
- Historical import job presentation.
- Manual score adjustments and notes.
- Existing score management table.
- Existing administrator styles.
- Historical spreadsheet import.
- Legacy gameweek scores.

## Backend dependency

Backend baseline commit: e6b137e

Administrator starting commit: 8302e99

New administrator API integrations:

- GET /api/v1/admin/imports/eligibility
- GET /api/v1/admin/seasons/{season_id}/gameweeks

Existing background import job endpoints support the new
selections and results job types.

## Automated regression validation

- Chip allocation: 21 checks passed.
- Chip overview: 24 checks passed.
- Gameweek import data: 18 checks passed.
- Gameweek import workflow: 30 checks passed.
- Score import status: 10 checks passed.
- SheetJS: 9 checks passed.

Total: 6 regression suites and 112 checks passed.

JavaScript syntax validation and Git diff validation passed.

## Browser acceptance

The following development website checks passed:

- Initial dashboard and active season information.
- Independent workflow selectors and eligibility messages.
- Live GW18 results preview.
- Confirmed GW18 repeat results import.
- Gameweek-specific timestamp refresh.
- Historical preview confirmation protection.
- Future gameweek import protection.
- Legacy gameweek compatibility.
- Browser refresh and data persistence.
- No browser console errors reported.

## Live GW18 commissioning

Completed: 2027-01-01 14:36 GMT

Season: 2026/27
Gameweek: 18
Players validated: 13
Players imported: 13

- Selections inserted: 0
- Selections updated: 0
- Selections unchanged: 13
- Scores inserted: 0
- Scores updated: 0
- Scores unchanged: 13
- Chips inserted: 0
- Chips updated: 0
- Chips removed: 0

Publication status: published

The dashboard retained 13 imported scores,
13 effective captain results and two confirmed chips.

## Outstanding acceptance

Live early selections preview and confirmed import remain
outstanding until an eligible unfinished gameweek becomes
available after its official FPL deadline.

Automated early selections workflow tests have passed,
but these do not replace live end-to-end acceptance.

Public website integration remains a subsequent
development section.

Production deployment must remain coordinated with the
database, backend and public website enhancements.

No Section 11 changes have been deployed to production.
