// Envelope Merge: turns the addresses in the current sheet into a Google Doc
// with one envelope-sized page per address. This file holds everything that
// talks to Google (menu, side panel, sheet, Doc, saved settings); the address
// logic is in Addresses.gs.

var SETTINGS_KEY = 'envelopeMergeSettings';
// Where settings were kept when this was called Envelope Maker; still read, so they carry over
var OLD_SETTINGS_KEY = 'envelopeMakerSettings';
var MAX_ENVELOPES = 1000;

function onInstall(e) {
    onOpen(e);
}

function onOpen() {
    SpreadsheetApp.getUi()
        .createAddonMenu()
        .addItem('Start', 'showSidebar')
        .addToUi();
}

function showSidebar() {
    var html = HtmlService.createHtmlOutputFromFile('Sidebar').setTitle('Envelope Merge');
    SpreadsheetApp.getUi().showSidebar(html);
}

function loadSettings() {
    var saved = null;
    try {
        var properties = PropertiesService.getUserProperties();
        saved = JSON.parse(properties.getProperty(SETTINGS_KEY) || properties.getProperty(OLD_SETTINGS_KEY) || 'null');
    } catch (e) {
        saved = null;
    }
    return cleanSettings(saved || DEFAULT_SETTINGS);
}

function saveSettings(settings) {
    PropertiesService.getUserProperties().setProperty(SETTINGS_KEY, JSON.stringify(settings));
}

// The active sheet as addresses, with how its columns were read.
// skipRows lists sheet rows to leave out ("1-3, 5"); '' reads them all.
// columns is the column choice made in the panel; null works it out from the headings.
function readSheet(style, skipRows, columns) {
    var sheet = SpreadsheetApp.getActiveSheet();
    // Display values, so ZIP codes and dates come through as they are shown.
    // The data range always starts at A1, so the first row here is sheet row 1.
    var prepared = prepareRows(sheet.getDataRange().getDisplayValues(), skipRows);
    var rows = prepared.rows;
    var resolved = { columns: columns || {}, guessed: false };
    if (!columns && rows.length > 0) resolved = resolveColumns(rows[0]);
    return {
        sheetName: sheet.getName(),
        rows: rows,
        headingsAdded: prepared.added,
        ignored: prepared.ignored,
        invalidRows: prepared.invalid,
        resolved: resolved,
        addresses: parseRows(rows, resolved.columns, style)
    };
}

// Everything the side panel shows when it opens or is refreshed.
// guessAgain ignores the column choice saved for this sheet's headings.
function getPanelData(guessAgain) {
    var settings = loadSettings();
    var data = readSheet(settings.style, '', null);
    var headings = data.rows.length > 0 ? data.rows[0] : [];
    var key = headingSignature(headings);
    var remembered = !guessAgain && settings.columns && settings.columnsKey === key;
    var columns = remembered ? settings.columns : data.resolved.columns;

    var fieldOf = {};
    Object.keys(columns).forEach(function (field) { fieldOf[columns[field]] = field; });

    return {
        settings: settings,
        sizes: Object.keys(ENVELOPE_SIZES).map(function (size) { return { key: size, name: ENVELOPE_SIZES[size].name }; }),
        fontGroups: FONT_GROUPS,
        fields: FIELD_ORDER.map(function (field) { return { key: field, label: FIELD_LABELS[field] }; }),
        headings: headings.map(function (heading, index) {
            return { column: columnLetter(index), heading: heading, field: fieldOf[index] || '' };
        }),
        columnsKey: key,
        remembered: !!remembered,
        guessed: !remembered && data.resolved.guessed,
        headingsAdded: data.headingsAdded
    };
}

// The lines to print for every address in the active sheet
function readAddressLines(settings) {
    var data = readSheet(settings.style, settings.skipRows, settings.columns);
    return {
        sheetName: data.sheetName,
        ignored: data.ignored,
        invalidRows: data.invalidRows,
        // What the column choice lacks, and how many addresses lack something
        missing: columnProblems(data.resolved.columns),
        incomplete: data.addresses.filter(function (address) {
            return addressProblems(address, settings.style).length > 0;
        }).length,
        addresses: data.addresses
            .map(function (address) { return addressLines(address, settings.style); })
            .filter(function (lines) { return lines.length > 0; })
    };
}

