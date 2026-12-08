import { describe, expect, it } from 'vitest';
import { parseContactCsv, parseTagCell, withCountryCode } from './parse-contact-csv';

describe('parseTagCell', () => {
  it('splits comma-separated tags and trims whitespace', () => {
    expect(parseTagCell(' VIP , Lead ,  ')).toEqual(['VIP', 'Lead']);
  });

  it('splits semicolon-separated tags', () => {
    expect(parseTagCell('VIP; Lead; Customer')).toEqual([
      'VIP',
      'Lead',
      'Customer',
    ]);
  });

  it('de-dupes case-insensitively', () => {
    expect(parseTagCell('vip, VIP, Lead')).toEqual(['vip', 'Lead']);
  });

  it('returns empty for blank values', () => {
    expect(parseTagCell('')).toEqual([]);
    expect(parseTagCell(undefined)).toEqual([]);
  });
});

describe('parseContactCsv', () => {
  it('parses optional tags column', () => {
    const csv = `phone,name,tags
+15551234567,Alice,"VIP, Lead"
+15559876543,Bob,Customer`;

    expect(parseContactCsv(csv)).toEqual({
      hasPhoneColumn: true,
      hasTagsColumn: true,
      hasCompanyColumn: false,
      rows: [
        {
          phone: '+15551234567',
          name: 'Alice',
          email: undefined,
          company: undefined,
          tagNames: ['VIP', 'Lead'],
        },
        {
          phone: '+15559876543',
          name: 'Bob',
          email: undefined,
          company: undefined,
          tagNames: ['Customer'],
        },
      ],
    });
  });

  it('keeps a row with an empty phone cell instead of dropping it silently', () => {
    const csv = `phone,name
+15551234567,Alice
,Bob`;

    const { rows } = parseContactCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual({
      phone: '',
      name: 'Bob',
      email: undefined,
      company: undefined,
      tagNames: [],
    });
  });

  it('returns empty tagNames when tags column is absent', () => {
    const csv = `phone,name
+15551234567,Alice`;

    expect(parseContactCsv(csv)).toEqual({
      hasPhoneColumn: true,
      hasTagsColumn: false,
      hasCompanyColumn: false,
      rows: [
        {
          phone: '+15551234567',
          name: 'Alice',
          email: undefined,
          company: undefined,
          tagNames: [],
        },
      ],
    });
  });
});

describe('parseContactCsv with Google Contacts exports', () => {
  it('reads Phone 1 - Value, the name parts, email and labels', () => {
    const csv = [
      'First Name,Middle Name,Last Name,Organization Name,Notes,Labels,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value',
      'Ama,,Mensah,Ama Hair,"line one\nline two, with comma",2022 ::: * myContacts ::: * starred,ama@x.com,Mobile,+233 20 123 4567 ::: +233 24 000 0000',
      ',,,,,* myContacts,only@email.com,,',
    ].join('\n')
    const r = parseContactCsv(csv)
    expect(r.hasPhoneColumn).toBe(true)
    expect(r.rows).toHaveLength(2)
    expect(r.rows[0]).toEqual({ phone: '+233 20 123 4567', name: 'Ama Mensah', email: 'ama@x.com', company: 'Ama Hair', tagNames: ['2022'] })
    expect(r.rows[1].phone).toBe('')
  })
})

describe('withCountryCode', () => {
  it('fixes numbers saved without a plus', () => {
    expect(withCountryCode('+1 718-807-1949', '91')).toBe('+1 718-807-1949')
    expect(withCountryCode('17188071949', '91')).toBe('+17188071949')
    expect(withCountryCode('98841 11108', '91')).toBe('+919884111108')
    expect(withCountryCode('098841 11108', '91')).toBe('+919884111108')
    expect(withCountryCode('0044 20 7946 0000', '91')).toBe('+442079460000')
    expect(withCountryCode('123', '91')).toBe('123')
  })
})
