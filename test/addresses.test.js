const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../Addresses.gs');

const columnsOf = headings => A.resolveColumns(headings).columns;
const parse = (rows, style = 'US') => {
    const prepared = A.ensureHeaderRow(A.cleanRows(rows)).rows;
    return A.parseRows(prepared, A.resolveColumns(prepared[0]).columns, style).map(address => A.addressLines(address, style));
};

test('the label maker example headings are matched exactly', () => {
    assert.deepEqual(
        columnsOf(['Title', 'First Name', 'Last Name', 'Suffix', 'Address 1', 'Address 2', 'City', 'State', 'Zip', 'Country']),
        { title: 0, firstName: 1, lastName: 2, suffix: 3, address1: 4, address2: 5, city: 6, state: 7, postalCode: 8, country: 9 }
    );
    assert.deepEqual(columnsOf(['Fullname', 'Address', 'City', 'State', 'Zip']), { fullname: 0, address1: 1, city: 2, state: 3, postalCode: 4 });
    assert.deepEqual(columnsOf(['Name', 'Address', 'City State Zip']), { fullname: 0, address1: 1, cityStateZip: 2 });
});

test('longer headings are matched by the known heading inside them', () => {
    assert.deepEqual(
        columnsOf(['Recipient First Name', 'Recipient Last Name', 'Mailing Address', 'Mailing Address 2', 'City/Town', 'State / Province', 'Zip/Postal', 'Country Name']),
        { firstName: 0, lastName: 1, address1: 2, address2: 3, city: 4, state: 5, postalCode: 6, country: 7 }
    );
    assert.deepEqual(
        columnsOf(['Guest Name', 'Street Address 1', 'Street Address 2', 'Home City', 'Home State', 'ZIP+4']),
        { fullname: 0, address1: 1, address2: 2, city: 3, state: 4, postalCode: 5 }
    );
    assert.deepEqual(columnsOf(['Household', 'Street', 'Apt / Unit #', 'City', 'ST', 'Zip Code']),
        { fullname: 0, address1: 1, address2: 2, city: 3, state: 4, postalCode: 5 });
});

test('spelling mistakes in headings are forgiven', () => {
    assert.deepEqual(columnsOf(['Frist Name', 'Last Nmae', 'Adress', 'Ctiy', 'Stat', 'Zipcode']),
        { firstName: 0, lastName: 1, address1: 2, city: 3, state: 4, postalCode: 5 });
    assert.equal(A.editDistance('fristname', 'firstname'), 1);
    assert.equal(A.editDistance('adress', 'address'), 1);
});

test('columns that are not part of a postal address are left alone', () => {
    const headings = ['Name', 'Email Address', 'Phone', 'Address', 'City', 'County', 'Country', 'Zip', 'Notes', 'Date Sent', 'Gift'];
    assert.deepEqual(columnsOf(headings), { fullname: 0, address1: 3, city: 4, state: 5, country: 6, postalCode: 7 });
    const described = A.describeColumns(headings, columnsOf(headings));
    assert.deepEqual(described.unmatched.map(entry => entry.column), ['B', 'C', 'I', 'J', 'K']);
    assert.deepEqual(described.matched[0], { column: 'A', heading: 'Name', field: 'Full Name' });
    assert.equal(A.columnLetter(27), 'AB');
});

test('rows become address lines', () => {
    assert.deepEqual(
        parse([
            ['Title', 'First Name', 'Last Name', 'Address 1', 'Address 2', 'City', 'State', 'Zip', 'Country'],
            ['Dr.', 'Jane', 'Doe', '456 Oak Ave', 'Apt 2', 'Boston', 'MA', '2101', ''],
            ['', '', '', '', '', '', '', '', ''],
            ['', 'Luc', 'Martin', '1 Rue de Paris', '', 'Lyon', '', '69001', 'France']
        ]),
        [
            ['Dr. Jane Doe', '456 Oak Ave', 'Apt 2', 'Boston, MA 02101'],
            ['Luc Martin', '1 Rue de Paris', 'Lyon 69001', 'FRANCE']
        ]
    );
});