// Every envelope as the Doc would lay it out, for the preview in the panel.
// Sizes are in points. All of them are sent at once so that stepping through
// them in the panel is instant.
function getPreview(panelSettings) {
    var settings = cleanSettings(panelSettings);
    var read = readAddressLines(settings);
    var addresses = read.addresses.slice(0, MAX_ENVELOPES);
    var inches = envelopeInches(settings);
    var pageWidth = inches.width * POINTS_PER_INCH;
    var pageHeight = inches.height * POINTS_PER_INCH;
    var returnLines = returnAddressLines(settings.returnAddress);
    var topLineCount = Math.max(returnLines.length, 1);
    var top = ENVELOPE_MARGIN + topLineCount * settings.returnSize * LINE_HEIGHT;

    return {
        pageWidth: pageWidth,
        pageHeight: pageHeight,
        margin: ENVELOPE_MARGIN,
        lineHeight: LINE_HEIGHT,
        font: settings.font,
        returnLines: returnLines,
        returnSize: settings.returnSize,
        boldName: settings.boldName,
        letterWidth: settings.letterWidth,
        sheetName: read.sheetName,
        ignored: read.ignored,
        invalidRows: read.invalidRows,
        missing: read.missing,
        incomplete: read.incomplete,
        envelopes: addresses.map(function (lines) {
            var layout = envelopeLayout(pageWidth, pageHeight, topLineCount, lines, settings.recipientSize, settings.returnSize, settings.recipientLeft, settings.letterWidth);
            return { lines: lines, size: layout.recipientSize, left: ENVELOPE_MARGIN + layout.indent, top: top + layout.spaceBefore };
        })
    };
}

// Make the Doc. Returns { url, name, count }.
function createEnvelopes(panelSettings) {
    var settings = cleanSettings(panelSettings);
    // The rows to ignore belong to this sheet as it is now, so they are not remembered
    var remembered = cleanSettings(settings);
    remembered.skipRows = '';
    saveSettings(remembered);

    var data = readAddressLines(settings);
    var addresses = data.addresses;
    if (addresses.length === 0) {
        throw new Error('No addresses were found in the sheet "' + data.sheetName + '".');
    }
    if (addresses.length > MAX_ENVELOPES) {
        throw new Error('This sheet has ' + addresses.length + ' addresses. The most that can be made at once is ' + MAX_ENVELOPES + '.');
    }

    var inches = envelopeInches(settings);
    var pageWidth = inches.width * POINTS_PER_INCH;
    var pageHeight = inches.height * POINTS_PER_INCH;
    var returnLines = returnAddressLines(settings.returnAddress);
    // The top of every page holds the return address, or one empty line when there is none
    var topLines = returnLines.length > 0 ? returnLines : [''];

    var date = Utilities.formatDate(new Date(), SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
    var name = 'Envelopes – ' + data.sheetName + ' – ' + date;
    var doc = DocumentApp.create(name);
    var body = doc.getBody();
    body.setPageWidth(pageWidth).setPageHeight(pageHeight);
    body.setMarginTop(ENVELOPE_MARGIN).setMarginBottom(ENVELOPE_MARGIN).setMarginLeft(ENVELOPE_MARGIN).setMarginRight(ENVELOPE_MARGIN);

    var attribute = DocumentApp.Attribute;
    var style = function (size, bold, indent, spaceBefore) {
        var attributes = {};
        attributes[attribute.FONT_FAMILY] = settings.font;
        attributes[attribute.FONT_SIZE] = size;
        attributes[attribute.BOLD] = bold;
        attributes[attribute.INDENT_START] = indent;
        attributes[attribute.INDENT_FIRST_LINE] = indent;
        attributes[attribute.INDENT_END] = 0;
        attributes[attribute.SPACING_BEFORE] = spaceBefore;
        attributes[attribute.SPACING_AFTER] = 0;
        attributes[attribute.LINE_SPACING] = 1;
        attributes[attribute.HORIZONTAL_ALIGNMENT] = DocumentApp.HorizontalAlignment.LEFT;
        return attributes;
    };
    var returnStyle = style(settings.returnSize, false, 0, 0);

    addresses.forEach(function (lines, index) {
        topLines.forEach(function (line, lineIndex) {
            var paragraph;
            if (index === 0 && lineIndex === 0) {
                // A new document starts with one empty paragraph
                paragraph = body.getChild(0).asParagraph();
                if (line) paragraph.appendText(line);
            } else if (lineIndex === 0) {
                // The first line of every later envelope starts a new page
                paragraph = body.appendParagraph('');
                paragraph.appendPageBreak();
                if (line) paragraph.appendText(line);
            } else {
                paragraph = body.appendParagraph(line);
            }
            paragraph.setAttributes(returnStyle);
        });

        var layout = envelopeLayout(pageWidth, pageHeight, topLines.length, lines, settings.recipientSize, settings.returnSize, settings.recipientLeft, settings.letterWidth);
        lines.forEach(function (line, lineIndex) {
            body.appendParagraph(line).setAttributes(
                style(layout.recipientSize, settings.boldName && lineIndex === 0, layout.indent, lineIndex === 0 ? layout.spaceBefore : 0)
            );
        });
    });

    doc.saveAndClose();
    return { url: doc.getUrl(), name: name, count: addresses.length };
}
