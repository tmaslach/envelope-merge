// Address logic with no Google calls: matching sheet columns to address
// fields, turning rows into addresses, the lines printed for an address, and
// where they sit on the envelope. Kept free of Apps Script services so that
// it can be tested with Node (see test/addresses.test.js).

// ---------- Envelope sizes ----------

// Width x height in inches, as the envelope is read (flap at the top)
var ENVELOPE_SIZES = {
    A7: { name: 'A7 (7.25 × 5.25 in)', width: 7.25, height: 5.25 },
    A2: { name: 'A2 (5.75 × 4.375 in)', width: 5.75, height: 4.375 },
    A6: { name: 'A6 (6.5 × 4.75 in)', width: 6.5, height: 4.75 },
    A9: { name: 'A9 (8.75 × 5.75 in)', width: 8.75, height: 5.75 },
    US10: { name: 'US #10 (9.5 × 4.125 in)', width: 9.5, height: 4.125 },
    US9: { name: 'US #9 (8.875 × 3.875 in)', width: 8.875, height: 3.875 },
    '6x9': { name: '6 × 9 (9 × 6 in)', width: 9, height: 6 },
    DL: { name: 'DL (220 × 110 mm)', width: 220 / 25.4, height: 110 / 25.4 },
    C5: { name: 'C5 (229 × 162 mm)', width: 229 / 25.4, height: 162 / 25.4 },
    C6: { name: 'C6 (162 × 114 mm)', width: 162 / 25.4, height: 114 / 25.4 }
};

var DEFAULT_ENVELOPE = 'A7';
var CUSTOM_ENVELOPE = 'custom';
var ENVELOPE_MIN_INCHES = 3;
var ENVELOPE_MAX_INCHES = 15;

// Fonts offered in the panel, all of them fonts Google Docs has. Any other
// font Docs has can be typed in by name. The first group needs no download
// for the preview; the rest are fetched from Google Fonts.
var FONT_GROUPS = [
    { label: 'Standard', fonts: ['Arial', 'Calibri', 'Cambria', 'Comic Sans MS', 'Courier New', 'Georgia', 'Times New Roman', 'Trebuchet MS', 'Verdana'] },
    { label: 'Serif', fonts: ['Cormorant Garamond', 'Crimson Text', 'EB Garamond', 'Libre Baskerville', 'Lora', 'Merriweather', 'Playfair Display', 'Spectral', 'Cinzel'] },
    { label: 'Sans serif', fonts: ['Lato', 'Montserrat', 'Nunito', 'Open Sans', 'Oswald', 'Poppins', 'Raleway', 'Roboto'] },
    { label: 'Script and handwriting', fonts: ['Alex Brush', 'Allura', 'Amatic SC', 'Caveat', 'Dancing Script', 'Great Vibes', 'Indie Flower', 'Lobster', 'Pacifico', 'Parisienne', 'Pinyon Script', 'Sacramento', 'Satisfy', 'Tangerine'] },
    { label: 'Typewriter', fonts: ['Roboto Mono', 'Special Elite'] }
];

// A font name as typed: letters, digits and spaces only
function cleanFontName(value) {
    var name = String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim();
    return /^[A-Za-z0-9 ]{1,40}$/.test(name) ? name : '';
}

var DEFAULT_SETTINGS = {
    size: DEFAULT_ENVELOPE,
    customWidth: 7.25,
    customHeight: 5.25,
    customUnit: 'in',
    returnAddress: '',
    font: 'Arial',
    recipientSize: 14,
    returnSize: 9,
    // How far the recipient starts from the left edge of the envelope, in
    // inches; '' places it automatically
    recipientLeft: '',
    // Whether the first line of the recipient (the name) is bold
    boldName: true,
    // Sheet rows to leave out, as typed: "1-3, 5, 7-10"
    skipRows: '',
    // Average width of a letter in the chosen font, as a share of the font
    // size. The panel measures it; this is a safe value for when it has not.
    letterWidth: 0.56,
    // The columns chosen in the panel ({ field: columnIndex }) and the heading
    // row they were chosen for; null until a choice has been made
    columns: null,
    columnsKey: '',
    style: 'US'
};

