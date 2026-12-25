import { findAddresses } from './personConversation.js';

/**
 * HawkAI screening for the Spam/Junk review queue (Dec 24 notes, item 17). It reads only the text, never opens links or attachments.
 * green: likely a relevant property opportunity · amber: not enough to tell, review by hand · red: looks like spam or phishing.
 */
const PROPERTY = /\b(sell|selling|sale|house|home|property|properties|offer|cash buyer|closing|close on|listing|foreclos\w*|probate|inherit\w*|tenant|rent|repairs?|estimate|contract|escrow|title|parcel|acre|lot|duplex|investor|wholesale|motivated)\b/i;
const SPAMMY = /\b(verify your (account|identity)|password|suspended|wire transfer|gift card|bitcoin|crypto|lottery|winner|prize|invoice (is )?overdue|act now|limited time|click here|unsubscribe|viagra|loan approval|congratulations)\b/gi;

export function screenJunk(texts) {
    const text = (Array.isArray(texts) ? texts : [texts]).join('\n');
    const addresses = findAddresses([text]).map(a => a.street);
    const links = (text.match(/https?:\/\/\S+/g) || []).length, spammy = (text.match(SPAMMY) || []).length, property = PROPERTY.test(text);
    if (spammy >= 2 || (spammy && !property && !addresses.length) || (links >= 5 && !addresses.length)) {
        return { color: 'red', label: 'Looks like spam', reason: 'Spam or phishing wording' + (links ? `, ${links} link${links === 1 ? '' : 's'}` : '') + '. Links and attachments were not opened.' };
    }
    if (addresses.length || (property && /\b(sell|offer|buy|cash|closing|listing)\b/i.test(text))) {
        return { color: 'green', label: 'Likely relevant', reason: (addresses.length ? `Mentions ${addresses.slice(0, 2).join(' and ')}.` : 'Talks about buying or selling a property.') + ' Links and attachments were not opened.' };
    }
    return { color: 'amber', label: 'Review', reason: (property ? 'Mentions property topics but no address.' : 'Not enough information to tell.') + ' Links and attachments were not opened.' };
}
