import { CarrierDispatchService } from './carrierDispatchService.js';
import { PodioSyncService } from './podioSyncService.js';

/**
 * Podio Feeds is a record of messages, not a way to send them: Podio's own automation sends first and then adds the item with its carrier id.
 * Items HushHawk added were never picked up (a real test on Dec 21, 2026 did not arrive). Set PODIO_DELIVERS_MESSAGES=true only after somebody
 * builds an automation in Podio that sends them and a real message has arrived.
 */
export const podioDelivers = () => process.env.PODIO_DELIVERS_MESSAGES === 'true' && podioReady();
/** Emails go out through Podio's own SEND EMAIL on the person's Lead, unless turned off with PODIO_EMAIL_VIA_LEADS=false. */
export const podioEmails = () => process.env.PODIO_EMAIL_VIA_LEADS !== 'false' && podioReady();
/** Texts go out through Podio's own SEND TEXT on the person's Lead (Podio sends them with smrtPhone), unless PODIO_TEXT_VIA_LEADS=false. */
export const podioTexts = () => process.env.PODIO_TEXT_VIA_LEADS !== 'false' && podioReady();
const podioReady = () => ['PODIO_CLIENT_ID', 'PODIO_APP_TOKEN', 'PODIO_APP_ID', 'PODIO_FEEDS_APP_ID'].every(name => Boolean(process.env[name]));

/**
 * Sends a text or email by the best real channel available, in this order:
 *   1. A directly configured carrier (Twilio for SMS; SendGrid or SMTP for email).
 *   2. Podio Feeds, only when PODIO_DELIVERS_MESSAGES=true.
 * If neither is configured or both refuse, the result is a failure. Nothing is ever reported as sent without a real hand-off.
 * Only one channel is used per message, so a message can never be delivered twice.
 */
const plain = (result, what) => (result.status === 'NOT_CONFIGURED' ? { ...result, error: `Not sent. No ${what} service is connected to HushHawk yet.` } : result);

async function viaPodio(type, payload) {
    if (!podioDelivers()) return null;
    try {
        const sent = await PodioSyncService.sendOutboundCommunication({ type, ...payload, recordLocally: false });
        return {
            success: true, liveCarrier: true, provider: 'podio', status: 'HANDED_TO_PODIO', itemId: sent.itemId,
            notice: 'Created in Podio Feeds; Podio delivers it.'
        };
    } catch (error) {
        return { success: false, liveCarrier: false, provider: 'podio', status: 'PODIO_REFUSED', error: `Podio did not accept the message: ${error.message}` };
    }
}

export class DeliveryService {
    static async text({ to, message, leadName = null, propertyAddress = null }) {
        const carrier = await CarrierDispatchService.dispatchSms({ to, message });
        if (carrier.success) return carrier;
        const podio = await viaPodio('TEXT', { to, body: message, leadName, propertyAddress });
        if (podio) return podio;
        if (podioTexts()) {
            try { return await PodioSyncService.textThroughLead({ to, body: message }); }
            catch (error) { return { success: false, liveCarrier: false, provider: 'podio', status: 'PODIO_REFUSED', error: `Not sent. Podio could not be reached: ${error.message}` }; }
        }
        return plain(carrier, 'text message');
    }

    static async email({ to, subject, text, html = null, attachments = [], leadName = null, propertyAddress = null }) {
        const carrier = await CarrierDispatchService.dispatchEmail({ to, subject, text, html, attachments });
        if (carrier.success) return carrier;
        const podio = await viaPodio('EMAIL', { to, subject, body: text, leadName, propertyAddress });
        if (podio) return podio;
        if (podioEmails()) {
            try { return await PodioSyncService.emailThroughLead({ to, subject, body: text }); }
            catch (error) { return { success: false, liveCarrier: false, provider: 'podio', status: 'PODIO_REFUSED', error: `Not sent. Podio could not be reached: ${error.message}` }; }
        }
        return plain(carrier, 'email');
    }
}