// Settings from the panel or from storage, with anything missing or out of
// range replaced by the default
function cleanSettings(input) {
    var raw = input || {};
    var number = function (value, fallback, min, max) {
        var parsed = parseFloat(value);
        return isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
    };
    var unit = raw.customUnit === 'mm' ? 'mm' : 'in';
    var perInch = unit === 'mm' ? 25.4 : 1;
    return {
        size: raw.size === CUSTOM_ENVELOPE || ENVELOPE_SIZES[raw.size] ? raw.size : DEFAULT_SETTINGS.size,
        customWidth: number(raw.customWidth, DEFAULT_SETTINGS.customWidth * perInch, ENVELOPE_MIN_INCHES * perInch, ENVELOPE_MAX_INCHES * perInch),
        customHeight: number(raw.customHeight, DEFAULT_SETTINGS.customHeight * perInch, ENVELOPE_MIN_INCHES * perInch, ENVELOPE_MAX_INCHES * perInch),
        customUnit: unit,
        returnAddress: typeof raw.returnAddress === 'string' ? raw.returnAddress.slice(0, 1000) : '',
        font: cleanFontName(raw.font) || DEFAULT_SETTINGS.font,
        recipientSize: number(raw.recipientSize, DEFAULT_SETTINGS.recipientSize, 8, 36),
        returnSize: number(raw.returnSize, DEFAULT_SETTINGS.returnSize, 6, 18),
        recipientLeft: number(raw.recipientLeft, '', 0, ENVELOPE_MAX_INCHES),
        boldName: !(raw.boldName === false || raw.boldName === 'false'),
        skipRows: typeof raw.skipRows === 'string' ? raw.skipRows.slice(0, 500) : '',
        letterWidth: number(raw.letterWidth, DEFAULT_SETTINGS.letterWidth, 0.2, 1),
        columns: cleanColumns(raw.columns),
        columnsKey: typeof raw.columnsKey === 'string' ? raw.columnsKey.slice(0, 2000) : '',
        style: raw.style === 'UK' ? 'UK' : 'US'
    };
}

// The envelope chosen in the settings, in inches: { width, height }
function envelopeInches(settings) {
    if (settings.size === CUSTOM_ENVELOPE) {
        var perInch = settings.customUnit === 'mm' ? 25.4 : 1;
        return { width: settings.customWidth / perInch, height: settings.customHeight / perInch };
    }
    var size = ENVELOPE_SIZES[settings.size] || ENVELOPE_SIZES[DEFAULT_ENVELOPE];
    return { width: size.width, height: size.height };
}

// The return address typed in the panel, as a list of lines
function returnAddressLines(text) {
    return String(text || '').split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean).slice(0, 6);
}

// ---------- Matching columns to address fields ----------

// Column headings we recognise for each address field, compared after
// lowercasing and removing spaces and punctuation ("First Name" -> "firstname").
var HEADER_ALIASES = {
    title: ['title', 'prefix', 'salutation', 'honorific'],
    firstName: ['firstname', 'first', 'givenname', 'forename', 'fname'],
    lastName: ['lastname', 'last', 'surname', 'familyname', 'lname'],
    suffix: ['suffix'],
    fullname: ['fullname', 'name', 'names', 'recipient', 'addressee', 'contact', 'contactname', 'household', 'guest', 'guests', 'guestname', 'envelopename'],
    address1: ['address1', 'addressline1', 'address', 'street', 'streetaddress', 'street1', 'addr1', 'addr', 'mailingaddress'],
    address2: ['address2', 'addressline2', 'street2', 'addr2', 'apt', 'apartment', 'unit', 'suite'],
    city: ['city', 'town', 'towncity', 'citytown'],
    state: ['state', 'province', 'stateprovince', 'county', 'region', 'countyregion', 'st'],
    postalCode: ['zip', 'zipcode', 'postalcode', 'postcode', 'postal', 'zippostalcode', 'zippostcode'],
    country: ['country'],
    cityState: ['citystate', 'cityst', 'citystateprovince', 'cityprovince', 'citycounty', 'towncounty', 'cityregion'],
    cityStateZip: ['citystatezip', 'citystatezipcode', 'citystatepostalcode', 'citypostcode', 'citystpostcode']
};

