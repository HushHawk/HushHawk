// Starting templates for the Document Center forms that are not purchase contracts (contracts live in contractTemplates.js).
// Each one is filled with what the deal or property already knows and stays editable. These are starting drafts only:
// have the company's attorney review them before they are signed or sent.

const blank = (v, n = 24) => (v && String(v).trim() && String(v).trim() !== '—' ? String(v).trim() : '_'.repeat(n));
const money = n => (Number(n) > 0 ? '$' + Math.round(Number(n)).toLocaleString('en-US') : '$__________');
const SIGN = (...who) => '\n\n' + who.map(w => `${w}\nSignature: ______________________   Date: ____________`).join('\n\n');

const BODY = {
  'Promissory Note': d => `PROMISSORY NOTE
Date: ${d.today}
Property: ${d.address}

For value received, ${d.buyer} ("Borrower") promises to pay ${d.seller} ("Lender") the principal sum of ${d.price}, with interest at ____% per year.
1. Payments: $__________ per month, starting ____________, until paid in full.
2. Maturity: the full balance is due on ____________.
3. Late charge: ____% of any payment more than ____ days late.
4. Security: this note is secured by a mortgage or deed of trust on the property above.
5. Prepayment: Borrower may prepay all or part at any time without penalty.${SIGN('Borrower: ' + d.buyer)}`,
  'Mortgage / Deed of Trust': d => `MORTGAGE / DEED OF TRUST
Date: ${d.today}
Property: ${d.address}
Parcel: ${d.parcel}

${d.buyer} ("Borrower") grants ${d.seller} ("Lender") a lien on the property above to secure a promissory note for ${d.price} dated ${d.today}.
1. Borrower keeps the property insured and pays its taxes when due.
2. If Borrower defaults on the note, Lender may enforce this lien as the law allows.
3. When the note is paid in full, Lender records a release (satisfaction) of this lien.
4. This document is to be recorded with the county where the property is located.${SIGN('Borrower: ' + d.buyer)}\n\nNotary acknowledgment: __________________________`,
  'Lease Agreement': d => `RESIDENTIAL LEASE AGREEMENT
Date: ${d.today}
Property: ${d.address}

Landlord: ${d.company}      Tenant: ______________________
1. Term: from ____________ to ____________.
2. Rent: $__________ per month, due on the ____ day of each month.
3. Security deposit: $__________, held as state law requires.
4. Utilities paid by tenant: ______________________.
5. Occupants: ______________________. Pets: ______________.
6. Tenant keeps the property clean and reports repairs promptly. Landlord makes repairs required by law.
7. No subletting without the landlord's written consent.${SIGN('Landlord: ' + d.company, 'Tenant: ______________________')}`,
  'Lease Addendum': d => `LEASE ADDENDUM
Date: ${d.today}
Property: ${d.address}

This addendum changes the lease dated ____________ between ${d.company} (Landlord) and ______________________ (Tenant).
Change(s):
1. ________________________________________________
2. ________________________________________________
All other terms of the lease stay the same.${SIGN('Landlord: ' + d.company, 'Tenant: ______________________')}`,
  'Property Management Agreement': d => `PROPERTY MANAGEMENT AGREEMENT
Date: ${d.today}
Property: ${d.address}

Owner: ${d.company}      Manager: ______________________
1. Services: finding and screening tenants, collecting rent, arranging repairs, and monthly statements.
2. Fee: ____% of rent collected, plus $__________ for each new lease.
3. Repairs over $__________ need the owner's approval first, except emergencies.
4. Term: starts ____________ and continues month to month. Either side may end it with ____ days' written notice.${SIGN('Owner: ' + d.company, 'Manager: ______________________')}`,
  'Notice to Vacate (3-Day)': d => `THREE-DAY NOTICE
Date: ${d.today}
To: ______________________ and all other occupants
Property: ${d.address}

You owe rent of $__________ for the period ____________ to ____________.
You must pay the full amount or move out of the property within three (3) days (not counting weekends and legal holidays) after this notice is delivered.
If you do neither, the landlord may file a lawsuit to recover possession of the property.

Landlord: ${d.company}
Address for payment: ______________________
Check the notice period and wording your state requires before delivering this notice.${SIGN('Landlord or agent')}`,
  'Notice to Cure / Final': d => `NOTICE TO CURE
Date: ${d.today}
To: ______________________
Property: ${d.address}

You are not following the lease (or agreement) dated ____________, as follows:
________________________________________________
Please correct this within ____ days of this notice. If it is not corrected, the agreement may be ended as it and the law allow.

From: ${d.company}${SIGN('Landlord or agent')}`,
  'Inspection Addendum': d => `INSPECTION ADDENDUM
Date: ${d.today}
Property: ${d.address}
Deal reference: ${d.code}

This addendum is part of the agreement between ${d.seller} (Seller) and ${d.company} (Buyer).
1. Inspection period: Buyer may inspect the property until ${d.inspection}.
2. Seller gives reasonable access for inspectors, contractors and lenders.
3. Buyer may cancel by written notice before the period ends, and the earnest money of ${d.emd} is returned to Buyer.
4. Repairs requested: ________________________________________________${SIGN('Seller: ' + d.seller, 'Buyer: ' + d.company)}`,
  'Rehab Scope of Work': d => `REHAB SCOPE OF WORK
Date: ${d.today}
Property: ${d.address}

Area / Item                        Work to be done                         Budget
Roof                               ______________________________          $________
HVAC                               ______________________________          $________
Plumbing                           ______________________________          $________
Electrical                         ______________________________          $________
Kitchen                            ______________________________          $________
Bathrooms                          ______________________________          $________
Flooring / Paint                   ______________________________          $________
Exterior / Landscaping             ______________________________          $________
Total budget: $__________     Start: ____________     Finish: ____________`,
  'Contractor Agreement': d => `INDEPENDENT CONTRACTOR AGREEMENT
Date: ${d.today}
Property: ${d.address}

Owner: ${d.company}      Contractor: ______________________   License #: __________
1. Work: as listed in the attached Scope of Work.
2. Price: $__________. Draws: ______________________ (paid after the work for each draw is inspected).
3. Start ____________, finish by ____________.
4. Contractor pulls the required permits and carries general liability and workers' compensation insurance.
5. Changes to the work or price must be in writing and signed by both.
6. Contractor gives lien releases with each payment.${SIGN('Owner: ' + d.company, 'Contractor: ______________________')}`,
  'LLC Resolution': d => `RESOLUTION OF THE MEMBERS OF ${d.company.toUpperCase()}
Date: ${d.today}

The members of ${d.company} agree to the following:
1. The company may buy, sell, assign or finance the property at ${d.address}.
2. ______________________ is authorized to sign all documents for this transaction on the company's behalf.
3. This authority stays in place until the members revoke it in writing.${SIGN('Member: ______________________', 'Member: ______________________')}`,
  'Authorization Form (ACH)': d => `ACH AUTHORIZATION FORM
Date: ${d.today}

I authorize ${d.company} to make the payments below to and from my account.
Name on account: ______________________
Bank name: ______________________
Amount: $__________     Frequency: ______________     Start date: ____________
Purpose: ______________________________ (property: ${d.address})
This authorization stays in place until I cancel it in writing.
Fill in the account details by hand on the signed copy. Do not email account numbers.${SIGN('Account holder: ______________________')}`,
  'Custom Template': d => `${d.company.toUpperCase()}
Date: ${d.today}
Property: ${d.address}

Title: ______________________

________________________________________________
________________________________________________
________________________________________________`
};

export const DOC_TEMPLATE_NAMES = Object.keys(BODY);

/** Fills a Document Center template with what the deal or property knows. Blanks are left where nothing is known. */
export function fillDocTemplate(name, ctx = {}) {
  const day = v => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
    return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '______________';
  };
  const d = {
    today: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    address: blank([ctx.address, ctx.city, [ctx.state, ctx.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '), 30),
    code: blank(ctx.code, 12),
    parcel: blank(ctx.parcel, 16),
    seller: blank(ctx.seller),
    buyer: blank(ctx.buyer),
    company: blank(ctx.company || 'HushHawk', 16),
    price: money(ctx.buyPrice),
    emd: money(ctx.emd),
    inspection: day(ctx.inspectionDate)
  };
  const body = BODY[name] || BODY['Custom Template'];
  return body(d) + '\n\nStarting template from HushHawk. Have it reviewed before it is signed or sent.';
}
