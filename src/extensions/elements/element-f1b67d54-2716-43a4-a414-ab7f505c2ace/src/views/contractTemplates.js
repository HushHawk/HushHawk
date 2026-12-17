// Contract types and their starting templates. Picking a type fills the template with the deal's details;
// the text stays editable and can be downloaded as a PDF or sent for signature. These are starting drafts only:
// the company's own attorney-approved wording should replace them in Document Center when it is ready.

export const CONTRACT_TYPES = [
  { key: 'PSA', name: 'Purchase Agreement (PSA)' },
  { key: 'Option', name: 'Option Agreement' },
  { key: 'Assignment', name: 'Assignment Agreement' },
  { key: 'Wholesale', name: 'Wholesale Agreement' },
  { key: 'Owner Finance', name: 'Owner Finance Agreement' },
  { key: 'Subject-To', name: 'Subject-To Agreement' },
  { key: 'Novation', name: 'Novation Agreement' },
  { key: 'Joint Venture', name: 'Joint Venture Agreement' },
  { key: 'Lease Option', name: 'Lease Option Agreement' },
  { key: 'Addendum', name: 'Addendum' },
  { key: 'Cancellation', name: 'Cancellation Agreement' }
];

export const typeName = k => (CONTRACT_TYPES.find(t => t.key === k) || {}).name || k || 'Purchase Agreement (PSA)';

const money = n => (Number(n) > 0 ? '$' + Math.round(Number(n)).toLocaleString('en-US') : '$__________');
const day = v => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '______________';
};
const blank = (v, n = 24) => (v && String(v).trim() && String(v).trim() !== '—' ? String(v).trim() : '_'.repeat(n));

const HEAD = d => `Date: ${d.today}
Property: ${d.address}
Deal reference: ${d.code}`;

const SIGN = (a, b) => `

______________________________        Date: ____________
${a}

______________________________        Date: ____________
${b}`;

const BODY = {
  PSA: d => `PURCHASE AND SALE AGREEMENT

${HEAD(d)}

1. Parties. ${d.seller} ("Seller") agrees to sell and ${d.company} and/or assigns ("Buyer") agrees to buy the property at ${d.address} ("Property").
2. Price. The purchase price is ${d.price}, paid in cash or certified funds at closing.
3. Earnest money. Buyer will deposit ${d.emd} with ${d.title} within 3 business days of the date both parties sign.
4. Inspection. Buyer may inspect the Property until ${d.inspection}. Buyer may cancel in writing before then and the earnest money is returned.
5. Title. Seller will convey marketable title by warranty deed, free of liens except those Buyer accepts in writing. ${d.title} will handle closing.
6. Closing. Closing will take place on or before ${d.closing}.
7. Condition. The Property is sold as is. Seller will keep it in its present condition until closing.
8. Assignment. Buyer may assign this agreement without Seller's consent.
${SIGN('Seller: ' + d.seller, 'Buyer: ' + d.company)}`,

  Option: d => `OPTION TO PURCHASE AGREEMENT

${HEAD(d)}

1. Grant. ${d.seller} ("Owner") grants ${d.company} ("Optionee") the exclusive option to buy ${d.address}.
2. Option fee. Optionee pays ${d.emd} for this option. The fee is not refundable unless Owner fails to perform.
3. Price. If the option is exercised, the purchase price is ${d.price}.
4. Term. The option may be exercised in writing until ${d.closing}.
5. Closing. Closing takes place through ${d.title} within 30 days after the option is exercised.
6. Assignment. Optionee may assign this option.
${SIGN('Owner: ' + d.seller, 'Optionee: ' + d.company)}`,

  Assignment: d => `ASSIGNMENT OF CONTRACT

${HEAD(d)}

1. Assignment. ${d.company} ("Assignor") assigns all of its rights in the purchase agreement with ${d.seller} for ${d.address} to ${d.buyer} ("Assignee").
2. Assignment fee. Assignee pays Assignor ${d.fee}, due at closing through ${d.title}.
3. Deposit. Assignee deposits ${d.emd} with ${d.title} within 2 business days. The deposit is credited at closing.
4. Original agreement. Assignee takes on every obligation of the buyer under the original agreement, including closing on or before ${d.closing}.
5. As is. Assignee has inspected the Property and accepts it as is.
${SIGN('Assignor: ' + d.company, 'Assignee: ' + d.buyer)}`,

  Wholesale: d => `WHOLESALE PURCHASE AGREEMENT

${HEAD(d)}

1. Parties. ${d.seller} ("Seller") agrees to sell ${d.address} to ${d.company} and/or assigns ("Buyer").
2. Price. ${d.price}. Earnest money of ${d.emd} is held by ${d.title}.
3. Marketing. Seller understands Buyer may market this agreement to other investors and assign it before closing.
4. Access. Seller gives reasonable access for Buyer's partners to view the Property during the inspection period ending ${d.inspection}.
5. Closing. On or before ${d.closing} at ${d.title}.
${SIGN('Seller: ' + d.seller, 'Buyer: ' + d.company)}`,

  'Owner Finance': d => `OWNER FINANCE PURCHASE AGREEMENT

${HEAD(d)}

1. Parties. ${d.seller} ("Seller") sells ${d.address} to ${d.company} ("Buyer").
2. Price. ${d.price}.
3. Down payment. ${d.emd}, paid at closing.
4. Seller financing. Seller carries the balance on a promissory note: interest ____%, monthly payment $________, term ____ months, first payment due ____________.
5. Security. The note is secured by a mortgage on the Property recorded at closing.
6. Closing. On or before ${d.closing} through ${d.title}.
${SIGN('Seller: ' + d.seller, 'Buyer: ' + d.company)}`,

  'Subject-To': d => `PURCHASE AGREEMENT (SUBJECT TO EXISTING FINANCING)

${HEAD(d)}

1. Parties. ${d.seller} ("Seller") sells ${d.address} to ${d.company} ("Buyer").
2. Price. ${d.price}, made up of the existing loan balance(s) Buyer takes title subject to, plus $________ cash to Seller.
3. Existing loan. Lender: ______________; approximate balance: $________; monthly payment: $________. Buyer will make these payments after closing.
4. Due-on-sale. Seller understands the lender may call the loan due when title transfers and that the loan stays in Seller's name.
5. Closing. On or before ${d.closing} through ${d.title}.
${SIGN('Seller: ' + d.seller, 'Buyer: ' + d.company)}`,

  Novation: d => `NOVATION AGREEMENT

${HEAD(d)}

1. Parties. ${d.seller} ("Seller") and ${d.company} ("Company").
2. Purpose. The Company will improve and market ${d.address} for sale. When a retail buyer is found, Seller's agreement with the Company is replaced by a new agreement between Seller and that buyer.
3. Seller's net. Seller receives ${d.price} at closing.
4. Company's fee. Anything above Seller's net, after costs, is paid to the Company at closing.
5. Term. This agreement ends on ${d.closing} unless extended in writing.
6. Closing. Through ${d.title}.
${SIGN('Seller: ' + d.seller, 'Company: ' + d.company)}`,

  'Joint Venture': d => `JOINT VENTURE AGREEMENT

${HEAD(d)}

1. Parties. ${d.company} and ${d.buyer} ("Partners").
2. Project. The Partners will work together on ${d.address}, under contract at ${d.price}.
3. Duties. ${d.company}: contract and seller relationship. ${d.buyer}: ______________________.
4. Split. Net profit is split ____% / ____% after costs, paid at closing through ${d.title}.
5. Term. Ends when the Property closes, expected on or before ${d.closing}.
${SIGN('Partner: ' + d.company, 'Partner: ' + d.buyer)}`,

  'Lease Option': d => `LEASE WITH OPTION TO PURCHASE

${HEAD(d)}

1. Parties. ${d.seller} ("Landlord") leases ${d.address} to ${d.company} ("Tenant").
2. Rent. $________ per month, due on the 1st.
3. Option fee. ${d.emd}, credited toward the price if the option is exercised.
4. Option. Tenant may buy the Property for ${d.price} at any time until ${d.closing}.
5. Closing. Through ${d.title} within 30 days of written notice.
${SIGN('Landlord: ' + d.seller, 'Tenant: ' + d.company)}`,

  Addendum: d => `ADDENDUM TO CONTRACT

${HEAD(d)}

This addendum changes the agreement between ${d.seller} and ${d.company} for ${d.address}.

1. ______________________________________________________________
2. ______________________________________________________________
3. ______________________________________________________________

All other terms stay the same.
${SIGN('Seller: ' + d.seller, 'Buyer: ' + d.company)}`,

  Cancellation: d => `MUTUAL CANCELLATION AGREEMENT

${HEAD(d)}

1. ${d.seller} ("Seller") and ${d.company} ("Buyer") agree to cancel their agreement for ${d.address}.
2. Earnest money of ${d.emd} held by ${d.title} is to be released to: ______________.
3. Each party releases the other from any further obligation under the agreement.
${SIGN('Seller: ' + d.seller, 'Buyer: ' + d.company)}`
};