var FIELD_LABELS = {
    fullname: 'Full Name',
    title: 'Title',
    firstName: 'First Name',
    lastName: 'Last Name',
    suffix: 'Suffix',
    address1: 'Address 1',
    address2: 'Address 2',
    city: 'City',
    state: 'State',
    postalCode: 'ZIP',
    country: 'Country',
    cityState: 'City + State',
    cityStateZip: 'City + State + ZIP'
};

// The fields in the order they are offered in the panel
var FIELD_ORDER = Object.keys(FIELD_LABELS);

// A column choice from the panel or from storage ({ field: columnIndex }),
// keeping only real fields and giving each column to one field. null when
// there is none, which means "work the columns out from the headings".
function cleanColumns(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var columns = {};
    var used = {};
    FIELD_ORDER.forEach(function (field) {
        var index = parseInt(raw[field], 10);
        if (isFinite(index) && index >= 0 && index < 500 && !used[index]) {
            columns[field] = index;
            used[index] = true;
        }
    });
    return columns;
}

// Identifies a heading row, so a saved column choice is only used again on a
// sheet with the same headings
function headingSignature(headerRow) {
    return headerRow.map(headingKey).join('|').slice(0, 2000);
}

// What a column choice lacks for a postal address, in words ([] when it has
// a name, a street and a town or postcode)
function columnProblems(columns) {
    var has = function (field) { return columns[field] !== undefined; };
    var missing = [];
    if (!has('fullname') && !has('firstName') && !has('lastName')) missing.push('a name');
    if (!has('address1')) missing.push('a street address');
    if (!has('city') && !has('cityState') && !has('postalCode') && !has('cityStateZip')) missing.push('a city or ZIP');
    return missing;
}

// Headings with one of these words hold something other than a postal address
// ("Email Address", "Phone", "Date sent"), whatever else they contain
var NOT_ADDRESS_WORDS = /e-?mail|phone|\b(mobile|cell|fax|website|url|notes?|comments?|date|birthday|rsvp|gift|status|sent|count|id)\b/i;

var MATCH_EXACT = 100;
var MATCH_SECOND_LINE = 80;
var MATCH_TYPO = 70;
var MATCH_CONTAINS = 50; // plus the length of the alias, so the longest wins
var MATCH_TYPO_TWO = 45;
// A name word inside a longer heading says the least ("Recipient Last Name"
// is a last name, "Country Name" a country), so every other match beats it
var MATCH_CONTAINS_NAME = 42;

function headingKey(heading) {
    return String(heading === null || heading === undefined ? '' : heading).toLowerCase().replace(/[^a-z0-9]/g, '');
}

// How many single-letter changes turn one word into the other (a swap of two
// neighbouring letters counts as one). Stops counting above 2.
function editDistance(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    var previous2 = null;
    var previous = [];
    for (var j = 0; j <= b.length; j++) previous.push(j);
    for (var i = 1; i <= a.length; i++) {
        var current = [i];
        for (var k = 1; k <= b.length; k++) {
            var cost = a[i - 1] === b[k - 1] ? 0 : 1;
            var value = Math.min(previous[k] + 1, current[k - 1] + 1, previous[k - 1] + cost);
            if (previous2 && i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]) {
                value = Math.min(value, previous2[k - 2] + 1);
            }
            current.push(value);
        }
        previous2 = previous;
        previous = current;
    }
    return previous[b.length];
}

// How well a heading fits a field: 0 for not at all, MATCH_EXACT for a heading
// we know. In between, a known heading inside a longer one ("Recipient First
// Name", "Mailing Address 2") or a small spelling mistake ("Adress").
function headingScore(heading, field) {
    var text = String(heading === null || heading === undefined ? '' : heading);
    var key = headingKey(text);
    if (!key || NOT_ADDRESS_WORDS.test(text)) return 0;

    var aliases = HEADER_ALIASES[field];
    if (aliases.indexOf(key) >= 0) return MATCH_EXACT;

    // "Street Address 2", "Address line two", "Addr 2": the second address line
    var secondLine = /(address|addr|street|line)/.test(key) && /(2|two|second)/.test(key);
    if (secondLine) return field === 'address2' ? MATCH_SECOND_LINE : 0;

    var best = 0;
    aliases.forEach(function (alias) {
        if (alias.length >= 3 && key.indexOf(alias) >= 0) {
            best = Math.max(best, field === 'fullname' ? MATCH_CONTAINS_NAME : MATCH_CONTAINS + alias.length);
        }
        if (alias.length >= 4) {
            var distance = editDistance(key, alias);
            if (distance === 1) best = Math.max(best, MATCH_TYPO);
            else if (distance === 2 && key.length >= 8) best = Math.max(best, MATCH_TYPO_TWO);
        }
    });
    return best;
}

