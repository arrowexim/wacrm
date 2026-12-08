// ISO 3166-1 alpha-2 country → international dialling code (digits only).
// Used when a store (Wix) gives a local phone number plus the customer's
// country, so the number can be saved in full international form instead
// of with the CRM's default code.

const DIAL: Record<string, string> = {
  US: '1', CA: '1', PR: '1', JM: '1', TT: '1', BS: '1', BB: '1', DO: '1', AG: '1', DM: '1',
  GD: '1', KN: '1', LC: '1', VC: '1', BM: '1', KY: '1', VI: '1', GU: '1', AS: '1', MP: '1',
  TC: '1', VG: '1', AI: '1', MS: '1', SX: '1',
  GB: '44', IE: '353', FR: '33', DE: '49', IT: '39', ES: '34', PT: '351', NL: '31', BE: '32',
  LU: '352', CH: '41', AT: '43', DK: '45', SE: '46', NO: '47', FI: '358', IS: '354', PL: '48',
  CZ: '420', SK: '421', HU: '36', RO: '40', BG: '359', GR: '30', CY: '357', MT: '356',
  HR: '385', SI: '386', RS: '381', BA: '387', ME: '382', MK: '389', AL: '355', XK: '383',
  EE: '372', LV: '371', LT: '370', UA: '380', BY: '375', MD: '373', RU: '7', KZ: '7',
  TR: '90', GE: '995', AM: '374', AZ: '994',
  IN: '91', PK: '92', BD: '880', LK: '94', NP: '977', BT: '975', MV: '960', AF: '93',
  CN: '86', HK: '852', MO: '853', TW: '886', JP: '81', KR: '82', MN: '976',
  SG: '65', MY: '60', ID: '62', TH: '66', VN: '84', PH: '63', MM: '95', KH: '855', LA: '856', BN: '673',
  AU: '61', NZ: '64', FJ: '679', PG: '675',
  AE: '971', SA: '966', QA: '974', KW: '965', BH: '973', OM: '968', YE: '967', IQ: '964',
  IR: '98', IL: '972', PS: '970', JO: '962', LB: '961', SY: '963',
  EG: '20', LY: '218', TN: '216', DZ: '213', MA: '212', SD: '249', SS: '211',
  NG: '234', GH: '233', CI: '225', SN: '221', ML: '223', BF: '226', NE: '227', TG: '228',
  BJ: '229', GM: '220', GN: '224', SL: '232', LR: '231', GW: '245', CV: '238', MR: '222',
  CM: '237', TD: '235', CF: '236', GA: '241', CG: '242', CD: '243', GQ: '240', AO: '244',
  KE: '254', UG: '256', TZ: '255', RW: '250', BI: '257', ET: '251', ER: '291', DJ: '253',
  SO: '252', ZA: '27', NA: '264', BW: '267', ZW: '263', ZM: '260', MW: '265', MZ: '258',
  MG: '261', MU: '230', SC: '248', LS: '266', SZ: '268', RE: '262',
  MX: '52', GT: '502', BZ: '501', SV: '503', HN: '504', NI: '505', CR: '506', PA: '507',
  CU: '53', HT: '509', BR: '55', AR: '54', CL: '56', CO: '57', PE: '51', VE: '58', EC: '593',
  BO: '591', PY: '595', UY: '598', GY: '592', SR: '597', GF: '594', GP: '590', MQ: '596',
}

/** Dial code for an ISO country (or a few common country names), or null. */
export function dialCodeForCountry(country: string | null | undefined): string | null {
  if (!country) return null
  const c = country.trim().toUpperCase()
  if (DIAL[c]) return DIAL[c]
  const byName: Record<string, string> = {
    'UNITED STATES': 'US', USA: 'US', 'UNITED STATES OF AMERICA': 'US', CANADA: 'CA',
    'UNITED KINGDOM': 'GB', UK: 'GB', ENGLAND: 'GB', INDIA: 'IN', NIGERIA: 'NG', GHANA: 'GH',
    AUSTRALIA: 'AU', FRANCE: 'FR', GERMANY: 'DE', 'SOUTH AFRICA': 'ZA',
  }
  const iso = byName[c]
  return iso ? DIAL[iso] : null
}

/**
 * A local number + the customer's country → full international digits,
 * or null when it can't be done safely.
 */
export function toInternationalDigits(raw: string, dial: string): string | null {
  let d = raw.replace(/\D/g, '')
  if (!d) return null
  if (raw.trim().startsWith('+')) return /^[1-9]\d{7,14}$/.test(d) ? d : null
  if (d.startsWith('00')) d = d.slice(2)
  else if (d.startsWith(dial) && d.length > dial.length + 6 && d.length - dial.length >= 7) {
    // Already includes the country code without a '+', e.g. US "14155550123".
    if (!(dial === '1' && d.length === 10)) return /^[1-9]\d{7,14}$/.test(d) ? d : null
  }
  d = d.replace(/^0+/, '')
  const full = dial + d
  return /^[1-9]\d{7,14}$/.test(full) ? full : null
}