test('combined city columns and a single name column', () => {
    assert.deepEqual(parse([['Name', 'Address', 'City State Zip'], ['The Smith Family', '9 Oak Rd', 'Ogden, UT 84401']]),
        [['The Smith Family', '9 Oak Rd', 'Ogden, UT 84401']]);
    assert.deepEqual(parse([['Name', 'Street', 'City/State', 'Zip'], ['Ann Lee', '1 A St', 'Salt Lake City UT', '84101']]),
        [['Ann Lee', '1 A St', 'Salt Lake City, UT 84101']]);
});

test('a sheet without headings keeps its first address', () => {
    assert.deepEqual(
        parse([['John Smith', '123 Main St', 'New York', 'NY', '10001'], ['Jane Doe', '456 Oak Ave', 'Boston', 'MA', '02101']]),
        [['John Smith', '123 Main St', 'New York, NY 10001'], ['Jane Doe', '456 Oak Ave', 'Boston, MA 02101']]
    );
});

test('UK style prints the town in capitals and the postcode on its own line', () => {
    assert.deepEqual(
        parse([['Name', 'Address', 'Town', 'County', 'Postcode', 'Country'], ['Tom Jones', '2 High St', 'Leeds', 'West Yorkshire', 'ls1 4ap', 'UK']], 'UK'),
        [['Tom Jones', '2 High St', 'LEEDS, West Yorkshire', 'LS1 4AP']]
    );
});

test('columns chosen in the panel replace the automatic matching', () => {
    assert.equal(A.cleanColumns(null), null);
    assert.deepEqual(A.cleanColumns({ fullname: '0', address1: 2, city: 2, bogus: 1, state: -1 }), { fullname: 0, address1: 2 });
    assert.deepEqual(A.cleanSettings({ columns: { fullname: 1 }, columnsKey: 'a|b' }).columns, { fullname: 1 });

    assert.deepEqual(A.columnProblems({ fullname: 0, address1: 1, cityStateZip: 2 }), []);
    assert.deepEqual(A.columnProblems({ lastName: 0, address1: 1, postalCode: 2 }), []);
    assert.deepEqual(A.columnProblems({ address2: 1 }), ['a name', 'a street address', 'a city or ZIP']);
    assert.deepEqual(A.columnProblems({ fullname: 0, city: 3 }), ['a street address']);

    // Headings that would be matched wrongly: the first is the name, the second the street
    const rows = [['Address 1', 'Address 2', 'Extra', 'Town', 'ST', 'Code'], ['The Smith Family', '9 Oak Rd', 'Unit 4', 'Ogden', 'UT', '84401']];
    const columns = A.cleanColumns({ fullname: 0, address1: 1, address2: 2, city: 3, state: 4, postalCode: 5 });
    assert.deepEqual(A.parseRows(rows, columns, 'US').map(address => A.addressLines(address, 'US')),
        [['The Smith Family', '9 Oak Rd', 'Unit 4', 'Ogden, UT 84401']]);
    assert.equal(A.headingSignature(rows[0]), 'address1|address2|extra|town|st|code');
});

test('sheet rows can be left out by number', () => {
    assert.deepEqual(Object.keys(A.parseSkipRows('1-3, 5, 7 - 10').rows).map(Number), [1, 2, 3, 5, 7, 8, 9, 10]);
    assert.deepEqual(A.parseSkipRows('2;4 6–7, x, 3-1, 0').invalid, ['x', '3-1', '0']);
    assert.deepEqual(Object.keys(A.parseSkipRows('').rows), []);

    const sheet = [
        ['Name', 'Address', 'City', 'State', 'Zip'],   // row 1: headings
        ['A', '1 A St', 'Ogden', 'UT', '84401'],        // row 2
        ['', '', '', '', ''],                           // row 3: empty
        ['B', '2 B St', 'Ogden', 'UT', '84401'],        // row 4
        ['C', '3 C St', 'Ogden', 'UT', '84401'],        // row 5
        ['D', '4 D St', 'Ogden', 'UT', '84401']         // row 6
    ];
    const names = skip => {
        const prepared = A.prepareRows(sheet, skip);
        return [prepared.rows.slice(1).map(row => row[0]).join(''), prepared.ignored];
    };
    assert.deepEqual(names(''), ['ABCD', 0]);
    assert.deepEqual(names('2, 5-6'), ['B', 3]);
    assert.deepEqual(names('1-4'), ['CD', 2]);      // the heading row is kept; the empty row is not counted
    assert.deepEqual(A.prepareRows(sheet, '1').rows[0], sheet[0]);

    // Without a heading row, row 1 is an address and can be left out
    const bare = A.prepareRows(sheet.slice(1), '1');
    assert.equal(bare.added, true);
    assert.deepEqual(bare.rows.slice(1).map(row => row[0]), ['B', 'C', 'D']);
});