// Work out which column holds which field. Returns { field: columnIndex }.
// Every heading is scored against every field and the best pairs are taken
// first; a column is used for one field and a field gets one column.
function mapHeaderColumns(headerRow) {
    var candidates = [];
    headerRow.forEach(function (heading, index) {
        Object.keys(HEADER_ALIASES).forEach(function (field) {
            var score = headingScore(heading, field);
            if (score > 0) candidates.push({ field: field, index: index, score: score });
        });
    });
    candidates.sort(function (a, b) { return b.score - a.score || a.index - b.index; });

    var columns = {};
    var usedColumns = {};
    candidates.forEach(function (candidate) {
        if (columns[candidate.field] !== undefined || usedColumns[candidate.index]) return;
        columns[candidate.field] = candidate.index;
        usedColumns[candidate.index] = true;
    });
    return columns;
}

// Guess which column is which from position alone, for sheets whose headings
// are not recognised: name, street, then city / state / ZIP.
function guessColumnsByPosition(headerRow) {
    var count = headerRow.length;
    if (count === 3) return { fullname: 0, address1: 1, cityStateZip: 2 };
    if (count === 4) return { fullname: 0, address1: 1, city: 2, postalCode: 3 };
    if (count === 5) return { fullname: 0, address1: 1, city: 2, state: 3, postalCode: 4 };
    if (count >= 6) return { fullname: 0, address1: 1, city: 2, state: 3, postalCode: 4, country: 5 };
    return {};
}

// Decide which column holds which field: by heading when at least two
// headings are recognised, otherwise by position (guessed: true).
// complete says whether there is a name, a street and a town or postcode.
function resolveColumns(headerRow) {
    var columns = mapHeaderColumns(headerRow);
    var has = function (field) { return columns[field] !== undefined; };
    if (Object.keys(columns).length >= 2) {
        var hasName = has('fullname') || has('firstName') || has('lastName');
        var hasPlace = has('city') || has('cityState') || has('postalCode') || has('cityStateZip');
        return { columns: columns, guessed: false, complete: hasName && has('address1') && hasPlace };
    }
    var guess = guessColumnsByPosition(headerRow);
    return { columns: guess, guessed: true, complete: Object.keys(guess).length > 0 };
}

function columnLetter(index) {
    var letters = '';
    for (var n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
        letters = String.fromCharCode(65 + (n - 1) % 26) + letters;
    }
    return letters;
}

// The column matching in words, for showing in the panel:
// { matched: [{ column, heading, field }], unmatched: [{ column, heading }] }
function describeColumns(headerRow, columns) {
    var fieldOf = {};
    Object.keys(columns).forEach(function (field) { fieldOf[columns[field]] = field; });
    var matched = [];
    var unmatched = [];
    headerRow.forEach(function (heading, index) {
        var entry = { column: columnLetter(index), heading: String(heading) };
        if (fieldOf[index] !== undefined) {
            entry.field = FIELD_LABELS[fieldOf[index]];
            matched.push(entry);
        } else if (String(heading).trim() !== '') {
            unmatched.push(entry);
        }
    });
    return { matched: matched, unmatched: unmatched };
}

// ---------- Rows to addresses ----------

// Split a combined "City, ST" cell into its two parts. Without a comma, a
// trailing two-letter code ("Salt Lake City UT") is taken as the state.
function splitCityState(value) {
    var comma = value.lastIndexOf(',');
    if (comma > 0) return [value.slice(0, comma).trim(), value.slice(comma + 1).trim()];
    // Capitals only, so that "Santa Fe" is not read as the city "Santa" in "Fe"
    var match = value.match(/^(.+)\s+([A-Z]{2})$/);
    if (match) return [match[1].trim(), match[2]];
    return [value, ''];
}

