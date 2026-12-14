# Envelope Merge for Google Sheets

Turns a Google Sheet of addresses into a Google Doc with one envelope-sized page per address: your return address in the top left corner and the recipient below the middle. The Doc is ordinary text, so you can restyle it before printing.

It is a Google Apps Script attached to a spreadsheet. Once installed, it appears in that spreadsheet under **Extensions > Envelope Merge > Start** (the entry is named after the script project, so rename the project to "Envelope Merge").

## Using it

1. Open the sheet with your addresses and choose **Extensions > Envelope Merge > Start**. The first time, Google asks you to authorise the script.
2. The panel lists every column of the sheet with its best guess at what the column holds. Change any of them from the dropdown, or set a column to "Not used". A warning appears if no column is set for a name, a street or a city, or if some addresses are missing one of those. Your choices are remembered for sheets with the same headings. To leave some rows out, type their row numbers in "Rows to ignore", for example `1-3, 5, 7-10`; the numbers are the ones the spreadsheet shows.
3. Choose the envelope size (A7 by default, or "Custom size…" for anything from 3 to 15 inches), type a return address if you want one, set how far in the recipient starts if the automatic position does not suit, and pick the font and text sizes. The font list has about forty Google Docs fonts; "Other…" takes the name of any other font Docs has.
4. Click **Create envelopes**. A link to the new Doc appears in the panel.
5. Print the Doc at 100% scale. In the print dialog, choose the envelope as the paper size.

Your settings and return address are remembered for next time.

## The sheet

The first row holds the headings, and the tab that is open is the one that is read. Columns can be in any order. These fields are recognised:

| Field | Example headings |
| --- | --- |
| Name | `Name`, `Full Name`, `Recipient`, `Household`, or `Title` / `First Name` / `Last Name` / `Suffix` |
| Street | `Address`, `Address 1`, `Street`, `Mailing Address` |
| Second line | `Address 2`, `Apt`, `Unit`, `Suite` |
| Place | `City`, `State`, `Zip` (or `Town`, `County`, `Postcode`), `Country` |
| Combined | `City State`, `City State Zip` |

Headings do not have to match exactly: a known heading inside a longer one ("Recipient First Name", "Zip/Postal") and small spelling mistakes ("Adress") are matched too. Columns such as "Email Address", "Phone" or "Notes" are ignored. If a sheet has no heading row, the columns are taken in the order name, street, city, state, ZIP.

A country is printed (in capitals, on the last line) only when it is not the home country of the address style you chose.

## Installing

You need [Node.js](https://nodejs.org) and clasp (`npm install -g @google/clasp`).

1. Turn on the Apps Script API at <https://script.google.com/home/usersettings>.
2. Run `clasp login` and authorise it in the browser.
3. In your address sheet, choose **Extensions > Apps Script**, then **Project Settings**, and copy the **Script ID**.
4. In this folder, create `.clasp.json`:

   ```json
   { "scriptId": "PASTE-THE-SCRIPT-ID-HERE", "rootDir": "." }
   ```

5. Run `clasp push --force` (the force replaces the empty manifest Google created).
6. Reload the sheet.

After any change to the code, run `clasp push` again.

## Files

| File | Purpose |
| --- | --- |
| `Addresses.gs` | Address logic with no Google calls: column matching, rows to addresses, address lines, envelope sizes and layout. |
| `Code.gs` | Menu, side panel, reading the sheet, building the Doc, saved settings. |
| `Sidebar.html` | The side panel. |
| `appsscript.json` | Manifest. The script asks only for the current spreadsheet, creating Docs, and showing a panel. |
| `test/addresses.test.js` | Tests for `Addresses.gs`; run them with `npm test`. |

## License

[MIT](LICENSE)