test('settings are cleaned and envelope sizes resolved', () => {
    assert.deepEqual(A.cleanSettings(null), A.DEFAULT_SETTINGS);
    assert.deepEqual(A.envelopeInches(A.cleanSettings({})), { width: 7.25, height: 5.25 });
    assert.deepEqual(A.envelopeInches(A.cleanSettings({ size: 'US10' })), { width: 9.5, height: 4.125 });
    const custom = A.cleanSettings({ size: 'custom', customWidth: '220', customHeight: '110', customUnit: 'mm', recipientSize: '99', font: '<b>Comic</b>' });
    assert.equal(Math.round(A.envelopeInches(custom).width * 100), 866);
    assert.equal(custom.recipientSize, 14);
    assert.equal(custom.font, 'Arial');
    assert.equal(A.cleanSettings({ size: 'custom', customWidth: '100', customUnit: 'in' }).customWidth, 7.25);
    assert.equal(A.cleanSettings({ font: '  Dancing   Script ' }).font, 'Dancing Script');
    assert.ok(A.FONT_GROUPS.every(group => group.fonts.every(font => A.cleanSettings({ font }).font === font)));
    assert.deepEqual(A.returnAddressLines(' Tom \n\n 1 Home Rd \r\nOgden, UT'), ['Tom', '1 Home Rd', 'Ogden, UT']);
});

test('the recipient sits below the return address and on the page', () => {
    for (const [key, size] of Object.entries(A.ENVELOPE_SIZES)) {
        const width = size.width * 72;
        const height = size.height * 72;
        const lines = ['Dr. Jane Doe', '456 Oak Avenue', 'Apartment 2', 'Boston, MA 02101', 'UNITED STATES'];
        const layout = A.envelopeLayout(width, height, 3, lines, 14, 9);
        const top = A.ENVELOPE_MARGIN + 3 * 9 * A.LINE_HEIGHT;
        const end = top + layout.spaceBefore + lines.length * layout.recipientSize * A.LINE_HEIGHT;
        assert.ok(layout.spaceBefore >= 6, key);
        assert.ok(end <= height - A.ENVELOPE_MARGIN, key + ' fits');
        assert.ok(layout.indent > 0 && layout.indent < width / 2, key);
    }
    // The indent can be set in inches from the left edge, and is kept on the page
    assert.equal(A.envelopeLayout(522, 378, 3, ['Jane Doe'], 14, 9, 3).indent, Math.round(3 * 72 - A.ENVELOPE_MARGIN));
    assert.equal(A.envelopeLayout(522, 378, 3, ['Jane Doe'], 14, 9, 0).indent, 0);
    assert.equal(A.envelopeLayout(522, 378, 3, ['Jane Doe'], 14, 9, 12).indent, Math.round(522 - A.ENVELOPE_MARGIN * 2 - 72));
    assert.equal(A.envelopeLayout(522, 378, 3, ['Jane Doe'], 14, 9, '').indent, Math.round(522 * 0.4 - A.ENVELOPE_MARGIN));
    assert.equal(A.cleanSettings({ recipientLeft: '2.5' }).recipientLeft, 2.5);
    assert.equal(A.cleanSettings({ recipientLeft: 'abc' }).recipientLeft, '');
    assert.equal(A.cleanSettings({ boldName: false }).boldName, false);
    assert.equal(A.cleanSettings({}).boldName, true);
    // Text is only made smaller when the line would not fit in the measured font
    const address = ['The Araszkiewicz Family', '8857 Riverland Dr', 'Sterling Heights, MI 48314-2432'];
    assert.equal(A.envelopeLayout(522, 378, 3, address, 22, 9, 2).recipientSize, 20.5);
    assert.equal(A.envelopeLayout(522, 378, 3, address, 22, 9, 2, 0.4).recipientSize, 22);
    // A very long line gets smaller text rather than wrapping
    const long = A.envelopeLayout(522, 378, 0, ['The Honourable Bartholomew Featherstonehaugh-Cholmondeley III'], 14, 9);
    assert.ok(long.recipientSize < 14 && long.recipientSize >= 8);
});