// True if a row reads like an address rather than a row of headings: it has
// a US ZIP code, a UK postcode or a house number in it.
function looksLikeAddressRow(row) {
    return row.some(function (cell) {
        return /(^|\s)\d{5}(-\d{4})?$/.test(cell) ||
            /(^|\s)[A-Za-z]{1,2}\d[A-Za-z\d]?\s*\d[A-Za-z]{2}$/.test(cell) ||
            /^\d+[A-Za-z]?\s+[A-Za-z]/.test(cell);
    });
}

// A sheet with no heading row would lose its first address, because the first
// row is always taken as headings. When the first row is not recognised as
// headings and reads like an address, put a row of stand-in headings above it.
function ensureHeaderRow(rows) {
    if (rows.length === 0 || !resolveColumns(rows[0]).guessed || !looksLikeAddressRow(rows[0])) {
        return { rows: rows, added: false };
    }
    var width = Math.max.apply(null, rows.map(function (row) { return row.length; }));
    var headings = [];
    for (var index = 0; index < width; index++) headings.push('Column ' + columnLetter(index));
    return { rows: [headings].concat(rows), added: true };
}

// Sheet values as rows of trimmed text, without the empty rows
function cleanRows(values) {
    return values
        .map(function (row) {
            return row.map(function (cell) {
                return String(cell === null || cell === undefined ? '' : cell).replace(/\s*[\r\n\t]+\s*/g, ' ').trim();
            });
        })
        .filter(function (row) { return row.some(function (value) { return value !== ''; }); });
}

// Read a list of sheet rows to leave out, such as "1-3, 5, 7-10". Row numbers
// are the ones the spreadsheet shows, starting at 1.
// Returns { rows: { rowNumber: true }, invalid: [parts that could not be read] }.
function parseSkipRows(text) {
    var rows = {};
    var invalid = [];
    String(text || '').replace(/\s*[-\u2013\u2014]\s*/g, '-').split(/[\s,;]+/).filter(Boolean).forEach(function (part) {
        var match = part.match(/^(\d+)(?:-(\d+))?$/);
        var from = match ? parseInt(match[1], 10) : 0;
        var to = match ? parseInt(match[2] || match[1], 10) : 0;
        if (!match || from < 1 || to < from || to - from > 100000) {
            invalid.push(part);
            return;
        }
        for (var row = from; row <= to; row++) rows[row] = true;
    });
    return { rows: rows, invalid: invalid };
}

// Sheet values (the first being row 1 of the sheet) as the rows to read:
// trimmed text, no empty rows, a heading row first, and without the rows the
// user asked to leave out. The heading row is always kept, even if listed.
// Returns { rows, added (stand-in headings were put on top), ignored (how
// many rows with something in them were left out), invalid }.
function prepareRows(values, skipText) {
    var skip = parseSkipRows(skipText);
    var numbered = [];
    values.forEach(function (row, index) {
        var cells = cleanRows([row])[0];
        if (cells) numbered.push({ number: index + 1, cells: cells });
    });
    var cellsOf = function (list) { return list.map(function (entry) { return entry.cells; }); };
    var kept = function (entry) { return !skip.rows[entry.number]; };

    var probe = ensureHeaderRow(cellsOf(numbered));
    var heading = probe.added ? probe.rows[0] : (numbered.length > 0 ? numbered[0].cells : null);
    var data = (probe.added ? numbered : numbered.slice(1));
    var dataKept = data.filter(kept);
    return {
        rows: heading ? [heading].concat(cellsOf(dataKept)) : [],
        added: probe.added,
        ignored: data.length - dataKept.length,
        invalid: skip.invalid
    };
}