/** Fills the template for a contract type with what the deal already knows. Blanks are left where the deal has nothing. */
export function fillTemplate(type, deal = {}) {
  const d = {
    today: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    address: blank([deal.address, deal.city, [deal.state, deal.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '), 30),
    code: blank(deal.code, 12),
    seller: blank(deal.seller),
    buyer: blank(deal.buyer),
    company: blank(deal.company || 'HushHawk', 16),
    price: money(deal.buyPrice),
    fee: money(deal.fee),
    emd: money(deal.emd),
    title: blank(deal.titleAgency, 20),
    closing: day(deal.closingDate),
    inspection: day(deal.inspectionDate)
  };
  const body = BODY[type] || BODY.PSA;
  return body(d) + '\n\nStarting template from HushHawk. Have it reviewed before it is signed.';
}

/** Turns the text into a simple letter-size PDF. Returns a Uint8Array. */
export async function textToPdf(text, title) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle(title || 'Contract');
  const W = 612, H = 792, M = 56, size = 10.5, lh = 15, maxW = W - 2 * M;
  let page = doc.addPage([W, H]), y = H - M;
  const clean = s => String(s).replace(/[^\x20-\x7E]/g, c => ({ '–': '-', '—': '-', '’': "'", '“': '"', '”': '"' }[c] || ' '));
  const lines = clean(text).split('\n');
  lines.forEach((raw, i) => {
    const f = i === 0 ? bold : font, sz = i === 0 ? 14 : size;
    const words = raw.split(' '), out = [];
    let cur = '';
    words.forEach(w => { const t = cur ? cur + ' ' + w : w; if (f.widthOfTextAtSize(t, sz) > maxW && cur) { out.push(cur); cur = w; } else cur = t; });
    out.push(cur);
    out.forEach(l => {
      if (y < M) { page = doc.addPage([W, H]); y = H - M; }
      page.drawText(l, { x: M, y, size: sz, font: f, color: rgb(0.1, 0.1, 0.12) });
      y -= i === 0 ? lh + 6 : lh;
    });
  });
  return doc.save();
}