// Turn rows of cells (first row = headings) into address objects, using the
// columns from resolveColumns. style is 'US' or 'UK'.
function parseRows(rows, columns, style) {
    if (rows.length < 2) return [];
    var headerKeys = rows[0].map(headingKey);

    // Spreadsheets store ZIP codes as numbers and drop leading zeros (02101 ->
    // 2101). Put them back, but only for US addresses in a column that is
    // called a ZIP: other countries have real 3- and 4-digit postcodes.
    var zipColumn = columns.postalCode !== undefined && (headerKeys[columns.postalCode] || '').indexOf('zip') >= 0;
    var restoreZip = function (postalCode, country) {
        var isUS = /^(|us|usa|u\.s\.|u\.s\.a\.|united states|united states of america)$/i.test(country.trim());
        if (zipColumn && style !== 'UK' && isUS && /^\d{3,4}$/.test(postalCode)) {
            return ('00000' + postalCode).slice(-5);
        }
        return postalCode;
    };
    var hasPlace = columns.city !== undefined || columns.cityState !== undefined || columns.postalCode !== undefined;

    return rows.slice(1).map(function (row) {
        var get = function (field) { return columns[field] === undefined ? '' : row[columns[field]] || ''; };

        if (!hasPlace) {
            // Simple format: one combined "City State Zip" column
            var fullname = get('fullname') || [get('title'), get('firstName'), get('lastName'), get('suffix')].filter(Boolean).join(' ');
            var street = [get('address1'), get('address2')].filter(Boolean).join(' ');
            var cityStateZip = get('cityStateZip');
            return (fullname || street || cityStateZip) ? { fullname: fullname, address: street, cityStateZip: cityStateZip } : null;
        }

        var firstName = get('firstName');
        var lastName = get('lastName');
        if (!firstName && !lastName && get('fullname')) {
            // A single name column is kept whole in the last name
            lastName = get('fullname');
        }

        var address = {
            title: get('title'),
            firstName: firstName,
            lastName: lastName,
            suffix: get('suffix'),
            address1: get('address1'),
            address2: get('address2'),
            city: get('city'),
            state: get('state'),
            postalCode: restoreZip(get('postalCode'), get('country')),
            country: get('country')
        };
        // A combined "City State" column fills in whichever of the two has no column of its own
        if (get('cityState')) {
            var parts = splitCityState(get('cityState'));
            if (!address.city && !address.state) {
                address.city = parts[0];
                address.state = parts[1];
            } else if (!address.city) {
                // There is a separate State column too. If the combined cell
                // repeats that state ("Austin, TX" next to "TX"), keep only the city.
                address.city = parts[1] && parts[1].toLowerCase() === address.state.toLowerCase() ? parts[0] : get('cityState');
            }
        }
        var hasContent = Object.keys(address).some(function (key) { return address[key] !== ''; });
        return hasContent ? address : null;
    }).filter(function (item) { return item !== null; });
}

// What an address is missing, as a list of words ([] when it looks complete)
function addressProblems(address, style) {
    var problems = [];
    if (address.firstName !== undefined) {
        if (!address.firstName && !address.lastName) problems.push('name');
        if (!address.address1) problems.push('street address');
        if (!address.city) problems.push('city');
        if (!address.postalCode) problems.push(style === 'UK' ? 'postcode' : 'ZIP code');
    } else {
        if (!address.fullname) problems.push('name');
        if (!address.address) problems.push('street address');
        if (!address.cityStateZip) problems.push(style === 'UK' ? 'town and postcode' : 'city, state and ZIP');
    }
    return problems;
}

// True when a country is the one the envelopes are being posted in, so it is
// not printed: the United States for US style, the United Kingdom otherwise.
function isDomesticCountry(country, style) {
    var name = String(country || '').trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
    var domestic = style === 'UK'
        ? ['', 'uk', 'gb', 'united kingdom', 'great britain', 'england', 'scotland', 'wales', 'northern ireland']
        : ['', 'us', 'usa', 'united states', 'united states of america'];
    return domestic.indexOf(name) >= 0;
}

// The lines printed for an address, top to bottom; the first is the name.
// Empty lines are left out.
function addressLines(address, style) {
    var lines;
    if (address.firstName === undefined) {
        lines = [address.fullname, address.address, address.cityStateZip];
    } else {
        var name = [address.title, address.firstName, address.lastName, address.suffix].filter(Boolean).join(' ');
        lines = [name, address.address1, address.address2];
        if (style === 'UK') {
            // Royal Mail: POST TOWN in capitals (the county is optional), then the
            // POSTCODE on a line of its own
            var town = address.city.toUpperCase();
            if (address.state) town += (town ? ', ' : '') + address.state;
            lines.push(town, address.postalCode.toUpperCase());
        } else {
            // USPS: City, State ZIP on one line
            var cityLine = address.city;
            if (address.state) cityLine += (cityLine ? ', ' : '') + address.state;
            if (address.postalCode) cityLine += (cityLine ? ' ' : '') + address.postalCode;
            lines.push(cityLine);
        }
        // Mail going abroad: the country in capitals on the last line, by itself
        if (!isDomesticCountry(address.country, style)) lines.push(address.country.toUpperCase());
    }
    return lines.map(function (line) { return String(line || '').trim(); }).filter(Boolean);
}

// ---------- Where the text sits on the envelope ----------

var POINTS_PER_INCH = 72;
var ENVELOPE_MARGIN = 0.3 * POINTS_PER_INCH;
// Height of a single-spaced line, as a share of the font size
var LINE_HEIGHT = 1.2;
var SMALLEST_RECIPIENT_SIZE = 8;

// Layout of one envelope, in points:
//   indent        left indent of the recipient, measured from the left margin:
//                 leftInches from the left edge of the envelope when that is
//                 given, otherwise 40% of the way across
//   recipientSize font size for the recipient (smaller than asked for when a
//                 line would otherwise wrap or the address would not fit)
// letterWidth is the average width of a letter as a share of the font size.
//   spaceBefore   gap between the return address and the recipient, which puts
//                 the recipient just below the middle of the envelope
function envelopeLayout(pageWidth, pageHeight, returnLineCount, recipientLines, recipientSize, returnSize, leftInches, letterWidth) {
    var letter = letterWidth || DEFAULT_SETTINGS.letterWidth;
    var indent = Math.round(pageWidth * 0.4 - ENVELOPE_MARGIN);
    if (typeof leftInches === 'number') {
        // Kept on the page, with at least an inch left for the text
        var widest = pageWidth - ENVELOPE_MARGIN * 2 - POINTS_PER_INCH;
        indent = Math.round(Math.min(Math.max(leftInches * POINTS_PER_INCH - ENVELOPE_MARGIN, 0), widest));
    }
    var available = pageWidth - ENVELOPE_MARGIN * 2 - indent;
    var longest = recipientLines.reduce(function (max, line) { return Math.max(max, line.length); }, 0);
    // The top of the page always holds at least one line, even with no return address
    var top = ENVELOPE_MARGIN + Math.max(returnLineCount, 1) * returnSize * LINE_HEIGHT;
    var bottom = pageHeight - ENVELOPE_MARGIN;
    var minimumGap = 6;

    var size = recipientSize;
    var blockHeight = function () { return recipientLines.length * size * LINE_HEIGHT; };
    while (size > SMALLEST_RECIPIENT_SIZE &&
        (longest * size * letter > available || top + minimumGap + blockHeight() > bottom)) {
        size -= 0.5;
    }

    var blockTop = Math.min(pageHeight * 0.55 - blockHeight() / 2, bottom - blockHeight() * 1.1);
    return {
        indent: indent,
        recipientSize: size,
        spaceBefore: Math.max(minimumGap, Math.round(blockTop - top))
    };
}

if (typeof module !== 'undefined') {
    module.exports = {
        ENVELOPE_SIZES: ENVELOPE_SIZES, FONT_GROUPS: FONT_GROUPS, DEFAULT_SETTINGS: DEFAULT_SETTINGS, ENVELOPE_MARGIN: ENVELOPE_MARGIN, LINE_HEIGHT: LINE_HEIGHT,
        cleanSettings: cleanSettings, envelopeInches: envelopeInches, returnAddressLines: returnAddressLines,
        editDistance: editDistance, headingScore: headingScore, mapHeaderColumns: mapHeaderColumns, resolveColumns: resolveColumns,
        describeColumns: describeColumns, columnLetter: columnLetter, ensureHeaderRow: ensureHeaderRow, cleanRows: cleanRows,
        parseSkipRows: parseSkipRows, prepareRows: prepareRows, cleanColumns: cleanColumns, columnProblems: columnProblems,
        headingSignature: headingSignature, FIELD_ORDER: FIELD_ORDER,
        parseRows: parseRows, addressProblems: addressProblems, addressLines: addressLines, envelopeLayout: envelopeLayout
    };
}
